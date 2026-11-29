import DOMPurify from 'dompurify';
import type { BrandLogoAsset, BrandSystemProfile } from '../types/brandSystem';

function parseColor(raw: string): [number, number, number] | null {
  const s = raw.trim().toLowerCase();
  if (s === 'black') return [0, 0, 0];
  if (s === 'white') return [255, 255, 255];
  const hex3 = s.match(/^#([0-9a-f]{3})$/);
  if (hex3?.[1]) {
    const [r, g, b] = hex3[1].split('');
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

export function ensureStandaloneSvg(rawMarkup: string): string {
  let svg = rawMarkup.trim();
  const svgStart = svg.search(/<svg\b/i);
  if (svgStart === -1) return svg;
  if (svgStart > 0) svg = svg.slice(svgStart);
  const svgEnd = svg.toLowerCase().lastIndexOf('</svg>');
  if (svgEnd !== -1) svg = svg.slice(0, svgEnd + '</svg>'.length);
  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    svg = DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['script', 'foreignObject'],
    });
  } else {
    svg = svg
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }
  const openTagMatch = svg.match(/^<svg\b[^>]*>/i);
  if (openTagMatch && !/\bxmlns\s*=/i.test(openTagMatch[0])) {
    svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

export function svgToDataUri(rawMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ensureStandaloneSvg(rawMarkup))}`;
}

/**
 * Infers whether an extracted SVG uses predominantly light inks (needs a dark preview well),
 * predominantly dark inks (needs a light preview well), or is neutral/mixed.
 */
export function inferSvgSurface(rawMarkup: string): 'dark' | 'light' | 'neutral' {
  const withoutDefs = rawMarkup
    .replace(/<defs\b[\s\S]*?<\/defs>/gi, '')
    .replace(/<clipPath\b[\s\S]*?<\/clipPath>/gi, '')
    .replace(/<mask\b[\s\S]*?<\/mask>/gi, '');
  const pattern = /\b(?:fill|stroke|color)\s*(?:=|:)\s*["']?([^"';>)]+\)?)/gi;
  const lums: number[] = [];
  for (const m of withoutDefs.matchAll(pattern)) {
    const val = (m[1] || '').trim();
    if (!val || /^(none|transparent|currentcolor|inherit|url\()/i.test(val)) continue;
    const rgb = parseColor(val);
    if (rgb) lums.push(relativeLum(rgb));
  }
  if (lums.length === 0) return 'neutral';
  const avg = lums.reduce((a, b) => a + b, 0) / lums.length;
  if (avg > 0.62) return 'dark';
  if (avg < 0.28) return 'light';
  return 'neutral';
}

export function isMonochromeSvg(rawMarkup: string): boolean {
  if (/<(?:linearGradient|radialGradient)\b/i.test(rawMarkup) || /\bfill\s*[:=]\s*["']?url\(/i.test(rawMarkup)) {
    return false;
  }
  const withoutDefs = rawMarkup
    .replace(/<defs\b[\s\S]*?<\/defs>/gi, '')
    .replace(/<clipPath\b[\s\S]*?<\/clipPath>/gi, '')
    .replace(/<mask\b[\s\S]*?<\/mask>/gi, '');
  const usesCurrentColor = /currentColor/i.test(withoutDefs);
  const pattern = usesCurrentColor
    ? /\b(?:fill|stroke|color)\s*(?:=|:)\s*["']?([^"';>)]+\)?)/gi
    : /\b(?:fill|stroke)\s*(?:=|:)\s*["']?([^"';>)]+\)?)/gi;
  const colors: [number, number, number][] = [];
  for (const m of withoutDefs.matchAll(pattern)) {
    const val = (m[1] || '').trim();
    if (!val || /^(none|transparent|currentcolor|inherit|url\()/i.test(val)) continue;
    const rgb = parseColor(val);
    if (rgb) colors.push(rgb);
  }
  if (colors.length === 0) return true;
  // Two-tone emblems that intentionally mix dark and light paints (e.g. black shield + white interior)
  // would collapse into a flat blob if recolored to a single ink.
  const hasDark = colors.some((rgb) => relativeLum(rgb) < 0.25);
  const hasLight = colors.some((rgb) => relativeLum(rgb) > 0.75);
  if (hasDark && hasLight) return false;
  // Monochrome neutrals OR single-ink very dark/very light marks (e.g. Stripe #061B31 navy)
  return colors.every((rgb) => saturation(rgb) < 0.18 || relativeLum(rgb) > 0.85 || relativeLum(rgb) < 0.14);
}

export function recolorMonochromeSvg(
  rawMarkup: string,
  targetSurface: 'dark' | 'light'
): string | null {
  const safe = ensureStandaloneSvg(rawMarkup);
  if (!/<(?:path|rect|circle|polygon|ellipse|polyline)\b/i.test(safe)) return null;
  if (!isMonochromeSvg(safe)) return null;

  const targetHex = targetSurface === 'dark' ? '#FFFFFF' : '#1A1A1A';
  const defsBlocks: string[] = [];
  const token = '__QONTEXT_DEFS_';
  const withoutDefs = safe.replace(/<defs\b[\s\S]*?<\/defs>/gi, (block) => {
    const idx = defsBlocks.push(block) - 1;
    return `${token}${idx}__`;
  });

  let recolored = withoutDefs
    .replace(/\bstyle="([^"]*)"/gi, (_, css: string) => {
      const nextCss = css.replace(/\b(color|fill|stroke)\s*:\s*([^;"]+)/gi, (m, prop: string, val: string) => {
        if (/^(none|transparent|url\()/i.test(val.trim())) return m;
        return `${prop}:${targetHex}`;
      });
      return `style="${nextCss}"`;
    })
    .replace(/\b(fill|stroke)=["']([^"']+)["']/gi, (m, attr: string, val: string) => {
      if (/^(none|transparent|url\()/i.test(val.trim())) return m;
      return `${attr}="${targetHex}"`;
    });

  recolored = recolored.replace(/^<svg\b([^>]*)>/i, (openTag, attrs: string) => {
    const hasFill = /\bfill\s*=/i.test(attrs);
    return hasFill
      ? openTag.replace(/\bfill=["'][^"']*["']/i, `fill="${targetHex}"`)
      : `<svg${attrs} fill="${targetHex}">`;
  });

  for (let i = 0; i < defsBlocks.length; i++) {
    recolored = recolored.replace(`${token}${i}__`, defsBlocks[i]!);
  }
  return recolored;
}

export interface ResolvedLogoDisplay {
  src: string;
  svgMarkup?: string;
  extension: 'svg' | 'png';
  statusLabel: string;
  isAdapted: boolean;
}

function directSrc(logo?: BrandLogoAsset): { src: string; svgMarkup?: string; ext: 'svg' | 'png' } | null {
  if (!logo) return null;
  if (logo.svgMarkup && /<svg\b/i.test(logo.svgMarkup)) {
    const clean = ensureStandaloneSvg(logo.svgMarkup);
    return { src: svgToDataUri(clean), svgMarkup: clean, ext: 'svg' };
  }
  if (logo.dataUri) {
    const isSvg = logo.dataUri.startsWith('data:image/svg+xml');
    return { src: logo.dataUri, ext: isSvg ? 'svg' : 'png' };
  }
  if (logo.imageUrl) {
    const isSvg = /\.svg(\?|$)/i.test(logo.imageUrl);
    return { src: logo.imageUrl, ext: isSvg ? 'svg' : 'png' };
  }
  return null;
}

/**
 * Resolves the real extracted logo asset to render for a given surface (`dark` | `light`).
 * Never synthesizes fake plaintext wordmarks — returns `null` when no real logo asset exists.
 */
export function resolveLogoForSurface(
  logos: BrandSystemProfile['logos'],
  surface: 'dark' | 'light'
): ResolvedLogoDisplay | null {
  if (!logos) return null;

  const preferred = surface === 'dark' ? logos.onDark : logos.onLight;
  const exact = directSrc(preferred);
  if (exact) {
    return {
      src: exact.src,
      svgMarkup: exact.svgMarkup,
      extension: exact.ext,
      statusLabel: exact.ext === 'svg' ? 'Extracted SVG' : 'Extracted image',
      isAdapted: false,
    };
  }

  const alternate = surface === 'dark' ? logos.onLight : logos.onDark;
  const alt = directSrc(alternate);
  if (alt) {
    if (alt.svgMarkup) {
      const recolored = recolorMonochromeSvg(alt.svgMarkup, surface);
      if (recolored) {
        return {
          src: svgToDataUri(recolored),
          svgMarkup: recolored,
          extension: 'svg',
          statusLabel: `Adapted SVG (${surface})`,
          isAdapted: true,
        };
      }
    }
    return {
      src: alt.src,
      svgMarkup: alt.svgMarkup,
      extension: alt.ext,
      statusLabel: alt.ext === 'svg' ? 'Extracted SVG' : 'Extracted image',
      isAdapted: false,
    };
  }

  const mark = directSrc(logos.mark);
  if (mark) {
    return {
      src: mark.src,
      svgMarkup: mark.svgMarkup,
      extension: mark.ext,
      statusLabel: 'Site mark',
      isAdapted: false,
    };
  }

  return null;
}
