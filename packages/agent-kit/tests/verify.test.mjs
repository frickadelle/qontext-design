import { describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAMPLE_BRAND_PROFILES } from '../../../apps/web/src/data/onboardingPresets.ts';
import { MAX_STOP_ROUNDS, onPostEdit, onStop } from '../src/hooks.mjs';
import { mergeHooks } from '../src/init.mjs';
import { judgeScreenshot, parseVerdict, PASS_SCORE } from '../src/judge.mjs';
import { readState } from '../src/state.mjs';
import { deriveRules, evaluateMetrics } from '../src/measure.mjs';
import { verifyFile } from '../src/verify.mjs';

const profile = SAMPLE_BRAND_PROFILES['existing-brand'];
const config = { source: 'x', treePath: '/internal-tooling' };
const tmp = () => mkdtempSync(join(tmpdir(), 'qontext-verify-'));
const write = (dir, name, content) => { const f = join(dir, name); writeFileSync(f, content); return f; };
const depsWith = (verdict, env = { GEMINI_API_KEY: 'test-key' }) => ({
  env, findBrowser: () => '/fake/chrome', screenshot: (_b, _f, png) => png, judgeScreenshot: async () => verdict,
  measureFile: () => CLEAN,
});
const CLEAN = { colors: [[26, 26, 26], [255, 255, 255]], fonts: ['Inter'], controls: [{ label: 'Approve', height: 30, radius: 2 }] };

describe('judge (Gemini mocked, offline)', () => {
  test('parses verdicts and applies the pass threshold', () => {
    expect(parseVerdict('```json\n{"score": 8, "issues": []}\n```').ok).toBe(true);
    expect(parseVerdict(`{"score": ${PASS_SCORE - 1}, "issues": ["too much padding"]}`).ok).toBe(false);
    expect(() => parseVerdict('looks fine')).toThrow('no JSON');
  });
  test('sends the brief and the screenshot to the model', async () => {
    const png = write(tmp(), 'shot.png', 'png-bytes');
    let request;
    const fetchImpl = async (url, init) => {
      request = { url, body: JSON.parse(init.body), key: init.headers['x-goog-api-key'] };
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"score": 4, "issues": ["giant hero button"]}' }] } }] }) };
    };
    const verdict = await judgeScreenshot({ pngPath: png, profile, treePath: '/internal-tooling', apiKey: 'k', model: 'm', fetchImpl });
    expect(verdict).toEqual({ score: 4, issues: ['giant hero button'], ok: false });
    expect(request.url).toContain('/models/m:generateContent');
    expect(request.key).toBe('k');
    expect(request.body.contents[0].parts[0].text).toContain('OVERRIDE Button & Row Height');
    expect(request.body.contents[0].parts[1].inline_data.mime_type).toBe('image/png');
  });
});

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
  test('fails on colour violations before spending a judge call', async () => {
    const f = write(tmp(), 'a.html', '<p style="color:#ff00aa">x</p>');
    const r = await verifyFile(f, profile, '/', depsWith({ ok: true, score: 9, issues: [] }));
    expect(r.ok).toBe(false);
    expect(r.report).toContain('#FF00AA');
  });
  test('fails when the judge rejects and passes when it accepts', async () => {
    const f = write(tmp(), 'a.html', '<p style="color:#1a1a1a">x</p>');
    const bad = await verifyFile(f, profile, '/', depsWith({ ok: false, score: 4, issues: ['buttons too large for ops tool'] }));
    expect(bad.ok).toBe(false);
    expect(bad.report).toContain('buttons too large');
    expect((await verifyFile(f, profile, '/', depsWith({ ok: true, score: 8, issues: [] }))).visual).toBe('measured + vision: passed');
  });
  test('fails on measured issues without needing a vision model', async () => {
    const f = write(tmp(), 'a.html', '<button class="cta">Go</button>');
    const deps = { ...depsWith(null, {}), measureFile: () => ({ ...CLEAN, controls: [{ label: 'Go', height: 56, radius: 12 }] }) };
    const r = await verifyFile(f, profile, '/internal-tooling', deps);
    expect(r.ok).toBe(false);
    expect(r.report).toContain('"Go" is 56px high; this surface allows 28–32px');
    expect(r.report).toContain('12px radius');
  });
  test('skips the vision step without key, browser or on judge errors, and never blocks then', async () => {
    const f = write(tmp(), 'a.html', '<p style="color:#1a1a1a">x</p>');
    expect((await verifyFile(f, profile, '/', depsWith(null, {}))).visual).toContain('measured: passed');
    expect((await verifyFile(f, profile, '/', { ...depsWith(null), findBrowser: () => null })).visual).toContain('no Chrome');
    const broken = { ...depsWith(null), judgeScreenshot: async () => { throw new Error('Judge model responded 500'); } };
    const r = await verifyFile(f, profile, '/', broken);
    expect(r.ok).toBe(true);
    expect(r.visual).toContain('500');
  });
});

describe('stop gate', () => {
  test('post-edit remembers UI files and stop blocks until they pass, at most MAX_STOP_ROUNDS times', async () => {
    const cwd = tmp();
    const f = write(cwd, 'page.html', '<p style="color:#1a1a1a">x</p>');
    const input = { cwd, session_id: 's1', tool_input: { file_path: f } };
    onPostEdit(input, profile, config);
    expect(readState(cwd, 's1').files).toEqual([f]);

    const reject = async () => ({ ok: false, report: 'qontext verify: too playful', visual: 'failed' });
    for (let round = 1; round <= MAX_STOP_ROUNDS; round++) {
      const blocked = await onStop(input, profile, config, reject);
      expect(blocked.exitCode).toBe(2);
      expect(blocked.stderr).toContain(`round ${round}/${MAX_STOP_ROUNDS}`);
    }
    const released = await onStop(input, profile, config, reject);
    expect(released.exitCode).toBe(0);
    expect(released.stderr).toContain('letting the agent stop');
  });
  test('stop passes when nothing was edited or everything is on-brand', async () => {
    const cwd = tmp();
    expect((await onStop({ cwd, session_id: 's2' }, profile, config)).exitCode).toBe(0);
    const f = write(cwd, 'ok.css', 'p{color:#1a1a1a}');
    onPostEdit({ cwd, session_id: 's2', tool_input: { file_path: f } }, profile, config);
    expect((await onStop({ cwd, session_id: 's2' }, profile, config)).exitCode).toBe(0);
  });
  test('init registers the stop hook', () => {
    expect(mergeHooks({}, 'node cli.mjs').hooks.Stop[0].hooks[0].command).toBe('node cli.mjs hook stop');
  });
});
