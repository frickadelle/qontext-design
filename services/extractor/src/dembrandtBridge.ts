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
  WcagSummary,
} from "@qontext/schema";

const NOOP_SPINNER: Spinner = {
  start() {
    return this;
  },
  stop() {
    return this;
  },
  succeed() {
    return this;
  },
  fail() {
    return this;
  },
  warn() {
    return this;
  },
  info() {
    return this;
  },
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
  if (full?.[1]) return `#${full[1].toUpperCase()}`;
  return null;
}

function parsePx(raw: string | number | undefined): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)\s*px$/i);
  if (!m?.[1]) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) ? Math.round(val) : null;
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

function summarizeWcag(result: BrandingResult): WcagSummary | undefined {
  const pairs = result.wcag;
  if (!pairs || pairs.length === 0) return undefined;
  let passingAA = 0;
  for (const pair of pairs) {
    if (pair.passAA ?? pair.aa) passingAA += 1;
  }
  return {
    totalPairs: pairs.length,
    passingAA,
    failingAA: pairs.length - passingAA,
  };
}

/**
 * Enriches multi-page Playwright extraction (logos, hero images, archetypes)
 * with dembrandt's semantic tokens, DESIGN.md (v0.4), W3C DTCG (2025.10),
 * control constraints for agent-kit, frameworks, and WCAG audit.
 */
export function enrichBrandDataWithDembrandt(
  base: ExtractedBrandData,
  dembrandt: BrandingResult,
  opts: DembrandtEnrichOptions = {}
): ExtractedBrandData {
  const demColors = mapDembrandtColors(dembrandt);
  const mergedColors: ExtractedColor[] = [...demColors];
  const usedHex = new Set(demColors.map((c) => c.hex));
  for (const c of base.colors) {
    if (mergedColors.length >= 8) break;
    if (!usedHex.has(c.hex)) {
      usedHex.add(c.hex);
      mergedColors.push(c);
    }
  }

  const baseUnitPx =
    dembrandt.spacing?.scaleType === "base-4"
      ? 4
      : dembrandt.spacing?.scaleType === "base-8"
        ? 8
        : base.spacing.baseUnitPx;

  const demRadii = (dembrandt.borderRadius?.values ?? [])
    .slice(0, 4)
    .map((v) => v.value)
    .filter(Boolean);

  const constraints = deriveControlConstraints(dembrandt, base.buttons, demRadii.length ? demRadii : base.spacing.borderRadii);
  const frameworks = (dembrandt.frameworks ?? []).map((f) => (f.version ? `${f.name} ${f.version}` : f.name));
  const wcag = summarizeWcag(dembrandt);

  let designMd: string | undefined;
  if (opts.includeDesignMd !== false) {
    try {
      designMd = generateDesignMd(dembrandt);
    } catch {
      designMd = undefined;
    }
  }

  let dtcgTokens: Record<string, unknown> | undefined;
  if (opts.includeDtcg !== false) {
    try {
      dtcgTokens = toDtcgTokens(dembrandt);
    } catch {
      dtcgTokens = undefined;
    }
  }

  const darkModeColors = opts.darkModeResult ? mapDembrandtColors(opts.darkModeResult) : undefined;

  return {
    ...base,
    brandName: dembrandt.siteName?.trim() || base.brandName,
    colors: mergedColors.length > 0 ? mergedColors : base.colors,
    spacing: {
      baseUnitPx,
      borderRadii: demRadii.length > 0 ? demRadii : base.spacing.borderRadii,
    },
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

/**
 * Runs dembrandt's extractor directly against our already-launched Playwright
 * Browser instance (zero extra Chromium launch or subprocess overhead).
 */
export async function runDembrandtOnBrowser(
  browser: Browser,
  url: string,
  opts: { includeDarkMode?: boolean; timeoutMs?: number } = {}
): Promise<DembrandtRunOutput | null> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  try {
    const primary = await extractBranding(url, NOOP_SPINNER, browser as never, {
      wcag: true,
      reveal: false,
      navigationTimeout: timeoutMs,
    });

    let darkMode: BrandingResult | null = null;
    if (opts.includeDarkMode) {
      try {
        darkMode = await extractBranding(url, NOOP_SPINNER, browser as never, {
          darkMode: true,
          reveal: false,
          navigationTimeout: timeoutMs,
        });
      } catch {
        darkMode = null;
      }
    }

    return { primary, darkMode };
  } catch {
    return null;
  }
}
