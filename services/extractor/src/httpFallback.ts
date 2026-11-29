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

export const HTTP_FALLBACK_TIMEOUT_MS = 5_000;
const MAX_HTML_BYTES = 2_000_000;

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

export const BROWSER_ACCEPT_LANGUAGE = "de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7";

const ICON_OR_GENERIC_FONT_RE =
  /^(sans-serif|serif|monospace|cursive|fantasy|system-ui|ui-sans-serif|inherit|initial|unset|arial|helvetica|times|verdana|tahoma|georgia)$|font\s*awesome|material\s*icons?|icomoon|glyphicons|dashicons|slick|swiper|bootstrap-icons/i;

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

function extractTitleAndDescription(html: string): { title: string; description: string } {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, " ")) : "";

  let description = "";
  let ogDescription = "";
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseTagAttrs(m[0]);
    const name = (attrs.name || "").toLowerCase();
    const prop = (attrs.property || "").toLowerCase();
    const content = attrs.content || "";
    if (!content) continue;
    if (name === "description" && !description) description = content;
    if (prop === "og:description" && !ogDescription) ogDescription = content;
  }

  return { title, description: description || ogDescription };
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
  // Strip build hashes and weight/style suffixes iteratively (e.g. ObiSans-Regular -> ObiSans)
  for (let i = 0; i < 4; i++) {
    const next = stem
      .replace(/[-_.](?:[0-9a-f]{6,16})$/i, "")
      .replace(
        /[-_.\s](?:regular|bold|semibold|demibold|extrabold|ultrabold|medium|light|extralight|ultralight|thin|black|heavy|italic|oblique|roman|normal|book|variable|vf|latin|ext|extended|subset|webfont|v\d+|\d{3})$/i,
        ""
      );
    if (next === stem) break;
    stem = next;
  }
  stem = stem.replace(/[_-]+/g, " ").trim();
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

/**
 * Pure SSR HTML parser used as a fast fallback when Playwright fails or misses header/JSON-LD logos.
 */
export function parseHtmlFallback(html: string, rootUrl: URL): RawPageExtraction {
  const pageUrl = rootUrl.toString();
  const siteStems = extractSiteStems(pageUrl);
  const { title, description } = extractTitleAndDescription(html);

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

  const allowedFontHosts = new Set([
    "fonts.googleapis.com",
    "fonts.bunny.net",
    "api.fontshare.com",
    "use.typekit.net",
    "rsms.me",
  ]);
  const fontStylesheetUrls: string[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const href = m[0].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    try {
      const u = new URL(href.replace(/&amp;/gi, "&"), pageUrl);
      if (u.protocol === "https:" && allowedFontHosts.has(u.hostname.toLowerCase())) {
        const s = u.toString();
        if (!fontStylesheetUrls.includes(s) && fontStylesheetUrls.length < 6) fontStylesheetUrls.push(s);
      }
    } catch {
      // Ignore invalid href.
    }
  }

  return {
    url: pageUrl,
    title,
    description,
    links: [],
    colors: extractFallbackColors(html),
    logos,
    typography: extractWebfontTypography(html),
    buttons: [],
    radii: [],
    images: [],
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
