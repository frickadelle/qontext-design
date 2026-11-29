import type { LogoSurface } from "@qontext/schema";
import { converter, parse, wcagLuminance } from "culori";
import { optimize as optimizeSvg } from "svgo";

const HEX_OR_RGB_RE =
  /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b|rgba?\(\s*\d+(?:\.\d+)?\s*[,\s]\s*\d+(?:\.\d+)?\s*[,\s]\s*\d+(?:\.\d+)?(?:\s*[,/]\s*[\d.]+)?\s*\)/gi;

const toRgb = converter("rgb");
const toHsv = converter("hsv");

function parseColor(raw: string): [number, number, number] | null {
  const parsed = parse(raw.trim());
  if (!parsed) return null;
  if (parsed.alpha !== undefined && parsed.alpha < 0.15) return null;
  const c = toRgb(parsed);
  if (!c) return null;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return [clamp(c.r), clamp(c.g), clamp(c.b)];
}

function relativeLum([r, g, b]: [number, number, number]): number {
  return wcagLuminance({ mode: "rgb", r: r / 255, g: g / 255, b: b / 255 });
}

function saturation([r, g, b]: [number, number, number]): number {
  const hsv = toHsv({ mode: "rgb", r: r / 255, g: g / 255, b: b / 255 });
  return hsv?.s ?? 0;
}

/**
 * Ensures an extracted SVG is safe, SVGO-normalized, self-contained, and always carries
 * the XML namespace required by browsers when rendered via `<img src="data:image/svg+xml,...">`.
 */
export function ensureStandaloneSvg(rawMarkup: string): string {
  let svg = rawMarkup.trim();
  // Strip leading XML declarations, DOCTYPE, and editor comments (e.g. Adobe Illustrator exports)
  const svgStart = svg.search(/<svg\b/i);
  if (svgStart === -1) return svg;
  if (svgStart > 0) svg = svg.slice(svgStart);
  const svgEnd = svg.toLowerCase().lastIndexOf("</svg>");
  if (svgEnd !== -1) svg = svg.slice(0, svgEnd + "</svg>".length);
  // Strip any script/foreignObject tags or inline event handlers before optimization
  svg = svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  try {
    const result = optimizeSvg(svg, {
      multipass: false,
      plugins: [
        {
          name: "preset-default",
          params: {
            overrides: {
              cleanupIds: false,
              removeHiddenElems: false,
              convertPathData: false,
            },
          },
        },
        "removeScripts",
      ],
    });
    if (result?.data && /^<svg\b/i.test(result.data)) {
      svg = result.data;
    }
  } catch {
    // Keep sanitized markup if SVGO fails on malformed crawled SVG
  }
  // Guarantee xmlns="http://www.w3.org/2000/svg" on root <svg>
  const openTagMatch = svg.match(/^<svg\b[^>]*>/i);
  if (openTagMatch && !/\bxmlns\s*=/i.test(openTagMatch[0])) {
    svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

export function svgToDataUri(rawMarkup: string): string {
  const safe = ensureStandaloneSvg(rawMarkup);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safe)}`;
}

/**
 * Returns true when an SVG contains at least one drawable vector primitive or `<use>`/`<image>`/`<text>`.
 * Rejects empty wrapper `<svg>` shells or broken inline icons.
 */
export function hasDrawableSvgShapes(rawMarkup: string | undefined | null): boolean {
  if (!rawMarkup) return false;
  const withoutDefs = rawMarkup
    .replace(/<defs\b[\s\S]*?<\/defs>/gi, "")
    .replace(/<clipPath\b[\s\S]*?<\/clipPath>/gi, "")
    .replace(/<mask\b[\s\S]*?<\/mask>/gi, "");
  return /<(?:path|rect|circle|polygon|ellipse|polyline|line|text|image|use)\b/i.test(withoutDefs);
}

/**
 * Extracts deduplicated uppercase `#RRGGBB` painted colors from an SVG outside `<defs>`.
 */
export function extractPaintedSvgHexes(rawMarkup: string): string[] {
  const toHex = ([r, g, b]: [number, number, number]) =>
    `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  return Array.from(new Set(extractPaintedSvgColors(rawMarkup).map(toHex)));
}

/**
 * Extracts painted RGB colors from an SVG outside `<defs>`, `<clipPath>`, and `<mask>`.
 */
function extractPaintedSvgColors(svg: string): [number, number, number][] {
  const withoutDefs = svg
    .replace(/<defs\b[\s\S]*?<\/defs>/gi, "")
    .replace(/<clipPath\b[\s\S]*?<\/clipPath>/gi, "")
    .replace(/<mask\b[\s\S]*?<\/mask>/gi, "");

  const usesCurrentColor = /currentColor/i.test(withoutDefs);
  const pattern = usesCurrentColor
    ? /\b(?:fill|stroke|color)\s*(?:=|:)\s*["']?([^"';>)]+\)?)/gi
    : /\b(?:fill|stroke)\s*(?:=|:)\s*["']?([^"';>)]+\)?)/gi;
  const colors: [number, number, number][] = [];
  const attrMatches = withoutDefs.matchAll(pattern);
  for (const m of attrMatches) {
    const val = (m[1] || "").trim();
    if (!val || /^(none|transparent|currentcolor|inherit|url\()/i.test(val)) continue;
    const rgb = parseColor(val);
    if (rgb) colors.push(rgb);
  }
  if (colors.length === 0) {
    for (const m of withoutDefs.matchAll(HEX_OR_RGB_RE)) {
      const rgb = parseColor(m[0]);
      if (rgb) colors.push(rgb);
    }
  }
  return colors;
}

/**
 * When a logo sits on a transparent/unknown DOM background (e.g. Stripe hero header),
 * infer its intended surface from the luminance of its painted vector fills.
 */
export function inferSurfaceFromSvg(rawMarkup: string): LogoSurface {
  const colors = extractPaintedSvgColors(rawMarkup);
  if (colors.length === 0) {
    // Default SVG fill with no fill attribute renders black -> intended for light surface
    return /<(?:path|rect|circle|polygon|ellipse|polyline)\b/i.test(rawMarkup) ? "light" : "unknown";
  }
  const avgLum = colors.reduce((sum, rgb) => sum + relativeLum(rgb), 0) / colors.length;
  if (avgLum >= 0.62) return "dark";
  if (avgLum <= 0.35) return "light";
  return "unknown";
}

/**
 * Checks whether an extracted SVG uses only neutral/monochrome paints (so recoloring
 * it for an inverted surface preserves brand fidelity without washing out colorful marks).
 */
export function isMonochromeSvg(rawMarkup: string): boolean {
  if (/<(?:linearGradient|radialGradient)\b/i.test(rawMarkup) || /\bfill\s*[:=]\s*["']?url\(/i.test(rawMarkup)) {
    return false;
  }
  const colors = extractPaintedSvgColors(rawMarkup);
  if (colors.length === 0) return true;
  const hasDark = colors.some((rgb) => relativeLum(rgb) < 0.25);
  const hasLight = colors.some((rgb) => relativeLum(rgb) > 0.75);
  if (hasDark && hasLight) return false;
  return colors.every((rgb) => saturation(rgb) < 0.18 || relativeLum(rgb) > 0.85 || relativeLum(rgb) < 0.14);
}

export function deriveRecoloredMonochromeSvg(
  rawMarkup: string,
  targetSurface: "dark" | "light"
): string | null {
  const safe = ensureStandaloneSvg(rawMarkup);
  if (!/<(?:path|rect|circle|polygon|ellipse|polyline)\b/i.test(safe)) return null;
  if (!isMonochromeSvg(safe)) return null;

  const targetHex = targetSurface === "dark" ? "#FFFFFF" : "#1A1A1A";
  // Protect <defs> so clipPath/mask fills stay untouched
  const defsBlocks: string[] = [];
  const placeholderPrefix = "__QONTEXT_DEFS_";
  const withoutDefs = safe.replace(/<defs\b[\s\S]*?<\/defs>/gi, (block) => {
    const idx = defsBlocks.push(block) - 1;
    return `${placeholderPrefix}${idx}__`;
  });

  let recolored = withoutDefs
    .replace(/\bstyle="([^"]*)"/gi, (_, css: string) => {
      const nextCss = css
        .replace(/\b(color|fill|stroke)\s*:\s*([^;"]+)/gi, (m, prop: string, val: string) => {
          if (/^(none|transparent|url\()/i.test(val.trim())) return m;
          return `${prop}:${targetHex}`;
        });
      return `style="${nextCss}"`;
    })
    .replace(/\b(fill|stroke)=["']([^"']+)["']/gi, (m, attr: string, val: string) => {
      if (/^(none|transparent|url\()/i.test(val.trim())) return m;
      return `${attr}="${targetHex}"`;
    });

  // Ensure root <svg> sets explicit fill & color so implicit-black paths adopt targetHex
  recolored = recolored.replace(/^<svg\b([^>]*)>/i, (openTag, attrs: string) => {
    const hasFill = /\bfill\s*=/i.test(attrs);
    return hasFill
      ? openTag.replace(/\bfill=["'][^"']*["']/i, `fill="${targetHex}"`)
      : `<svg${attrs} fill="${targetHex}">`;
  });

  // Restore <defs> verbatim
  for (let i = 0; i < defsBlocks.length; i++) {
    recolored = recolored.replace(`${placeholderPrefix}${i}__`, defsBlocks[i]!);
  }
  return recolored;
}
