import { describe, expect, it } from 'bun:test';
import { detectBotProtectionFromResponse } from '../src/lib/brandApi';

describe('detectBotProtectionFromResponse', () => {
  it('passes through structured blockedByBotProtection from the server', () => {
    const detected = detectBotProtectionFromResponse(
      {
        blockedByBotProtection: {
          detected: true,
          provider: 'cloudflare',
          title: 'Just a moment...',
          url: 'https://www.meiller-umwelttechnik.de/',
          reason: 'Cloudflare served a challenge page ("Just a moment...") to our cloud crawler.',
        },
      },
      'https://www.meiller-umwelttechnik.de/'
    );
    expect(detected?.detected).toBe(true);
    expect(detected?.provider).toBe('cloudflare');
    expect(detected?.title).toBe('Just a moment...');
  });

  it('infers Akamai or Cloudflare bot protection from empty interstitial responses', () => {
    const akamai = detectBotProtectionFromResponse(
      {
        colors: [],
        images: [],
        logos: { all: [] },
        pagesCrawled: [{ url: 'https://www.audi.de/', status: 'ok', title: 'Access Denied' }],
      },
      'https://www.audi.de/'
    );
    expect(akamai?.detected).toBe(true);
    expect(akamai?.provider).toBe('akamai');

    const cf = detectBotProtectionFromResponse(
      {
        colors: [],
        images: [],
        logos: { all: [] },
        pagesCrawled: [{ url: 'https://www.vitra.com/', status: 'ok', title: 'Just a moment...' }],
      },
      'https://www.vitra.com/'
    );
    expect(cf?.detected).toBe(true);
    expect(cf?.provider).toBe('cloudflare');

    const germanCf = detectBotProtectionFromResponse(
      {
        profile: {
          id: 'nur-einen-moment',
          sourceSummary: 'meiller-umwelttechnik.de',
          master: {
            brandName: 'Nur einen Moment…',
            tagline: '',
            colors: [{ name: 'Foreground', role: 'foreground', hex: '#313131', usage: 'text' }],
            typography: [],
            spacing: { baseUnitPx: 8, borderRadii: [] },
            intent: { tone: '', voiceRules: [], audience: '' },
            gaps: [],
          },
          subLayers: [],
        } as never,
        pagesCrawled: [{ url: 'https://www.meiller-umwelttechnik.de/', status: 'ok', title: 'Nur einen Moment…' }],
      },
      'https://www.meiller-umwelttechnik.de/'
    );
    expect(germanCf?.detected).toBe(true);
    expect(germanCf?.provider).toBe('cloudflare');
  });

  it('returns null when real brand tokens or assets were extracted', () => {
    const ok = detectBotProtectionFromResponse(
      {
        colors: [{ hex: '#111111' }],
        pagesCrawled: [{ url: 'https://stripe.com/', status: 'ok', title: 'Stripe' }],
      },
      'https://stripe.com/'
    );
    expect(ok).toBeNull();
  });
});
