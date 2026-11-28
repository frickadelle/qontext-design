import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets.ts';
import {
  buildCrawledStagesFromPages,
  contrastRatio,
  extractDisplayDomain,
  isRasterLogo,
  normalizeHexInput,
  normalizeWebsiteUrl,
  pickReadableTextHex,
  resolveLogoSvgSummary,
} from '../src/components/onboarding/onboardingFlowUtils.ts';

describe('4-step onboarding flow helpers', () => {
  test('normalizes bare domains and extracts clean display domain', () => {
    assert.equal(normalizeWebsiteUrl('finn.com'), 'https://finn.com');
    assert.equal(normalizeWebsiteUrl('https://www.finn.com/de-DE'), 'https://www.finn.com/de-DE');
    assert.equal(normalizeWebsiteUrl('   '), null);
    assert.equal(extractDisplayDomain('https://www.finn.com/de-DE/autos'), 'finn.com');
  });

  test('builds live crawl stages from real crawled page URLs plus SVG step', () => {
    const stages = buildCrawledStagesFromPages('finn.com', [
      { url: 'https://www.finn.com/de-DE', status: 'ok' },
      { url: 'https://www.finn.com/de-DE/subscribe/deals', status: 'ok' },
      { url: 'https://www.finn.com/de-DE/imprint', status: 'ok' },
    ]);

    assert.equal(stages.length, 4);
    assert.equal(stages[0].runningLabel, 'Crawling finn.com/de-DE');
    assert.equal(stages[1].doneLabel, 'Crawled finn.com/de-DE/subscribe/deals');
    assert.equal(stages[2].doneLabel, 'Crawled finn.com/de-DE/imprint');
    assert.ok(stages[3].doneLabel.includes('SVG'));
  });

  test('detects raster vs native SVG logos and builds light/dark SVG summaries', () => {
    assert.equal(
      isRasterLogo({ surface: 'light', dataUri: 'data:image/png;base64,iVBORw0KGgo=' }),
      true
    );
    assert.equal(
      isRasterLogo({ surface: 'dark', svgMarkup: '<svg viewBox="0 0 10 10"></svg>' }),
      false
    );

    const finn = SAMPLE_BRAND_PROFILES['existing-brand'];
    const converted = resolveLogoSvgSummary(finn, 'finn.com', true);
    assert.equal(converted.headline, 'Logo converted to SVG');
    assert.equal(converted.statusKind, 'converted-f13');
    assert.ok(converted.darkSrc.startsWith('data:image/svg+xml'));
    assert.ok(converted.lightSrc.startsWith('data:image/svg+xml'));
  });

  test('prefers wide wordmark SVG over tiny 24x24 icon when deriving dark variant', () => {
    const finn = {
      ...SAMPLE_BRAND_PROFILES['existing-brand'],
      logos: {
        onDark: {
          surface: 'dark' as const,
          svgMarkup: '<svg viewBox="0 0 24 24" width="24" height="16"><path d="M1 1"/></svg>',
        },
        onLight: {
          surface: 'light' as const,
          svgMarkup:
            '<svg viewBox="0 0 75 26" width="75" height="26" aria-label="Auto Abo von FINN" role="img" style="color:#1A1A1A"><path fill="#1A1A1A" d="M0 0"/></svg>',
        },
      },
    };
    const summary = resolveLogoSvgSummary(finn, 'finn.com', false);
    const decodedDark = decodeURIComponent(summary.darkSrc);
    assert.ok(decodedDark.includes('viewBox="0 0 75 26"'));
    assert.ok(decodedDark.includes('#ededed'));
  });

  test('normalizes hex inputs and computes readable contrast ratios for color picker', () => {
    assert.equal(normalizeHexInput('#09f'), '#0099FF');
    assert.equal(normalizeHexInput('0072ea'), '#0072EA');
    assert.equal(normalizeHexInput('not-a-color'), null);
    assert.ok(contrastRatio('#0072EA', '#FFFFFF') >= 4.5);
    assert.equal(pickReadableTextHex('#0072EA'), '#FFFFFF');
    assert.equal(pickReadableTextHex('#FAFAFA'), '#111114');
  });
});
