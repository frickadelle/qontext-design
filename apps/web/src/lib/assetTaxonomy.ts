import type { BrandImageAsset, BrandPhotoCluster, BrandSystemProfile } from '../types/brandSystem';
import { resolvePhotoRefState } from './visualContextState';

export type AssetCategoryId = 'all' | 'photography' | 'brand-marks' | 'graphics' | 'ui' | 'off-brand';

export type CanonicalAssetTag =
  | 'Hero'
  | 'Product'
  | 'Editorial'
  | 'Social'
  | 'Logo'
  | 'Favicon'
  | 'Icon'
  | 'Illustration'
  | 'Background'
  | 'UI'
  | 'Button'
  | 'Off-brand';

export interface CanonicalTagSpec {
  tag: CanonicalAssetTag;
  category: Exclude<AssetCategoryId, 'all'>;
  placement: string;
}

/**
 * Controlled design-system asset vocabulary aligned with DAM best practices
 * (shallow top-level categories + functional website/component placement tags).
 * Shared by Gemini Vision categorization, Asset Library UI, Brand in Action, and MCP.
 */
export const CANONICAL_TAG_SPECS: readonly CanonicalTagSpec[] = [
  { tag: 'Hero', category: 'photography', placement: 'Landing page hero banner & above-the-fold key visual' },
  { tag: 'Product', category: 'photography', placement: 'Physical product, vehicle, or hardware reference' },
  { tag: 'Editorial', category: 'photography', placement: 'Brand lifestyle, people & environment photography' },
  { tag: 'Social', category: 'photography', placement: 'Social media creative & campaign card visual' },
  { tag: 'Logo', category: 'brand-marks', placement: 'Brand wordmark, logomark, or lockup' },
  { tag: 'Favicon', category: 'brand-marks', placement: 'Browser favicon or square app icon' },
  { tag: 'Icon', category: 'graphics', placement: 'UI icon, pictogram, or feature glyph' },
  { tag: 'Illustration', category: 'graphics', placement: 'Custom vector, 3D graphic, or brand artwork' },
  { tag: 'Background', category: 'graphics', placement: 'Surface texture, pattern, or gradient backdrop' },
  { tag: 'UI', category: 'ui', placement: 'Product interface screenshot or app screen' },
  { tag: 'Button', category: 'ui', placement: 'Interactive button, pill, or CTA component specimen' },
  { tag: 'Off-brand', category: 'off-brand', placement: 'Personal or unrelated image — excluded from brand & MCP' },
] as const;

export const CANONICAL_TAGS: readonly CanonicalAssetTag[] = CANONICAL_TAG_SPECS.map((s) => s.tag);

export const ASSET_CATEGORIES: readonly { id: AssetCategoryId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'photography', label: 'Photography' },
  { id: 'brand-marks', label: 'Brand Marks' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'ui', label: 'UI' },
  { id: 'off-brand', label: 'Off-brand' },
];

const TAG_TO_CATEGORY = new Map<CanonicalAssetTag, Exclude<AssetCategoryId, 'all'>>(
  CANONICAL_TAG_SPECS.map((s) => [s.tag, s.category])
);

const TAG_SYNONYM_MAP: Record<string, CanonicalAssetTag> = {
  hero: 'Hero',
  banner: 'Hero',
  'key visual': 'Hero',
  product: 'Product',
  cutout: 'Product',
  catalog: 'Product',
  hardware: 'Product',
  editorial: 'Editorial',
  style: 'Editorial',
  lifestyle: 'Editorial',
  campaign: 'Editorial',
  social: 'Social',
  'social media': 'Social',
  instagram: 'Social',
  ad: 'Social',
  logo: 'Logo',
  wordmark: 'Logo',
  logomark: 'Logo',
  brandmark: 'Logo',
  favicon: 'Favicon',
  'app icon': 'Favicon',
  'app-icon': 'Favicon',
  icon: 'Icon',
  glyph: 'Icon',
  pictogram: 'Icon',
  illustration: 'Illustration',
  vector: 'Illustration',
  artwork: 'Illustration',
  diagram: 'Illustration',
  '3d': 'Illustration',
  background: 'Background',
  texture: 'Background',
  pattern: 'Background',
  backdrop: 'Background',
  ui: 'UI',
  interface: 'UI',
  screenshot: 'UI',
  component: 'UI',
  card: 'UI',
  button: 'Button',
  cta: 'Button',
  pill: 'Button',
  badge: 'Button',
  'off-brand': 'Off-brand',
  offbrand: 'Off-brand',
  'off brand': 'Off-brand',
  unrelated: 'Off-brand',
  irrelevant: 'Off-brand',
};

/** Maps a raw string strictly into the canonical design-system vocabulary, or null for freeform noise. */
export function normalizeCanonicalTag(raw: string): CanonicalAssetTag | null {
  const key = raw.trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
  if (!key) return null;
  return TAG_SYNONYM_MAP[key] ?? null;
}

export function normalizeCustomTagLabel(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const canonical = normalizeCanonicalTag(clean);
  if (canonical) return canonical;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Infers a canonical tag from filename / alt text for non-photo design-system assets (SVGs, favicons, UI). */
export function inferCanonicalTagFromFilename(nameOrAlt: string): CanonicalAssetTag | null {
  const s = nameOrAlt.toLowerCase();
  if (/\bfavicon\b|apple-touch-icon|app[-_]?icon|\.ico$/i.test(s)) return 'Favicon';
  if (/\b(button|btn|cta)\b/i.test(s)) return 'Button';
  if (/\b(icon|glyph|pictogram)\b/i.test(s)) return 'Icon';
  if (/\b(illustration|artwork|diagram|graphic)\b/i.test(s)) return 'Illustration';
  if (/\b(logo|wordmark|logomark)\b/i.test(s)) return 'Logo';
  if (/\b(screenshot|screen|dashboard|wireframe|mockup)\b/i.test(s)) return 'UI';
  if (/\b(hero|banner)\b/i.test(s)) return 'Hero';
  if (/\b(texture|pattern|backdrop|gradient)\b/i.test(s)) return 'Background';
  return null;
}

/**
 * Normalizes Gemini Vision raw tags into 1-2 strict canonical design-system tags.
 * Strips freeform stock-photo noise ("Candid", "Film Grain", "Night", etc.).
 */
export function normalizeVisionAssetTags(input: {
  rawTags?: unknown[];
  role?: string;
  kind?: string;
  alt?: string;
  offBrand?: boolean;
  referenceScore?: number;
}): CanonicalAssetTag[] {
  if (input.offBrand || (typeof input.referenceScore === 'number' && input.referenceScore <= 2)) {
    return ['Off-brand'];
  }

  const mapped: CanonicalAssetTag[] = [];
  for (const raw of Array.isArray(input.rawTags) ? input.rawTags : []) {
    if (typeof raw !== 'string') continue;
    const hit = normalizeCanonicalTag(raw);
    if (hit && !mapped.includes(hit)) mapped.push(hit);
  }

  if (mapped.includes('Off-brand')) return ['Off-brand'];
  if (mapped.length > 0) return mapped.slice(0, 2);

  const fileHint = input.alt ? inferCanonicalTagFromFilename(input.alt) : null;
  if (fileHint) return [fileHint];

  const role = (input.role ?? '').toLowerCase();
  const kind = (input.kind ?? '').toLowerCase();
  if (role === 'product' || kind === 'product') return ['Product'];
  if (role === 'ui') return ['UI'];
  if (role === 'texture' || kind === 'background') return ['Background'];
  if (kind === 'hero') return ['Hero'];
  if (role === 'lifestyle' || role === 'people' || role === 'environment' || kind === 'editorial') {
    return ['Editorial'];
  }
  return ['Editorial'];
}

/**
 * Resolves the canonical design-system tags for an asset, automatically cleaning up
 * any legacy freeform stock-photo tags stored before the controlled vocabulary.
 */
export function deriveCanonicalTagsFromAsset(
  img: BrandImageAsset,
  clusters: BrandPhotoCluster[] = []
): CanonicalAssetTag[] {
  const fromTags: CanonicalAssetTag[] = [];
  for (const raw of img.tags ?? []) {
    const hit = normalizeCanonicalTag(raw);
    if (hit && !fromTags.includes(hit)) fromTags.push(hit);
  }
  if (fromTags.includes('Off-brand')) return ['Off-brand'];
  if (fromTags.length > 0) return fromTags.slice(0, 2);

  const state = resolvePhotoRefState(img, clusters);
  if (img.excluded && typeof img.referenceScore === 'number' && img.referenceScore <= 3) {
    return ['Off-brand'];
  }

  const fileHint = inferCanonicalTagFromFilename(`${img.alt || ''} ${img.url || ''}`);
  if (fileHint) return [fileHint];

  const derived: CanonicalAssetTag[] = [];
  if (state === 'product' || img.kind === 'product' || img.role === 'product') derived.push('Product');
  if (img.kind === 'hero') derived.push('Hero');
  if (img.role === 'ui') derived.push('UI');
  if (img.role === 'texture' || img.kind === 'background') derived.push('Background');
  if (derived.length === 0) derived.push('Editorial');
  return Array.from(new Set(derived)).slice(0, 2);
}

/**
 * Display tags for an asset: canonical design-system tags + explicit user-added custom tags.
 * Never surfaces legacy freeform stock-photo hashtags.
 */
export function resolveAssetDisplayTags(img: BrandImageAsset, profile: BrandSystemProfile): string[] {
  const canonical = deriveCanonicalTagsFromAsset(img, profile.photoClusters ?? []);
  const rawTags = img.tags ?? [];
  const hasExplicitCanonical = rawTags.some((t) => normalizeCanonicalTag(t) !== null);
  const inlineCustom = hasExplicitCanonical
    ? rawTags
        .filter((t) => normalizeCanonicalTag(t) === null)
        .map((t) => normalizeCustomTagLabel(t))
        .filter(Boolean)
    : [];
  const custom = [
    ...inlineCustom,
    ...(img.customTags ?? []).map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean),
  ];
  return Array.from(new Set([...canonical, ...custom]));
}

/** Maps an asset to its single top-level Design System category for clean Asset Library filtering. */
export function resolveAssetCategory(
  img: BrandImageAsset,
  profile: BrandSystemProfile
): Exclude<AssetCategoryId, 'all'> {
  const canonical = deriveCanonicalTagsFromAsset(img, profile.photoClusters ?? []);
  if (canonical.includes('Off-brand')) return 'off-brand';
  const primary = canonical[0];
  return (primary && TAG_TO_CATEGORY.get(primary)) ?? 'photography';
}

const NON_SHOWCASE_TAGS = new Set<string>(['off-brand', 'icon', 'favicon', 'logo', 'button', 'ui']);

/** True only for non-excluded photography suitable for Brand in Action surfaces. */
export function isPhotoEligibleForShowcase(img: BrandImageAsset, profile: BrandSystemProfile): boolean {
  if (resolvePhotoRefState(img, profile.photoClusters ?? []) === 'exclude') return false;
  const tags = resolveAssetDisplayTags(img, profile).map((t) => t.toLowerCase());
  return !tags.some((t) => NON_SHOWCASE_TAGS.has(t));
}
