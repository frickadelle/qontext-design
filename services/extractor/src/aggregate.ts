import type {
  ExtractedBrandData,
  ExtractedColor,
  ExtractedFavicon,
  ExtractedIconSample,
  ExtractedImage,
  ExtractedLogo,
  ExtractedPageSummary,
  ExtractedTypography,
  IconStyleSummary,
  LogoSurface,
  OnboardingQuestion,
} from "@qontext/schema";
import { converter, differenceCiede2000, formatHex, parse, wcagLuminance } from "culori";
import {
  aggregateButtons,
  aggregateComponentRadii,
  aggregateComponents,
  aggregateCssVariables,
  normalizeRadiusToken,
} from "./components";
import type { RawPageExtraction } from "./domExtract";
import { isInterstitialTitle } from "./httpFallback";
import { detectIconLibrary } from "./iconLibrary";
import {
  extractSiteStems,
  isLogoAssetBlocked,
  isSvgAssetUrl,
  isVerifiedSecondaryBrandLogo,
  rankLogoCandidate,
} from "./logoFilter";
import {
  ensureStandaloneSvg,
  extractPaintedSvgHexes,
  inferSurfaceFromSvg,
  svgToDataUri,
} from "./logoSvg";

const toRgb = converter("rgb");
const toHsv = converter("hsv");
const ciede2000 = differenceCiede2000();

export function parseCssColorToRgb(css: string): [number, number, number] | null {
  const parsed = parse(css.trim());
  if (!parsed) return null;
  if (parsed.alpha !== undefined && parsed.alpha < 0.15) return null;
  const c = toRgb(parsed);
  if (!c) return null;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return [clamp(c.r), clamp(c.g), clamp(c.b)];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  const hex = formatHex({
    mode: "rgb",
    r: Math.max(0, Math.min(255, r)) / 255,
    g: Math.max(0, Math.min(255, g)) / 255,
    b: Math.max(0, Math.min(255, b)) / 255,
  });
  return (hex ?? "#000000").toUpperCase();
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  return wcagLuminance({ mode: "rgb", r: r / 255, g: g / 255, b: b / 255 });
}

export function srgbLuminance([r, g, b]: [number, number, number]): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function colorSaturation([r, g, b]: [number, number, number]): number {
  const hsv = toHsv({ mode: "rgb", r: r / 255, g: g / 255, b: b / 255 });
  return hsv?.s ?? 0;
}

export function colorChroma([r, g, b]: [number, number, number]): number {
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}

/**
 * True when a color has sufficient perceptual chroma and saturation to be a real
 * chromatic brand accent — rejects near-black navies (#0D1738, #041E18), muted slates
 * (#536877, #3C464B), and warm off-whites (#E8E6DC) that have misleadingly high HSV saturation.
 */
export function isChromaticBrandColor(rgb: [number, number, number]): boolean {
  const chroma = colorChroma(rgb);
  const sat = colorSaturation(rgb);
  const lum = relativeLuminance(rgb);
  return chroma >= 0.18 && sat >= 0.30 && lum >= 0.03 && lum <= 0.88;
}

function isSingleRadiusToken(raw: string): boolean {
  return /^\d+(?:\.\d+)?(?:px|rem|em|%)$/i.test(raw.trim());
}

export function areColorsPerceptuallyClose(hexA: string, hexB: string, maxDeltaE = 3.5): boolean {
  if (hexA.toUpperCase() === hexB.toUpperCase()) return true;
  const a = parse(hexA);
  const b = parse(hexB);
  if (!a || !b) return false;
  return ciede2000(a, b) <= maxDeltaE;
}

export function classifySurfaceFromBg(bgCss: string): { surface: LogoSurface; backgroundHex?: string } {
  const rgb = parseCssColorToRgb(bgCss);
  if (!rgb) return { surface: "unknown" };
  const lum = relativeLuminance(rgb);
  return {
    surface: lum < 0.32 ? "dark" : "light",
    backgroundHex: rgbToHex(rgb),
  };
}

const ICON_OR_HASH_FONT_RE =
  /(?:^|[\s._-])(?:icons?|icomoon|fontawesome|font\s*awesome|material\s*(?:icons?|symbols)|glyphicons|bootstrap-icons|lucide|feather|remixicon|tabler|heroicons?|phosphor|slick|swiper|dashicons|geistnumbers)(?:$|[\s._-])|^[0-9a-f]{8,}(?:$|[._\s-])/i;

function cleanFontFamily(raw: string): string {
  for (const part of raw.split(",")) {
    const cleaned = part.replace(/["']/g, "").trim();
    if (!cleaned || ICON_OR_HASH_FONT_RE.test(cleaned)) continue;
    return cleaned;
  }
  return "sans-serif";
}

function isUsableFontFamily(raw: string): boolean {
  const cleaned = cleanFontFamily(raw);
  return cleaned !== "sans-serif" && !ICON_OR_HASH_FONT_RE.test(cleaned);
}

const GENERIC_SUBDOMAINS = new Set(["www", "eu", "de", "en", "us", "uk", "fr", "about", "shop", "store", "app", "my", "m", "web", "global"]);

function domainBrandFallback(domain: string): string {
  const labels = domain
    .replace(/^www\./i, "")
    .split(".")
    .map((p) => p.trim())
    .filter(Boolean);
  const meaningful =
    labels.find((l) => !GENERIC_SUBDOMAINS.has(l.toLowerCase()) && l.length >= 2 && !/^(com|net|org|io|de|uk|co|app|dev|ai|eu|ch|at|tech|so|hq)$/i.test(l)) ??
    labels[0] ??
    domain;
  return meaningful.charAt(0).toUpperCase() + meaningful.slice(1);
}

function cleanBrandSegment(raw: string): string {
  return raw
    .replace(/^(?:startseite|home|homepage|offizielle|official|welcome to|willkommen bei)\s+/i, "")
    .replace(/\s+(?:de\s+website|website|homepage|deutschland|germany|online-?shop|official\s+site|official\s+website|se\s*\+\s*co\.?\s*kg|gmbh|ag|inc\.?)$/i, "")
    .replace(/\s+black\s+friday.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function deriveBrandName(domain: string, title: string, siteName?: string): string {
  const siteStems = extractSiteStems(domain);
  const fallback = domainBrandFallback(domain);

  // 1. Prefer structured og:site_name / JSON-LD Organization.name when clean & non-generic
  const cleanSite = cleanBrandSegment(siteName || "");
  if (
    cleanSite.length >= 2 &&
    cleanSite.length <= 32 &&
    !isInterstitialTitle(cleanSite) &&
    !/^(?:home|startseite|welcome|index|default|website)$/i.test(cleanSite)
  ) {
    return cleanSite;
  }

  // 2. Reject WAF / error / interstitial titles immediately
  if (!title.trim() || isInterstitialTitle(title)) {
    return fallback;
  }

  // 3. Split title on spaced separators or colon-space (never mid-word hyphens like "Online-Bezahldienst")
  const rawSegments = title
    .split(/\s*[|–—·\\]\s*|\s+-\s+|:\s+/)
    .map((s) => cleanBrandSegment(s))
    .filter((s) => s.length >= 2 && s.length <= 36 && !isInterstitialTitle(s));

  // Prefer the segment explicitly containing one of the site's domain stems (e.g. "... | Stripe" -> "Stripe")
  const stemMatch = rawSegments
    .filter((seg) => {
      const compact = seg.toLowerCase().replace(/[^a-z0-9]+/g, "");
      return siteStems.some((stem) => compact.includes(stem));
    })
    .sort((a, b) => a.length - b.length)[0];
  if (stemMatch) return stemMatch;

  // Otherwise use first concise segment only if it looks like a real brand name (<= 3 words, <= 24 chars)
  const first = rawSegments[0];
  if (first && first.length <= 24 && first.split(/\s+/).length <= 3 && !/^(?:online|home|startseite|welcome|agentic|klimalösungen)/i.test(first)) {
    return first;
  }

  return fallback;
}

export function aggregateExtractions(
  rootUrl: URL,
  rawPages: RawPageExtraction[],
  summaries: ExtractedPageSummary[],
  durationMs: number
): ExtractedBrandData {
  const domain = rootUrl.hostname.replace(/^www\./, "");
  const landing = rawPages[0];
  const brandName = deriveBrandName(domain, landing?.title ?? "", landing?.siteName);
  const tagline = landing?.description ?? "";

  // 1. Deduplicate, Rank & Safely Pair Canonical Brand Logos first (so logo SVG brand colors inform palette election)
  const siteStems = extractSiteStems(rootUrl.toString());
  const rankedLogos: Array<{ logo: ExtractedLogo; rawScore: number; canonicalRank: number }> = [];
  const seenLogoKey = new Set<string>();
  let logoIdx = 1;

  const flatRawLogos = rawPages.flatMap((page) =>
    page.logos.map((raw) => ({ pageUrl: page.url, raw }))
  );

  const preparedLogos = flatRawLogos
    .map(({ pageUrl, raw }) => {
      const cleanedSvg = raw.svgMarkup ? ensureStandaloneSvg(raw.svgMarkup) : undefined;
      const bgClassified = classifySurfaceFromBg(raw.bgCss);
      const svgInferred = cleanedSvg ? inferSurfaceFromSvg(cleanedSvg) : "unknown";
      // Trust explicit vector paint luminance (e.g. white SVG -> dark surface) over inherited body background
      const surface: LogoSurface =
        svgInferred !== "unknown"
          ? svgInferred
          : bgClassified.surface !== "unknown"
            ? bgClassified.surface
            : "unknown";
      const candidate: ExtractedLogo = {
        id: "",
        kind: raw.kind,
        surface,
        placement: raw.placement,
        sourceUrl: raw.imageUrl || pageUrl,
        pageUrl,
        svgMarkup: cleanedSvg,
        dataUri: cleanedSvg ? svgToDataUri(cleanedSvg) : undefined,
        imageUrl: raw.imageUrl,
        width: raw.width,
        height: raw.height,
        alt: raw.alt,
        backgroundHex: bgClassified.backgroundHex,
      };
      return {
        candidate,
        rawScore: raw.score,
        canonicalRank: rankLogoCandidate(candidate, siteStems, raw.score),
      };
    })
    .filter(({ candidate, rawScore }) => {
      if (candidate.kind === "favicon") return true;
      if (isLogoAssetBlocked(candidate, siteStems)) return false;
      // Reject unverified low-score footer images that do not match the brand
      if (candidate.placement === "footer" && !isVerifiedSecondaryBrandLogo(candidate, siteStems, rawScore)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.canonicalRank - a.canonicalRank);

  for (const item of preparedLogos) {
    const { candidate, rawScore, canonicalRank } = item;
    const dedupeKey =
      candidate.kind === "svg"
        ? `svg:${candidate.surface}:${(candidate.svgMarkup ?? "").slice(0, 140)}`
        : `${candidate.kind}:${candidate.surface}:${candidate.imageUrl ?? ""}`;
    if (seenLogoKey.has(dedupeKey)) continue;
    seenLogoKey.add(dedupeKey);
    candidate.id = `logo-${logoIdx++}`;
    rankedLogos.push({ logo: candidate, rawScore, canonicalRank });
  }

  const logoList = rankedLogos.map((r) => r.logo);
  const nonFavicons = rankedLogos.filter((r) => r.logo.kind !== "favicon" && r.logo.placement !== "meta");
  const primaryEntry = nonFavicons[0];

  const pickVerifiedOpposite = (surface: Exclude<LogoSurface, "unknown">): ExtractedLogo | undefined => {
    const eligible = nonFavicons.filter(
      (r) => r.logo.surface === surface && isVerifiedSecondaryBrandLogo(r.logo, siteStems, r.rawScore)
    );
    return (
      eligible.find((r) => r.logo.kind === "svg" || isSvgAssetUrl(r.logo.imageUrl))?.logo ??
      eligible[0]?.logo
    );
  };

  let onDark: ExtractedLogo | undefined;
  let onLight: ExtractedLogo | undefined;
  if (primaryEntry) {
    if (primaryEntry.logo.surface === "dark") {
      onDark = primaryEntry.logo;
      onLight = pickVerifiedOpposite("light");
    } else {
      onLight = primaryEntry.logo;
      onDark = pickVerifiedOpposite("dark");
    }
  }
  const mark = logoList.find((l) => l.kind === "favicon");

  // 2. Aggregate Buttons (with semantic roles, placement & sizes) so filled CTA fills inform primary color election
  const colorHelpers = { parseCssColorToRgb, rgbToHex, colorSaturation };
  const buttons = aggregateButtons(rawPages, colorHelpers);

  // 3. Aggregate Colors across all pages + canonical logo SVGs + filled CTA buttons
  const colorMap = new Map<
    string,
    {
      rgb: [number, number, number];
      occurrences: number;
      areaWeight: number;
      usages: Set<string>;
      btnScore: number;
      logoScore: number;
      ctaScore: number;
    }
  >();

  const ensureColorEntry = (rgb: [number, number, number]) => {
    const hex = rgbToHex(rgb);
    let entry = colorMap.get(hex);
    if (!entry) {
      entry = {
        rgb,
        occurrences: 0,
        areaWeight: 0,
        usages: new Set<string>(),
        btnScore: 0,
        logoScore: 0,
        ctaScore: 0,
      };
      colorMap.set(hex, entry);
    }
    return { hex, entry };
  };

  for (const page of rawPages) {
    for (const sample of page.colors) {
      const rgb = parseCssColorToRgb(sample.cssColor);
      if (!rgb) continue;
      const { entry } = ensureColorEntry(rgb);
      entry.occurrences += 1;
      entry.areaWeight += Math.max(1, sample.area);
      entry.usages.add(sample.usage);
      if (sample.usage === "button-bg") entry.btnScore += 5;
    }
  }

  // Feed chromatic brand colors painted inside canonical brand SVGs (e.g. Stripe #533AFD, Leica #E20612, Festool #23AA08)
  for (const logo of [onLight, onDark, mark]) {
    if (!logo?.svgMarkup) continue;
    for (const hex of extractPaintedSvgHexes(logo.svgMarkup)) {
      const rgb = parseCssColorToRgb(hex);
      if (!rgb || !isChromaticBrandColor(rgb)) continue;
      const { entry } = ensureColorEntry(rgb);
      entry.occurrences = Math.max(entry.occurrences, 2);
      entry.logoScore += logo === mark ? 3 : 8;
    }
  }

  // Feed filled primary CTA buttons (e.g. SIXT #FF5000, Liebherr #FFD000, Monocle #FFC500, Stripe #533AFD)
  for (const btn of buttons) {
    if (!btn.backgroundHex || btn.backgroundHex === "transparent") continue;
    const rgb = parseCssColorToRgb(btn.backgroundHex);
    if (!rgb) continue;
    const isPrimaryCta = btn.role === "primary-cta" || btn.variant === "primary";
    if (!isPrimaryCta) continue;
    const { entry } = ensureColorEntry(rgb);
    entry.occurrences = Math.max(entry.occurrences, btn.count);
    entry.ctaScore += Math.max(1, btn.count) * 4;
    entry.btnScore += Math.max(1, btn.count) * 5;
    entry.usages.add("button-bg");
  }

  const allEntries = [...colorMap.entries()];
  const bgCandidates = [...allEntries].filter(([, v]) => v.usages.has("background"));
  // Prefer neutral canvas backgrounds over saturated brand hero banners (prevents BMW #1C69D4 / Substack #FF6719 as bg)
  const neutralBgSorted = bgCandidates
    .filter(([, v]) => colorChroma(v.rgb) < 0.16)
    .sort((a, b) => b[1].areaWeight - a[1].areaWeight);
  const bgSorted =
    neutralBgSorted.length > 0
      ? [
          ...neutralBgSorted,
          ...bgCandidates
            .filter(([, v]) => colorChroma(v.rgb) >= 0.16)
            .sort((a, b) => b[1].areaWeight - a[1].areaWeight),
        ]
      : [...bgCandidates].sort((a, b) => b[1].areaWeight - a[1].areaWeight);

  const textSorted = [...allEntries]
    .filter(([, v]) => v.usages.has("text"))
    .sort((a, b) => b[1].occurrences - a[1].occurrences);
  const BROWSER_DEFAULT_LINKS = new Set(["#0000EE", "#551A8B"]);
  const accentSorted = [...allEntries]
    .filter(([hex, v]) => {
      if (BROWSER_DEFAULT_LINKS.has(hex)) return false;
      const chromatic = isChromaticBrandColor(v.rgb);
      if (chromatic) {
        // Ignore isolated 1-2 occurrence chromatic outliers unless backed by a logo, CTA button, or large area
        if (v.occurrences <= 2 && v.logoScore === 0 && v.ctaScore === 0 && v.btnScore === 0 && v.areaWeight < 80_000) {
          return false;
        }
        return true;
      }
      return v.ctaScore > 0 || v.btnScore > 0;
    })
    .sort((a, b) => {
      const scoreOf = (v: (typeof allEntries)[number][1]) => {
        const chromatic = isChromaticBrandColor(v.rgb);
        const hasCta = v.ctaScore > 0 || v.btnScore > 0;
        const hasLogo = v.logoScore > 0;
        const tier =
          chromatic && hasLogo && (hasCta || v.occurrences >= 3)
            ? 45_000_000
            : chromatic && hasCta
              ? 35_000_000
              : chromatic && hasLogo
                ? 25_000_000
                : chromatic
                  ? 15_000_000
                  : 0;
        return tier + v.ctaScore * 200_000 + v.logoScore * 150_000 + v.btnScore * 100_000 + Math.min(v.areaWeight, 2_000_000) + v.occurrences * 2_000;
      };
      return scoreOf(b[1]) - scoreOf(a[1]);
    });

  const colors: ExtractedColor[] = [];
  const usedHex: string[] = [];
  const isUsedOrClose = (hex: string) =>
    usedHex.some((existing) => areColorsPerceptuallyClose(existing, hex));
  const pushColor = (
    item: (typeof allEntries)[number] | undefined,
    role: ExtractedColor["role"],
    sampleUsage: string
  ) => {
    if (!item || isUsedOrClose(item[0])) return;
    usedHex.push(item[0]);
    colors.push({
      hex: item[0],
      role,
      occurrences: item[1].occurrences,
      areaWeight: Math.round(item[1].areaWeight),
      sampleUsage,
    });
  };

  pushColor(bgSorted[0], "background", "Primary page background");
  pushColor(textSorted.find(([h]) => !isUsedOrClose(h)), "foreground", "Primary body text");
  pushColor(accentSorted.find(([h]) => !isUsedOrClose(h)), "primary", "Primary brand & CTA accent");

  // Monochrome brand fallback: never leave `primary` null when real canvas + foreground/CTA tones exist
  if (!colors.some((c) => c.role === "primary") && colors.length > 0) {
    const bgEntry = colors.find((c) => c.role === "background");
    const bgLum = bgEntry ? relativeLuminance(hexToRgb(bgEntry.hex)) : 0.9;
    const monoCta = buttons.find(
      (b) =>
        b.backgroundHex &&
        b.backgroundHex !== "transparent" &&
        (!bgEntry || !areColorsPerceptuallyClose(b.backgroundHex, bgEntry.hex, 8))
    );
    const monoHex =
      monoCta?.backgroundHex ??
      colors.find((c) => c.role === "foreground")?.hex ??
      (bgLum >= 0.5 ? "#111111" : "#FFFFFF");
    if (monoHex && (!bgEntry || !areColorsPerceptuallyClose(monoHex, bgEntry.hex, 8))) {
      colors.push({
        hex: monoHex.toUpperCase(),
        role: "primary",
        occurrences: monoCta?.count ?? 1,
        areaWeight: 50_000,
        sampleUsage: monoCta ? "Primary monochrome CTA tone" : "Primary monochrome brand tone",
      });
    }
  }

  pushColor(accentSorted.find(([h]) => !isUsedOrClose(h)), "accent", "Secondary brand highlight");
  pushColor(bgSorted.find(([h]) => !isUsedOrClose(h)), "surface", "Card / section surface");
  const borderCandidate = allEntries
    .filter(([h, v]) => !isUsedOrClose(h) && v.usages.has("border"))
    .sort((a, b) => b[1].occurrences - a[1].occurrences)[0];
  pushColor(borderCandidate, "border", "Hairline dividers & inputs");

  // 4. Aggregate Typography (filtering out icon fonts & Next.js hash artifacts)
  const typography: ExtractedTypography[] = [];
  const seenRoles = new Set<string>();
  for (const page of rawPages) {
    for (const t of page.typography) {
      if (seenRoles.has(t.role)) continue;
      if (!isUsableFontFamily(t.family)) continue;
      seenRoles.add(t.role);
      typography.push({
        role: t.role,
        family: cleanFontFamily(t.family),
        weight: t.weight,
        size: t.size,
        lineHeight: t.lineHeight,
        letterSpacing: t.letterSpacing,
        sample: t.sample,
      });
    }
  }

  // 5. Radii (global top-4 clean single tokens + component-scoped radii, components & :root CSS variables)
  const radiusCount = new Map<string, number>();
  for (const page of rawPages) {
    for (const r of page.radii) {
      const normalized = normalizeRadiusToken(r);
      if (!isSingleRadiusToken(normalized)) continue;
      radiusCount.set(normalized, (radiusCount.get(normalized) ?? 0) + 1);
    }
  }
  const borderRadii = [...radiusCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([r]) => r);
  const componentRadii = aggregateComponentRadii(rawPages, buttons);
  const components = aggregateComponents(rawPages, colorHelpers);
  const cssVariables = aggregateCssVariables(rawPages);

  // 6. Deduplicate & Rank Brand Images (canonical stem dedup, up to 48 high-signal assets)
  const images: ExtractedImage[] = [];
  const seenImgKey = new Set<string>();
  const canonicalImgKey = (rawUrl: string): string => {
    try {
      const u = new URL(rawUrl);
      const inner = u.searchParams.get("url") || u.searchParams.get("src");
      const target = inner && u.pathname.includes("/_next/image") ? new URL(inner, u.origin) : u;
      return `${target.hostname}${target.pathname}`
        .toLowerCase()
        .replace(/\/w_\d+[^/]*/g, "")
        .replace(/\/(?:fit-in|\d+x\d+)\//g, "/")
        .replace(/\.(?:jpe?g|png|webp|avif)$/i, "")
        .replace(/(?:[-_.]?(?:\d{2,4}x\d{2,4}|\d{3,4}w|@\dx))+$/i, "");
    } catch {
      return rawUrl.toLowerCase();
    }
  };
  const rawImgAll = rawPages
    .flatMap((p) => p.images.map((img) => ({ ...img, pageUrl: p.url })))
    .sort((a, b) => (Number(b.aboveFold) - Number(a.aboveFold)) * 1_000_000 + (b.area - a.area));

  let imgIdx = 1;
  for (const img of rawImgAll) {
    const key = canonicalImgKey(img.url);
    if (seenImgKey.has(key)) continue;
    seenImgKey.add(key);
    images.push({
      id: `img-${imgIdx++}`,
      url: img.url,
      pageUrl: img.pageUrl,
      kind: img.kind,
      alt: img.alt,
      width: img.width,
      height: img.height,
      aboveFold: img.aboveFold,
    });
    if (images.length >= 48) break;
  }

  // 6a. Deduplicate Favicons & App Icons (up to 12 unique assets)
  const favicons: ExtractedFavicon[] = [];
  const seenFavUrl = new Set<string>();
  let favIdx = 1;
  for (const page of rawPages) {
    for (const fav of page.favicons ?? []) {
      if (!fav.url || seenFavUrl.has(fav.url)) continue;
      seenFavUrl.add(fav.url);
      favicons.push({
        id: `favicon-${favIdx++}`,
        url: fav.url,
        rel: fav.rel || "icon",
        ...(fav.sizes ? { sizes: fav.sizes } : {}),
        ...(fav.mimeType ? { mimeType: fav.mimeType } : {}),
      });
      if (favicons.length >= 12) break;
    }
    if (favicons.length >= 12) break;
  }

  // 7. Confidence & Adaptive Onboarding Questions (only ask when needed!)
  let confidence = 40;
  if (colors.length >= 4) confidence += 20;
  if (typography.length >= 2) confidence += 15;
  if (onDark || onLight) confidence += 15;
  if (onDark && onLight) confidence += 5;
  if (images.length >= 2) confidence += 5;

  const questions: OnboardingQuestion[] = [];
  if (!onDark && onLight) {
    questions.push({
      id: "q-dark-logo",
      field: "dark_logo",
      question: "We only found a logo for light backgrounds. How should we handle dark surfaces?",
      reason: "Dark-mode apps and internal tools need a high-contrast logo variant.",
      options: [
        { label: "Auto-invert extracted logo for dark mode", value: "auto-invert" },
        { label: "Upload a custom dark-surface SVG", value: "upload" },
      ],
    });
  } else if (!onLight && onDark) {
    questions.push({
      id: "q-light-logo",
      field: "light_logo",
      question: "We only found a logo for dark backgrounds. How should we handle light surfaces?",
      reason: "Light-mode customer pages and documents need a dark wordmark variant.",
      options: [
        { label: "Auto-invert extracted logo for light mode", value: "auto-invert" },
        { label: "Upload a custom light-surface SVG", value: "upload" },
      ],
    });
  } else if (!onDark && !onLight) {
    questions.push({
      id: "q-missing-logos",
      field: "dark_logo",
      question: "No header or footer logo could be extracted automatically. Upload your brand SVG?",
      reason: "Agents need verified SVG logos so they do not hallucinate placeholders.",
      options: [
        { label: "Upload SVG logo(s)", value: "upload" },
        { label: "Use wordmark text fallback for now", value: "text-fallback" },
      ],
    });
  }

  // Only ask about internal tooling if we crawled a light public site (most common gap)
  const primaryBg = colors.find((c) => c.role === "background");
  const isLightSite = primaryBg ? relativeLuminance(hexToRgb(primaryBg.hex)) > 0.5 : true;
  if (isLightSite) {
    questions.push({
      id: "q-internal-theme",
      field: "internal_tooling_theme",
      question: "Your public site is light-mode. Should internal tooling default to dark operator UI?",
      reason: "Public brand sites rarely define internal tool surfaces.",
      options: [
        { label: "Dark compact operator UI (Recommended)", value: "dark-compact" },
        { label: "Match public light theme", value: "match-public" },
      ],
    });
  }

  // 6b. Deduplicate UI Icons & summarize dominant icon style
  const icons: ExtractedIconSample[] = [];
  const seenIconMarkup = new Set<string>();
  const styleCounts: Record<"filled" | "outlined" | "mixed", number> = { filled: 0, outlined: 0, mixed: 0 };
  const iconColorCounts = new Map<string, number>();
  let iconIdx = 1;
  for (const page of rawPages) {
    for (const ic of page.icons ?? []) {
      const key = ic.svgMarkup.slice(0, 120);
      if (seenIconMarkup.has(key)) continue;
      seenIconMarkup.add(key);
      const rgb = parseCssColorToRgb(ic.colorCss);
      const colorHex = rgb ? rgbToHex(rgb) : undefined;
      styleCounts[ic.style] += 1;
      if (colorHex) iconColorCounts.set(colorHex, (iconColorCounts.get(colorHex) ?? 0) + 1);
      if (icons.length < 32) {
        icons.push({
          id: `icon-${iconIdx++}`,
          name: ic.name,
          svgMarkup: ensureStandaloneSvg(ic.svgMarkup),
          style: ic.style,
          colorHex,
          width: ic.width,
          height: ic.height,
        });
      }
    }
  }
  const totalIcons = styleCounts.filled + styleCounts.outlined + styleCounts.mixed;
  const detectedLibrary = detectIconLibrary(rawPages);
  const iconStyle: IconStyleSummary | undefined =
    totalIcons > 0 || detectedLibrary
      ? {
          style:
            totalIcons === 0
              ? "outlined"
              : styleCounts.filled >= styleCounts.outlined && styleCounts.filled >= styleCounts.mixed
                ? "filled"
                : styleCounts.outlined >= styleCounts.mixed
                  ? "outlined"
                  : "mixed",
          dominantColorHex: [...iconColorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0],
          count: totalIcons,
          ...(detectedLibrary ?? {}),
        }
      : undefined;

  const fontStylesheetUrls = Array.from(
    new Set(rawPages.flatMap((p) => p.fontStylesheetUrls ?? []))
  ).slice(0, 6);

  return {
    url: rootUrl.toString(),
    domain,
    brandName,
    tagline,
    extractedAt: new Date().toISOString(),
    durationMs,
    pagesCrawled: summaries,
    logos: {
      onDark,
      onLight,
      mark,
      all: logoList.slice(0, 12),
    },
    colors,
    typography,
    buttons,
    spacing: {
      baseUnitPx: 8,
      borderRadii: borderRadii.length ? borderRadii : ["8px"],
    },
    images,
    ...(favicons.length > 0 ? { favicons } : {}),
    icons: icons.length > 0 ? icons : undefined,
    iconStyle,
    componentRadii,
    components,
    cssVariables,
    ...(fontStylesheetUrls.length ? { fontStylesheetUrls } : {}),
    confidence: Math.min(100, confidence),
    questions,
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}
