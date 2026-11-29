import type { ExtractedBrandData, ExtractedLogo, LogoSurface } from "@qontext/schema";
import { isChromaticBrandColor, parseCssColorToRgb } from "./aggregate";
import {
  deriveRecoloredMonochromeSvg,
  ensureStandaloneSvg,
  extractPaintedSvgHexes,
  hasDrawableSvgShapes,
  inferSurfaceFromSvg,
  isMonochromeSvg,
  svgToDataUri,
} from "./logoSvg";

const COMMON_TLDS = /^(com|net|org|edu|gov|io|de|uk|co|app|dev|ai|ch|at|eu|fr|es|it|nl|biz|info)$/;

/**
 * Matches social icons, certification/trust seals, compliance badges, awards, partner badges,
 * payment/loyalty/shipping icons, app-store download badges, cookie icons, and country flags
 * that must never pollute brand logo slots.
 */
export const NON_BRAND_LOGO_RE =
  /(?:^|[^a-z0-9])(?:tuv|tuev|tüv|vda|vak|emas|xing|visa|flags?|payback|dhl|dpd|hermes|gls|amex|sepa|sofort|giropay|compliance|gdpr|hipaa|soc[-_]?2)(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])(?:iso[-_]|din[-_]|cert(?:if|ified|s|[-_]|$)|awards?(?:[^a-z]|$)|partners?(?:[^a-z]|$)|social(?:[-_]|[^a-z]|icon|media|link))|app[-_]?store|store[-_]?badges?|play[-_]?store|download[-_]?on|security[-_]?badge|zertifikat|siegel|trustpilot|trusted[-_\s]?shops?|kununu|ecovadis|klima|3p[-_]?score|facebook|instagram|linkedin|youtube|twitter|tiktok|pinterest|whatsapp|cookie|mastercard|paypal|apple[-_]?pay|google[-_]?play/gi;

export function extractSiteStems(urlOrDomain: string): string[] {
  let hostname = urlOrDomain.trim();
  try {
    hostname = new URL(hostname.includes("://") ? hostname : `https://${hostname}`).hostname;
  } catch {
    // Fallback to raw string when not a full URL
  }
  const labels = hostname
    .replace(/^www\./i, "")
    .split(".")
    .map((p) => p.replace(/[^a-z0-9]+/gi, "").toLowerCase())
    .filter((p) => p.length >= 3 && !COMMON_TLDS.test(p));
  return Array.from(new Set(labels));
}

export function isSvgAssetUrl(url?: string): boolean {
  return Boolean(url && /\.svg(?:[?#]|$)/i.test(url));
}

export function matchesSiteStems(text: string, siteStems: string[]): boolean {
  if (!text || siteStems.length === 0) return false;
  const lower = text.toLowerCase();
  return siteStems.some((stem) => stem.length >= 3 && lower.includes(stem));
}

export function isNonBrandLogoAsset(attrBlob: string, siteStems: string[] = []): boolean {
  if (!attrBlob) return false;
  const re = new RegExp(NON_BRAND_LOGO_RE.source, "gi");
  for (const match of attrBlob.matchAll(re)) {
    const token = match[0].replace(/[^a-z0-9ü]+/gi, "").toLowerCase();
    if (!token) continue;
    // Allow if the site's own domain stem is literally this token (e.g. paypal.com, xing.com)
    const isOwnBrandToken = siteStems.some(
      (stem) => stem === token || (stem.length >= 4 && token.includes(stem))
    );
    if (!isOwnBrandToken) return true;
  }
  return false;
}

export function isLikelyThirdPartyBrandAlt(altRaw: string, siteStems: string[]): boolean {
  const siteStem = siteStems[siteStems.length - 1] || siteStems[0] || "";
  if (!altRaw || !siteStem) return false;
  const cleaned = altRaw
    .replace(/\b(logos?|logotypes?|wordmarks?|icons?|brands?|marks?|auto\s*abo|home|homepage|startseite)\b/gi, " ")
    .replace(/[^a-z0-9]+/gi, "")
    .toLowerCase();
  if (cleaned.length < 2) return false;
  if (siteStems.some((s) => cleaned.includes(s) || s.includes(cleaned))) return false;
  return /\b(logo|brand|mark)\b/i.test(altRaw);
}

export function extractSvgMetaText(svgMarkup?: string | null): string {
  if (!svgMarkup) return "";
  const parts: string[] = [];
  const titleMatch = svgMarkup.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) parts.push(titleMatch[1]);
  const ariaMatch = svgMarkup.match(/\baria-label=["']([^"']+)["']/i);
  if (ariaMatch?.[1]) parts.push(ariaMatch[1]);
  const idMatch = svgMarkup.match(/^<svg\b[^>]*\bid=["']([^"']+)["']/i);
  if (idMatch?.[1]) parts.push(idMatch[1]);
  return parts.join(" ");
}

export function extractUrlPathForMatching(rawUrl?: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return rawUrl;
  }
}

export function buildLogoAssetBlob(logo: {
  imageUrl?: string;
  sourceUrl?: string;
  pageUrl?: string;
  alt?: string;
  svgMarkup?: string;
}): string {
  // Never include pageUrl (e.g. /partners subpage) or hostname (e.g. www.meiller.com)
  // so every same-origin asset doesn't falsely match siteStems.
  const rawAssetUrl =
    logo.imageUrl || (logo.sourceUrl && logo.sourceUrl !== logo.pageUrl ? logo.sourceUrl : "");
  const assetPath = extractUrlPathForMatching(rawAssetUrl);
  return [assetPath, logo.alt, extractSvgMetaText(logo.svgMarkup)].filter(Boolean).join(" ").toLowerCase();
}

export function isLikelyThirdPartyLogoFilename(assetPath: string, siteStems: string[]): boolean {
  if (!assetPath || siteStems.length === 0) return false;
  const filename = (assetPath.split(/[?#]/)[0] || "").split("/").pop() || "";
  if (!filename || !/logo/i.test(filename)) return false;
  // Never reject a filename that already carries one of the site's own brand stems (e.g. obi-logo-orange.svg)
  if (matchesSiteStems(filename, siteStems)) return false;
  const stemPart = filename
    .replace(/\.(?:svg|png|webp|jpe?g|gif)$/i, "")
    .replace(
      /\b(?:logo|logotype|wordmark|brandmark|mark|brand|icon|rgb|cmyk|dark|light|white|black|inv|inverted|color|colour|mono|primary|secondary|header|footer|small|medium|large|min|new|main|site|web|desktop|mobile|full|horizontal|vertical|stacked|orange|red|blue|green|yellow|gold|silver|grey|gray|purple|pink|cyan|teal|navy|v\d+)\b/gi,
      " "
    )
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .toLowerCase();
  const tokens = stemPart.split(/\s+/).filter((t) => t.length >= 4 && !/^\d+$/.test(t) && !/^[0-9a-f]{6,}$/.test(t));
  if (tokens.length === 0) return false;
  if (tokens.some((tok) => siteStems.some((s) => tok.includes(s) || s.includes(tok)))) return false;
  return true;
}

export function isLogoAssetBlocked(
  logo: { imageUrl?: string; sourceUrl?: string; pageUrl?: string; alt?: string; svgMarkup?: string },
  siteStems: string[]
): boolean {
  if (logo.svgMarkup && !hasDrawableSvgShapes(logo.svgMarkup)) return true;
  const rawAssetUrl =
    logo.imageUrl || (logo.sourceUrl && logo.sourceUrl !== logo.pageUrl ? logo.sourceUrl : "");
  const assetPath = extractUrlPathForMatching(rawAssetUrl);
  // Favicons belong strictly in `mark`, never in primary `onLight`/`onDark` header logo slots.
  if (assetPath && /\bfavicon\b/i.test(assetPath)) return true;
  // Reject non-logo JPEG/JPG photos (e.g. creator avatars or hero thumbnails) unless explicitly branded.
  if (assetPath && /\.jpe?g(?:[?#]|$)/i.test(assetPath)) {
    const labelBlob = `${assetPath} ${logo.alt || ""}`.toLowerCase();
    if (!matchesSiteStems(labelBlob, siteStems) && !/\b(?:logo|wordmark|brandmark|logotype)\b/i.test(labelBlob)) {
      return true;
    }
  }
  const blob = buildLogoAssetBlob(logo);
  if (isNonBrandLogoAsset(blob, siteStems)) return true;
  if (logo.alt && isLikelyThirdPartyBrandAlt(logo.alt, siteStems)) return true;
  if (assetPath && isLikelyThirdPartyLogoFilename(assetPath, siteStems)) return true;
  return false;
}

export interface JsonLdLogoCandidate {
  imageUrl: string;
  alt: string;
  width: number;
  height: number;
  score: number;
}

const ORG_TYPE_RE =
  /^(?:.*(?:organization|business|store)|corporation|brand|airline|ngo|performinggroup)$/i;

function hasOrgType(typeField: unknown): boolean {
  if (typeof typeField === "string") return ORG_TYPE_RE.test(typeField.trim());
  if (Array.isArray(typeField)) return typeField.some((t) => typeof t === "string" && ORG_TYPE_RE.test(t.trim()));
  return false;
}

function resolveLogoUrl(raw: string, pageUrl: string): string | null {
  try {
    const resolved = new URL(raw.trim(), pageUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function parseLogoNode(
  logoField: unknown,
  pageUrl: string
): Array<{ url: string; width: number; height: number; caption?: string }> {
  if (!logoField) return [];
  if (typeof logoField === "string") {
    const url = resolveLogoUrl(logoField, pageUrl);
    return url ? [{ url, width: 160, height: 48 }] : [];
  }
  if (Array.isArray(logoField)) {
    return logoField.flatMap((item) => parseLogoNode(item, pageUrl));
  }
  if (typeof logoField === "object") {
    const obj = logoField as Record<string, unknown>;
    const rawUrl =
      typeof obj.url === "string"
        ? obj.url
        : typeof obj.contentUrl === "string"
          ? obj.contentUrl
          : typeof obj["@id"] === "string" && /\.(?:svg|png|jpe?g|webp)(?:[?#]|$)/i.test(obj["@id"])
            ? obj["@id"]
            : "";
    if (!rawUrl) return [];
    const url = resolveLogoUrl(rawUrl, pageUrl);
    if (!url) return [];
    const w = Number(obj.width);
    const h = Number(obj.height);
    return [
      {
        url,
        width: Number.isFinite(w) && w >= 16 && w <= 600 ? Math.round(w) : 160,
        height: Number.isFinite(h) && h >= 12 && h <= 300 ? Math.round(h) : 48,
        caption: typeof obj.caption === "string" ? obj.caption : undefined,
      },
    ];
  }
  return [];
}

/**
 * Extracts high-trust brand logo candidates from JSON-LD `Organization.logo`
 * and `Publisher.logo` blocks (supporting string URLs, `ImageObject`, and `@graph`).
 */
export function extractJsonLdLogoCandidates(
  jsonLdBlocks: string[],
  pageUrl: string,
  siteStems: string[]
): JsonLdLogoCandidate[] {
  const out: JsonLdLogoCandidate[] = [];
  const seen = new Set<string>();
  let pageOrigin = "";
  try {
    pageOrigin = new URL(pageUrl).origin;
  } catch {
    pageOrigin = "";
  }

  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj["@graph"])) {
      visit(obj["@graph"], depth + 1);
    }

    const pushFromLogoField = (logoField: unknown, orgName: string) => {
      const entries = parseLogoNode(logoField, pageUrl).sort(
        (a, b) => Number(isSvgAssetUrl(b.url)) - Number(isSvgAssetUrl(a.url))
      );
      for (const entry of entries) {
        if (seen.has(entry.url)) continue;
        const alt = (entry.caption || orgName || siteStems[0] || "").trim();
        const blob = `${extractUrlPathForMatching(entry.url)} ${alt}`.toLowerCase();
        if (isNonBrandLogoAsset(blob, siteStems)) continue;
        if (isLikelyThirdPartyBrandAlt(alt, siteStems)) continue;
        seen.add(entry.url);
        let score = 95;
        if (isSvgAssetUrl(entry.url)) score += 15;
        let sameOrigin = false;
        try {
          sameOrigin = Boolean(pageOrigin && new URL(entry.url).origin === pageOrigin);
        } catch {
          sameOrigin = false;
        }
        if (sameOrigin || matchesSiteStems(blob, siteStems)) score += 15;
        out.push({
          imageUrl: entry.url,
          alt,
          width: entry.width,
          height: entry.height,
          score,
        });
      }
    };

    const name = typeof obj.name === "string" ? obj.name : "";
    if (obj.logo && (hasOrgType(obj["@type"]) || obj.publisher === undefined)) {
      if (hasOrgType(obj["@type"])) {
        pushFromLogoField(obj.logo, name);
      }
    }
    if (obj.publisher && typeof obj.publisher === "object") {
      const pub = obj.publisher as Record<string, unknown>;
      if (pub.logo) {
        pushFromLogoField(pub.logo, typeof pub.name === "string" ? pub.name : name);
      }
      visit(pub, depth + 1);
    }
  };

  for (const rawBlock of jsonLdBlocks) {
    if (!rawBlock?.trim()) continue;
    try {
      const parsed = JSON.parse(rawBlock);
      visit(parsed, 0);
    } catch {
      // Ignore malformed JSON-LD scripts
    }
  }

  return out;
}

export function isVerifiedSecondaryBrandLogo(
  candidate: ExtractedLogo,
  siteStems: string[],
  candidateScore?: number
): boolean {
  if (candidate.kind === "favicon" || candidate.placement === "meta") return false;
  if (isLogoAssetBlocked(candidate, siteStems)) return false;

  const blob = buildLogoAssetBlob(candidate);
  const hasStem = matchesSiteStems(blob, siteStems);
  const isVector = candidate.kind === "svg" || isSvgAssetUrl(candidate.imageUrl);

  if (candidate.placement === "footer") {
    if (hasStem) return true;
    return isVector && (candidateScore ?? 0) >= 80;
  }

  // Header placement: accept brand-stem match, vector SVG, or high-confidence header image
  if (hasStem || isVector) return true;
  return (candidateScore ?? 0) >= 75;
}

export function rankLogoCandidate(
  logo: Pick<ExtractedLogo, "kind" | "placement" | "imageUrl" | "sourceUrl" | "pageUrl" | "alt" | "svgMarkup">,
  siteStems: string[],
  rawScore = 60
): number {
  let rank = rawScore;
  if (logo.placement === "header") rank += 40;
  else if (logo.placement === "footer") rank += 5;
  else rank -= 50;

  if (logo.kind === "svg" || isSvgAssetUrl(logo.imageUrl)) rank += 25;
  const blob = buildLogoAssetBlob(logo);
  if (matchesSiteStems(blob, siteStems)) rank += 25;
  return rank;
}

/**
 * Post-fetch logo canonicalization pass run after `fetchSafeAsset` inlines `<img src="*.svg">`:
 * - Strips any non-brand / blocked assets from `onDark`, `onLight`, and `all`
 * - Re-infers surfaces for fetched SVGs whose surface was `"unknown"`
 * - Derives a recolored opposite-surface variant for monochrome SVGs when only one slot exists
 */
export function canonicalizeExtractedLogos(brand: ExtractedBrandData): ExtractedBrandData {
  const siteStems = extractSiteStems(brand.url || brand.domain);

  const normalizeLogo = (logo: ExtractedLogo): ExtractedLogo => {
    const next = { ...logo };
    if (next.svgMarkup) {
      next.svgMarkup = ensureStandaloneSvg(next.svgMarkup);
      next.kind = "svg";
      if (!next.dataUri) next.dataUri = svgToDataUri(next.svgMarkup);
      const inferred = inferSurfaceFromSvg(next.svgMarkup);
      // Always trust explicit vector paint luminance (e.g. pure white SVG belongs on dark surfaces,
      // never onLight even if its transparent header inherited document.body's white background).
      if (inferred !== "unknown") {
        next.surface = inferred;
      }
    }
    return next;
  };

  const keepClean = (logo: ExtractedLogo | undefined): ExtractedLogo | undefined => {
    if (!logo) return undefined;
    if (logo.kind !== "favicon" && isLogoAssetBlocked(logo, siteStems)) return undefined;
    return normalizeLogo(logo);
  };

  const cleanedAll = brand.logos.all
    .map((l) => keepClean(l))
    .filter((l): l is ExtractedLogo => Boolean(l));

  let onDark = keepClean(brand.logos.onDark);
  let onLight = keepClean(brand.logos.onLight);
  const mark = brand.logos.mark;

  // Reconcile surface mismatches after SVG paint luminance normalization
  if (onLight && onLight.surface === "dark") {
    if (!onDark) onDark = onLight;
    onLight = cleanedAll.find((l) => l.kind !== "favicon" && l.placement !== "meta" && l.surface === "light");
  }
  if (onDark && onDark.surface === "light") {
    if (!onLight) onLight = onDark;
    onDark = cleanedAll.find((l) => l.kind !== "favicon" && l.placement !== "meta" && l.surface === "dark");
  }

  // Infer dark vs light site canvas luminance for unknown-surface raster logos (e.g. Railway dark site)
  const bgHex = brand.colors.find((c) => c.role === "background")?.hex;
  const siteIsDark = (() => {
    if (!bgHex || !/^#[0-9a-f]{6}$/i.test(bgHex)) return false;
    const clean = bgHex.slice(1);
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.32;
  })();

  if (onLight && !onDark && onLight.surface === "unknown" && siteIsDark) {
    onDark = { ...onLight, surface: "dark" };
    onLight = undefined;
  }

  // If both slots are empty, promote the highest-ranked clean non-favicon logo
  if (!onDark && !onLight) {
    const ranked = cleanedAll
      .filter((l) => l.kind !== "favicon" && l.placement !== "meta")
      .sort((a, b) => rankLogoCandidate(b, siteStems) - rankLogoCandidate(a, siteStems));
    const best = ranked[0];
    if (best) {
      if (best.surface === "dark" || (best.surface === "unknown" && siteIsDark)) {
        onDark = best.surface === "unknown" ? { ...best, surface: "dark" } : best;
      } else {
        onLight = best;
      }
    }
  }

  // If only one slot exists and it is a monochrome SVG, synthesize its clean inverted counterpart
  const primary = onDark && !onLight ? onDark : onLight && !onDark ? onLight : undefined;
  if (primary?.svgMarkup && isMonochromeSvg(primary.svgMarkup)) {
    const targetSurface: Exclude<LogoSurface, "unknown"> = onDark ? "light" : "dark";
    const derivedSvg = deriveRecoloredMonochromeSvg(primary.svgMarkup, targetSurface);
    if (derivedSvg) {
      const derivedLogo: ExtractedLogo = {
        ...primary,
        id: `${primary.id}-derived-${targetSurface}`,
        kind: "svg",
        surface: targetSurface,
        svgMarkup: derivedSvg,
        dataUri: svgToDataUri(derivedSvg),
        backgroundHex: targetSurface === "dark" ? "#111114" : "#FFFFFF",
      };
      if (targetSurface === "light") onLight = derivedLogo;
      else onDark = derivedLogo;
      cleanedAll.push(derivedLogo);
    }
  }

  const dedupedAll: ExtractedLogo[] = [];
  const seen = new Set<string>();
  const pushUnique = (l: ExtractedLogo | undefined) => {
    if (!l) return;
    const key = l.svgMarkup
      ? `svg:${l.surface}:${l.svgMarkup.slice(0, 140)}`
      : `${l.kind}:${l.surface}:${l.imageUrl || l.sourceUrl}`;
    if (seen.has(key)) return;
    seen.add(key);
    dedupedAll.push(l);
  };
  pushUnique(onDark);
  pushUnique(onLight);
  for (const l of cleanedAll) pushUnique(l);
  pushUnique(mark);

  const questions = brand.questions.filter((q) => {
    if (q.field === "dark_logo" && onDark) return false;
    if (q.field === "light_logo" && onLight) return false;
    return true;
  });

  // Post-fetch brand color promotion: when `<img src="*.svg">` logos were fetched after
  // aggregateExtractions (e.g. Leica #E20612, Festool #23AA08, Shopify #95BF47), promote their
  // chromatic vector brand hue to `primary` if `primary` is currently missing or monochrome.
  const nextColors = brand.colors.map((c) => ({ ...c }));
  const currentPrimary = nextColors.find((c) => c.role === "primary");
  const currentPrimaryRgb = currentPrimary ? parseCssColorToRgb(currentPrimary.hex) : null;
  const hasChromaticPrimary = Boolean(currentPrimaryRgb && isChromaticBrandColor(currentPrimaryRgb));
  if (!hasChromaticPrimary) {
    const logoSvgColors: string[] = [];
    for (const l of [onLight, onDark]) {
      if (!l?.svgMarkup) continue;
      for (const hex of extractPaintedSvgHexes(l.svgMarkup)) {
        const rgb = parseCssColorToRgb(hex);
        if (rgb && isChromaticBrandColor(rgb) && !logoSvgColors.includes(hex)) {
          logoSvgColors.push(hex);
        }
      }
    }
    const brandSvgHex = logoSvgColors[0];
    if (brandSvgHex) {
      if (currentPrimary && currentPrimary.hex.toUpperCase() !== brandSvgHex) {
        currentPrimary.role = "secondary";
      }
      const existing = nextColors.find((c) => c.hex.toUpperCase() === brandSvgHex);
      if (existing) {
        existing.role = "primary";
        existing.sampleUsage = "Brand logo vector signature color";
      } else {
        nextColors.splice(Math.min(2, nextColors.length), 0, {
          hex: brandSvgHex,
          role: "primary",
          occurrences: 2,
          areaWeight: 120_000,
          sampleUsage: "Brand logo vector signature color",
        });
      }
    }
  }

  return {
    ...brand,
    colors: nextColors.slice(0, 8),
    logos: {
      onDark,
      onLight,
      mark,
      all: dedupedAll.slice(0, 12),
    },
    questions,
  };
}
