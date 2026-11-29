import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_FINN_SUMMARY,
  formatBrandInitial,
  formatBrandSourceLabel,
  mergeAndSortBrandExtracts,
  type BrandSummary,
} from '../src/lib/brandCatalog';

describe('brandCatalog', () => {
  it('pins FINN first and lists remaining extracts newest-first without duplicates', () => {
    const raw: BrandSummary[] = [
      {
        id: 'flixbus',
        brandName: 'FlixBus Deutschland',
        tagline: 'Reise mit dem Fernbus',
        updatedAt: '2026-11-28T18:37:38.796Z',
        completenessScore: 100,
        sourceSummary: 'flixbus.de (3 pages, dembrandt+playwright)',
      },
      {
        id: 'fcbayern',
        brandName: 'FC Bayern München',
        tagline: 'Design system extracted from fcbayern.com',
        updatedAt: '2026-11-28T23:00:58.333Z',
        completenessScore: 100,
        sourceSummary: 'fcbayern.com (1 pages, playwright)',
      },
      {
        id: 'finn',
        brandName: 'FINN',
        tagline: 'Einfach Auto fahren',
        updatedAt: '2026-11-28T22:20:34.405Z',
        completenessScore: 86,
        sourceSummary: 'FINN_Brand_Book_2025.pdf · finn.com extracted SVG',
      },
      {
        id: 'fcbayern',
        brandName: 'FC Bayern Old',
        tagline: 'Older snapshot',
        updatedAt: '2026-11-28T12:00:00.000Z',
        completenessScore: 70,
        sourceSummary: 'fcbayern.com',
      },
    ];

    const sorted = mergeAndSortBrandExtracts(raw);
    expect(sorted.map((b) => b.id)).toEqual(['finn', 'fcbayern', 'flixbus']);
    expect(sorted[1].brandName).toBe('FC Bayern München');
  });

  it('falls back to default FINN summary when API list is empty', () => {
    expect(mergeAndSortBrandExtracts([])).toEqual([DEFAULT_FINN_SUMMARY]);
  });

  it('formats verbose extractor source summaries into concise sidebar labels', () => {
    expect(formatBrandSourceLabel('fcbayern.com (1 pages, playwright)')).toBe('fcbayern.com');
    expect(formatBrandSourceLabel('meiller.com (5 pages, dembrandt+playwright)')).toBe('meiller.com');
    expect(formatBrandSourceLabel('https://www.obi.de/')).toBe('obi.de');
    expect(formatBrandSourceLabel('figma.com/file/x5TCLP653I9JEQfW9jN74L (1 pages, figma)')).toBe('Figma');
    expect(formatBrandSourceLabel('FINN_Brand_Book_2025.pdf · finn.com extracted SVG')).toBe('finn.com · PDF');
    expect(formatBrandSourceLabel('')).toBe('Extracted brand');
  });

  it('extracts uppercase brand initials cleanly', () => {
    expect(formatBrandInitial('FC Bayern München')).toBe('F');
    expect(formatBrandInitial('  obi')).toBe('O');
    expect(formatBrandInitial('')).toBe('B');
  });
});
