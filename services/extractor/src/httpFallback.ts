import type { BotProtectionInfo } from "@qontext/schema";
import type { RawColorSample, RawLogoSample, RawPageExtraction, RawTypographySample } from "./domExtract";
import {
  extractJsonLdLogoCandidates,
  extractSiteStems,
  extractUrlPathForMatching,
  isLikelyThirdPartyBrandAlt,
  isNonBrandLogoAsset,
  isSvgAssetUrl,
  matchesSiteStems,
} from "./logoFilter";
import { assertPublicHost, normalizeAndValidateUrl } from "./urlSafety";

export const HTTP_FALLBACK_TIMEOUT_MS = 60_000;
const MAX_HTML_BYTES = 2_000_000;

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

export const BROWSER_ACCEPT_LANGUAGE = "de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7";

const ICON_OR_GENERIC_FONT_RE =
  /^(sans-serif|serif|monospace|cursive|fantasy|system-ui|ui-sans-serif|inherit|initial|unset|arial|helvetica|times|verdana|tahoma|georgia)$|(?:^|[\s._-])(?:icons?|icomoon|fontawesome|font\s*awesome|material\s*(?:icons?|symbols)|glyphicons|dashicons|slick|swiper|bootstrap-icons|geistnumbers)(?:$|[\s._-])|^[0-9a-f]{8,}$/i;

const INTERSTITIAL_TITLE_RE =
  /^(?:just a moment|nur einen moment|einen moment bitte|un instant|un moment|un momento|access denied|access blocked|zugriff verweigert|zugriff blockiert|accès refusé|acceso denegado|attention required|vercel security checkpoint|403 forbidden|404 not found|502 bad gateway|503 service|robot or human|are you a robot|checking your browser|sicherheitsüberprüfung|überprüfung ihres browsers|pardon our interruption|hang tight|da ist etwas schief|service unavailable|cloudflare|ddos-guard|bot protection|please wait|bitte warten)/i;

/**
 * Returns true when a title clearly belongs to a WAF/bot-check/error/failover interstitial
 * rather than a real company webpage.
 */
export function isInterstitialTitle(title: string | undefined | null): boolean {
  const cleaned = (title || "").trim();
  if (!cleaned) return false;
  return (
    INTERSTITIAL_TITLE_RE.test(cleaned) ||
    /security checkpoint|access denied|access blocked|zugriff verweigert|zugriff blockiert|just a moment|nur einen moment|sicherheitsüberprüfung|hang tight!?\s*routing|da ist etwas schief/i.test(
      cleaned
    )
  );
}

/**
 * Detects WAF/challenge/failover/empty-shell pages so the crawler never returns
 * `"Just a moment..."` + `Times New Roman` as a brand profile.
 */
export function isBlockedOrInterstitialPage(page: RawPageExtraction): boolean {
  if (isInterstitialTitle(page.title)) return true;
  const nonFaviconLogos = page.logos.filter((l) => l.kind !== "favicon" && l.placement !== "meta");
  const hasOnlyFallbackFonts =
    page.typography.length === 0 ||
    page.typography.every((t) => /^(?:times|times new roman|arial|system-ui|-apple-system|sans-serif|serif)/i.test(t.family.trim()));
  const distinctColors = new Set(page.colors.map((c) => c.cssColor.trim().toLowerCase())).size;
  if (
    nonFaviconLogos.length === 0 &&
    page.buttons.length === 0 &&
    page.images.length === 0 &&
    distinctColors <= 2 &&
    hasOnlyFallbackFonts
  ) {
    return true;
  }
  return false;
}

/**
 * Classifies why all crawled pages were rejected as bot-protection / WAF interstitials
 * so the API and UI can show a clear, helpful recovery flow instead of an empty brand.
 */
export function detectBotProtectionInfo(
  crawledPages: RawPageExtraction[],
  fallbackUrl: string
): BotProtectionInfo | null {
  if (crawledPages.length === 0) return null;
  const blocked = crawledPages.find((p) => isBlockedOrInterstitialPage(p));
  if (!blocked) return null;
  const title = (blocked.title || "").trim();
  const haystack = `${title} ${blocked.description || ""}`.toLowerCase();
  let provider: BotProtectionInfo["provider"] = "bot-protection";
  let providerLabel = "Bot protection";
  if (/just a moment|nur einen moment|einen moment|un instant|un moment|un momento|cloudflare|attention required|checking your browser|sicherheitsüberprüfung/i.test(haystack)) {
    provider = "cloudflare";
    providerLabel = "Cloudflare";
  } else if (/vercel security checkpoint/i.test(haystack)) {
    provider = "vercel";
    providerLabel = "Vercel Security";
  } else if (/access denied|access blocked|zugriff verweigert|zugriff blockiert|accès refusé|acceso denegado|pardon our interruption/i.test(haystack)) {
    provider = "akamai";
    providerLabel = "Akamai / WAF";
  }
  return {
    detected: true,
    provider,
    ...(title ? { title } : {}),
    url: blocked.url || fallbackUrl,
    reason: title
      ? `${providerLabel} served a challenge page ("${title}") to our cloud crawler.`
      : `${providerLabel} blocked automated extraction from our cloud crawler.`,
  };
}

/**
 * Detects a Cloudflare challenge from the first navigation response so the crawler can bail out in
 * seconds instead of crawling subpages, dembrandt and HTTP fallbacks into the same wall.
 * Signals: the documented `cf-mitigated: challenge` header and the `__cf_chl_` challenge redirect token.
 */
export function detectCloudflareChallenge(
  headers: Record<string, string> | undefined,
  finalUrl: string,
  requestedUrl: string
): BotProtectionInfo | null {
  const mitigated = (headers?.["cf-mitigated"] || "").toLowerCase() === "challenge";
  if (!mitigated && !/[?&]__cf_chl_/.test(finalUrl)) return null;
  return {
    detected: true,
    provider: "cloudflare",
    url: requestedUrl,
    reason: "Cloudflare served a challenge page to our cloud crawler.",
  };
}

const REGIONAL_TLD_RE =/\.(de|at|ch|fr|it|es|nl|be|pl|se|dk|no|fi|co\.uk|uk|eu)$/i;

/**
 * When a regional storefront (e.g. `www.mercedes-benz.de`) returns a datacenter WAF block,
 * derive the sibling international `.com` brand site (`https://www.mercedes-benz.com/`).
 */
export function buildRegionalComFallbackUrl(rootUrl: URL): URL | null {
  const host = rootUrl.hostname.toLowerCase();
  if (!REGIONAL_TLD_RE.test(host)) return null;
  const comHost = host.replace(REGIONAL_TLD_RE, ".com");
  if (comHost === host) return null;
  const candidateHost = comHost.startsWith("www.") ? comHost : `www.${comHost}`;
  try {
    return new URL(`https://${candidateHost}/`);
  } catch {
    return null;
  }
}

const GENERIC_UI_ICON_RE =
  /(?:^|[^a-z0-9])(arrow|chevron|caret|search|magnifier|cart|basket|bag|user|account|profile|menu|hamburger|burger|close|cross|heart|wishlist|star|check|tick|info|warning|error|phone|mail|email|pin|location|globe|lang|flag|spinner|loader)(?:[^a-z0-9]|$)/i;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function parseTagAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const m of tag.matchAll(re)) {
    const key = m[1]?.toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? "";
    if (key) attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

function resolveHttpUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("javascript:") || trimmed.startsWith("#")) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function parseDim(raw: string | undefined, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  return Number.isFinite(num) && num >= min && num <= max ? Math.round(num) : fallback;
}

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  const short = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (short?.[1]) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const full = trimmed.match(/^#([0-9a-f]{6})$/i);
  return full?.[1] ? `#${full[1].toUpperCase()}` : null;
}

function hexStats(hex: string): { lum: number; sat: number } {
  const clean = hex.slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return {
    lum: 0.2126 * r + 0.7152 * g + 0.0722 * b,
    sat: max === 0 ? 0 : (max - min) / max,
  };
}

function isHomeHref(href: string | undefined, rootOrigin: string): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (trimmed === "/" || trimmed === "./" || trimmed === "#") return true;
  try {
    const u = new URL(trimmed, rootOrigin);
    if (u.origin !== rootOrigin) return false;
    const p = u.pathname.replace(/\/+$/, "");
    return p === "" || /^\/[a-z]{2}(?:-[a-z]{2})?$/i.test(p);
  } catch {
    return false;
  }
}

function extractTitleAndDescription(html: string): { title: string; description: string; siteName: string } {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, " ")) : "";

  let description = "";
  let ogDescription = "";
  let siteName = "";
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const name = (attrs.name || "").toLowerCase();
    const prop = (attrs.property || "").toLowerCase();
    const content = attrs.content || "";
    if (!content) continue;
    if (name === "description" && !description) description = content;
    if (prop === "og:description" && !ogDescription) ogDescription = content;
    if ((prop === "og:site_name" || name === "application-name") && !siteName) siteName = content.trim();
  }

  return { title, description: description || ogDescription, siteName };
}

function extractHeaderImgLogos(html: string, pageUrl: string, siteStems: string[]): RawLogoSample[] {
  let rootOrigin = "";
  try {
    rootOrigin = new URL(pageUrl).origin;
  } catch {
    rootOrigin = "";
  }

  const headerChunks: Array<{ chunk: string; inHeader: boolean }> = [];
  for (const m of html.matchAll(/<header\b[^>]*>([\s\S]*?)<\/header>/gi)) {
    if (m[1]) headerChunks.push({ chunk: m[1].slice(0, 80_000), inHeader: true });
    if (headerChunks.length >= 3) break;
  }

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*)/i);
  const topBody = (bodyMatch?.[1] ?? html).replace(/<footer\b[\s\S]*?<\/footer>/gi, "").slice(0, 30_000);
  if (topBody) {
    headerChunks.push({ chunk: topBody, inHeader: false });
  }

  const bestByUrl = new Map<string, RawLogoSample>();

  for (const { chunk, inHeader } of headerChunks) {
    const homeLinkImgSrcs = new Set<string>();
    for (const aMatch of chunk.matchAll(/<a\b[^>]*>([\s\S]{0,1200}?)<\/a>/gi)) {
      const aTag = aMatch[0].slice(0, aMatch[0].indexOf(">") + 1);
      const aAttrs = parseTagAttrs(aTag);
      if (!isHomeHref(aAttrs.href, rootOrigin)) continue;
      for (const imgMatch of aMatch[1].matchAll(/<img\b[^>]*>/gi)) {
        const imgAttrs = parseTagAttrs(imgMatch[0]);
        const resolved = resolveHttpUrl(imgAttrs.src || imgAttrs["data-src"] || imgAttrs["data-lazy-src"], pageUrl);
        if (resolved) homeLinkImgSrcs.add(resolved);
      }
    }

    for (const imgMatch of chunk.matchAll(/<img\b[^>]*>/gi)) {
      const attrs = parseTagAttrs(imgMatch[0]);
      const imageUrl = resolveHttpUrl(attrs.src || attrs["data-src"] || attrs["data-lazy-src"], pageUrl);
      if (!imageUrl) continue;

      const alt = attrs.alt || "";
      const urlPath = extractUrlPathForMatching(imageUrl);
      const attrBlob = `${urlPath} ${alt} ${attrs.class || ""} ${attrs.id || ""}`.toLowerCase();
      if (isNonBrandLogoAsset(attrBlob, siteStems)) continue;
      if (alt && isLikelyThirdPartyBrandAlt(alt, siteStems)) continue;

      const isSvg = isSvgAssetUrl(imageUrl);
      const hasLogoKeyword = /\b(?:logo|logotype|wordmark|brandmark)\b|logo/i.test(`${urlPath} ${alt} ${attrs.class || ""}`);
      const hasStem = matchesSiteStems(`${urlPath} ${alt}`, siteStems);
      const isHomeLink = homeLinkImgSrcs.has(imageUrl);

      if (GENERIC_UI_ICON_RE.test(attrBlob) && !hasLogoKeyword && !hasStem) continue;
      if (inHeader) {
        if (!isSvg && !hasLogoKeyword && !hasStem) continue;
      } else {
        if (!hasLogoKeyword && !hasStem) continue;
        if (!isSvg && !isHomeLink && !hasStem) continue;
      }

      let score = inHeader ? 90 : 65;
      if (isSvg) score += 25;
      if (hasStem) score += 25;
      if (hasLogoKeyword) score += 15;
      if (isHomeLink) score += 15;

      const candidate: RawLogoSample = {
        kind: "image",
        placement: "header",
        imageUrl,
        alt: alt || undefined,
        width: parseDim(attrs.width, 16, 600, 160),
        height: parseDim(attrs.height, 12, 300, 48),
        bgCss: "",
        score,
      };

      const prev = bestByUrl.get(imageUrl);
      if (!prev || candidate.score > prev.score) {
        bestByUrl.set(imageUrl, candidate);
      }
    }
  }

  return [...bestByUrl.values()].sort((a, b) => b.score - a.score).slice(0, 6);
}

function extractBestFavicon(html: string, pageUrl: string): RawLogoSample | null {
  let best: { sample: RawLogoSample; rank: number } | null = null;
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const rel = (attrs.rel || "").toLowerCase();
    if (!/\b(?:apple-touch-icon|icon|shortcut)\b/.test(rel) || /\bmask-icon\b/.test(rel)) continue;
    const imageUrl = resolveHttpUrl(attrs.href, pageUrl);
    if (!imageUrl) continue;

    const sizeMatch = (attrs.sizes || "").match(/(\d+)\s*x\s*(\d+)/i);
    const sizePx = sizeMatch ? Math.max(Number(sizeMatch[1]) || 0, Number(sizeMatch[2]) || 0) : 0;
    const isSvg = isSvgAssetUrl(imageUrl) || (attrs.type || "").toLowerCase().includes("svg");
    const isApple = rel.includes("apple-touch-icon");

    const rank = isApple ? 1_000 + sizePx : isSvg ? 950 : 400 + sizePx;
    if (!best || rank > best.rank) {
      best = {
        rank,
        sample: {
          kind: "favicon",
          placement: "meta",
          imageUrl,
          alt: "Site icon",
          width: sizePx >= 16 && sizePx <= 512 ? sizePx : 32,
          height: sizePx >= 16 && sizePx <= 512 ? sizePx : 32,
          bgCss: "",
          score: 40,
        },
      };
    }
  }
  return best?.sample ?? null;
}

function cleanFontFilename(href: string): string | null {
  const withoutQuery = href.split(/[?#]/)[0] || "";
  const file = withoutQuery.split("/").pop() || "";
  if (!file) return null;
  let stem = decodeURIComponent(file).replace(/\.(?:woff2?|ttf|otf|eot)$/i, "");
  // Strip Next.js font build suffixes like `.p.1v5bejj26fx9h` or `-s.p.2svqvtuar83ra`
  stem = stem.replace(/(?:[-_.\s]s)?\.p\.[a-z0-9._-]+$/i, "").replace(/[-_.]s\.p$/i, "");
  // Strip build hashes and weight/style suffixes iteratively (e.g. ObiSans-Regular -> ObiSans)
  for (let i = 0; i < 4; i++) {
    const next = stem
      .replace(/[-_.](?:[0-9a-f]{6,16}|[a-z0-9]{8,})$/i, "")
      .replace(
        /[-_.\s](?:regular|bold|semibold|demibold|extrabold|ultrabold|medium|light|extralight|ultralight|thin|black|heavy|italic|oblique|roman|normal|book|variable|vf|latin|ext|extended|subset|webfont|v\d+|\d{3})$/i,
        ""
      );
    if (next === stem) break;
    stem = next;
  }
  stem = stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  // Reject pure hex hashes or cryptic Next.js build chunks (e.g. `07a39a8a4660cc7c`, `443896d591e4f761`)
  if (/^[0-9a-f\s]{8,}$/i.test(stem) || /\b[0-9a-f]{8,}\b/i.test(stem)) return null;
  if (stem.length < 2 || stem.length > 48 || ICON_OR_GENERIC_FONT_RE.test(stem)) return null;
  return stem;
}

function extractWebfontTypography(html: string): RawTypographySample[] {
  const families: string[] = [];
  const seen = new Set<string>();
  const pushFamily = (raw: string | null | undefined) => {
    if (!raw) return;
    const cleaned = raw.replace(/["']/g, "").replace(/\s+/g, " ").trim();
    if (cleaned.length < 2 || cleaned.length > 48 || ICON_OR_GENERIC_FONT_RE.test(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    families.push(cleaned);
  };

  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const rel = (attrs.rel || "").toLowerCase();
    const asAttr = (attrs.as || "").toLowerCase();
    const href = attrs.href || "";
    if (!href) continue;

    if (rel.includes("preload") && (asAttr === "font" || /\.(?:woff2?|ttf|otf)(?:[?#]|$)/i.test(href))) {
      pushFamily(cleanFontFilename(href));
    } else if (/fonts\.googleapis\.com\/css/i.test(href)) {
      for (const famMatch of href.matchAll(/[?&]family=([^&:]+)/gi)) {
        if (famMatch[1]) pushFamily(decodeURIComponent(famMatch[1].replace(/\+/g, " ")));
      }
    }
  }

  for (const styleMatch of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = (styleMatch[1] || "").slice(0, 80_000);
    for (const face of css.matchAll(/@font-face\s*\{([^}]+)\}/gi)) {
      const fam = face[1]?.match(/font-family\s*:\s*["']?([^;"'\n,}]+)/i);
      if (fam?.[1]) pushFamily(fam[1]);
    }
  }

  const out: RawTypographySample[] = [];
  if (families[0]) {
    out.push({
      role: "heading",
      family: families[0],
      weight: "700",
      size: "36px",
      lineHeight: "42px",
      letterSpacing: "normal",
      sample: families[0],
    });
  }
  const bodyFamily = families[1] ?? families[0];
  if (bodyFamily) {
    out.push({
      role: "body",
      family: bodyFamily,
      weight: "400",
      size: "16px",
      lineHeight: "24px",
      letterSpacing: "normal",
      sample: bodyFamily,
    });
  }
  return out;
}

function extractFallbackColors(html: string): RawColorSample[] {
  const counts = new Map<string, { weight: number; forcedUsage?: RawColorSample["usage"] }>();
  const bump = (rawHex: string, weight: number, forcedUsage?: RawColorSample["usage"]) => {
    const hex = normalizeHex(rawHex);
    if (!hex) return;
    const prev = counts.get(hex);
    counts.set(hex, {
      weight: (prev?.weight ?? 0) + weight,
      forcedUsage: prev?.forcedUsage ?? forcedUsage,
    });
  };

  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    if ((attrs.name || "").toLowerCase() === "theme-color" && attrs.content) {
      bump(attrs.content, 50_000, "button-bg");
    }
  }

  let cssBudget = 160_000;
  for (const styleMatch of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (cssBudget <= 0) break;
    const css = (styleMatch[1] || "").slice(0, cssBudget);
    cssBudget -= css.length;

    for (const v of css.matchAll(/--([a-z0-9_-]{2,48})\s*:\s*(#[0-9a-f]{3,6})\b/gi)) {
      const varName = (v[1] || "").toLowerCase();
      const hex = v[2] || "";
      if (/primary|brand|accent|cta|orange/i.test(varName)) bump(hex, 25_000, "button-bg");
      else if (/background|surface|canvas|\bbg\b/i.test(varName)) bump(hex, 20_000, "background");
      else if (/foreground|text|ink/i.test(varName)) bump(hex, 15_000, "text");
      else bump(hex, 2_000);
    }

    for (const h of css.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      bump(h[0], 500);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1].weight - a[1].weight)
    .slice(0, 12)
    .map(([hex, info]) => {
      const { lum, sat } = hexStats(hex);
      const usage: RawColorSample["usage"] =
        info.forcedUsage ??
        (sat >= 0.28 ? "button-bg" : lum >= 0.82 ? "background" : lum <= 0.25 ? "text" : "background");
      return { cssColor: hex, usage, area: info.weight };
    });
}

function extractFallbackImages(html: string, pageUrl: string): RawPageExtraction["images"] {
  const images: RawPageExtraction["images"] = [];
  const seen = new Set<string>();
  const skipRe = /logo|icon|favicon|avatar|flag|badge|sprite|pixel|tracking|cookie|trustpilot|visa|mastercard|paypal|\.svg(?:[?#]|$)/i;

  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const prop = (attrs.property || attrs.name || "").toLowerCase();
    if (prop !== "og:image" && prop !== "og:image:secure_url" && prop !== "twitter:image") continue;
    const url = resolveHttpUrl(attrs.content, pageUrl);
    if (!url || seen.has(url) || skipRe.test(url)) continue;
    seen.add(url);
    images.push({
      url,
      kind: "hero",
      alt: "Hero visual",
      width: 1200,
      height: 630,
      area: 1200 * 630,
      aboveFold: true,
    });
  }

  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (images.length >= 24) break;
    const attrs = parseTagAttrs(m[0]);
    const srcsetRaw = attrs.srcset || attrs["data-srcset"] || "";
    const srcsetBest = srcsetRaw
      .split(",")
      .map((p) => p.trim().split(/\s+/)[0])
      .filter(Boolean)
      .pop();
    const url = resolveHttpUrl(srcsetBest || attrs.src || attrs["data-src"] || attrs["data-lazy-src"], pageUrl);
    if (!url || seen.has(url) || skipRe.test(`${url} ${attrs.alt || ""} ${attrs.class || ""}`)) continue;
    const w = parseDim(attrs.width, 1, 4000, 0);
    const h = parseDim(attrs.height, 1, 4000, 0);
    if ((w > 0 && w < 160) || (h > 0 && h < 90)) continue;
    if (!/\.(?:jpe?g|png|webp|avif)(?:[?#]|$)/i.test(url)) continue;
    seen.add(url);
    images.push({
      url,
      kind: images.length === 0 ? "hero" : w >= 240 ? "product" : "editorial",
      alt: (attrs.alt || "").slice(0, 120),
      width: w || 800,
      height: h || 500,
      area: (w || 800) * (h || 500),
      aboveFold: images.length === 0,
    });
  }

  return images;
}

/**
 * Pure SSR HTML parser used as a fast fallback when Playwright fails or misses header/JSON-LD logos.
 */
export function parseHtmlFallback(html: string, rootUrl: URL): RawPageExtraction {
  const pageUrl = rootUrl.toString();
  const siteStems = extractSiteStems(pageUrl);
  const { title, description, siteName } = extractTitleAndDescription(html);

  const jsonLdBlocks: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    if (m[1]?.trim()) jsonLdBlocks.push(m[1].trim());
  }

  const logoByUrl = new Map<string, RawLogoSample>();
  const pushLogo = (sample: RawLogoSample) => {
    const key = sample.imageUrl || "";
    if (!key) return;
    const prev = logoByUrl.get(key);
    if (!prev || sample.score > prev.score) {
      logoByUrl.set(key, {
        ...sample,
        alt: sample.alt || prev?.alt,
      });
    }
  };

  for (const cand of extractJsonLdLogoCandidates(jsonLdBlocks, pageUrl, siteStems)) {
    pushLogo({
      kind: "image",
      placement: "header",
      imageUrl: cand.imageUrl,
      alt: cand.alt,
      width: cand.width,
      height: cand.height,
      bgCss: "",
      score: cand.score,
    });
  }

  for (const headerLogo of extractHeaderImgLogos(html, pageUrl, siteStems)) {
    pushLogo(headerLogo);
  }

  const logos = [...logoByUrl.values()].sort((a, b) => b.score - a.score);
  const favicon = extractBestFavicon(html, pageUrl);
  if (favicon) logos.push(favicon);

  const favicons: NonNullable<RawPageExtraction["favicons"]> = [];
  const seenFav = new Set<string>();
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const rel = (attrs.rel || "").toLowerCase();
    if (!/(?:^|\s)(?:icon|shortcut|apple-touch-icon|apple-touch-icon-precomposed|mask-icon)(?:$|\s)/i.test(rel)) continue;
    const resolved = resolveHttpUrl(attrs.href, pageUrl);
    if (!resolved || seenFav.has(resolved) || favicons.length >= 12) continue;
    seenFav.add(resolved);
    favicons.push({
      url: resolved,
      rel,
      ...(attrs.sizes ? { sizes: attrs.sizes } : {}),
      ...(attrs.type ? { mimeType: attrs.type } : {}),
    });
  }

  const allowedFontHosts = new Set([
    "fonts.googleapis.com",
    "fonts.bunny.net",
    "api.fontshare.com",
    "use.typekit.net",
    "rsms.me",
  ]);
  const fontStylesheetUrls: string[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const rel = (attrs.rel || "").toLowerCase();
    if (rel && !rel.includes("stylesheet")) continue;
    const href = attrs.href;
    if (!href) continue;
    try {
      const u = new URL(href, pageUrl);
      if (u.protocol !== "https:" || !allowedFontHosts.has(u.hostname.toLowerCase())) continue;
      if (u.pathname === "/" && !u.search) continue;
      const s = u.toString();
      if (!fontStylesheetUrls.includes(s) && fontStylesheetUrls.length < 6) fontStylesheetUrls.push(s);
    } catch {
      // Ignore invalid href.
    }
  }

  return {
    url: pageUrl,
    title,
    ...(siteName ? { siteName } : {}),
    description,
    links: [],
    colors: extractFallbackColors(html),
    logos,
    typography: extractWebfontTypography(html),
    buttons: [],
    radii: [],
    images: extractFallbackImages(html, pageUrl),
    ...(favicons.length > 0 ? { favicons } : {}),
    fontStylesheetUrls,
  };
}

/**
 * Fast, SSRF-safe HTTP HTML fallback (5s timeout) for headless-blocked or slow e-commerce sites.
 */
export async function extractFastHttpHtmlFallback(rootUrl: URL): Promise<RawPageExtraction | null> {
  try {
    await assertPublicHost(rootUrl);
    const res = await fetch(rootUrl.toString(), {
      signal: AbortSignal.timeout(HTTP_FALLBACK_TIMEOUT_MS),
      redirect: "follow",
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": BROWSER_ACCEPT_LANGUAGE,
      },
    });
    if (!res.ok) return null;

    const effectiveUrl = res.url ? normalizeAndValidateUrl(res.url) : rootUrl;
    if (effectiveUrl.hostname !== rootUrl.hostname) {
      await assertPublicHost(effectiveUrl);
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.includes("html") && !contentType.includes("xml") && !contentType.includes("text/plain")) {
      return null;
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) return null;
    const html = Buffer.from(buf.slice(0, MAX_HTML_BYTES)).toString("utf8");
    return parseHtmlFallback(html, effectiveUrl);
  } catch {
    return null;
  }
}
