import { resolveLogoForSurface, ensureStandaloneSvg, svgToDataUri } from './logoAsset';
import { resolvePhotoRefState, type PhotoRefState } from './visualContextState';
import type {
  BrandFaviconAsset,
  BrandIconAsset,
  BrandImageAsset,
  BrandLogoAsset,
  BrandPhotoCluster,
  BrandPhotoRole,
  BrandSystemProfile,
} from '../types/brandSystem';

export type ImageCategoryId =
  | 'hero'
  | 'product'
  | 'lifestyle'
  | 'people'
  | 'editorial'
  | 'environment'
  | 'ui'
  | 'texture'
  | 'background'
  | 'other';

export interface ImageCategoryMeta {
  id: ImageCategoryId;
  label: string;
  description: string;
}

export const IMAGE_CATEGORIES: readonly ImageCategoryMeta[] = [
  { id: 'hero', label: 'Hero', description: 'Key visuals and above-the-fold banners' },
  { id: 'product', label: 'Product', description: 'Product shots, vehicles, and object anchors' },
  { id: 'lifestyle', label: 'Lifestyle', description: 'In-context brand photography and scenes' },
  { id: 'people', label: 'People', description: 'Portraits, teams, and human moments' },
  { id: 'editorial', label: 'Editorial', description: 'Campaign spreads and social cards' },
  { id: 'environment', label: 'Environment', description: 'Locations, interiors, and landscapes' },
  { id: 'ui', label: 'UI & Screens', description: 'Product interface captures and mockups' },
  { id: 'texture', label: 'Texture', description: 'Materials, surfaces, and patterns' },
  { id: 'background', label: 'Background', description: 'Atmospheric backdrops and surfaces' },
  { id: 'other', label: 'Other', description: 'Uncategorized brand imagery' },
] as const;

const CATEGORY_MAP = new Map<ImageCategoryId, ImageCategoryMeta>(
  IMAGE_CATEGORIES.map((c) => [c.id, c])
);

const CATEGORY_ORDER = new Map<ImageCategoryId, number>(
  IMAGE_CATEGORIES.map((c, idx) => [c.id, idx])
);

export function getImageCategoryMeta(id: ImageCategoryId): ImageCategoryMeta {
  return CATEGORY_MAP.get(id) ?? CATEGORY_MAP.get('other')!;
}

/**
 * Resolves a single canonical display category for a scraped or uploaded image.
 * Prefers Gemini Vision `role` when specific, and falls back to crawler `kind`
 * so both Vision-enriched and freshly crawled brands categorize cleanly.
 */
export function resolveImageCategory(img: BrandImageAsset): ImageCategoryId {
  const role = img.role;
  if (role && role !== 'other') {
    return role;
  }
  if (img.kind === 'hero' || img.kind === 'product' || img.kind === 'editorial' || img.kind === 'background') {
    return img.kind;
  }
  return 'other';
}

/**
 * Unwraps malformed Cloudflare-style image-resizing proxy URLs that are missing
 * the `/cdn-cgi/image/` prefix (e.g. `https://host/de/quality=85/https://cdn.example.com/a.webp`).
 */
export function normalizeAssetImageUrl(rawUrl: string): string {
  const proxyMatch = rawUrl.match(
    /^https?:\/\/[^/]+\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?(?:[a-z_]+=[^/,]+(?:,[a-z_]+=[^/,]+)*)\/(https?:\/\/.+)$/i
  );
  return proxyMatch ? proxyMatch[1] : rawUrl;
}

/** Resolves a safe display image URL (preferring inline dataUri or same-origin /media route). */
export function resolveAssetImageSrc(img: { dataUri?: string; url: string }): string {
  if (img.dataUri) return img.dataUri;
  const mediaMatch = img.url.match(/(\/api\/brands\/[^/]+\/media\/[^/?#]+)$/);
  if (mediaMatch) return mediaMatch[1];
  return normalizeAssetImageUrl(img.url);
}

/** Resolves a safe preview source for a favicon or app icon. */
export function resolveFaviconSrc(fav: BrandFaviconAsset): string {
  if (fav.svgMarkup && /<svg\b/i.test(fav.svgMarkup)) {
    return svgToDataUri(ensureStandaloneSvg(fav.svgMarkup));
  }
  if (fav.dataUri) return fav.dataUri;
  return fav.url;
}

/** Formats a concise human label for a favicon `rel` attribute. */
export function formatFaviconRelLabel(rel: string): string {
  const lower = (rel || '').toLowerCase();
  if (lower.includes('apple-touch')) return 'Apple Touch';
  if (lower.includes('mask-icon')) return 'Safari Mask';
  if (lower.includes('msapplication')) return 'Windows Tile';
  if (lower.includes('shortcut')) return 'Shortcut Icon';
  return 'Favicon';
}

/** Sanitizes and encodes an extracted UI icon SVG into a standalone image data URI. */
export function resolveIconDataUri(icon: Pick<BrandIconAsset, 'svgMarkup'>): string {
  return svgToDataUri(ensureStandaloneSvg(icon.svgMarkup));
}

/** Returns extracted favicons, falling back to `logos.mark` when an older brand extract has no `favicons` array yet. */
export function extractBrandFavicons(profile: BrandSystemProfile): BrandFaviconAsset[] {
  if (profile.favicons && profile.favicons.length > 0) {
    return profile.favicons;
  }
  const mark = profile.logos?.mark;
  if (mark && (mark.svgMarkup || mark.dataUri || mark.imageUrl || mark.sourceUrl)) {
    const url = mark.imageUrl || mark.sourceUrl || '';
    if (url || mark.svgMarkup || mark.dataUri) {
      return [
        {
          id: 'favicon-mark',
          url: url || '/favicon.svg',
          rel: 'icon',
          ...(mark.svgMarkup ? { svgMarkup: mark.svgMarkup, mimeType: 'image/svg+xml' } : {}),
          ...(mark.dataUri ? { dataUri: mark.dataUri } : {}),
        },
      ];
    }
  }
  return [];
}

export interface CategoryGroup {
  category: ImageCategoryMeta;
  images: BrandImageAsset[];
}

export function groupImagesByCategory(images: BrandImageAsset[]): CategoryGroup[] {
  const buckets = new Map<ImageCategoryId, BrandImageAsset[]>();
  for (const img of images) {
    const cat = resolveImageCategory(img);
    const list = buckets.get(cat);
    if (list) list.push(img);
    else buckets.set(cat, [img]);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => (CATEGORY_ORDER.get(a) ?? 99) - (CATEGORY_ORDER.get(b) ?? 99))
    .map(([id, list]) => ({
      category: getImageCategoryMeta(id),
      images: list,
    }));
}

export interface ImageFilterOptions {
  category?: ImageCategoryId | 'all' | 'excluded';
  clusterId?: string | 'all';
  refState?: PhotoRefState | 'all';
  query?: string;
}

export function filterBrandImages(
  images: BrandImageAsset[],
  clusters: BrandPhotoCluster[],
  filters: ImageFilterOptions
): BrandImageAsset[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const activeCluster =
    filters.clusterId && filters.clusterId !== 'all'
      ? clusters.find((c) => c.id === filters.clusterId) ?? null
      : null;

  return images.filter((img) => {
    const refState = resolvePhotoRefState(img, clusters);

    if (filters.category === 'excluded') {
      if (refState !== 'exclude') return false;
    } else if (filters.category && filters.category !== 'all') {
      if (resolveImageCategory(img) !== filters.category) return false;
    }

    if (filters.refState && filters.refState !== 'all' && refState !== filters.refState) {
      return false;
    }

    if (activeCluster) {
      const inCluster =
        img.clusterId === activeCluster.id ||
        activeCluster.goldenReferenceIds.includes(img.id) ||
        Boolean(activeCluster.productReferenceIds?.includes(img.id)) ||
        Boolean(activeCluster.styleReferenceIds?.includes(img.id));
      if (!inCluster) return false;
    }

    if (q) {
      const haystack = [
        img.subject,
        img.alt,
        img.description,
        img.id,
        img.setting,
        img.lighting,
        img.colorMood,
        resolveImageCategory(img),
        ...(img.tags ?? []),
        ...(img.anchorObjects ?? []),
        ...(img.useFor ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

/** Applies a manual category update to an image while keeping `kind` and `role` coherent. */
export function updateImageCategory(
  profile: BrandSystemProfile,
  imageId: string,
  nextCategory: ImageCategoryId
): BrandSystemProfile {
  const images = (profile.images ?? []).map((img) => {
    if (img.id !== imageId) return img;
    if (nextCategory === 'hero' || nextCategory === 'editorial' || nextCategory === 'background') {
      return { ...img, kind: nextCategory, role: 'other' as BrandPhotoRole };
    }
    return {
      ...img,
      role: nextCategory as BrandPhotoRole,
      ...(nextCategory === 'product' ? { kind: 'product' as const } : {}),
    };
  });
  return { ...profile, images };
}

export type LogoSlotKey = 'onLight' | 'onDark' | 'mark';

export interface LogoAssetCardItem {
  slot: LogoSlotKey;
  title: string;
  subtitle: string;
  surface: 'light' | 'dark' | 'neutral';
  apiVariant: 'light' | 'dark' | 'mark';
  src: string | null;
  svgMarkup?: string;
  extension: 'svg' | 'png';
  statusLabel: string;
  isAdapted: boolean;
  sourceUrl?: string;
  raw?: BrandLogoAsset;
}

function resolveMarkDisplay(mark?: BrandLogoAsset): {
  src: string;
  svgMarkup?: string;
  extension: 'svg' | 'png';
  statusLabel: string;
} | null {
  if (!mark) return null;
  if (mark.svgMarkup && /<svg\b/i.test(mark.svgMarkup)) {
    const clean = ensureStandaloneSvg(mark.svgMarkup);
    return { src: svgToDataUri(clean), svgMarkup: clean, extension: 'svg', statusLabel: 'Brand mark SVG' };
  }
  if (mark.dataUri) {
    const isSvg = mark.dataUri.startsWith('data:image/svg+xml');
    return { src: mark.dataUri, extension: isSvg ? 'svg' : 'png', statusLabel: 'Brand mark' };
  }
  if (mark.imageUrl) {
    const isSvg = /\.svg(\?|$)/i.test(mark.imageUrl);
    return { src: mark.imageUrl, extension: isSvg ? 'svg' : 'png', statusLabel: 'Site icon' };
  }
  return null;
}

export function extractLogoCards(profile: BrandSystemProfile): LogoAssetCardItem[] {
  const lightResolved = resolveLogoForSurface(profile.logos, 'light');
  const darkResolved = resolveLogoForSurface(profile.logos, 'dark');
  const markResolved = resolveMarkDisplay(profile.logos?.mark);

  return [
    {
      slot: 'onLight',
      title: 'Logo on light',
      subtitle: 'Light surfaces',
      surface: 'light',
      apiVariant: 'light',
      src: lightResolved?.src ?? null,
      svgMarkup: lightResolved?.svgMarkup,
      extension: lightResolved?.extension ?? 'svg',
      statusLabel: lightResolved?.statusLabel ?? 'Not uploaded',
      isAdapted: lightResolved?.isAdapted ?? false,
      sourceUrl: profile.logos?.onLight?.sourceUrl,
      raw: profile.logos?.onLight,
    },
    {
      slot: 'onDark',
      title: 'Logo on dark',
      subtitle: 'Dark surfaces',
      surface: 'dark',
      apiVariant: 'dark',
      src: darkResolved?.src ?? null,
      svgMarkup: darkResolved?.svgMarkup,
      extension: darkResolved?.extension ?? 'svg',
      statusLabel: darkResolved?.statusLabel ?? 'Not uploaded',
      isAdapted: darkResolved?.isAdapted ?? false,
      sourceUrl: profile.logos?.onDark?.sourceUrl,
      raw: profile.logos?.onDark,
    },
    {
      slot: 'mark',
      title: 'Brand mark',
      subtitle: 'Icon & emblem',
      surface: 'neutral',
      apiVariant: 'mark',
      src: markResolved?.src ?? null,
      svgMarkup: markResolved?.svgMarkup,
      extension: markResolved?.extension ?? 'svg',
      statusLabel: markResolved?.statusLabel ?? 'Not extracted',
      isAdapted: false,
      sourceUrl: profile.logos?.mark?.sourceUrl,
      raw: profile.logos?.mark,
    },
  ];
}

export interface AssetLibrarySummary {
  totalCount: number;
  logoCount: number;
  faviconCount: number;
  iconCount: number;
  imageCount: number;
  clusterCount: number;
  fontCount: number;
  excludedCount: number;
  categoryCounts: { category: ImageCategoryMeta; count: number }[];
  clusterCounts: Record<string, number>;
}

export function summarizeBrandAssets(profile: BrandSystemProfile): AssetLibrarySummary {
  const logoCards = extractLogoCards(profile);
  const logoCount = logoCards.filter((l) => Boolean(l.src)).length;
  const faviconCount = extractBrandFavicons(profile).length;
  const iconCount = profile.icons?.length ?? 0;
  const images = profile.images ?? [];
  const clusters = profile.photoClusters ?? [];
  const excludedCount = images.filter((i) => resolvePhotoRefState(i, clusters) === 'exclude').length;
  const categoryCounts = groupImagesByCategory(images).map((g) => ({
    category: g.category,
    count: g.images.length,
  }));
  const clusterCounts: Record<string, number> = {};
  for (const cluster of clusters) {
    clusterCounts[cluster.id] = filterBrandImages(images, clusters, { clusterId: cluster.id }).length;
  }

  return {
    totalCount: logoCount + faviconCount + iconCount + images.length,
    logoCount,
    faviconCount,
    iconCount,
    imageCount: images.length,
    clusterCount: clusters.length,
    fontCount: (profile.fontAssets?.length ?? 0) + (profile.fontStylesheetUrls?.length ?? 0),
    excludedCount,
    categoryCounts,
    clusterCounts,
  };
}
