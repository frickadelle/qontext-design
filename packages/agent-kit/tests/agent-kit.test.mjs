import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderBrief, renderBriefReminder, renderCompactBrief } from '../src/brief.mjs';
import { allowedColors, checkText, normalizeHex } from '../src/check.mjs';
import { onPostEdit, onPrompt } from '../src/hooks.mjs';
import { init, mergeHooks } from '../src/init.mjs';
import { classifyLocal, classifyPrompt } from '../src/router.mjs';
import { isInScope, resolveTreePath, retrieve } from '../src/scope.mjs';
import { assertProfile } from '../src/source.mjs';

// Contract test: the kit must work on the profile shape the onboarding/extraction produces.
import { SAMPLE_BRAND_PROFILES } from '../../../apps/web/src/data/onboardingPresets.ts';

const profile = SAMPLE_BRAND_PROFILES['existing-brand'];
const config = { source: 'x', treePath: '/' };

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
  test('includes logo surface polarity and wide hero image geometry hints for smaller models', () => {
    const enriched = {
      ...profile,
      logos: { onDark: { surface: 'dark', imageUrl: 'https://cdn.example/logo-white.png' } },
      images: [{ id: 'i1', url: 'https://cdn.example/hero.webp', kind: 'hero', alt: 'Banner', width: 1920, height: 600 }],
    };
    const brief = renderBrief(enriched, '/');
    expect(brief).toContain('NEVER inside a white box');
    expect(brief).toContain('1920×600 wide banner — render full-width');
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
});

describe('router + hooks', () => {
  test('classifyLocal catches implicit DE/EN visual prompts and blocks FP traps', () => {
    expect(classifyLocal('Bau mir eine neue Preisübersicht für unsere Kunden', profile).visual).toBe(true);
    expect(classifyLocal('Build an Instagram post for our EV offer', profile).visual).toBe(true);
    expect(classifyLocal('Fix the HTTP POST endpoint in auth.ts', profile).visual).toBe(false);
    expect(classifyLocal('Add a column to the users database table migration', profile).visual).toBe(false);
    expect(classifyLocal('Write a technical system design doc for Redis caching', profile).visual).toBe(false);
    expect(classifyLocal('Build a CLI tool to export CSV logs', profile).visual).toBe(false);
    expect(classifyLocal('Add a pricing comparison card for our 3 tiers', profile).ambiguous).toBe(true);
  });

  test('hybrid router calls Gemini Decision Model only on ambiguous prompts', async () => {
    let fetchCalls = 0;
    const mockFetch = async () => {
      fetchCalls++;
      return {
        ok: true,
        json: async () => ({ visual: true, confidence: 0.92, treePath: '/portal', reason: 'pricing UI card', model: 'gemini-3.5-flash-lite' }),
      };
    };
    const cfg = { source: 'https://qontext.example/api/brands/finn', treePath: '/', hookMode: 'hybrid' };

    const strong = await classifyPrompt('Build a responsive landing page', profile, cfg, { fetchImpl: mockFetch });
    expect(strong.visual).toBe(true);
    expect(strong.llmCalled).toBe(false);

    const skip = await classifyPrompt('Fix the HTTP POST endpoint in auth.ts', profile, cfg, { fetchImpl: mockFetch });
    expect(skip.visual).toBe(false);
    expect(skip.llmCalled).toBe(false);
    expect(fetchCalls).toBe(0);

    const ambig = await classifyPrompt('Add a pricing comparison card for our 3 tiers', profile, cfg, { fetchImpl: mockFetch });
    expect(ambig.visual).toBe(true);
    expect(ambig.llmCalled).toBe(true);
    expect(ambig.treePath).toBe('/portal');
    expect(fetchCalls).toBe(1);
  });

  test('prompt hook injects compact brief once per session+scope and uses tiny reminder on follow-up turns', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qontext-session-'));
    const cfg = { source: 'x', treePath: '/', hookMode: 'keywords', briefMode: 'compact' };

    const nonUi = await onPrompt({ prompt: 'fix the flaky sync script', cwd: dir, session_id: 's1' }, profile, cfg);
    expect(nonUi.stdout).toBe('');

    const turn1 = await onPrompt({ prompt: 'Build an Instagram post for our EV offer', cwd: dir, session_id: 's1' }, profile, cfg);
    expect(turn1.stdout).toContain('scope `/social`');
    expect(turn1.stdout.length).toBeLessThan(renderBrief(profile, '/social').length);

    const turn2 = await onPrompt({ prompt: 'Make the Instagram headline bigger', cwd: dir, session_id: 's1' }, profile, cfg);
    expect(turn2.stdout).toBe(renderBriefReminder(profile, '/social'));
    expect(turn2.stdout.length).toBeLessThan(200);
    expect(renderCompactBrief(profile, '/social').length).toBeLessThan(renderBrief(profile, '/social').length);
  });

  test('post-edit hook blocks with exit 2 on violations and passes clean or non-UI files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qontext-'));
    const bad = join(dir, 'bad.html'); const good = join(dir, 'good.css'); const other = join(dir, 'notes.md');
    writeFileSync(bad, '<p style="color:#ff00aa">x</p>'); writeFileSync(good, 'p{color:#1a1a1a}'); writeFileSync(other, '#ff00aa');
    const blocked = onPostEdit({ cwd: dir, tool_input: { file_path: bad } }, profile, config);
    expect(blocked.exitCode).toBe(2);
    expect(blocked.stderr).toContain('#FF00AA');
    expect(onPostEdit({ cwd: dir, tool_input: { file_path: good } }, profile, config).exitCode).toBe(0);
    expect(onPostEdit({ cwd: dir, tool_input: { file_path: other } }, profile, config).exitCode).toBe(0);
  });
});

describe('init + source', () => {
  test('rejects a source that is not a brand profile', () => {
    expect(() => assertProfile({ master: {} })).toThrow('not a brand profile');
  });
  test('adds hooks without dropping existing ones and stays idempotent', () => {
    const existing = { hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo drift' }] }] } };
    const once = mergeHooks(existing, 'node cli.mjs');
    const twice = mergeHooks(once, 'node cli.mjs');
    expect(twice.hooks.UserPromptSubmit).toHaveLength(2);
    expect(twice.hooks.PostToolUse).toHaveLength(1);
    expect(existing.hooks.UserPromptSubmit).toHaveLength(1);
  });
  test('writes config, settings, .mcp.json, AGENTS.md and Cursor rules idempotently', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'qontext-init-'));
    init({ cwd, source: 'https://example.test/api/brands/finn', treePath: '/portal', cli: 'node cli.mjs', mode: 'all' });
    init({ cwd, source: 'https://example.test/api/brands/finn', treePath: '/portal', cli: 'node cli.mjs', mode: 'all' });
    const cfg = JSON.parse(readFileSync(join(cwd, '.qontext/config.json'), 'utf8'));
    expect(cfg.treePath).toBe('/portal');
    expect(cfg.hookMode).toBe('hybrid');
    expect(cfg.briefMode).toBe('compact');
    const mcp = JSON.parse(readFileSync(join(cwd, '.mcp.json'), 'utf8'));
    expect(mcp.mcpServers['qontext-design'].url).toBe('https://example.test/mcp');
    expect(mcp.mcpServers['qontext-design'].headers['X-Qontext-Brand']).toBe('finn');
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8').match(/qontext:design-system/g)).toHaveLength(1);
    expect(readFileSync(join(cwd, '.cursor/rules/qontext-design.mdc'), 'utf8')).toContain('get_brand_brief');
  });
  test('supports dedicated mcp-only and cli-only connection modes', () => {
    const mcpDir = mkdtempSync(join(tmpdir(), 'qontext-mcp-'));
    init({ cwd: mcpDir, source: 'https://example.test/api/brands/finn', cli: 'node cli.mjs', mode: 'mcp' });
    expect(readFileSync(join(mcpDir, 'AGENTS.md'), 'utf8')).toContain('get_brand_brief');
    expect(JSON.parse(readFileSync(join(mcpDir, '.mcp.json'), 'utf8')).mcpServers['qontext-design'].url).toBe('https://example.test/mcp');

    const cliDir = mkdtempSync(join(tmpdir(), 'qontext-cli-'));
    init({ cwd: cliDir, source: '/tmp/finn.json', cli: 'node cli.mjs', mode: 'cli' });
    expect(readFileSync(join(cliDir, 'AGENTS.md'), 'utf8')).toContain('pull --intent');
    expect(readFileSync(join(cliDir, '.cursor/rules/qontext-design.mdc'), 'utf8')).toContain('pull --intent');
  });
});
