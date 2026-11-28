import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets.ts';
import {
  searchBrandRag,
  serializeBrandToMarkdown,
  serializeBrandToVertexRagJsonl,
} from '../src/lib/onboardingRag.ts';

describe('FINN Brand Book 2025 adaptive Context Tree RAG & serialization', () => {
  const finn = SAMPLE_BRAND_PROFILES['existing-brand'];

  test('scoping to /portal retrieves portal checkout + shadow assets AND inherits global icon/no-emoji rule', () => {
    const hits = searchBrandRag(finn, {
      query: '',
      treePath: '/portal',
      category: 'all',
    });
    const ids = hits.map((h) => h.asset.id);
    assert.ok(ids.includes('asset-portal-cta'));
    assert.ok(ids.includes('asset-portal-shadow'));
    assert.ok(ids.includes('asset-global-icons'));
    assert.ok(!ids.includes('asset-ops-pill'));
    assert.ok(!ids.includes('asset-tv-grading'));
  });

  test('retrieves TV commercial grading inside /brand-film-tv branch', () => {
    const hits = searchBrandRag(finn, {
      query: 'TV commercial grading daylight',
      treePath: '/brand-film-tv',
      category: 'all',
    });
    assert.equal(hits[0].asset.id, 'asset-tv-grading');
    assert.ok(hits[0].score > 0.5);
  });

  test('retrieves compact operator button inside /internal-tooling', () => {
    const hits = searchBrandRag(finn, {
      query: 'compact button sally',
      treePath: '/internal-tooling',
      category: 'component',
    });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].asset.id, 'asset-ops-pill');
    assert.ok(hits[0].asset.specCode?.includes('#0072EA'));
  });

  test('serializes FINN Brand Context Tree to Markdown and Vertex RAG JSONL', () => {
    const md = serializeBrandToMarkdown(finn);
    assert.ok(md.includes('Einfach Auto fahren'));
    assert.ok(md.includes('/portal'));
    assert.ok(md.includes('/brand-film-tv'));

    const jsonlLines = serializeBrandToVertexRagJsonl(finn).split('\n');
    assert.equal(jsonlLines.length, finn.assets.length);
    const parsed = JSON.parse(jsonlLines[0]) as { hierarchyPath: string; metadata: { treePath: string } };
    assert.equal(parsed.hierarchyPath, parsed.metadata.treePath);
  });
});
