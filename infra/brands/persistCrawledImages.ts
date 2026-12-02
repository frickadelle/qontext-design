/**
 * Copies crawled brand images into the asset store (GCS, or local disk offline) so the
 * profile no longer depends on third-party CDN URLs that rename, expire, or block hotlinks.
 * Each persisted image gets a stable `/api/brands/:id/media/:imageId` URL and a `gcsUri`;
 * its inline `dataUri` is dropped to keep Firestore documents small.
 */
import { createHash } from "node:crypto";
import type { BrandImageAsset, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import type { GcsAssetStore } from "../storage/gcs";
import { isSafePublicImageUrl } from "./photoContext";

const RASTER_CONTENT_TYPE = /^image\/(png|jpe?g|webp|gif|avif|svg\+xml)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12_000;
const CONCURRENCY = 6;

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

export interface PersistCrawledImagesOptions {
  assetStore: Pick<GcsAssetStore, "putObject">;
  origin: string;
  fetchImpl?: typeof fetch;
}

async function loadBytes(
  img: BrandImageAsset,
  fetchImpl: typeof fetch
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const inline = img.dataUri?.match(/^data:([^;,]+);base64,(.+)$/i);
  if (inline) {
    const mime = inline[1].toLowerCase();
    if (!RASTER_CONTENT_TYPE.test(mime)) return null;
    const bytes = new Uint8Array(Buffer.from(inline[2], "base64"));
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES ? { bytes, mime } : null;
  }
  // shortcut: hostname-literal SSRF check (same as photoContext), no DNS pinning; upgrade with urlSafety.assertPublicHost if core ever runs on a private network.
  if (!img.url || !isSafePublicImageUrl(img.url)) return null;
  try {
    const res = await fetchImpl(img.url, {
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok || !isSafePublicImageUrl(res.url || img.url)) return null;
    const mime = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (!RASTER_CONTENT_TYPE.test(mime)) return null;
    const declared = Number(res.headers.get("Content-Length") || 0);
    if (declared > MAX_IMAGE_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES ? { bytes, mime } : null;
  } catch {
    return null;
  }
}

async function persistOne(
  brandId: string,
  img: BrandImageAsset,
  opts: PersistCrawledImagesOptions,
  fetchImpl: typeof fetch
): Promise<BrandImageAsset> {
  if (img.gcsUri) return img;
  const loaded = await loadBytes(img, fetchImpl);
  if (!loaded) return img; // keep the original URL; better a fragile link than no image
  const sha256 = createHash("sha256").update(loaded.bytes).digest("hex");
  const ext = EXT[loaded.mime] ?? "bin";
  const stored = await opts.assetStore.putObject(`brands/${brandId}/crawl/${sha256}.${ext}`, loaded.bytes, loaded.mime);
  const { dataUri: _drop, ...rest } = img;
  return {
    ...rest,
    url: `${opts.origin.replace(/\/+$/, "")}/api/brands/${encodeURIComponent(brandId)}/media/${encodeURIComponent(img.id)}`,
    sourceUrl: img.sourceUrl ?? (img.url?.startsWith("data:") ? undefined : img.url),
    gcsUri: stored.gcsUri,
    sha256,
  };
}

export async function persistCrawledImages(
  profile: BrandSystemProfile,
  opts: PersistCrawledImagesOptions
): Promise<BrandSystemProfile> {
  const images = profile.images ?? [];
  if (images.length === 0) return profile;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const out: BrandImageAsset[] = new Array(images.length);
  for (let i = 0; i < images.length; i += CONCURRENCY) {
    const batch = images.slice(i, i + CONCURRENCY);
    const done = await Promise.all(
      batch.map((img) => persistOne(profile.id, img, opts, fetchImpl).catch(() => img))
    );
    done.forEach((img, j) => (out[i + j] = img));
  }
  return { ...profile, images: out };
}
