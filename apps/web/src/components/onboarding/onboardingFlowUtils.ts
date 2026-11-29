import { ensureStandaloneSvg, isMonochromeSvg } from '../../lib/logoAsset';
import type { BrandLogoAsset, BrandSystemProfile } from '../../types/brandSystem';

export type ExtractionSourceKind = 'website' | 'figma' | 'pdf' | 'tokens' | 'files';

export interface CrawlStage {
  id: string;
  runningLabel: string;
  doneLabel: string;
  phase: 'running' | 'done';
}

export interface LogoSvgSummary {
  statusKind: 'native-svg' | 'native-raster' | 'generated-vector';
  headline: string;
  subline: string;
  badgeText: string;
  formatLabel: string;
  sourceLabel: string;
  verificationReason?: string;
  darkSrc: string;
  lightSrc: string;
  darkFilename: string;
  lightFilename: string;
}

export function normalizeWebsiteUrl(raw: string): string | null {
  const token = raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .find((s) => /^https?:\/\//i.test(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s));
  if (!token) return null;
  return /^https?:\/\//i.test(token) ? token : `https://${token}`;
}

export function extractDisplayDomain(raw: string): string {
  const normalized = normalizeWebsiteUrl(raw);
  if (!normalized) return raw.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || 'website';
  try {
    return new URL(normalized).hostname.replace(/^www\./, '');
  } catch {
    return raw.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || 'website';
  }
}

export function formatCrawledPath(pageUrl: string, fallbackDomain: string): string {
  try {
    const parsed = new URL(pageUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}`;
  } catch {
    return fallbackDomain;
  }
}

export function buildPendingCrawlStages(
  target: string,
  sourceKind: ExtractionSourceKind = 'website'
): CrawlStage[] {
  switch (sourceKind) {
    case 'figma':
      return [
        { id: 'figma-fetch', runningLabel: 'Reading Figma file & styles', doneLabel: 'Read Figma file & styles', phase: 'running' },
        { id: 'figma-tokens', runningLabel: 'Extracting variables, colors & typography', doneLabel: 'Extracted variables, colors & typography', phase: 'running' },
        { id: 'tokens', runningLabel: 'Building DESIGN.md & Brand RAG', doneLabel: 'Built DESIGN.md & Brand RAG', phase: 'running' },
      ];
    case 'pdf':
      return [
        { id: 'pdf-parse', runningLabel: `Reading ${target}`, doneLabel: `Read ${target}`, phase: 'running' },
        { id: 'pdf-visuals', runningLabel: 'Extracting colors, fonts & embedded visuals', doneLabel: 'Extracted colors, fonts & embedded visuals', phase: 'running' },
        { id: 'tokens', runningLabel: 'Building DESIGN.md & Brand RAG', doneLabel: 'Built DESIGN.md & Brand RAG', phase: 'running' },
      ];
    case 'tokens':
      return [
        { id: 'tokens-parse', runningLabel: `Parsing ${target}`, doneLabel: `Parsed ${target}`, phase: 'running' },
        { id: 'tokens-map', runningLabel: 'Mapping colors, typography & spacing', doneLabel: 'Mapped colors, typography & spacing', phase: 'running' },
        { id: 'tokens', runningLabel: 'Building DESIGN.md & Brand RAG', doneLabel: 'Built DESIGN.md & Brand RAG', phase: 'running' },
      ];
    case 'files':
      return [
        { id: 'files-read', runningLabel: 'Reading attached brand files', doneLabel: 'Read attached brand files', phase: 'running' },
        { id: 'files-synth', runningLabel: 'Synthesizing colors, voice & brand rules', doneLabel: 'Synthesized colors, voice & brand rules', phase: 'running' },
        { id: 'tokens', runningLabel: 'Building DESIGN.md & Brand RAG', doneLabel: 'Built DESIGN.md & Brand RAG', phase: 'running' },
      ];
    case 'website':
    default:
      return [
        { id: 'home', runningLabel: `Loading ${target}`, doneLabel: `Loaded ${target}`, phase: 'running' },
        { id: 'styles', runningLabel: 'Measuring colors, typography & webfonts', doneLabel: 'Measured colors, typography & webfonts', phase: 'running' },
        { id: 'logo', runningLabel: 'Verifying header logo & brand imagery', doneLabel: 'Verified header logo & brand imagery', phase: 'running' },
        { id: 'tokens', runningLabel: 'Building DESIGN.md & Brand RAG', doneLabel: 'Built DESIGN.md & Brand RAG', phase: 'running' },
      ];
  }
}

export function buildCrawledStagesFromPages(
  domain: string,
  pagesCrawled?: Array<{ url?: string; status?: string }>
): CrawlStage[] {
  const validPages = (pagesCrawled ?? [])
    .filter((p) => typeof p.url === 'string' && p.url.trim())
    .slice(0, 6);

  if (validPages.length === 0) {
    return buildPendingCrawlStages(domain, 'website');
  }

  const pageStages: CrawlStage[] = validPages.map((page, idx) => {
    const label = formatCrawledPath(page.url!, domain);
    return {
      id: `page-${idx}`,
      runningLabel: `Scanning ${label}`,
      doneLabel: `Scanned ${label}`,
      phase: 'done',
    };
  });

  pageStages.push(
    {
      id: 'logo',
      runningLabel: 'Verifying brand logo & extracting tokens',
      doneLabel: 'Verified brand logo & extracted tokens',
      phase: 'done',
    },
    {
      id: 'tokens',
      runningLabel: 'Building DESIGN.md & Brand RAG',
      doneLabel: 'Built DESIGN.md & Brand RAG',
      phase: 'done',
    }
  );

  return pageStages;
}

export function svgMarkupToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
}

export function buildWordmarkSvg(brandName: string, surface: 'dark' | 'light'): string {
  const safeName = (brandName || 'Brand')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const fill = surface === 'dark' ? '#ededed' : '#1a1a1a';
  const width = Math.max(120, safeName.length * 22 + 32);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 48" width="${width}" height="48"><text x="50%" y="33" text-anchor="middle" fill="${fill}" font-family="-apple-system, BlinkMacSystemFont, Inter, sans-serif" font-size="28" font-weight="600" letter-spacing="-0.03em">${safeName}</text></svg>`;
}

export function tintMonochromeSvg(svgMarkup: string, hex: string): string {
  const cleaned = ensureStandaloneSvg(svgMarkup);
  if (!cleaned.startsWith('<svg')) return cleaned;
  // Never flatten multi-color marks, gradients, or two-tone crests (e.g. Porsche crest) into a single ink.
  if (!isMonochromeSvg(cleaned)) return cleaned;
  // Protect <defs> so clipPath/mask fills stay untouched.
  const defsBlocks: string[] = [];
  const token = '__QONTEXT_DEFS_';
  const withoutDefs = cleaned.replace(/<defs\b[\s\S]*?<\/defs>/gi, (block) => {
    const idx = defsBlocks.push(block) - 1;
    return `${token}${idx}__`;
  });
  // Normalize existing color/fill styles on root <svg> so monochrome wordmarks invert cleanly.
  let out = withoutDefs.replace(
    /<svg\b([^>]*)>/i,
    (_full, attrs: string) => {
      const stripped = attrs
        .replace(/\sstyle="[^"]*"/gi, '')
        .replace(/\sfill="[^"]*"/gi, '');
      return `<svg${stripped} style="color:${hex};fill:${hex}" fill="${hex}">`;
    }
  );
  // Replace explicit solid hex/rgb fills inside paths (leaving fill="none" untouched).
  out = out.replace(
    /fill="(?!none\b|transparent\b|url\()[^"]+"/gi,
    `fill="${hex}"`
  );
  for (let i = 0; i < defsBlocks.length; i++) {
    out = out.replace(`${token}${i}__`, defsBlocks[i]);
  }
  return out;
}

function scoreSvgLogoCandidate(svgMarkup?: string): number {
  if (!svgMarkup || !svgMarkup.includes('<svg')) return -1;
  let score = 0;
  if (/aria-label=|role="img"/i.test(svgMarkup)) score += 40;
  const vb = svgMarkup.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vb) {
    const w = Number(vb[1]);
    const h = Number(vb[2]);
    if (w >= 48) score += 30;
    if (h > 0 && w / h >= 1.6) score += 25;
    if (w <= 28 && h <= 28) score -= 35; // Likely a small 24x24 UI icon, not a brand wordmark
  }
  return score;
}

export function isRasterLogo(logo?: BrandLogoAsset): boolean {
  if (!logo) return false;
  if (logo.svgMarkup && logo.svgMarkup.includes('<svg')) return false;
  if (logo.dataUri?.startsWith('data:image/svg+xml')) return false;
  if (logo.imageUrl && /\.svg(\?|$)/i.test(logo.imageUrl)) return false;
  return Boolean(
    logo.dataUri?.startsWith('data:image/png') ||
      logo.dataUri?.startsWith('data:image/jpeg') ||
      logo.dataUri?.startsWith('data:image/webp') ||
      logo.imageUrl
  );
}

function resolveAssetSrc(logo?: BrandLogoAsset): string | null {
  if (!logo) return null;
  if (logo.svgMarkup && logo.svgMarkup.includes('<svg')) {
    return svgMarkupToDataUrl(logo.svgMarkup);
  }
  if (logo.dataUri) return logo.dataUri;
  if (logo.imageUrl) return logo.imageUrl;
  return null;
}

export function resolveLogoSvgSummary(
  profile: BrandSystemProfile,
  domain: string
): LogoSvgSummary {
  const brandName = profile.master.brandName || domain;
  const slug =
    (profile.id || brandName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'brand';

  const onDark = profile.logos?.onDark;
  const onLight = profile.logos?.onLight;
  const mark = profile.logos?.mark;
  const verification = profile.logos?.verification;
  const verifiedByGemini = verification?.verifiedBy === 'gemini-vision';

  const darkScore = scoreSvgLogoCandidate(onDark?.svgMarkup);
  const lightScore = scoreSvgLogoCandidate(onLight?.svgMarkup);

  // If one extracted SVG is a clear brand wordmark and the other is a tiny UI icon (e.g. 24x24),
  // derive both dark and light variants from the true wordmark SVG.
  const preferLightAsPrimary = lightScore >= 30 && darkScore < 10 && Boolean(onLight?.svgMarkup);
  const preferDarkAsPrimary = darkScore >= 30 && lightScore < 10 && Boolean(onDark?.svgMarkup);

  const hasAnySvg = Boolean(
    onDark?.svgMarkup ||
      onLight?.svgMarkup ||
      mark?.svgMarkup ||
      onDark?.dataUri?.startsWith('data:image/svg+xml') ||
      onLight?.dataUri?.startsWith('data:image/svg+xml') ||
      (onDark?.imageUrl && /\.svg(\?|$)/i.test(onDark.imageUrl)) ||
      (onLight?.imageUrl && /\.svg(\?|$)/i.test(onLight.imageUrl))
  );
  const hasAnyRaster = !hasAnySvg && (isRasterLogo(onDark) || isRasterLogo(onLight) || isRasterLogo(mark));

  const fallbackDark = svgMarkupToDataUrl(buildWordmarkSvg(brandName, 'dark'));
  const fallbackLight = svgMarkupToDataUrl(buildWordmarkSvg(brandName, 'light'));

  const darkSrc = preferLightAsPrimary
    ? svgMarkupToDataUrl(tintMonochromeSvg(onLight!.svgMarkup!, '#ededed'))
    : resolveAssetSrc(onDark) ||
      (onLight?.svgMarkup ? svgMarkupToDataUrl(tintMonochromeSvg(onLight.svgMarkup, '#ededed')) : null) ||
      resolveAssetSrc(onLight) ||
      resolveAssetSrc(mark) ||
      fallbackDark;

  const lightSrc = preferDarkAsPrimary
    ? svgMarkupToDataUrl(tintMonochromeSvg(onDark!.svgMarkup!, '#1a1a1a'))
    : resolveAssetSrc(onLight) ||
      (onDark?.svgMarkup ? svgMarkupToDataUrl(tintMonochromeSvg(onDark.svgMarkup, '#1a1a1a')) : null) ||
      resolveAssetSrc(onDark) ||
      resolveAssetSrc(mark) ||
      fallbackLight;

  if (hasAnySvg) {
    return {
      statusKind: 'native-svg',
      headline: 'Brand logo extracted',
      subline: verifiedByGemini
        ? `Verified by Gemini from ${domain} and ready for dark and light surfaces.`
        : `Fetched directly from ${domain} as a native SVG for dark and light surfaces.`,
      badgeText: verifiedByGemini ? 'Gemini verified · SVG' : 'Extracted SVG · 2 variants',
      formatLabel: 'scalable vector',
      sourceLabel: verifiedByGemini ? `${domain} -> header SVG (Gemini verified)` : `${domain} -> header SVG`,
      verificationReason: verification?.reason,
      darkSrc,
      lightSrc,
      darkFilename: `${slug}-dark.svg`,
      lightFilename: `${slug}-light.svg`,
    };
  }

  if (hasAnyRaster) {
    return {
      statusKind: 'native-raster',
      headline: 'Brand logo extracted',
      subline: verifiedByGemini
        ? `Verified by Gemini from ${domain} and kept directly in its original image format.`
        : `Fetched directly from ${domain} in its original image format.`,
      badgeText: verifiedByGemini ? 'Gemini verified · image' : 'Extracted logo · image',
      formatLabel: 'original image',
      sourceLabel: verifiedByGemini ? `${domain} -> header image (Gemini verified)` : `${domain} -> header image`,
      verificationReason: verification?.reason,
      darkSrc,
      lightSrc,
      darkFilename: `${slug}-dark.png`,
      lightFilename: `${slug}-light.png`,
    };
  }

  return {
    statusKind: 'generated-vector',
    headline: 'No company logo detected',
    subline: `No verified company logo was found on ${domain}. Upload an SVG or PNG logo, or continue with this wordmark fallback.`,
    badgeText: verifiedByGemini ? 'Gemini filtered · fallback' : 'Wordmark fallback',
    formatLabel: 'fallback wordmark',
    sourceLabel: `${domain} -> text fallback`,
    verificationReason: verification?.reason,
    darkSrc,
    lightSrc,
    darkFilename: `${slug}-dark.svg`,
    lightFilename: `${slug}-light.svg`,
  };
}

export function normalizeHexInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
}

function relativeLuminance(hex: string): number {
  const norm = normalizeHexInput(hex);
  if (!norm) return 0;
  const channels = [1, 3, 5].map((idx) => {
    const v = parseInt(norm.slice(idx, idx + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 10) / 10;
}

export function pickReadableTextHex(bgHex: string): string {
  return contrastRatio(bgHex, '#FFFFFF') >= contrastRatio(bgHex, '#111114') ? '#FFFFFF' : '#111114';
}

