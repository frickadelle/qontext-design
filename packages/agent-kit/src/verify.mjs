// Deterministic verification of one file, cheapest first: source check -> rendered measurement.
// The qualitative look is done by the working agent itself (see onStop self-review), not by a second model.
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { CHECKED_EXTENSIONS, checkText, formatReport } from './check.mjs';
import { deriveRules, evaluateMetrics, measureFile } from './measure.mjs';
import { findBrowser, RENDERABLE_EXTENSIONS } from './render.mjs';

const defaultDeps = { findBrowser, measureFile, env: process.env };

/** Returns { ok, report, measured: 'passed' | 'failed' | 'skipped: <why>' }. */
export async function verifyFile(file, profile, treePath, deps = defaultDeps) {
  const ext = extname(file).toLowerCase();
  if (!existsSync(file) || !CHECKED_EXTENSIONS.includes(ext)) return { ok: true, report: '', measured: 'skipped: not a UI file' };
  const result = checkText(readFileSync(file, 'utf8'), profile, treePath);
  if (!result.ok) return { ok: false, report: formatReport(file, result, profile.master.brandName), measured: 'skipped: fix colours/fonts first' };

  if (!RENDERABLE_EXTENSIONS.includes(ext)) return { ok: true, report: '', measured: 'skipped: not renderable' };
  const browser = deps.findBrowser(deps.env);
  if (!browser) return { ok: true, report: '', measured: 'skipped: no Chrome found (set QONTEXT_CHROME)' };

  try {
    const issues = evaluateMetrics(deps.measureFile(browser, file), deriveRules(profile, treePath));
    if (issues.length === 0) return { ok: true, report: `qontext verify: ${file} passed source check and rendered measurement.`, measured: 'passed' };
    const report = [`qontext verify: ${file} renders off-brand (${issues.length} measured issue(s)). Fix these:`, ...issues.map((i) => `- ${i}`)].join('\n');
    return { ok: false, report, measured: 'failed' };
  } catch (error) {
    return { ok: true, report: '', measured: `skipped: ${error.message}` }; // a broken browser must not trap the agent
  }
}
