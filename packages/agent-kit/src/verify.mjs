// Full verification of one file, cheapest first: source check -> rendered measurement -> optional vision judge.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { CHECKED_EXTENSIONS, checkText, formatReport } from './check.mjs';
import { judgeScreenshot } from './judge.mjs';
import { deriveRules, evaluateMetrics, measureFile } from './measure.mjs';
import { findBrowser, RENDERABLE_EXTENSIONS, screenshot } from './render.mjs';

const defaultDeps = { findBrowser, screenshot, judgeScreenshot, measureFile, env: process.env };

/** Returns { ok, report, visual: 'passed' | 'failed' | 'skipped: <why>' }. */
export async function verifyFile(file, profile, treePath, deps = defaultDeps) {
  const ext = extname(file).toLowerCase();
  if (!existsSync(file) || !CHECKED_EXTENSIONS.includes(ext)) return { ok: true, report: '', visual: 'skipped: not a UI file' };
  const result = checkText(readFileSync(file, 'utf8'), profile, treePath);
  if (!result.ok) return { ok: false, report: formatReport(file, result, profile.master.brandName), visual: 'skipped: fix colours/fonts first' };

  if (!RENDERABLE_EXTENSIONS.includes(ext)) return { ok: true, report: '', visual: 'skipped: not renderable' };
  const browser = deps.findBrowser(deps.env);
  if (!browser) return { ok: true, report: '', visual: 'skipped: no Chrome found (set QONTEXT_CHROME)' };

  try {
    const issues = evaluateMetrics(deps.measureFile(browser, file), deriveRules(profile, treePath));
    if (issues.length) {
      const report = [`qontext verify: ${file} renders off-brand (${issues.length} measured issue(s)). Fix these:`, ...issues.map((i) => `- ${i}`)].join('\n');
      return { ok: false, report, visual: 'measured: failed' };
    }
  } catch (error) {
    return { ok: true, report: '', visual: `skipped: ${error.message}` }; // a broken browser must not trap the agent
  }

  const apiKey = deps.env.GEMINI_API_KEY; // optional qualitative layer on top of the measurement
  if (!apiKey) return { ok: true, report: `qontext verify: ${file} passed source check and rendered measurement.`, visual: 'measured: passed (vision judge off: GEMINI_API_KEY not set)' };

  try {
    const pngPath = deps.screenshot(browser, file, join(mkdtempSync(join(tmpdir(), 'qontext-shot-')), 'shot.png'));
    const verdict = await deps.judgeScreenshot({ pngPath, profile, treePath, apiKey });
    if (verdict.ok) return { ok: true, report: `qontext verify: ${file} scored ${verdict.score}/10.`, visual: 'measured + vision: passed' };
    const report = [`qontext verify: ${file} does not look on-brand yet (${verdict.score}/10). Fix these and re-check:`,
      ...verdict.issues.map((i) => `- ${i}`)].join('\n');
    return { ok: false, report, visual: 'vision: failed' };
  } catch (error) {
    return { ok: true, report: '', visual: `skipped: ${error.message}` }; // a broken judge must not trap the agent
  }
}
