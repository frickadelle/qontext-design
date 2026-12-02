import type { BrandLogoAsset } from '../../types/brandSystem';

/** Subset of the extractor's `logos.all` entries that the onboarding logo step needs. */
export interface LogoCandidate {
  id: string;
  kind: 'svg' | 'image' | 'favicon';
  surface: 'dark' | 'light' | 'unknown';
  placement: 'header' | 'footer' | 'meta';
  svgMarkup?: string;
  imageUrl?: string;
  dataUri?: string;
  sourceUrl?: string;
}

const PLACEMENT_RANK = { header: 0, footer: 1, meta: 2 } as const;
const KIND_RANK = { svg: 0, image: 1, favicon: 2 } as const;

const hasPreview = (c: LogoCandidate) => Boolean(c.svgMarkup || c.imageUrl || c.dataUri);

/** Same picture as the shown logo (svg markup, image URL or data URI match). */
export function isSameLogo(c: LogoCandidate, logo?: BrandLogoAsset): boolean {
  if (!logo) return false;
  return Boolean(
    (c.svgMarkup && c.svgMarkup === logo.svgMarkup) ||
      (c.imageUrl && c.imageUrl === logo.imageUrl) ||
      (c.dataUri && c.dataUri === logo.dataUri)
  );
}

/**
 * Next logo to offer after the user rejected the shown one: header before footer before meta,
 * vector before raster before favicon. Skips derived dark copies, already-rejected ids and the
 * logo currently on screen. Returns null when the page has no other candidate.
 */
export function nextLogoCandidate(
  candidates: readonly LogoCandidate[],
  rejectedIds: ReadonlySet<string>,
  shown?: BrandLogoAsset
): LogoCandidate | null {
  const ordered = candidates
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => hasPreview(c) && !c.id.endsWith('-derived-dark') && !rejectedIds.has(c.id) && !isSameLogo(c, shown))
    .sort(
      (a, b) =>
        (PLACEMENT_RANK[a.c.placement] ?? 3) - (PLACEMENT_RANK[b.c.placement] ?? 3) ||
        (KIND_RANK[a.c.kind] ?? 3) - (KIND_RANK[b.c.kind] ?? 3) ||
        a.i - b.i
    );
  return ordered[0]?.c ?? null;
}
