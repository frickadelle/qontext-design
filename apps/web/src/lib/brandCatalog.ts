export interface BrandSummary {
  id: string;
  brandName: string;
  tagline: string;
  updatedAt: string;
  completenessScore: number;
  sourceSummary: string;
}

export const DEFAULT_FINN_SUMMARY: BrandSummary = {
  id: 'finn',
  brandName: 'FINN',
  tagline: 'Einfach Auto fahren — Alles Inklusive. Außer Tanken.',
  updatedAt: '2026-01-01T00:00:00.000Z',
  completenessScore: 86,
  sourceSummary: 'FINN_Brand_Book_2025.pdf · finn.com',
};

/**
 * Deduplicate and sort extracted brands so FINN stays pinned at the top
 * and every Cloud Run brand extract appears right underneath, newest first.
 */
export function mergeAndSortBrandExtracts(brands: BrandSummary[]): BrandSummary[] {
  const byId = new Map<string, BrandSummary>();

  for (const item of brands) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    const id = item.id.trim();
    const existing = byId.get(id);
    if (!existing || (item.updatedAt || '').localeCompare(existing.updatedAt || '') >= 0) {
      byId.set(id, {
        ...item,
        id,
        brandName: (item.brandName || id).trim(),
      });
    }
  }

  if (!byId.has('finn')) {
    byId.set('finn', DEFAULT_FINN_SUMMARY);
  }

  const finn = byId.get('finn')!;
  const others = [...byId.values()]
    .filter((b) => b.id !== 'finn')
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '') || a.brandName.localeCompare(b.brandName));

  return [finn, ...others];
}

/**
 * Turn verbose extractor source summaries like
 * "meiller.com (5 pages, dembrandt+playwright)" or "https://www.obi.de/"
 * into a concise domain/origin label for the sidebar list.
 */
export function formatBrandSourceLabel(sourceSummary: string): string {
  const raw = (sourceSummary || '').trim();
  if (!raw) return 'Extracted brand';

  if (/figma\.com/i.test(raw) || /\(\d+\s*pages?,\s*figma\)/i.test(raw)) {
    return 'Figma';
  }

  const withoutParens = raw.replace(/\s*\([^)]*\)\s*$/g, '').trim();

  if (/^https?:\/\//i.test(withoutParens)) {
    try {
      const host = new URL(withoutParens).hostname.replace(/^www\./i, '');
      if (host) return host;
    } catch {
      // fall through
    }
  }

  const firstPart = withoutParens.split('·')[0]?.trim() || withoutParens;
  if (/\.pdf$/i.test(firstPart)) {
    const rest = withoutParens.slice(firstPart.length);
    const domainMatch = rest.match(/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i);
    if (domainMatch && !/\.pdf$/i.test(domainMatch[1])) {
      return `${domainMatch[1].replace(/^www\./i, '')} · PDF`;
    }
    return 'Brand PDF';
  }

  return firstPart.replace(/^www\./i, '');
}

export function formatBrandInitial(brandName: string): string {
  const clean = (brandName || '').trim();
  if (!clean) return 'B';
  const match = clean.match(/[A-Za-z0-9]/);
  return (match ? match[0] : clean[0]).toUpperCase();
}
