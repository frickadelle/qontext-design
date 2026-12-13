import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderBrief } from '../src/brief.mjs';
import { allowedColors, checkText, normalizeHex } from '../src/check.mjs';
import { init } from '../src/init.mjs';
import { isInScope, resolveTreePath, retrieve } from '../src/scope.mjs';
import { assertProfile } from '../src/source.mjs';

// Contract test: the kit must work on the profile shape the onboarding/extraction produces.
import { SAMPLE_BRAND_PROFILES } from '../../../apps/web/src/data/onboardingPresets.ts';

const profile = SAMPLE_BRAND_PROFILES['existing-brand'];

describe('scope + retrieval', () => {
  test('inherits root and ancestors, not sibling branches', () => {
    expect(isInScope('/', '/social')).toBe(true);
    expect(isInScope('/portal', '/portal/checkout')).toBe(true);
    expect(isInScope('/social', '/internal-tooling')).toBe(false);
  });
  test('resolves the branch from an intent', () => {
    expect(resolveTreePath(profile, 'build an instagram post for the EV launch')).toBe('/social');
    expect(resolveTreePath(profile, 'internal tooling table for fleet ops')).toBe('/internal-tooling');
    expect(resolveTreePath(profile, 'refactor the parser', '/portal')).toBe('/portal');
  });
  test('filters by branch before ranking', () => {
    const hits = retrieve(profile, 'compact button', '/internal-tooling');
    expect(hits[0].asset.id).toBe('asset-ops-pill');
    expect(hits.some((h) => h.asset.treePath === '/social')).toBe(false);
  });
});

describe('brief', () => {
  test('merges master tokens with the surface overrides and scoped catalog', () => {
    const brief = renderBrief(profile, '/internal-tooling');
    expect(brief).toContain('#0072EA Trusted Blue');
    expect(brief).toContain('OVERRIDE Button & Row Height: 28–32px');
    expect(brief).toContain('asset-ops-pill');
    expect(brief).not.toContain('asset-social-colormatch');
  });
  test('includes logo surface polarity, asset library tags, channelVoice, and wide hero geometry hints', () => {
    const enriched = {
      ...profile,
      master: {
        ...profile.master,
        intent: {
          ...profile.master.intent,
          signals: {
            ...profile.master.intent.signals,
            channelVoice: {
              linkedin: { tone: 'Crisp executive facts', wording: ['Lead with metrics'] },
            },
          },
        },
      },
      logos: { onDark: { surface: 'dark', imageUrl: 'https://cdn.example/logo-white.png' } },
      images: [
        {
          id: 'i1',
          url: 'https://cdn.example/hero.webp',
          kind: 'hero',
          alt: 'Banner',
          tags: ['Hero'],
          customTags: ['Q4-Launch'],
          width: 1920,
          height: 600,
        },
      ],
    };
    const brief = renderBrief(enriched, '/');
    expect(brief).toContain('NEVER inside a white box');
    expect(brief).toContain('[Hero, Q4-Launch]');
    expect(brief).toContain('1920×600 wide banner — render full-width');
    expect(brief).toContain('linkedin (Crisp executive facts)');
    expect(brief).toContain('## Post-Generation Self-Check');
    expect(brief).toContain('provided reference asset');
  });
  test('falls back to logo sourceUrl when imageUrl is absent', () => {
    const enriched = {
      ...profile,
      logos: { onLight: { surface: 'light', sourceUrl: 'https://cdn.example/logo-dark.svg' } },
    };
    const brief = renderBrief(enriched, '/');
    expect(brief).toContain('https://cdn.example/logo-dark.svg');
  });
});

describe('check', () => {
  test('rejects unfinished media URLs while allowing real hosts, prose and relative paths', () => {
    const html = '<img src="https://REPLACE-ME/logo.png">\n<img src="//TODO/hero.jpg">';
    const result = checkText(html, profile);
    expect(result.violations.map(v => v.kind)).toEqual(['asset', 'asset']);
    expect(checkText('<p>REPLACE-ME</p><img src="/logo.png"><img src="https://todo.example/hero.jpg">', profile).ok).toBe(true);
  });
  test('normalizes hex', () => {
    expect(normalizeHex('#fff')).toBe('#FFFFFF');
    expect(normalizeHex('#0072ea80')).toBe('#0072EA');
  });
  test('accepts palette colours, opacity variants and brand fonts', () => {
    const css = 'a{color:#0072ea;background:rgba(26, 26, 26, .08);font-family:"Inter",sans-serif}h1{font-family:Suisse Intl}';
    expect(checkText(css, profile).ok).toBe(true);
  });
  test('reports off-palette colours with the nearest brand colour and foreign fonts', () => {
    const result = checkText('<a href="#faq" style="color:#0a84ff;font-family:Roboto">x</a>\n.b{background:linear-gradient(#ff0000,#fff)}', profile);
    expect(result.violations.map((v) => v.value)).toEqual(['#0A84FF', 'Roboto', '#FF0000']);
    expect(result.violations[0].fix).toBe('use #0072EA');
  });
  test('allows colours used by in-scope component code only', () => {
    expect(allowedColors(profile, '/internal-tooling')).toContain('#26BC58');
  });
  test('allows universal neutrals, soft tints, and subtle darker hover shades while still catching foreign saturated hues', () => {
    const clean = '.card{background:#f8f9fa;border:1px solid #e5e7eb;color:#111827}.tint{background:#fff5f0}.btn:hover{background:#0062cc}';
    expect(checkText(clean, profile).ok).toBe(true);
    const bad = '.cta{background:#9333ea}';
    expect(checkText(bad, profile).ok).toBe(false);
  });
  test('catches off-brand Tailwind color utilities and formal/informal German pronoun drift', () => {
    const twDrift = '<button class="bg-purple-600 text-white">Prüfen Sie Ihr Abo!</button>';
    const result = checkText(twDrift, profile);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.value === 'bg-purple-600')).toBe(true);
    expect(result.violations.some((v) => v.kind === 'voice' && /Du/.test(v.fix))).toBe(true);
  });
  test('catches AI-slop hype words and explicit brand avoid terms in end-user copy', () => {
    const withAvoid = {
      ...profile,
      master: {
        ...profile.master,
        intent: {
          ...profile.master.intent,
          signals: {
            ...profile.master.intent.signals,
            avoid: ['Avoid "cheap"', 'discount'],
          },
        },
      },
    };
    const badCopy = '<h1>Supercharge your cheap discount subscription</h1>';
    const res = checkText(badCopy, withAvoid);
    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.kind === 'voice' && /supercharge/i.test(v.value))).toBe(true);
    expect(res.violations.some((v) => v.kind === 'voice' && /cheap/i.test(v.value))).toBe(true);
    expect(res.violations.some((v) => v.kind === 'voice' && /discount/i.test(v.value))).toBe(true);
  });
  test('catches internal Qontext/CI metadata and raw token specs leaked into end-user copy', () => {
    const leaked = '<footer>Mercedes-Benz Auto Abo · Qontext CI (#0078D6 / 2px radius)</footer>';
    const result = checkText(leaked, profile);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.kind === 'meta-leak')).toBe(true);
    const cleanFooter = '<footer>© 2026 Mercedes-Benz Mobility AG · Impressum · Datenschutz</footer>';
    expect(checkText(cleanFooter, profile).ok).toBe(true);
  });
});

describe('init + source (MCP/CLI parity without hooks)', () => {
  test('rejects a source that is not a brand profile', () => {
    expect(() => assertProfile({ master: {} })).toThrow('not a brand profile');
  });
  test('writes config and AGENTS.md idempotently without injecting Claude hooks', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'qontext-init-'));
    init({ cwd, source: 'https://example.test/finn.json', treePath: '/portal', cli: 'node cli.mjs' });
    init({ cwd, source: 'https://example.test/finn.json', treePath: '/portal', cli: 'node cli.mjs' });
    expect(JSON.parse(readFileSync(join(cwd, '.qontext/config.json'), 'utf8')).treePath).toBe('/portal');
    const agentsMd = readFileSync(join(cwd, 'AGENTS.md'), 'utf8');
    expect(agentsMd.match(/qontext:design-system/g)).toHaveLength(1);
    expect(agentsMd).toContain('tokens');
    expect(agentsMd).toContain('deliverable');
    expect(agentsMd).not.toContain('hook');
    expect(existsSync(join(cwd, '.claude/settings.json'))).toBe(false);
  });
});
