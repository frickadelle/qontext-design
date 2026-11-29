/**
 * Universal "Drop-Everything" Source Ingestion & Media Serving routes for qontext-core.
 *
 * Accepts arbitrary batches of raster images, folders, ZIP archives, PDFs, SVGs,
 * URLs, and notes on `POST /api/brands/:id/sources`, deduplicates via SHA-256,
 * persists raw binaries in GCS (`gs://${GCP_PROJECT_ID}-design-assets`, local fallback
 * offline), appends lightweight `BrandImageAsset` references (never storing base64 in
 * Firestore), runs photo vision labeling, and serves stored media at `/media/:assetId`.
 */
import { createHash } from "node:crypto";
import type {
  BrandImageAsset,
  BrandSourceRecord,
  BrandSystemProfile,
} from "../../apps/web/src/types/brandSystem";
import { extractBrandFromPdf } from "../../services/extractor/src/pdfExtract";
import type { GeminiClient } from "../ai/gemini";
import type { BrandRagService } from "../rag/service";
import { getGcsAssetStore, type GcsAssetStore } from "../storage/gcs";
import { extractZipEntries } from "../storage/zip";
import { slugifyBrandId } from "./bridge";
import { analyzeBrandPhotos } from "./photoContext";
import type { BrandStore } from "./store";
import { inferFontMetaFromFilename, isAllowedFontStylesheetUrl } from "./tokensCss";
import { harvestUrlSource } from "./urlHarvester";

export interface BrandSourcesDeps {
  store: BrandStore;
  rag: BrandRagService;
  gemini?: GeminiClient;
  assetStore?: GcsAssetStore;
  extractorUrl?: string;
  fetchImpl?: typeof fetch;
  minHarvestBytes?: number;
  onIndexProfile: (profile: BrandSystemProfile, overrideKey?: string) => Promise<void>;
  jsonHeaders: (extra?: Record<string, string>) => Record<string, string>;
  securityHeaders: Record<string, string>;
}

interface RawFileInput {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

const RASTER_EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

const FONT_EXT_MIME: Record<string, { mime: string; format: "woff2" | "woff" | "ttf" | "otf" }> = {
  woff2: { mime: "font/woff2", format: "woff2" },
  woff: { mime: "font/woff", format: "woff" },
  ttf: { mime: "font/ttf", format: "ttf" },
  otf: { mime: "font/otf", format: "otf" },
};

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 100;

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function extOf(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

function inferMime(name: string, declared: string): string {
  const clean = (declared || "").split(";")[0].trim().toLowerCase();
  if (clean && clean !== "application/octet-stream") return clean;
  const ext = extOf(name);
  if (RASTER_EXT_MIME[ext]) return RASTER_EXT_MIME[ext];
  if (ext === "svg") return "image/svg+xml";
  if (ext === "pdf") return "application/pdf";
  if (ext === "zip") return "application/zip";
  if (ext === "md" || ext === "markdown") return "text/markdown";
  if (ext === "txt") return "text/plain";
  if (FONT_EXT_MIME[ext]) return FONT_EXT_MIME[ext].mime;
  return clean || "application/octet-stream";
}

function extForMime(mime: string, fallbackName: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/svg+xml") return "svg";
  if (mime === "application/pdf") return "pdf";
  if (mime === "text/markdown") return "md";
  if (mime === "text/plain") return "txt";
  if (mime === "font/woff2") return "woff2";
  if (mime === "font/woff") return "woff";
  if (mime === "font/ttf") return "ttf";
  if (mime === "font/otf") return "otf";
  return extOf(fallbackName) || "bin";
}

function fontFormatOf(mime: string, name: string): "woff2" | "woff" | "ttf" | "otf" | null {
  const ext = extOf(name);
  if (FONT_EXT_MIME[ext]) return FONT_EXT_MIME[ext].format;
  if (mime === "font/woff2") return "woff2";
  if (mime === "font/woff") return "woff";
  if (mime === "font/ttf" || mime === "application/x-font-ttf") return "ttf";
  if (mime === "font/otf" || mime === "application/x-font-opentype") return "otf";
  return null;
}

function isRasterMime(mime: string): boolean {
  return /^image\/(png|jpe?g|webp|heic|heif)$/i.test(mime);
}

function isTextNoteMime(mime: string, name: string): boolean {
  if (mime === "text/markdown" || mime === "text/plain") return true;
  const ext = extOf(name);
  return ext === "md" || ext === "markdown" || ext === "txt";
}

function extractGuidelineHints(rawText: string): string[] {
  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .flatMap((block) => {
      const trimmed = block.trim();
      if (!trimmed) return [];
      if (trimmed.length <= 360) return [trimmed.replace(/^#+\s*/, "").replace(/\s+/g, " ")];
      return trimmed
        .split("\n")
        .map((line) => line.replace(/^[-*#>\s]+/, "").trim())
        .filter((line) => line.length >= 6);
    })
    .map((s) => s.slice(0, 360).trim())
    .filter(Boolean);
  return Array.from(new Set(cleaned)).slice(0, 8);
}

function cleanHostLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, "");
    const path = parsed.pathname.replace(/\/+$/, "");
    return path && path !== "/" && path.length <= 28 ? `${host}${path}` : host;
  } catch {
    return rawUrl.slice(0, 48);
  }
}

function cleanBaseName(name: string): string {
  return name.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Brand asset";
}

export function resolvePublicOrigin(req: Request, url: URL): string {
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (fwdProto && fwdHost) return `${fwdProto}://${fwdHost}`;
  if (fwdProto) return `${fwdProto}://${url.host}`;
  return url.origin;
}

function buildMediaUrl(origin: string, brandId: string, assetId: string): string {
  return `${origin.replace(/\/+$/, "")}/api/brands/${encodeURIComponent(brandId)}/media/${encodeURIComponent(assetId)}`;
}

async function ingestSingleBinary(
  file: RawFileInput,
  ctx: {
    brandId: string;
    origin: string;
    profile: BrandSystemProfile;
    store: BrandStore;
    assetStore: GcsAssetStore;
    created: BrandSourceRecord[];
    newImages: BrandImageAsset[];
    newGuidelines: string[];
  }
): Promise<boolean> {
  if (file.bytes.byteLength === 0 || file.bytes.byteLength > MAX_UPLOAD_BYTES) return false;
  const mime = inferMime(file.name, file.mimeType);

  // Unpack ZIP archives recursively (one level) into individual images, PDFs, SVGs, or markdown/text notes.
  if (mime === "application/zip" || mime === "application/x-zip-compressed" || extOf(file.name) === "zip") {
    const entries = extractZipEntries(file.bytes, { maxEntries: MAX_FILES_PER_REQUEST });
    let count = 0;
    for (const entry of entries) {
      const innerMime = inferMime(entry.name, "");
      if (
        isRasterMime(innerMime) ||
        innerMime === "application/pdf" ||
        innerMime === "image/svg+xml" ||
        isTextNoteMime(innerMime, entry.name) ||
        Boolean(fontFormatOf(innerMime, entry.name))
      ) {
        await ingestSingleBinary({ name: entry.name, mimeType: innerMime, bytes: entry.data }, ctx);
        count++;
      }
    }
    const zipRec = await ctx.store.addSource({
      brandId: ctx.brandId,
      name: file.name,
      kind: "zip",
      mimeType: "application/zip",
      sizeBytes: file.bytes.byteLength,
      sha256: sha256Hex(file.bytes),
      status: "ready",
      extractedImageCount: count,
    });
    ctx.created.push(zipRec);
    return true;
  }

  const hash = sha256Hex(file.bytes);
  const existing = ctx.store.findSourceByHash(ctx.brandId, hash);
  if (existing) {
    ctx.created.push({ ...existing, status: "deduped" });
    return false;
  }

  const ext = extForMime(mime, file.name);
  const assetId = `src-${hash.slice(0, 12)}`;
  const objectPath = `brands/${ctx.brandId}/raw/${hash}.${ext}`;
  const stored = await ctx.assetStore.putObject(objectPath, file.bytes, mime);
  const mediaUrl = buildMediaUrl(ctx.origin, ctx.brandId, assetId);

  if (isRasterMime(mime)) {
    const rec = await ctx.store.addSource({
      id: assetId,
      brandId: ctx.brandId,
      name: file.name,
      kind: "image",
      mimeType: mime,
      sizeBytes: file.bytes.byteLength,
      sha256: hash,
      gcsUri: stored.gcsUri,
      mediaUrl,
      status: "ready",
    });
    ctx.created.push(rec);
    ctx.newImages.push({
      id: assetId,
      url: mediaUrl,
      gcsUri: stored.gcsUri,
      sha256: hash,
      sourceId: rec.id,
      kind: "editorial",
      alt: cleanBaseName(file.name),
    });
    return true;
  }

  if (isTextNoteMime(mime, file.name)) {
    const text = new TextDecoder("utf-8").decode(file.bytes).trim();
    if (text) ctx.newGuidelines.push(...extractGuidelineHints(text));
    const rec = await ctx.store.addSource({
      id: assetId,
      brandId: ctx.brandId,
      name: file.name,
      kind: "note",
      mimeType: mime,
      sizeBytes: file.bytes.byteLength,
      sha256: hash,
      gcsUri: stored.gcsUri,
      mediaUrl,
      note: text.slice(0, 2000),
      status: "ready",
    });
    ctx.created.push(rec);
    return true;
  }

  const fontFormat = fontFormatOf(mime, file.name);
  if (fontFormat) {
    const meta = inferFontMetaFromFilename(file.name);
    const fontMime = FONT_EXT_MIME[fontFormat].mime;
    const rec = await ctx.store.addSource({
      id: assetId,
      brandId: ctx.brandId,
      name: file.name,
      kind: "font",
      mimeType: fontMime,
      sizeBytes: file.bytes.byteLength,
      sha256: hash,
      gcsUri: stored.gcsUri,
      mediaUrl,
      status: "ready",
    });
    ctx.created.push(rec);
    const existingFonts = ctx.profile.fontAssets ?? [];
    if (!existingFonts.some((f) => f.id === assetId)) {
      ctx.profile.fontAssets = [
        ...existingFonts,
        {
          id: assetId,
          family: meta.family,
          weight: meta.weight,
          style: meta.style,
          format: fontFormat,
          mediaUrl,
          gcsUri: stored.gcsUri,
        },
      ];
    }
    return true;
  }

  if (mime === "image/svg+xml") {
    const svgText = new TextDecoder("utf-8").decode(file.bytes);
    if (svgText.includes("<svg")) {
      ctx.profile.logos = ctx.profile.logos ?? {};
      if (!ctx.profile.logos.mark) {
        ctx.profile.logos.mark = { surface: "unknown", svgMarkup: svgText, imageUrl: mediaUrl };
      }
    }
    const rec = await ctx.store.addSource({
      id: assetId,
      brandId: ctx.brandId,
      name: file.name,
      kind: "svg",
      mimeType: mime,
      sizeBytes: file.bytes.byteLength,
      sha256: hash,
      gcsUri: stored.gcsUri,
      mediaUrl,
      status: "ready",
    });
    ctx.created.push(rec);
    return true;
  }

  if (mime === "application/pdf") {
    let extractedCount = 0;
    try {
      const pdf = await extractBrandFromPdf(file.bytes, { brandName: ctx.profile.master.brandName });
      for (const img of pdf.images) {
        const m = img.dataUri.match(/^data:([^;]+);base64,(.+)$/i);
        if (!m) continue;
        const pngBytes = new Uint8Array(Buffer.from(m[2], "base64"));
        await ingestSingleBinary(
          { name: `${cleanBaseName(file.name)}-p${img.page}-${img.id}.png`, mimeType: m[1], bytes: pngBytes },
          ctx
        );
        extractedCount++;
      }
    } catch {
      // PDF still stored raw in GCS even if embedded image extraction fails.
    }
    const rec = await ctx.store.addSource({
      id: assetId,
      brandId: ctx.brandId,
      name: file.name,
      kind: "pdf",
      mimeType: mime,
      sizeBytes: file.bytes.byteLength,
      sha256: hash,
      gcsUri: stored.gcsUri,
      mediaUrl,
      status: "ready",
      extractedImageCount: extractedCount,
    });
    ctx.created.push(rec);
    return true;
  }
  return false;
}

export async function handleBrandSourcesRoute(
  req: Request,
  url: URL,
  rawBrandId: string,
  sub: string,
  subId: string | undefined,
  deps: BrandSourcesDeps
): Promise<Response | null> {
  const brandId = slugifyBrandId(rawBrandId);
  const assetStore = deps.assetStore ?? getGcsAssetStore();

  // Serve stored binary media at GET /api/brands/:id/media/:assetId
  if (sub === "media" && subId && req.method === "GET") {
    const assetId = decodeURIComponent(subId);
    const sources = await deps.store.listSourcesAsync(brandId);
    const match = sources.find((s) => s.id === assetId && s.gcsUri);
    let gcsUri = match?.gcsUri;
    if (!gcsUri) {
      const profile = await deps.store.getBrand(brandId);
      gcsUri =
        profile?.images?.find((img) => img.id === assetId)?.gcsUri ??
        profile?.fontAssets?.find((f) => f.id === assetId)?.gcsUri;
    }
    if (!gcsUri) {
      return new Response("Media asset not found", { status: 404, headers: deps.securityHeaders });
    }
    const obj = await assetStore.getObject(gcsUri);
    if (!obj) {
      return new Response("Media binary unavailable", { status: 404, headers: deps.securityHeaders });
    }
    return new Response(Buffer.from(obj.data), {
      headers: {
        ...deps.securityHeaders,
        "Content-Type": obj.contentType || match?.mimeType || "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Access-Control-Allow-Origin": "*",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
    });
  }

  if (sub === "sources" && !subId && req.method === "GET") {
    const sources = await deps.store.listSourcesAsync(brandId);
    return Response.json({ brandId, sources, storage: assetStore.getStatus() }, { headers: deps.jsonHeaders() });
  }

  if (sub === "sources" && !subId && req.method === "POST") {
    const profile = await deps.store.getBrand(brandId);
    if (!profile) {
      return Response.json(
        { error: { code: "not_found", message: `Brand "${brandId}" not found.` } },
        { status: 404, headers: deps.jsonHeaders() }
      );
    }

    const files: RawFileInput[] = [];
    const urls: string[] = [];
    let noteText = "";

    const ct = (req.headers.get("Content-Type") || "").toLowerCase();
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      for (const [key, value] of form.entries()) {
        if (typeof value === "string") {
          if (key === "urls" || key === "url") {
            urls.push(...value.split(/[\n,]+/).map((u) => u.trim()).filter(Boolean));
          } else if (key === "notes" || key === "note") {
            noteText = value.trim();
          }
        } else if (value instanceof File && files.length < MAX_FILES_PER_REQUEST) {
          const bytes = new Uint8Array(await value.arrayBuffer());
          files.push({ name: value.name || "upload.bin", mimeType: value.type || "", bytes });
        }
      }
    } else {
      try {
        const body = (await req.json()) as {
          urls?: string[];
          notes?: string;
          images?: { name?: string; dataUri?: string }[];
        };
        if (Array.isArray(body.urls)) {
          urls.push(...body.urls.map((u) => String(u).trim()).filter(Boolean));
        }
        if (typeof body.notes === "string") noteText = body.notes.trim();
        for (const img of Array.isArray(body.images) ? body.images.slice(0, MAX_FILES_PER_REQUEST) : []) {
          const m = typeof img.dataUri === "string" ? img.dataUri.match(/^data:([^;]+);base64,(.+)$/i) : null;
          if (!m) continue;
          files.push({
            name: img.name || "image.jpg",
            mimeType: m[1],
            bytes: new Uint8Array(Buffer.from(m[2], "base64")),
          });
        }
      } catch {
        return Response.json(
          { error: { code: "invalid_request", message: "Expected multipart/form-data or JSON body." } },
          { status: 400, headers: deps.jsonHeaders() }
        );
      }
    }

    await deps.store.hydrateSources();
    const publicOrigin = resolvePublicOrigin(req, url);
    const working = structuredClone(profile);
    const created: BrandSourceRecord[] = [];
    const newImages: BrandImageAsset[] = [];
    const newGuidelines: string[] = [];
    const ingestCtx = {
      brandId,
      origin: publicOrigin,
      profile: working,
      store: deps.store,
      assetStore,
      created,
      newImages,
      newGuidelines,
    };

    for (const file of files) {
      await ingestSingleBinary(file, ingestCtx);
    }

    for (const rawUrl of urls.slice(0, 30)) {
      const harvested = await harvestUrlSource(rawUrl, {
        fetchImpl: deps.fetchImpl,
        extractorUrl: deps.extractorUrl,
        ...(deps.minHarvestBytes !== undefined ? { minBytes: deps.minHarvestBytes } : {}),
      });
      if (harvested.fontStylesheetUrls?.length) {
        const mergedSheets = Array.from(
          new Set([
            ...(working.fontStylesheetUrls ?? []),
            ...harvested.fontStylesheetUrls.filter(isAllowedFontStylesheetUrl),
          ])
        ).slice(0, 6);
        if (mergedSheets.length) working.fontStylesheetUrls = mergedSheets;
      }
      if (harvested.kind === "direct-binary" && harvested.files.length === 1) {
        await ingestSingleBinary(harvested.files[0], ingestCtx);
        continue;
      }
      let harvestedCount = 0;
      for (const hf of harvested.files) {
        const beforeImg = newImages.length;
        const added = await ingestSingleBinary(hf, ingestCtx);
        if (added || newImages.length > beforeImg) harvestedCount += 1;
      }
      const failed = harvested.files.length === 0 && Boolean(harvested.error);
      const urlRec = await deps.store.addSource({
        brandId,
        name: cleanHostLabel(rawUrl),
        kind: "url",
        mimeType: "text/uri-list",
        sizeBytes: rawUrl.length,
        sourceUrl: rawUrl,
        extractedImageCount: harvested.files.length,
        status: failed ? "failed" : "ready",
        ...(failed ? { error: harvested.error } : {}),
      });
      // Keep parent URL summary first so the UI immediately highlights harvest counts or errors.
      created.unshift(urlRec);
      void harvestedCount;
    }

    if (noteText) {
      newGuidelines.push(...extractGuidelineHints(noteText));
      const noteRec = await deps.store.addSource({
        brandId,
        name: "Brand context note",
        kind: "note",
        mimeType: "text/plain",
        sizeBytes: noteText.length,
        note: noteText.slice(0, 2000),
        status: "ready",
      });
      created.push(noteRec);
    }

    if (newImages.length > 0) {
      const existingIds = new Set((working.images ?? []).map((i) => i.id));
      working.images = [...(working.images ?? []), ...newImages.filter((i) => !existingIds.has(i.id))];
    }

    let guidelinesChanged = false;
    if (newGuidelines.length > 0) {
      const existing = working.visualGuidelines ?? [];
      const merged = Array.from(new Set([...existing, ...newGuidelines])).slice(0, 16);
      guidelinesChanged = merged.length !== existing.length;
      working.visualGuidelines = merged;
    }

    const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
    const withPhotos = await analyzeBrandPhotos(working, deps.gemini, overrideKey, {
      assetStore,
      fetchImpl: deps.fetchImpl,
      guidelineHints: working.visualGuidelines,
      forceReduce: guidelinesChanged,
    });
    const saved = await deps.store.saveBrand(brandId, withPhotos);
    await deps.onIndexProfile(saved.profile, overrideKey);

    return Response.json(
      {
        brandId,
        ingested: created.filter((c) => c.status !== "deduped" && c.status !== "failed").length,
        deduped: created.filter((c) => c.status === "deduped").length,
        failed: created.filter((c) => c.status === "failed").length,
        addedImages: newImages.length,
        sources: created,
        profile: saved.profile,
        storage: assetStore.getStatus(),
      },
      { status: 201, headers: deps.jsonHeaders() }
    );
  }

  return null;
}
