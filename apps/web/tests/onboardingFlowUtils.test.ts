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
  tintMonochromeSvg,
} from '../src/components/onboarding/onboardingFlowUtils.ts';

describe('4-step onboarding flow helpers', () => {
  test('normalizes bare domains and extracts clean display domain', () => {
    assert.equal(normalizeWebsiteUrl('finn.com'), 'https://finn.com');
    assert.equal(normalizeWebsiteUrl('https://www.finn.com/de-DE'), 'https://www.finn.com/de-DE');
    assert.equal(normalizeWebsiteUrl('   '), null);
    assert.equal(extractDisplayDomain('https://www.finn.com/de-DE/autos'), 'finn.com');
  });

  test('builds live crawl stages from real crawled page URLs plus logo verification step', () => {
    const stages = buildCrawledStagesFromPages('finn.com', [
      { url: 'https://www.finn.com/de-DE', status: 'ok' },
      { url: 'https://www.finn.com/de-DE/subscribe/deals', status: 'ok' },
      { url: 'https://www.finn.com/de-DE/imprint', status: 'ok' },
    ]);

    assert.equal(stages.length, 6);
    assert.equal(stages[0].runningLabel, 'Scanning finn.com/de-DE');
    assert.equal(stages[1].doneLabel, 'Scanned finn.com/de-DE/subscribe/deals');
    assert.equal(stages[2].doneLabel, 'Scanned finn.com/de-DE/imprint');
    assert.equal(stages[5].doneLabel, 'Brand logo captured');
  });

  test('supports native SVG, direct raster PNG logos, and Gemini verification status without F13', () => {
    assert.equal(
      isRasterLogo({ surface: 'light', dataUri: 'data:image/png;base64,iVBORw0KGgo=' }),
      true
    );
    assert.equal(
      isRasterLogo({ surface: 'dark', svgMarkup: '<svg viewBox="0 0 10 10"></svg>' }),
      false
    );

    const finn = {
      ...SAMPLE_BRAND_PROFILES['existing-brand'],
      logos: {
        ...SAMPLE_BRAND_PROFILES['existing-brand'].logos,
        verification: {
          verifiedBy: 'gemini-vision' as const,
          confidence: 0.96,
          reason: 'Selected header SVG wordmark.',
        },
      },
    };
    const svgSummary = resolveLogoSvgSummary(finn, 'finn.com');
    assert.equal(svgSummary.headline, 'Brand logo extracted');
    assert.equal(svgSummary.statusKind, 'native-svg');
    assert.equal(svgSummary.hasExtractedLogo, true);
    assert.equal(svgSummary.primarySurface, 'light');
    assert.ok(svgSummary.primarySrc?.startsWith('data:image/svg+xml'));
    assert.equal(svgSummary.badgeText, 'Gemini verified · SVG');
    assert.ok(svgSummary.darkSrc.startsWith('data:image/svg+xml'));
    assert.ok(svgSummary.lightSrc.startsWith('data:image/svg+xml'));

    const darkOnlyStarProfile = {
      ...SAMPLE_BRAND_PROFILES['existing-brand'],
      logos: {
        onDark: {
          surface: 'dark' as const,
          svgMarkup:
            '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator -->\n<svg viewBox="0 0 29 28"><path fill="#FFFFFF" d="M14 0L28 28H0z"/></svg>',
        },
        verification: {
          verifiedBy: 'gemini-vision' as const,
          reason: 'Selected Mercedes-Benz three-pointed star.',
        },
      },
    };
    const darkOnlySummary = resolveLogoSvgSummary(darkOnlyStarProfile, 'mercedes-benz.com');
    assert.equal(darkOnlySummary.hasExtractedLogo, true);
    assert.equal(darkOnlySummary.primarySurface, 'dark');
    assert.ok(darkOnlySummary.primarySrc?.startsWith('data:image/svg+xml'));
    assert.ok(decodeURIComponent(darkOnlySummary.lightSrc).includes('#1a1a1a'));

    const rasterProfile = {
      ...SAMPLE_BRAND_PROFILES['existing-brand'],
      logos: {
        onLight: { surface: 'light' as const, dataUri: 'data:image/png;base64,iVBORw0KGgo=' },
        verification: {
          verifiedBy: 'gemini-vision' as const,
          reason: 'Picked MEILLER logo.png and rejected TÜV badge.',
        },
      },
    };
    const rasterSummary = resolveLogoSvgSummary(rasterProfile, 'meiller.com');
    assert.equal(rasterSummary.statusKind, 'native-raster');
    assert.equal(rasterSummary.hasExtractedLogo, true);
    assert.equal(rasterSummary.badgeText, 'Gemini verified · image');
    assert.equal(rasterSummary.primarySrc, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(rasterSummary.lightSrc, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(rasterSummary.darkSrc, 'data:image/png;base64,iVBORw0KGgo=');
    assert.ok(rasterSummary.lightFilename.endsWith('.png'));

    const missingLogoProfile = {
      ...SAMPLE_BRAND_PROFILES['existing-brand'],
      logos: {
        verification: {
          verifiedBy: 'gemini-vision' as const,
          reason: 'Rejected third-party TÜV seal.',
          rejectedCount: 1,
        },
      },
    };
    const fallbackSummary = resolveLogoSvgSummary(missingLogoProfile, 'meiller.com');
    assert.equal(fallbackSummary.statusKind, 'generated-vector');
    assert.equal(fallbackSummary.hasExtractedLogo, false);
    assert.equal(fallbackSummary.primarySrc, null);
    assert.equal(fallbackSummary.badgeText, 'No logo extracted');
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
    const summary = resolveLogoSvgSummary(finn, 'finn.com');
    const decodedDark = decodeURIComponent(summary.darkSrc);
    assert.ok(decodedDark.includes('viewBox="0 0 75 26"'));
    assert.ok(decodedDark.includes('#ededed'));
  });

  test('preserves multi-color, gradient, and two-tone SVGs instead of flattening to one ink', () => {
    const porscheCrest =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 80"><path fill="#D5A021" d="M0 0h64v80H0z"/><path fill="#D5001C" d="M8 8h24v24H8z"/><path fill="#111111" d="M32 32h24v24H32z"/></svg>';
    const tintedCrest = tintMonochromeSvg(porscheCrest, '#ededed');
    assert.ok(tintedCrest.includes('#D5A021'));
    assert.ok(tintedCrest.includes('#D5001C'));
    assert.ok(!tintedCrest.includes('#ededed'));

    const twoToneBadge =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect fill="#111111" width="64" height="64"/><path fill="#FFFFFF" d="M16 16h32v32H16z"/></svg>';
    const tintedBadge = tintMonochromeSvg(twoToneBadge, '#ededed');
    assert.ok(tintedBadge.includes('#111111'));
    assert.ok(tintedBadge.includes('#FFFFFF'));

    const monoWordmark =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path fill="#111111" d="M0 0h120v24H0z"/></svg>';
    const tintedMono = tintMonochromeSvg(monoWordmark, '#ededed');
    assert.ok(tintedMono.includes('#ededed'));
    assert.ok(!tintedMono.includes('#111111'));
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
