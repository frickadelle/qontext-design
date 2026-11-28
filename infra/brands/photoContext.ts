/**
 * Photo context: Gemini vision labels extracted or uploaded brand photos
 * (product / lifestyle / people / ...) and distills the shared photo style,
 * reading binaries from inline data URIs, GCS (`gcsUri`), or SSRF-guarded HTTPS URLs.
 */
import type {
  BrandImageAsset,
  BrandPhotoRole,
  BrandPhotoStyle,
  BrandSystemProfile,
} from "../../apps/web/src/types/brandSystem";
import type { GeminiClient } from "../ai/gemini";
import type { GcsAssetStore } from "../storage/gcs";

const ROLES: BrandPhotoRole[] = ["product", "lifestyle", "people", "environment", "texture", "ui", "other"];
// Gemini vision accepts raster formats only; SVGs are logos/illustrations, not photos.
const VISION_MIME = /^data:(image\/(?:png|jpe?g|webp|heic|heif));base64,(.+)$/i;
const RASTER_CONTENT_TYPE = /^image\/(png|jpe?g|webp|heic|heif)/i;
const MAX_PHOTOS = 12;
const MAX_FETCH_BYTES = 6 * 1024 * 1024;

export interface AnalyzeBrandPhotosOptions {
  assetStore?: GcsAssetStore;
  fetchImpl?: typeof fetch;
}

const SYSTEM_INSTRUCTION = [
  "You are a brand photo director. You get numbered brand photos from one company.",
  'Return ONLY JSON: {"photos":[{"index":0,"role":"product|lifestyle|people|environment|texture|ui|other","subject":"...","description":"...","tags":["..."]}],',
  '"style":{"summary":"...","lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"generationPrompt":"..."}}',
  "- role: product = the thing the company sells shown on its own; lifestyle = the product in use or in a scene; people = people are the main subject; environment = places without product; texture = abstract/background; ui = screenshots.",
  "- subject: max 12 words, concrete (e.g. 'white SUV on a forest road at dusk').",
  "- style: describe only traits shared by most photos. Be concrete (light direction, color grading, framing, casting, recurring settings).",
  "- generationPrompt: one paragraph an image model can prepend to any request to match this brand's photography.",
].join("\n");

export function isSafePublicImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^\[?(fe80|fc|fd)/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveImageInlineData(
  img: BrandImageAsset,
  opts: AnalyzeBrandPhotosOptions
): Promise<{ mimeType: string; data: string } | null> {
  const inline = img.dataUri?.match(VISION_MIME);
  if (inline) {
    return { mimeType: inline[1].toLowerCase(), data: inline[2] };
  }

  if (img.gcsUri && opts.assetStore) {
    const stored = await opts.assetStore.getObject(img.gcsUri);
    if (stored && RASTER_CONTENT_TYPE.test(stored.contentType) && stored.data.byteLength <= MAX_FETCH_BYTES) {
      return {
        mimeType: stored.contentType.split(";")[0].trim().toLowerCase(),
        data: Buffer.from(stored.data).toString("base64"),
      };
    }
  }

  if (img.url && isSafePublicImageUrl(img.url)) {
    const fetchFn = opts.fetchImpl ?? fetch;
    try {
      const res = await fetchFn(img.url, {
        headers: { Accept: "image/webp,image/jpeg,image/png,image/*;q=0.8" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const contentType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (!RASTER_CONTENT_TYPE.test(contentType)) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_FETCH_BYTES) return null;
      return { mimeType: contentType, data: Buffer.from(buf).toString("base64") };
    } catch {
      return null;
    }
  }

  return null;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function str(value: unknown, max = 400): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseStyle(raw: unknown): BrandPhotoStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const style: BrandPhotoStyle = {
    summary: str(r.summary),
    lighting: str(r.lighting),
    color: str(r.color),
    composition: str(r.composition),
    people: str(r.people),
    settings: str(r.settings),
    mood: str(r.mood),
    avoid: Array.isArray(r.avoid) ? r.avoid.map((a) => str(a, 120)).filter(Boolean).slice(0, 8) : [],
    generationPrompt: str(r.generationPrompt, 1200),
  };
  return style.summary || style.generationPrompt ? style : undefined;
}

function isSvgImage(img: BrandImageAsset): boolean {
  return Boolean(img.dataUri?.toLowerCase().startsWith("data:image/svg")) || /\.svg(?:\?.*)?$/i.test(img.url || "");
}

/**
 * Returns the profile with classified images and a photo style. Never throws:
 * without Gemini, usable photos, or unlabeled photos the profile comes back unchanged.
 */
export async function analyzeBrandPhotos(
  profile: BrandSystemProfile,
  gemini: GeminiClient | undefined,
  overrideKey?: string,
  opts: AnalyzeBrandPhotosOptions = {}
): Promise<BrandSystemProfile> {
  if (!gemini || (!gemini.isConfigured() && !overrideKey?.trim())) return profile;
  const images = profile.images ?? [];
  const activeIndices = images
    .map((img, i) => ({ img, i }))
    .filter(({ img }) => !img.excluded && !isSvgImage(img));

  // Re-run only when at least one active raster photo is still unlabeled, so routine PUT saves cost no Gemini call.
  if (!activeIndices.some(({ img }) => !img.role)) return profile;

  const resolved: { i: number; inline: { mimeType: string; data: string } }[] = [];
  for (const { img, i } of activeIndices) {
    if (resolved.length >= MAX_PHOTOS) break;
    const inline = await resolveImageInlineData(img, opts);
    if (inline) resolved.push({ i, inline });
  }
  if (resolved.length === 0 || !resolved.some(({ i }) => !images[i].role)) return profile;

  const userParts: Record<string, unknown>[] = [
    { text: `Brand: ${profile.master.brandName}. ${resolved.length} photos follow, in order (index 0..${resolved.length - 1}).` },
    ...resolved.map(({ inline }) => ({ inlineData: inline })),
  ];

  try {
    const { data } = await gemini.generateStructuredJson(
      { systemInstruction: SYSTEM_INSTRUCTION, userParts, temperature: 0.2, maxOutputTokens: 4096 },
      overrideKey
    );
    const nextImages = [...images];
    for (const p of Array.isArray(data.photos) ? data.photos : []) {
      const row = p as Record<string, unknown>;
      const slot = resolved[Number(row.index)];
      if (!slot) continue;
      nextImages[slot.i] = {
        ...nextImages[slot.i],
        role: pick(row.role, ROLES, "other"),
        subject: str(row.subject, 160),
        description: str(row.description),
        tags: Array.isArray(row.tags) ? row.tags.map((t) => str(t, 40)).filter(Boolean).slice(0, 8) : [],
      };
    }
    return { ...profile, images: nextImages, photoStyle: parseStyle(data.style) ?? profile.photoStyle };
  } catch {
    // Non-fatal: brand persistence must not fail because photo labeling did.
    return profile;
  }
}
