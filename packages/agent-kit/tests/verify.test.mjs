import { describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAMPLE_BRAND_PROFILES } from '../../../apps/web/src/data/onboardingPresets.ts';
import { deriveRules, evaluateMetrics } from '../src/measure.mjs';
import { verifyFile } from '../src/verify.mjs';

const profile = SAMPLE_BRAND_PROFILES['existing-brand'];
const tmp = () => mkdtempSync(join(tmpdir(), 'qontext-verify-'));
const write = (dir, name, content) => { const f = join(dir, name); writeFileSync(f, content); return f; };
const depsWith = (metrics = CLEAN) => ({ env: {}, findBrowser: () => '/fake/chrome', measureFile: () => metrics });
const CLEAN = { colors: [[26, 26, 26], [255, 255, 255]], fonts: ['Inter'], controls: [{ label: 'Approve', height: 30, radius: 2 }] };

describe('rendered measurement', () => {
  test('derives numeric rules from the branch overrides and radius token', () => {
    const rules = deriveRules(profile, '/internal-tooling');
    expect(rules.controlHeight).toEqual({ min: 28, max: 32 });
    expect(rules.controlRadius).toEqual({ min: 2, max: 4 });
    expect(deriveRules(profile, '/').controlHeight).toBeNull();
  });
  test('flags rendered colours and fonts, tolerates pills and small height drift', () => {
    const rules = deriveRules(profile, '/internal-tooling');
    const metrics = { colors: [[255, 0, 0], [26, 26, 26]], fonts: ['Arial', '"Inter"'], controls: [{ label: 'Ok', height: 34, radius: 2 }, { label: 'Pill', height: 24, radius: 999 }] };
    expect(evaluateMetrics(metrics, rules)).toEqual(['rendered colour #FF0000 is not in the design system', 'rendered font "Arial" is not a brand font']);
  });
});

describe('verifyFile', () => {
  test('fails on source violations before opening a browser', async () => {
    const f = write(tmp(), 'a.html', '<p style="color:#ff00aa">x</p>');
    const r = await verifyFile(f, profile, '/', { ...depsWith(), measureFile: () => { throw new Error('must not render'); } });
    expect(r.ok).toBe(false);
    expect(r.report).toContain('#FF00AA');
  });
  test('fails on measured issues and passes clean pages', async () => {
    const f = write(tmp(), 'a.html', '<button class="cta">Go</button>');
    const r = await verifyFile(f, profile, '/internal-tooling', depsWith({ ...CLEAN, controls: [{ label: 'Go', height: 56, radius: 12 }] }));
    expect(r.ok).toBe(false);
    expect(r.report).toContain('"Go" is 56px high; this surface allows 28–32px');
    expect(r.report).toContain('12px radius');
    expect((await verifyFile(f, profile, '/internal-tooling', depsWith())).measured).toBe('passed');
  });
  test('never blocks when no browser is available or measuring breaks', async () => {
    const f = write(tmp(), 'a.html', '<p style="color:#1a1a1a">x</p>');
    expect((await verifyFile(f, profile, '/', { ...depsWith(), findBrowser: () => null })).measured).toContain('no Chrome');
    const r = await verifyFile(f, profile, '/', { ...depsWith(), measureFile: () => { throw new Error('page did not report metrics'); } });
    expect(r.ok).toBe(true);
    expect(r.measured).toContain('did not report');
  });
});
