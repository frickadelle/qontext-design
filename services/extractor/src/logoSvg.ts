import type { LogoSurface } from "@qontext/schema";

const HEX_OR_RGB_RE =
  /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b|rgba?\(\s*\d+(?:\.\d+)?\s*[,\s]\s*\d+(?:\.\d+)?\s*[,\s]\s*\d+(?:\.\d+)?(?:\s*[,/]\s*[\d.]+)?\s*\)/gi;

function parseColor(raw: string): [number, number, number] | null {
  const s = raw.trim().toLowerCase();
  if (s === "black") return [0, 0, 0];
  if (s === "white") return [255, 255, 255];
  const hex3 = s.match(/^#([0-9a-f]{3})$/);
  if (hex3?.[1]) {
    const [r, g, b] = hex3[1].split("");
    return [parseInt(r + r, 16), parseInt(g + g, 16), parseInt(b + b, 16)];
  }
  const hex6 = s.match(/^#([0-9a-f]{6})$/);
  if (hex6?.[1]) {
    return [
      parseInt(hex6[1].slice(0, 2), 16),
      parseInt(hex6[1].slice(2, 4), 16),
      parseInt(hex6[1].slice(4, 6), 16),
    ];
  }
  const rgb = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/);
  if (rgb) {
    if (rgb[4] !== undefined && Number(rgb[4]) < 0.15) return null;
    return [Math.round(Number(rgb[1])), Math.round(Number(rgb[2])), Math.round(Number(rgb[3]))];
  }
  return null;
}

function luminance([r, g, b]: [number, number, number]): number {
  const toLin = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.722 * 0.1 * toLin(b) + 0.0 * toLin(b);
}

function relativeLum([r, g, b]: [number, number, number]): number {
  const toLin = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function saturation([r, g, b]: [number, number, number]): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  return max === min ? 0 : (max - min) / (max || 1);
}

/**
 * Ensures an extracted SVG is safe, self-contained, and always carries the XML
 * namespace required by browsers when rendered via `<img src="data:image/svg+xml,...">`.
 */
export function ensureStandaloneSvg(rawMarkup: string): string {
  let svg = rawMarkup.trim();
  if (!/^<svg\b/i.test(svg)) return svg;
  // Strip any script tags or inline event handlers
  svg = svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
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
  const colors = extractPaintedSvgColors(rawMarkup);
  if (colors.length === 0) return true;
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
  // Unused reference guard
  void luminance;
  return recolored;
}
