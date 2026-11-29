import type { Browser } from "playwright-core";
import { extractBranding } from "dembrandt/extractors";
import { toDtcgTokens } from "dembrandt/dtcg-export";
import { generateDesignMd } from "dembrandt/markdown";
import type { BrandingResult, Favicon, Logo, Spinner } from "dembrandt/types";
import type {
  ExtractedBrandData,
  ExtractedButton,
  ExtractedColor,
  ExtractedConstraints,
  ExtractedLogo,
  ExtractedTypography,
  LogoSurface,
  WcagSummary,
} from "@qontext/schema";
import { deriveBrandName } from "./aggregate";
import { isInterstitialTitle } from "./httpFallback";
import {
  buildLogoAssetBlob,
  extractSiteStems,
  extractSvgMetaText,
  extractUrlPathForMatching,
  isLikelyThirdPartyBrandAlt,
  isLogoAssetBlocked,
  isNonBrandLogoAsset,
  isSvgAssetUrl,
  isVerifiedSecondaryBrandLogo,
  matchesSiteStems,
  rankLogoCandidate,
} from "./logoFilter";
import { ensureStandaloneSvg, inferSurfaceFromSvg, svgToDataUri } from "./logoSvg";

const NOOP_SPINNER: Spinner = {
  start() { return this; },
  stop() { return this; },
  succeed() { return this; },
  fail() { return this; },
  warn() { return this; },
  info() { return this; },
};

export interface DembrandtRunOutput {
  primary: BrandingResult;
  darkMode?: BrandingResult | null;
}

export interface DembrandtEnrichOptions {
  includeDesignMd?: boolean;
  includeDtcg?: boolean;
  darkModeResult?: BrandingResult | null;
}

function normalizeHex(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const short = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (short?.[1]) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const full = trimmed.match(/^#([0-9a-f]{6})$/i);
  return full?.[1] ? `#${full[1].toUpperCase()}` : null;
}

function parsePx(raw: string | number | undefined): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)\s*px$/i);
  const val = m?.[1] ? Number(m[1]) : NaN;
  return Number.isFinite(val) ? Math.round(val) : null;
}

function isSinglePxRadius(raw: string | undefined): boolean {
  if (!raw) return false;
  return /^\d+(?:\.\d+)?\s*px$/i.test(raw.trim());
}

const BROWSER_DEFAULT_LINK_HEXES = new Set(["#0000EE", "#551A8B"]);

function isSaturatedBrandColor(hex: string): boolean {
  if (BROWSER_DEFAULT_LINK_HEXES.has(hex.toUpperCase())) return false;
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const sat = max === 0 ? 0 : chroma / max;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return chroma >= 0.18 && sat >= 0.30 && lum >= 0.03 && lum <= 0.88;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function mapDembrandtColors(result: BrandingResult): ExtractedColor[] {
  const out: ExtractedColor[] = [];
  const seen = new Set<string>();
  const semantic = result.colors?.semantic ?? {};
  const palette = result.colors?.palette ?? [];

  const roleMap: Array<[string, ExtractedColor["role"], string]> = [
    ["background", "background", "Dembrandt semantic background"],
    ["surface", "surface", "Dembrandt semantic surface"],
    ["text", "foreground", "Dembrandt semantic text"],
    ["textPrimary", "foreground", "Dembrandt semantic text"],
    ["foreground", "foreground", "Dembrandt semantic foreground"],
    ["primary", "primary", "Dembrandt semantic primary"],
    ["secondary", "secondary", "Dembrandt semantic secondary"],
    ["accent", "accent", "Dembrandt semantic accent"],
    ["border", "border", "Dembrandt semantic border"],
  ];

  for (const [key, role, usage] of roleMap) {
    const hex = normalizeHex(semantic[key]);
    if (!hex || seen.has(hex) || BROWSER_DEFAULT_LINK_HEXES.has(hex)) continue;
    seen.add(hex);
    const match = palette.find((p) => normalizeHex(p.normalized) === hex);
    out.push({
      hex,
      role,
      occurrences: match?.count ?? 1,
      areaWeight: Math.round((match?.score ?? match?.count ?? 1) * 100),
      sampleUsage: match?.tokens?.length ? `${usage} (${match.tokens[0]})` : usage,
    });
  }

  for (const p of palette) {
    if (out.length >= 8) break;
    const hex = normalizeHex(p.normalized);
    if (!hex || seen.has(hex) || BROWSER_DEFAULT_LINK_HEXES.has(hex)) continue;
    seen.add(hex);
    const role: ExtractedColor["role"] =
      p.role === "accent"
        ? out.some((c) => c.role === "primary")
          ? "accent"
          : "primary"
        : p.role === "surface"
          ? "surface"
          : "secondary";
    out.push({
      hex,
      role,
      occurrences: p.count ?? 1,
      areaWeight: Math.round((p.score ?? p.count ?? 1) * 100),
      sampleUsage: p.tokens?.length ? `CSS token ${p.tokens[0]}` : "Dembrandt palette",
    });
  }

  return out;
}

/**
 * Derives numeric control constraints (`controlHeight`, `controlRadius`) directly
 * compatible with `packages/agent-kit/src/measure.mjs` (`subLayer.constraints`).
 */
export function deriveControlConstraints(
  dembrandt: BrandingResult | null | undefined,
  fallbackButtons: ExtractedButton[] = [],
  fallbackRadii: string[] = []
): ExtractedConstraints {
  const heights: number[] = [];
  const radii: number[] = [];

  if (dembrandt?.components) {
    for (const btn of dembrandt.components.buttons ?? []) {
      const h = btn.box?.height ?? btn.box?.derivedHeight;
      if (typeof h === "number" && h >= 20 && h <= 80) heights.push(Math.round(h));
      const r = parsePx(btn.states?.default?.borderRadius);
      if (r !== null && r >= 0 && r <= 32) radii.push(r);
    }

    const inputs = Array.isArray(dembrandt.components.inputs)
      ? dembrandt.components.inputs
      : dembrandt.components.inputs?.text ?? [];
    for (const inp of inputs) {
      const h = inp.box?.height ?? inp.box?.derivedHeight;
      if (typeof h === "number" && h >= 20 && h <= 80) heights.push(Math.round(h));
      const r = parsePx(inp.borderRadius ?? inp.states?.default?.borderRadius);
      if (r !== null && r >= 0 && r <= 32) radii.push(r);
    }
  }

  if (radii.length === 0) {
    for (const rv of dembrandt?.borderRadius?.values ?? []) {
      const r = parsePx(rv.value);
      if (r !== null && r >= 0 && r <= 32) radii.push(r);
    }
  }

  if (radii.length === 0) {
    for (const btn of fallbackButtons) {
      const r = parsePx(btn.borderRadius);
      if (r !== null && r >= 0 && r <= 32) radii.push(r);
    }
    for (const raw of fallbackRadii) {
      const r = parsePx(raw);
      if (r !== null && r >= 0 && r <= 32) radii.push(r);
    }
  }

  const constraints: ExtractedConstraints = {};
  if (heights.length > 0) {
    constraints.controlHeight = {
      min: Math.min(...heights),
      max: Math.max(...heights),
    };
  }
  if (radii.length > 0) {
    constraints.controlRadius = {
      min: Math.min(...radii),
      max: Math.max(...radii),
    };
  }
  return constraints;
}

function mapDembrandtTypography(result: BrandingResult): ExtractedTypography[] {
  const out: ExtractedTypography[] = [];
  const seenRoles = new Set<string>();
  for (const s of result.typography?.styles ?? []) {
    const ctx = (s.context ?? "").toLowerCase();
    const role: ExtractedTypography["role"] =
      ctx.includes("display") ? "display"
      : ctx.includes("heading") || ctx.includes("h1") || ctx.includes("h2") ? "heading"
      : ctx.includes("button") ? "button"
      : ctx.includes("mono") || ctx.includes("code") ? "mono"
      : "body";
    if (seenRoles.has(role) || !s.family) continue;
    seenRoles.add(role);
    out.push({
      role,
      family: s.family.split(",")[0]?.replace(/["']/g, "").trim() || s.family,
      weight: String(s.weight ?? "400"),
      size: s.size || "16px",
      lineHeight: s.lineHeight || "normal",
      letterSpacing: s.letterSpacing || "normal",
      sample: role,
    });
  }
  return out;
}

function summarizeWcag(result: BrandingResult): WcagSummary | undefined {
  const pairs = result.wcag;
  if (!pairs || pairs.length === 0) return undefined;
  const passingAA = pairs.filter((p) => p.passAA ?? p.aa).length;
  return { totalPairs: pairs.length, passingAA, failingAA: pairs.length - passingAA };
}

function classifyDembrandtLogoSurface(logo: Logo, cleanedSvg?: string): { surface: LogoSurface; backgroundHex?: string } {
  const bgHex = normalizeHex(logo.background ?? undefined);
  if (cleanedSvg) {
    const inferred = inferSurfaceFromSvg(cleanedSvg);
    if (inferred !== "unknown") {
      return { surface: inferred, backgroundHex: bgHex ?? undefined };
    }
  }
  if (bgHex) {
    return { surface: hexLuminance(bgHex) < 0.32 ? "dark" : "light", backgroundHex: bgHex };
  }
  const colorHex = normalizeHex(logo.color ?? undefined);
  if (colorHex) {
    return { surface: hexLuminance(colorHex) > 0.62 ? "dark" : "light" };
  }
  return { surface: "unknown" };
}

function mapDembrandtLogo(
  logo: Logo,
  pageUrl: string,
  id: string,
  siteStems: string[]
): ExtractedLogo | null {
  const w = Math.round(logo.width ?? 0);
  const h = Math.round(logo.height ?? 0);
  // Filter out generic small icons (<= 28px) and tiny 16–24px square UI glyphs
  if (w > 0 && h > 0 && Math.max(w, h) <= 28) return null;
  if (
    (!w || !h) &&
    /viewBox=["']0\s+0\s+(?:16|18|20|24)\s+(?:16|18|20|24)["']/i.test(logo.markup ?? "")
  ) {
    return null;
  }

  const rawAssetUrl = logo.url && logo.url !== pageUrl ? extractUrlPathForMatching(logo.url) : "";
  const extraMeta = logo as { className?: string; id?: string; title?: string };
  const attrBlob = [
    rawAssetUrl,
    logo.alt,
    logo.ariaLabel,
    extraMeta.className,
    extraMeta.id,
    extraMeta.title,
    extractSvgMetaText(logo.markup),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (isNonBrandLogoAsset(attrBlob, siteStems)) return null;
  if (isLikelyThirdPartyBrandAlt(logo.alt || logo.ariaLabel || "", siteStems)) return null;

  const cleanedSvg =
    logo.markup && /<svg\b/i.test(logo.markup) ? ensureStandaloneSvg(logo.markup) : undefined;
  const kind: ExtractedLogo["kind"] = cleanedSvg ? "svg" : "image";
  const dataUri = cleanedSvg
    ? svgToDataUri(cleanedSvg)
    : logo.dataUri?.startsWith("data:image/")
      ? logo.dataUri
      : undefined;
  const imageUrl = !cleanedSvg && logo.url && /^https?:\/\//i.test(logo.url) ? logo.url : undefined;
  if (!cleanedSvg && !dataUri && !imageUrl) return null;

  const { surface, backgroundHex } = classifyDembrandtLogoSurface(logo, cleanedSvg);
  return {
    id,
    kind,
    surface,
    placement: "header",
    sourceUrl: imageUrl || logo.url || pageUrl,
    pageUrl,
    svgMarkup: cleanedSvg,
    imageUrl,
    dataUri,
    width: w || 120,
    height: h || 32,
    alt: logo.alt || logo.ariaLabel || undefined,
    backgroundHex,
  };
}

function mapDembrandtFavicon(favicons: Favicon[] | undefined, pageUrl: string): ExtractedLogo | undefined {
  if (!favicons || favicons.length === 0) return undefined;
  const best =
    favicons.find((f) => /svg/i.test(f.url) || f.dataUri?.startsWith("data:image/svg+xml")) ??
    favicons.find((f) => /apple-touch-icon/i.test(f.type)) ??
    favicons.find((f) => /icon/i.test(f.type)) ??
    favicons[0];
  if (!best?.url) return undefined;
  return {
    id: "logo-dembrandt-favicon",
    kind: "favicon",
    surface: "unknown",
    placement: "meta",
    sourceUrl: best.url,
    pageUrl,
    imageUrl: best.url,
    dataUri: best.dataUri?.startsWith("data:image/") ? best.dataUri : undefined,
    width: 32,
    height: 32,
    alt: "Site icon",
  };
}

function mergeDembrandtLogos(base: ExtractedBrandData, dembrandt: BrandingResult): ExtractedBrandData["logos"] {
  const siteStems = extractSiteStems(base.url || base.domain);
  const demCandidates: Array<{ logo: ExtractedLogo; isPrimary: boolean }> = [];
  let idx = 1;
  if (dembrandt.logo) {
    const mapped = mapDembrandtLogo(dembrandt.logo, base.url, `logo-dem-${idx++}`, siteStems);
    if (mapped) demCandidates.push({ logo: mapped, isPrimary: true });
  }
  for (const item of dembrandt.logoInstances ?? []) {
    const mapped = mapDembrandtLogo(item, base.url, `logo-dem-${idx++}`, siteStems);
    if (mapped) demCandidates.push({ logo: mapped, isPrimary: false });
  }

  const isCleanBase = (logo: ExtractedLogo | undefined): logo is ExtractedLogo =>
    Boolean(logo && (logo.kind === "favicon" || !isLogoAssetBlocked(logo, siteStems)));

  const baseOnLight = isCleanBase(base.logos.onLight) ? base.logos.onLight : undefined;
  const baseOnDark = isCleanBase(base.logos.onDark) ? base.logos.onDark : undefined;
  const hasCanonicalBase = Boolean(baseOnDark || baseOnLight);

  const all: ExtractedLogo[] = [];
  const trustMap = new Map<ExtractedLogo, { score: number; fromDemInstance: boolean }>();
  const seen = new Set<string>();
  const pushUnique = (logo: ExtractedLogo | undefined, score: number, fromDemInstance = false) => {
    if (!logo) return;
    if (logo.kind !== "favicon" && isLogoAssetBlocked(logo, siteStems)) return;
    const key = logo.svgMarkup
      ? `svg:${logo.surface}:${logo.svgMarkup.slice(0, 120)}`
      : `${logo.kind}:${logo.surface}:${logo.imageUrl || logo.sourceUrl}`;
    if (seen.has(key)) return;
    seen.add(key);
    all.push(logo);
    trustMap.set(logo, { score, fromDemInstance });
  };

  // Prefer verified Playwright home-link logos first, then clean dembrandt candidates
  pushUnique(baseOnLight, 120);
  pushUnique(baseOnDark, 120);
  for (const { logo, isPrimary } of demCandidates) {
    pushUnique(logo, isPrimary ? 80 : 55, !isPrimary);
  }
  for (const l of base.logos.all) {
    pushUnique(l, l.placement === "header" ? 85 : 40);
  }

  const pickVerifiedForSurface = (surface: LogoSurface): ExtractedLogo | undefined => {
    const eligible = all
      .filter((l) => {
        if (l.surface !== surface || l.kind === "favicon" || l.placement === "meta") return false;
        if (!hasCanonicalBase) return true;
        const meta = trustMap.get(l);
        if (!isVerifiedSecondaryBrandLogo(l, siteStems, meta?.score)) return false;
        // When a canonical brand logo already exists, never let a generic dembrandt logoInstance
        // without a brand-stem match pollute the opposite surface slot.
        if (meta?.fromDemInstance) {
          return matchesSiteStems(buildLogoAssetBlob(l), siteStems);
        }
        return true;
      })
      .sort((a, b) => {
        const scoreA = rankLogoCandidate(a, siteStems, trustMap.get(a)?.score ?? 60);
        const scoreB = rankLogoCandidate(b, siteStems, trustMap.get(b)?.score ?? 60);
        return scoreB - scoreA;
      });
    return eligible.find((l) => l.kind === "svg" || isSvgAssetUrl(l.imageUrl)) ?? eligible[0];
  };

  let onDark = baseOnDark ?? pickVerifiedForSurface("dark");
  let onLight = baseOnLight ?? pickVerifiedForSurface("light");
  if (!onDark && !onLight) {
    const fallback = all
      .filter((l) => l.kind !== "favicon" && l.placement !== "meta")
      .sort(
        (a, b) =>
          rankLogoCandidate(b, siteStems, trustMap.get(b)?.score ?? 60) -
          rankLogoCandidate(a, siteStems, trustMap.get(a)?.score ?? 60)
      )[0];
    if (fallback) {
      if (fallback.surface === "dark") onDark = fallback;
      else onLight = fallback;
    }
  }

  const demFavicon = mapDembrandtFavicon(dembrandt.favicons, base.url);
  const mark = base.logos.mark?.dataUri ? base.logos.mark : (demFavicon ?? base.logos.mark);
  if (mark) pushUnique(mark, 15);

  return {
    onDark,
    onLight,
    mark,
    all: all.slice(0, 12),
  };
}

export function enrichBrandDataWithDembrandt(
  base: ExtractedBrandData,
  dembrandt: BrandingResult,
  opts: DembrandtEnrichOptions = {}
): ExtractedBrandData {
  const demColors = mapDembrandtColors(dembrandt);
  const mergedColors: ExtractedColor[] = [];
  const usedHex = new Set<string>();
  const pushUnique = (c: ExtractedColor | undefined) => {
    if (!c || usedHex.has(c.hex)) return;
    usedHex.add(c.hex);
    mergedColors.push({ ...c });
  };

  // Always preserve a verified background & foreground first so dembrandt's 8-color cap never drops them.
  pushUnique(demColors.find((c) => c.role === "background") ?? base.colors.find((c) => c.role === "background"));
  pushUnique(demColors.find((c) => c.role === "foreground") ?? base.colors.find((c) => c.role === "foreground"));

  for (const c of demColors) {
    if (mergedColors.length >= 8) break;
    pushUnique(c);
  }
  for (const c of base.colors) {
    if (mergedColors.length >= 8) break;
    pushUnique(c);
  }

  // Prevent desaturated slate/text grays from hijacking `primary` when a saturated CTA or brand accent exists.
  const currentPrimary = mergedColors.find((c) => c.role === "primary");
  if (!currentPrimary || !isSaturatedBrandColor(currentPrimary.hex)) {
    const filledBtnHex = base.buttons.find(
      (b) => b.variant === "primary" && b.backgroundHex.startsWith("#") && isSaturatedBrandColor(b.backgroundHex)
    )?.backgroundHex;
    const betterPrimary =
      (filledBtnHex ? mergedColors.find((c) => c.hex === filledBtnHex) : undefined) ??
      mergedColors.find((c) => (c.role === "accent" || c.role === "secondary") && isSaturatedBrandColor(c.hex)) ??
      base.colors.find((c) => (c.role === "primary" || c.role === "accent") && isSaturatedBrandColor(c.hex));

    if (betterPrimary) {
      if (currentPrimary && currentPrimary.hex !== betterPrimary.hex) {
        currentPrimary.role = hexLuminance(currentPrimary.hex) < 0.35 ? "foreground" : "secondary";
      }
      const inMerged = mergedColors.find((c) => c.hex === betterPrimary.hex);
      if (inMerged) {
        inMerged.role = "primary";
      } else {
        if (mergedColors.length >= 8) mergedColors.pop();
        mergedColors.push({ ...betterPrimary, role: "primary" });
      }
    }
  }

  const baseUnitPx =
    dembrandt.spacing?.scaleType === "base-4" ? 4
    : dembrandt.spacing?.scaleType === "base-8" ? 8
    : base.spacing.baseUnitPx;

  const demRadii = (dembrandt.borderRadius?.values ?? [])
    .map((v) => v.value?.trim())
    .filter((v): v is string => isSinglePxRadius(v))
    .slice(0, 4);

  const cleanBaseRadii = base.spacing.borderRadii.filter((v) => isSinglePxRadius(v));
  const mergedRadii =
    demRadii.length > 0 ? demRadii : cleanBaseRadii.length > 0 ? cleanBaseRadii : base.spacing.borderRadii;

  const mergedTypography = base.typography.length > 0 ? base.typography : mapDembrandtTypography(dembrandt);
  const mergedLogos = mergeDembrandtLogos(base, dembrandt);
  const constraints = deriveControlConstraints(dembrandt, base.buttons, mergedRadii);
  const frameworks = (dembrandt.frameworks ?? []).map((f) => (f.version ? `${f.name} ${f.version}` : f.name));
  const wcag = summarizeWcag(dembrandt);

  let designMd: string | undefined;
  if (opts.includeDesignMd !== false) {
    try { designMd = generateDesignMd(dembrandt); } catch { designMd = undefined; }
  }
  let dtcgTokens: Record<string, unknown> | undefined;
  if (opts.includeDtcg !== false) {
    try { dtcgTokens = toDtcgTokens(dembrandt); } catch { dtcgTokens = undefined; }
  }
  const darkModeColors = opts.darkModeResult ? mapDembrandtColors(opts.darkModeResult) : undefined;

  const demSiteName = dembrandt.siteName?.trim();
  const safeBrandName =
    demSiteName && !isInterstitialTitle(demSiteName)
      ? deriveBrandName(base.domain, demSiteName, demSiteName)
      : base.brandName;

  return {
    ...base,
    brandName: safeBrandName || base.brandName,
    logos: mergedLogos,
    colors: mergedColors.length > 0 ? mergedColors : base.colors,
    typography: mergedTypography,
    spacing: { baseUnitPx, borderRadii: mergedRadii },
    confidence: Math.min(100, base.confidence + (demColors.length >= 3 ? 10 : 5)),
    extractorEngine: "dembrandt+playwright",
    designMd,
    dtcgTokens,
    constraints: Object.keys(constraints).length > 0 ? constraints : undefined,
    frameworks: frameworks.length > 0 ? frameworks : undefined,
    wcag,
    darkModeColors: darkModeColors?.length ? darkModeColors : undefined,
  };
}

export const DEFAULT_DEMBRANDT_NAV_TIMEOUT_MS = 10_000;
export const MAX_DEMBRANDT_HARD_CAP_MS = 14_000;

export function computeDembrandtHardCapMs(timeoutMs = DEFAULT_DEMBRANDT_NAV_TIMEOUT_MS): number {
  return Math.min(MAX_DEMBRANDT_HARD_CAP_MS, Math.max(8_000, timeoutMs + 2_000));
}

export function withHardTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`dembrandt timeout (${ms}ms)`)), ms);
  });
  // Suppress late unhandled rejections if the underlying promise rejects after timeout
  promise.catch(() => undefined);
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export async function runDembrandtOnBrowser(
  browser: Browser,
  url: string,
  opts: { includeDarkMode?: boolean; timeoutMs?: number } = {}
): Promise<DembrandtRunOutput | null> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_DEMBRANDT_NAV_TIMEOUT_MS;
  const hardCapMs = computeDembrandtHardCapMs(timeoutMs);
  const startedAt = Date.now();
  const existingContexts = new Set(browser.contexts());
  const cleanupLeakedContexts = async () => {
    const leaked = browser.contexts().filter((ctx) => !existingContexts.has(ctx));
    await Promise.all(leaked.map((ctx) => ctx.close().catch(() => undefined)));
  };
  try {
    const primary = await withHardTimeout(
      extractBranding(url, NOOP_SPINNER, browser as never, { wcag: true, reveal: false, navigationTimeout: timeoutMs }),
      hardCapMs
    );
    const remainingMs = hardCapMs - (Date.now() - startedAt);
    const darkMode =
      opts.includeDarkMode && remainingMs >= 3_000
        ? await withHardTimeout(
            extractBranding(url, NOOP_SPINNER, browser as never, {
              darkMode: true,
              reveal: false,
              navigationTimeout: Math.min(timeoutMs, remainingMs),
            }),
            remainingMs
          ).catch(() => null)
        : null;
    return { primary, darkMode };
  } catch {
    await cleanupLeakedContexts();
    return null;
  } finally {
    await cleanupLeakedContexts();
  }
}
