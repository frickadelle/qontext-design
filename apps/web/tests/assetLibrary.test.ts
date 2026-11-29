import { describe, expect, test } from 'bun:test';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets';
import {
  extractLogoCards,
  filterBrandImages,
  groupImagesByCategory,
  resolveAssetImageSrc,
  resolveImageCategory,
  summarizeBrandAssets,
  updateImageCategory,
} from '../src/lib/assetLibrary';
import type { BrandImageAsset, BrandPhotoCluster, BrandSystemProfile } from '../src/types/brandSystem';

function makeProfile(): BrandSystemProfile {
  const base = structuredClone(SAMPLE_BRAND_PROFILES['existing-brand']);
  base.logos = {
    ...base.logos,
    mark: {
      surface: 'light',
      sourceUrl: 'https://finn.com/favicon.svg',
      svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>',
    },
  };
  base.images = [
    {
      id: 'img-1',
      url: 'https://cdn.example.com/hero.jpg',
      kind: 'hero',
      alt: 'Sunset car hero',
      role: 'lifestyle',
      subject: 'Woman beside SUV at sunset',
      tags: ['sunset', 'travel'],
      clusterId: 'travel-lifestyle',
      goldenCandidate: true,
      referenceScore: 9,
    },
    {
      id: 'img-2',
      url: 'https://qontext.example/api/brands/finn/media/img-2',
      kind: 'product',
      alt: 'Studio SUV',
      role: 'product',
      subject: 'Front view of grey SUV',
      tags: ['studio', 'fleet'],
      clusterId: 'studio-fleet',
      referenceScore: 8,
    },
    {
      id: 'img-3',
      url: 'https://cdn.example.com/banner.jpg',
      kind: 'hero',
      alt: 'Crawler-only banner',
    },
    {
      id: 'img-4',
      url: 'https://cdn.example.com/screen.png',
      kind: 'editorial',
      alt: 'App screenshot',
      role: 'ui',
      excluded: true,
    },
  ];
  base.photoClusters = [
    {
      id: 'travel-lifestyle',
      name: 'Travel Lifestyle',
      summary: 'Warm documentary scenes.',
      goldenReferenceIds: ['img-1'],
      styleReferenceIds: ['img-1'],
      lighting: 'Golden hour',
      color: 'Warm amber',
      composition: 'Wide',
      people: 'Candid',
      settings: 'Outdoor',
      mood: 'Calm',
      avoid: ['HDR'],
      nanoBananaPrompt: 'Documentary shot at sunset',
    },
    {
      id: 'studio-fleet',
      name: 'Studio Fleet',
      summary: 'Clean neutral studio shots.',
      goldenReferenceIds: ['img-2'],
      productReferenceIds: ['img-2'],
      lighting: 'Softbox',
      color: 'Neutral grey',
      composition: 'Centered',
      people: 'None',
      settings: 'Studio',
      mood: 'Crisp',
      avoid: ['Clutter'],
      nanoBananaPrompt: 'Studio vehicle shot',
    },
  ];
  return base;
}

describe('assetLibrary', () => {
  test('resolves image categories from Vision role with crawler kind fallback', () => {
    const p = makeProfile();
    const imgs = p.images!;
    expect(resolveImageCategory(imgs[0])).toBe('lifestyle');
    expect(resolveImageCategory(imgs[1])).toBe('product');
    expect(resolveImageCategory(imgs[2])).toBe('hero');
    expect(resolveImageCategory(imgs[3])).toBe('ui');

    const otherWithEditorial: BrandImageAsset = {
      id: 'img-5',
      url: 'https://cdn.example.com/ed.jpg',
      kind: 'editorial',
      role: 'other',
      alt: 'Editorial spread',
    };
    expect(resolveImageCategory(otherWithEditorial)).toBe('editorial');
  });

  test('resolves safe image sources preferring dataUri and same-origin media routes', () => {
    expect(
      resolveAssetImageSrc({ dataUri: 'data:image/webp;base64,AAA', url: 'https://cdn.example.com/a.jpg' })
    ).toBe('data:image/webp;base64,AAA');
    expect(
      resolveAssetImageSrc({ url: 'https://qontext-core.run.app/api/brands/finn/media/abc123' })
    ).toBe('/api/brands/finn/media/abc123');
    expect(resolveAssetImageSrc({ url: 'https://img.sixt.com/1200/car.jpg' })).toBe(
      'https://img.sixt.com/1200/car.jpg'
    );
  });

  test('groups images in deterministic category order and summarizes counts', () => {
    const p = makeProfile();
    const groups = groupImagesByCategory(p.images!);
    expect(groups.map((g) => g.category.id)).toEqual(['hero', 'product', 'lifestyle', 'ui']);

    const summary = summarizeBrandAssets(p);
    expect(summary.logoCount).toBe(3);
    expect(summary.imageCount).toBe(4);
    expect(summary.clusterCount).toBe(2);
    expect(summary.clusterCounts).toEqual({
      'travel-lifestyle': 1,
      'studio-fleet': 1,
    });
    expect(summary.excludedCount).toBe(1);
    expect(summary.categoryCounts.map((c) => `${c.category.id}:${c.count}`)).toEqual([
      'hero:1',
      'product:1',
      'lifestyle:1',
      'ui:1',
    ]);
  });

  test('filters images by category, cluster, ref state, excluded, and text query', () => {
    const p = makeProfile();
    const imgs = p.images!;
    const clusters: BrandPhotoCluster[] = p.photoClusters!;

    expect(filterBrandImages(imgs, clusters, { category: 'lifestyle' }).map((i) => i.id)).toEqual(['img-1']);
    expect(filterBrandImages(imgs, clusters, { category: 'excluded' }).map((i) => i.id)).toEqual(['img-4']);
    expect(filterBrandImages(imgs, clusters, { clusterId: 'studio-fleet' }).map((i) => i.id)).toEqual(['img-2']);
    expect(filterBrandImages(imgs, clusters, { query: 'sunset' }).map((i) => i.id)).toEqual(['img-1']);
    expect(filterBrandImages(imgs, clusters, { refState: 'product' }).map((i) => i.id)).toEqual(['img-2']);
  });

  test('updates an image category coherently for both role-based and kind-based categories', () => {
    const p0 = makeProfile();
    const p1 = updateImageCategory(p0, 'img-3', 'people');
    expect(resolveImageCategory(p1.images!.find((i) => i.id === 'img-3')!)).toBe('people');

    const p2 = updateImageCategory(p1, 'img-1', 'hero');
    expect(resolveImageCategory(p2.images!.find((i) => i.id === 'img-1')!)).toBe('hero');
  });

  test('extracts all three logo cards (onLight, onDark, mark)', () => {
    const p = makeProfile();
    const cards = extractLogoCards(p);
    expect(cards.map((c) => c.slot)).toEqual(['onLight', 'onDark', 'mark']);
    expect(cards.every((c) => Boolean(c.src))).toBe(true);
  });
});
