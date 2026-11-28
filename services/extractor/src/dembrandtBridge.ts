import type { Browser } from "playwright-core";
import { extractBranding } from "dembrandt/extractors";
import { toDtcgTokens } from "dembrandt/dtcg-export";
import { generateDesignMd } from "dembrandt/markdown";
import type { BrandingResult, Spinner } from "dembrandt/types";
import type {
  ExtractedBrandData,
  ExtractedButton,
  ExtractedColor,
  ExtractedConstraints,
  ExtractedTypography,
  WcagSummary,
} from "@qontext/schema";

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

function isSaturatedBrandColor(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const sat = max === 0 ? 0 : chroma / max;
  return chroma >= 0.14 && sat >= 0.28;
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
    if (!hex || seen.has(hex)) continue;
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
    if (!hex || seen.has(hex)) continue;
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

  return {
    ...base,
    brandName: dembrandt.siteName?.trim() || base.brandName,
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

function withHardTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`dembrandt timeout (${ms}ms)`)), ms)),
  ]);
}

export async function runDembrandtOnBrowser(
  browser: Browser,
  url: string,
  opts: { includeDarkMode?: boolean; timeoutMs?: number } = {}
): Promise<DembrandtRunOutput | null> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const hardCapMs = Math.max(55_000, timeoutMs + 35_000);
  try {
    const primary = await withHardTimeout(
      extractBranding(url, NOOP_SPINNER, browser as never, { wcag: true, reveal: false, navigationTimeout: timeoutMs }),
      hardCapMs
    );
    const darkMode = opts.includeDarkMode
      ? await withHardTimeout(
          extractBranding(url, NOOP_SPINNER, browser as never, { darkMode: true, reveal: false, navigationTimeout: timeoutMs }),
          hardCapMs
        ).catch(() => null)
      : null;
    return { primary, darkMode };
  } catch {
    return null;
  }
}
