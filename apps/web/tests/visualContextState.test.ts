import { describe, expect, test } from 'bun:test';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets';
import {
  applyPhotoRefState,
  formatSourceStatusLabel,
  resolvePhotoRefState,
} from '../src/lib/visualContextState';
import type { BrandSourceRecord, BrandSystemProfile } from '../src/types/brandSystem';

function sampleProfile(): BrandSystemProfile {
  const base = structuredClone(SAMPLE_BRAND_PROFILES['existing-brand']);
  base.images = [
    {
      id: 'img-a',
      url: '/api/brands/finn/media/img-a',
      kind: 'editorial',
      alt: 'SUV by lake',
      role: 'lifestyle',
      clusterId: 'editorial',
      goldenCandidate: true,
    },
    {
      id: 'img-b',
      url: '/api/brands/finn/media/img-b',
      kind: 'product',
      alt: 'Studio car',
      role: 'product',
      clusterId: 'editorial',
      goldenCandidate: true,
    },
  ];
  base.photoClusters = [
    {
      id: 'editorial',
      name: 'Editorial Lifestyle',
      summary: 'Warm natural scenes.',
      goldenReferenceIds: ['img-a', 'img-b'],
      styleReferenceIds: ['img-a'],
      productReferenceIds: ['img-b'],
      signaturePalette: ['#18181B', '#F4F4F5'],
      mediumAndOptics: '50mm documentary daylight',
      antiSlopDonts: ['no CGI glow'],
      lighting: 'Golden hour',
      color: 'Warm neutrals',
      composition: 'Wide',
      people: 'Candid',
      settings: 'Outdoor',
      mood: 'Calm',
      avoid: ['no CGI glow'],
      nanoBananaPrompt: 'Natural daylight SUV by lake.',
    },
  ];
  return base;
}

describe('visualContextState', () => {
  test('resolves and transitions photo ref states across Style Ref, Product Ref, and Exclude while syncing clusters', () => {
    const p0 = sampleProfile();
    expect(resolvePhotoRefState(p0.images![0], p0.photoClusters)).toBe('style');
    expect(resolvePhotoRefState(p0.images![1], p0.photoClusters)).toBe('product');

    // Switch img-a from Style Ref -> Product Ref
    const p1 = applyPhotoRefState(p0, 'img-a', 'product');
    expect(resolvePhotoRefState(p1.images![0], p1.photoClusters)).toBe('product');
    expect(p1.images![0].refRole).toBe('product');
    expect(p1.photoClusters![0].productReferenceIds).toContain('img-a');
    expect(p1.photoClusters![0].styleReferenceIds).not.toContain('img-a');

    // Switch img-b from Product Ref -> Exclude
    const p2 = applyPhotoRefState(p1, 'img-b', 'exclude');
    expect(resolvePhotoRefState(p2.images![1], p2.photoClusters)).toBe('exclude');
    expect(p2.images![1].excluded).toBe(true);
    expect(p2.photoClusters![0].goldenReferenceIds).not.toContain('img-b');
    expect(p2.photoClusters![0].productReferenceIds).not.toContain('img-b');

    // Restore img-b as Style Ref
    const p3 = applyPhotoRefState(p2, 'img-b', 'style');
    expect(resolvePhotoRefState(p3.images![1], p3.photoClusters)).toBe('style');
    expect(p3.images![1].excluded).toBe(false);
    expect(p3.photoClusters![0].styleReferenceIds).toContain('img-b');
    expect(p3.photoClusters![0].goldenReferenceIds).toContain('img-b');
  });

  test('formats per-source ingestion labels for harvested URLs, blocked URLs, deduped items, and archives', () => {
    const base: BrandSourceRecord = {
      id: 's1',
      brandId: 'finn',
      name: 'claas.com',
      kind: 'url',
      mimeType: 'text/uri-list',
      sizeBytes: 18,
      status: 'ready',
      extractedImageCount: 14,
      createdAt: '2026-11-29T00:00:00Z',
    };
    expect(formatSourceStatusLabel(base)).toEqual({ text: '→ 14 photos harvested', tone: 'ok' });
    expect(formatSourceStatusLabel({ ...base, status: 'failed', error: 'blocked (403)' })).toEqual({
      text: 'blocked (403)',
      tone: 'error',
    });
    expect(formatSourceStatusLabel({ ...base, kind: 'image', status: 'deduped' })).toEqual({
      text: 'deduped',
      tone: 'muted',
    });
    expect(formatSourceStatusLabel({ ...base, kind: 'zip', extractedImageCount: 6 })).toEqual({
      text: '→ 6 extracted',
      tone: 'ok',
    });
  });
});
