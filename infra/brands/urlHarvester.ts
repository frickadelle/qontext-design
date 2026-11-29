/**
 * Zero-dependency, SSRF-safe website & public Google Drive image harvester.
 *
 * Fetches webpage HTML, extracts high-res raster images (`<img>`, `srcset`,
 * `<picture>`, `og:image`, CSS backgrounds, and CDN URLs), skips icons/logos/tiny
 * thumbnails (< 12 KB), deduplicates responsive size variants by canonical stem,
 * optionally falls back to the configured extractor service on JS-heavy sites,
 * and supports public Google Drive share links.
 */
import { isSafePublicImageUrl } from "./photoContext";
import { extractPublicFontStylesheets } from "./tokensCss";

export interface HarvestedFile {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  sourceUrl: string;
}

export interface HarvestUrlOptions {
  fetchImpl?: typeof fetch;
  extractorUrl?: string;
  maxImages?: number;
  minBytes?: number;
  timeoutMs?: number;
}

export interface HarvestUrlResult {
  kind: "direct-binary" | "webpage" | "drive";
  files: HarvestedFile[];
  fontStylesheetUrls?: string[];
  statusCode?: number;
  usedExtractorFallback?: boolean;
  error?: string;
}

const DEFAULT_MAX_IMAGES = 12;
const DEFAULT_MIN_BYTES = 12 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_DIRECT_BYTES = 25 * 1024 * 1024;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const DOWNLOAD_CONCURRENCY = 6;

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,image/avif,image/webp,image/jpeg,image/png,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
};

const RASTER_MIME_RE = /^image\/(png|jpe?g|webp|heic|heif)$/i;
const DIRECT_BINARY_MIME_RE = /^(image\/(png|jpe?g|webp|heic|heif|svg\+xml)|application\/(pdf|zip|x-zip-compressed))$/i;

const SKIP_URL_PATTERN =
  /(?:favicon|apple-touch-icon|mstile|sprite|spacer|pixel|1x1|blank|spinner|loader|cookie|badge|shield|trustpilot|app-?store|google-?play|payment|visa|mastercard|amex|paypal|klarna|sepa|social[-_]?icon|facebook|instagram[-_]?icon|linkedin[-_]?icon|twitter[-_]?icon|youtube[-_]?icon|tiktok[-_]?icon|flag[-_/]|avatar[-_/]|gravatar|\/icons?\/|\/logos?\/|[-_.]logo[-_.]|[-_.]icon[-_.]|placeholder)/i;

const NON_RASTER_EXT_RE = /\.(svg|ico|gif|mp4|webm|mov|woff2?|ttf|eot|css|js|json|xml|pdf)(?:[?#].*)?$/i;

const KNOWN_IMAGE_CDN_RE =
  /(?:images\.ctfassets\.net|res\.cloudinary\.com|images\.unsplash\.com|cdn\.sanity\.io|a\.storyblok\.com|images\.prismic\.io|cdn\.shopify\.com|imgix\.net|scene7\.com|cloudfront\.net|akamaihd\.net|roche\.com\/dam|images\.stripeassets\.com|cdn\.finn\.auto)/i;

/** Rewrites public Google Drive share URLs to their direct download endpoint. */
export function rewriteGoogleDriveUrl(rawUrl: string): { downloadUrl: string; fileId: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== "drive.google.com" && host !== "docs.google.com") return null;
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,128})/);
    const id = fileMatch?.[1] || parsed.searchParams.get("id") || "";
    if (!/^[a-zA-Z0-9_-]{10,128}$/.test(id)) return null;
    return {
      fileId: id,
      downloadUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,
    };
  } catch {
    return null;
  }
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#47;/g, "/")
    .replace(/\\u002F/gi, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/\\\//g, "/");
}

function resolveCandidateUrl(raw: string, baseUrl: string): string | null {
  const cleaned = decodeHtmlEntities(raw.trim().replace(/^["']|["']$/g, ""));
  if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("blob:") || cleaned.startsWith("javascript:")) {
    return null;
  }
  try {
    const resolved = new URL(cleaned, baseUrl).toString();
    if (!isSafePublicImageUrl(resolved)) return null;
    if (NON_RASTER_EXT_RE.test(resolved)) return null;
    if (SKIP_URL_PATTERN.test(resolved)) return null;
    return resolved;
  } catch {
    return null;
  }
}

function extractWidthHint(rawUrl: string, descriptorScore = 0): number {
  let score = descriptorScore;
  try {
    const parsed = new URL(rawUrl);
    const w = Number(parsed.searchParams.get("w") || parsed.searchParams.get("width") || parsed.searchParams.get("imwidth") || 0);
    if (Number.isFinite(w) && w > score) score = w;
  } catch {
    // Ignore malformed URL.
  }
  const dimMatch = rawUrl.match(/[-_](\d{3,4})(?:x\d{2,4})?w?(?:\.[a-z]{3,4})?(?:[?#]|$)/i);
  if (dimMatch) {
    const dim = Number(dimMatch[1]);
    if (Number.isFinite(dim) && dim > score) score = dim;
  }
  if (/@3x\b/i.test(rawUrl)) score = Math.max(score, 2400);
  if (/@2x\b/i.test(rawUrl)) score = Math.max(score, 1600);
  return score;
}

/** Computes a canonical deduplication key stripping responsive size/format suffixes. */
export function canonicalImageStem(rawUrl: string): string {
  try {
    let parsed = new URL(rawUrl);
    // Unwrap Next.js / proxy image wrappers so `_next/image?url=...&w=640` and `w=1920` collapse.
    const inner = parsed.searchParams.get("url") || parsed.searchParams.get("src");
    if (inner && (parsed.pathname.includes("/_next/image") || parsed.pathname.includes("/image"))) {
      try {
        parsed = new URL(inner, parsed.origin);
      } catch {
        // Keep outer URL if inner is relative/invalid.
      }
    }
    const cleanPath = decodeURIComponent(parsed.pathname)
      .toLowerCase()
      .replace(/\/w_\d+[^/]*/g, "")
      .replace(/\/(?:fit-in|\d+x\d+)\//g, "/")
      .replace(/\.(?:jpe?g|png|webp|avif|heic|heif)$/i, "")
      .replace(/(?:[-_.]?(?:\d{2,4}x\d{2,4}|\d{3,4}w|@\dx|scaled|thumb|thumbnail|small|medium|large|mobile|desktop))+$/i, "");
    const stem = cleanPath.split("/").filter(Boolean).slice(-2).join("/");
    return stem || parsed.pathname.toLowerCase();
  } catch {
    return rawUrl.toLowerCase();
  }
}

function parseSrcsetEntries(srcset: string): { url: string; weight: number }[] {
  const entries: { url: string; weight: number }[] = [];
  for (const part of srcset.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const url = tokens[0];
    const desc = tokens[1] || "";
    let weight = 0;
    if (/^\d+w$/i.test(desc)) weight = parseInt(desc, 10);
    else if (/^\d+(?:\.\d+)?x$/i.test(desc)) weight = Math.round(parseFloat(desc) * 900);
    if (url) entries.push({ url, weight });
  }
  return entries.sort((a, b) => b.weight - a.weight);
}

/** Extracts prioritized, deduplicated, SSRF-safe raster image candidate URLs from webpage HTML. */
export function extractHtmlImageCandidates(html: string, baseUrl: string): string[] {
  const bestByStem = new Map<string, { url: string; priority: number; order: number }>();
  let seq = 0;

  const add = (raw: string, basePriority: number, descriptorWeight = 0) => {
    const resolved = resolveCandidateUrl(raw, baseUrl);
    if (!resolved) return;
    const widthHint = extractWidthHint(resolved, descriptorWeight);
    // Skip obviously tiny width hints (< 220px) when explicitly encoded in URL/srcset.
    if (widthHint > 0 && widthHint < 220) return;
    const priority = basePriority + Math.min(2400, widthHint);
    const stem = canonicalImageStem(resolved);
    const prev = bestByStem.get(stem);
    if (!prev || priority > prev.priority) {
      bestByStem.set(stem, { url: resolved, priority, order: prev?.order ?? seq++ });
    }
  };

  // 1. Open Graph & Twitter card hero images (usually high-res editorial assets)
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["']/i.test(tag)) continue;
    const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
    if (content) add(content, 2000, 1200);
  }

  // 2. <picture><source> and <img> srcset / data-srcset (highest resolution entry first)
  for (const m of html.matchAll(/\b(?:data-)?srcset\s*=\s*["']([^"']+)["']/gi)) {
    const parsed = parseSrcsetEntries(m[1]);
    if (parsed[0]) add(parsed[0].url, 1400, parsed[0].weight);
  }

  // 3. <img> src / lazy attributes
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const widthAttr = Number(tag.match(/\bwidth\s*=\s*["']?(\d{1,4})/i)?.[1] || 0);
    const heightAttr = Number(tag.match(/\bheight\s*=\s*["']?(\d{1,4})/i)?.[1] || 0);
    if ((widthAttr > 0 && widthAttr < 140) || (heightAttr > 0 && heightAttr < 100)) continue;
    for (const attr of ["data-original", "data-lazy-src", "data-src", "src"]) {
      const val = tag.match(new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
      if (val) add(val, 1100, widthAttr);
    }
  }

  // 4. Inline CSS background-image: url(...)
  for (const m of html.matchAll(/background(?:-image)?\s*:[^;{}]*url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
    add(m[1], 900);
  }

  // 5. Embedded JSON/script raster URLs & known image CDNs (helps SSR/Next.js/Nuxt/headless CMS sites)
  for (const m of html.matchAll(/https?(?::\\\/\\\/|:\/\/)(?:\\\/|[^"'<>\s\\)])+?\.(?:jpe?g|png|webp)(?:\?(?:\\\/|[^"'<>\s\\)])*)?/gi)) {
    add(m[0], 700);
  }
  for (const m of html.matchAll(/https?(?::\\\/\\\/|:\/\/)(?:\\\/|[^"'<>\s\\)])+/gi)) {
    const candidate = decodeHtmlEntities(m[0]);
    if (KNOWN_IMAGE_CDN_RE.test(candidate)) {
      try {
        if (new URL(candidate).pathname.length > 2) add(candidate, 800);
      } catch {
        // Ignore malformed URL.
      }
    }
  }

  return [...bestByStem.values()]
    .sort((a, b) => b.priority - a.priority || a.order - b.order)
    .map((x) => x.url);
}

function fileNameFromUrl(rawUrl: string, mimeType: string, idx: number): string {
  try {
    const parsed = new URL(rawUrl);
    const base = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() || "").replace(/[^a-zA-Z0-9._-]+/g, "-");
    if (base && /\.(jpe?g|png|webp|heic|heif|pdf|svg|zip)$/i.test(base)) return base.slice(0, 80);
    const ext =
      mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : mimeType === "application/pdf" ? "pdf" : mimeType === "image/svg+xml" ? "svg" : mimeType.includes("zip") ? "zip" : "jpg";
    return `${(base || `harvested-${idx + 1}`).slice(0, 64)}.${ext}`;
  } catch {
    return `harvested-${idx + 1}.jpg`;
  }
}

async function fetchExtractorFallbackImages(
  targetUrl: string,
  extractorUrl: string,
  fetchImpl: typeof fetch,
  minBytes: number,
  maxNeeded: number
): Promise<HarvestedFile[]> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (extractorUrl.startsWith("https://")) {
      try {
        const idRes = await fetchImpl(
          `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(extractorUrl)}`,
          { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(1500) }
        );
        if (idRes.ok) {
          const token = (await idRes.text()).trim();
          if (token) headers.Authorization = `Bearer ${token}`;
        }
      } catch {
        // Outside GCP metadata server; continue without ID token.
      }
    }
    const res = await fetchImpl(`${extractorUrl.replace(/\/+$/, "")}/extract`, {
      method: "POST",
      headers,
      body: JSON.stringify({ url: targetUrl, maxPages: 1, includeImageDataUris: true }),
      signal: AbortSignal.timeout(35_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { images?: { url?: string; dataUri?: string; alt?: string }[] };
    const out: HarvestedFile[] = [];
    for (const img of (data.images ?? []).slice(0, maxNeeded)) {
      const m = typeof img.dataUri === "string" ? img.dataUri.match(/^data:(image\/(?:png|jpe?g|webp|heic|heif));base64,(.+)$/i) : null;
      if (m) {
        const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
        if (bytes.byteLength >= minBytes && bytes.byteLength <= MAX_IMAGE_BYTES) {
          out.push({
            name: fileNameFromUrl(img.url || `extractor-${out.length + 1}`, m[1].toLowerCase(), out.length),
            mimeType: m[1].toLowerCase(),
            bytes,
            sourceUrl: img.url || targetUrl,
          });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function harvestUrlSource(rawUrl: string, opts: HarvestUrlOptions = {}): Promise<HarvestUrlResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const maxImages = Math.max(1, Math.min(24, opts.maxImages ?? DEFAULT_MAX_IMAGES));
  const minBytes = Math.max(0, opts.minBytes ?? DEFAULT_MIN_BYTES);
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const extractorUrl = (opts.extractorUrl ?? process.env.EXTRACTOR_URL ?? "").trim();

  const normalizedUrl =
    /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:[/:?#].*)?$/i.test(rawUrl.trim())
        ? `https://${rawUrl.trim()}`
        : rawUrl.trim();

  if (!isSafePublicImageUrl(normalizedUrl)) {
    return { kind: "webpage", files: [], error: "Blocked private or unsupported URL" };
  }
  rawUrl = normalizedUrl;

  // 1. Public Google Drive file share URL rewrite
  const drive = rewriteGoogleDriveUrl(rawUrl);
  if (drive) {
    try {
      const res = await fetchImpl(drive.downloadUrl, {
        headers: BROWSER_HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return { kind: "drive", files: [], statusCode: res.status, error: `Drive HTTP ${res.status}` };
      if (res.url && !isSafePublicImageUrl(res.url)) {
        return { kind: "drive", files: [], error: "Blocked unsafe redirect target" };
      }
      const mime = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (!DIRECT_BINARY_MIME_RE.test(mime)) {
        return { kind: "drive", files: [], error: "Drive link is not a public image/PDF/ZIP (HTML or sign-in returned)" };
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_DIRECT_BYTES) {
        return { kind: "drive", files: [], error: "Drive file empty or exceeds 25 MB limit" };
      }
      const cdName = res.headers.get("Content-Disposition")?.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i)?.[1];
      const name = cdName ? decodeURIComponent(cdName.replace(/"/g, "")) : fileNameFromUrl(`https://drive.google.com/${drive.fileId}`, mime, 0);
      return { kind: "drive", files: [{ name, mimeType: mime, bytes, sourceUrl: rawUrl }] };
    } catch (err) {
      return { kind: "drive", files: [], error: err instanceof Error ? err.message.slice(0, 120) : "Drive fetch failed" };
    }
  }

  // 2. Fetch URL (either direct binary or HTML webpage)
  let res: Response;
  try {
    res = await fetchImpl(rawUrl, {
      headers: BROWSER_HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (extractorUrl) {
      const fallback = await fetchExtractorFallbackImages(rawUrl, extractorUrl, fetchImpl, minBytes, maxImages);
      if (fallback.length > 0) return { kind: "webpage", files: fallback, usedExtractorFallback: true };
    }
    return { kind: "webpage", files: [], error: err instanceof Error ? err.message.slice(0, 120) : "Fetch failed" };
  }

  if (res.url && !isSafePublicImageUrl(res.url)) {
    return { kind: "webpage", files: [], error: "Blocked unsafe redirect target" };
  }

  const contentType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();

  if (!res.ok) {
    if (extractorUrl && !DIRECT_BINARY_MIME_RE.test(contentType)) {
      const fallback = await fetchExtractorFallbackImages(rawUrl, extractorUrl, fetchImpl, minBytes, maxImages);
      if (fallback.length > 0) return { kind: "webpage", files: fallback, usedExtractorFallback: true };
    }
    return { kind: "webpage", files: [], statusCode: res.status, error: `blocked (${res.status})` };
  }

  // 2a. Direct raster image, PDF, SVG, or ZIP URL
  if (DIRECT_BINARY_MIME_RE.test(contentType)) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_DIRECT_BYTES) {
      return { kind: "direct-binary", files: [], error: "Asset empty or exceeds 25 MB" };
    }
    return {
      kind: "direct-binary",
      files: [{ name: fileNameFromUrl(res.url || rawUrl, contentType, 0), mimeType: contentType, bytes, sourceUrl: rawUrl }],
    };
  }

  // 2b. Webpage HTML -> extract public font stylesheets + high-res raster images
  const rawHtml = (await res.text()).slice(0, MAX_HTML_BYTES);
  const fontStylesheetUrls = extractPublicFontStylesheets(rawHtml, res.url || rawUrl);
  const candidates = extractHtmlImageCandidates(rawHtml, res.url || rawUrl).slice(0, maxImages * 2 + 8);
  const files: HarvestedFile[] = [];

  for (let start = 0; start < candidates.length && files.length < maxImages; start += DOWNLOAD_CONCURRENCY) {
    const batch = candidates.slice(start, start + DOWNLOAD_CONCURRENCY);
    const settled = await Promise.all(
      batch.map(async (imgUrl, offset): Promise<HarvestedFile | null> => {
        if (!isSafePublicImageUrl(imgUrl)) return null;
        try {
          const imgRes = await fetchImpl(imgUrl, {
            headers: { ...BROWSER_HEADERS, Accept: "image/webp,image/jpeg,image/png,image/*;q=0.8", Referer: res.url || rawUrl },
            redirect: "follow",
            signal: AbortSignal.timeout(Math.min(10_000, timeoutMs)),
          });
          if (!imgRes.ok) return null;
          if (imgRes.url && !isSafePublicImageUrl(imgRes.url)) return null;
          const mime = (imgRes.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
          if (!RASTER_MIME_RE.test(mime)) return null;
          const bytes = new Uint8Array(await imgRes.arrayBuffer());
          if (bytes.byteLength < minBytes || bytes.byteLength > MAX_IMAGE_BYTES) return null;
          return { name: fileNameFromUrl(imgUrl, mime, start + offset), mimeType: mime, bytes, sourceUrl: imgUrl };
        } catch {
          return null;
        }
      })
    );
    for (const item of settled) {
      if (item && files.length < maxImages) files.push(item);
    }
  }

  // 3. Optional JS-heavy site fallback via configured extractor service when HTML yielded < 6 photos
  let usedExtractorFallback = false;
  if (files.length < 6 && extractorUrl) {
    const extra = await fetchExtractorFallbackImages(rawUrl, extractorUrl, fetchImpl, minBytes, maxImages - files.length);
    if (extra.length > 0) {
      usedExtractorFallback = true;
      files.push(...extra.slice(0, maxImages - files.length));
    }
  }

  return {
    kind: "webpage",
    files,
    ...(fontStylesheetUrls.length ? { fontStylesheetUrls } : {}),
    usedExtractorFallback,
    ...(files.length === 0 ? { error: "No high-res images found" } : {}),
  };
}
