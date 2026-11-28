// Measures the RENDERED page in a local headless Chrome (no vision model needed) and compares the numbers
// with the design system: rendered colours, font families, control heights and corner radii.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allowedColors, isAllowedColor, normalizeHex } from './check.mjs';
import { findSubLayer } from './scope.mjs';

const MEASURE_TIMEOUT_MS = 20000;
const HEIGHT_TOLERANCE_PX = 2;
const MAX_VIOLATIONS = 10;
const MARKER = 'qontext-metrics';
const fontKey = (name) => String(name).toLowerCase().replace(/[^a-z]/g, '');

// Runs inside the page. Collects one record per visible element.
const PROBE = `(() => {
  const out = { colors: [], fonts: [], controls: [] };
  const rgb = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return (p.length > 3 && p[3] === 0) ? null : p.slice(0, 3); };
  for (const el of document.querySelectorAll('body, body *')) {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (text) { out.colors.push(rgb(cs.color)); out.fonts.push(cs.fontFamily.split(',')[0]); }
    out.colors.push(rgb(cs.backgroundColor));
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') out.colors.push(rgb(cs.borderTopColor));
    if (el.matches('button, [role="button"], input[type="submit"], input[type="button"]'))
      out.controls.push({ label: (el.textContent || el.value || '').trim().slice(0, 24), height: Math.round(r.height), radius: parseFloat(cs.borderTopLeftRadius) || 0 });
  }
  out.colors = out.colors.filter(Boolean);
  const s = document.createElement('script'); s.type = 'application/json'; s.id = '${MARKER}'; s.textContent = JSON.stringify(out); document.body.appendChild(s);
})();`;

/** Numeric rules for a branch. Prefers structured `constraints`, else reads px ranges from the free text. */
export function deriveRules(profile, treePath) {
  const sub = findSubLayer(profile, treePath);
  const range = (text) => {
    const span = String(text).match(/(\d+)\s*[–-]\s*(\d+)\s*px/);
    if (span) return { min: Number(span[1]), max: Number(span[2]) };
    const cap = String(text).match(/[≤<]\s*(\d+)\s*px/);
    return cap ? { min: 0, max: Number(cap[1]) } : null;
  };
  const heightOverride = sub?.overrides.find((o) => /height/i.test(o.property));
  const radiusToken = profile.master.spacing.find((s) => /radius/i.test(s.token));
  return {
    palette: allowedColors(profile, treePath),
    fonts: [...new Set(profile.master.typography.map((t) => fontKey(t.family)))],
    controlHeight: sub?.constraints?.controlHeight ?? (heightOverride ? range(heightOverride.layerValue) : null),
    controlRadius: sub?.constraints?.controlRadius ?? (radiusToken ? range(radiusToken.value) : null),
  };
}

export function evaluateMetrics(metrics, rules) {
  const hex = (c) => normalizeHex(c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join(''));
  const offColors = [...new Set(metrics.colors.map(hex))].filter((h) => !isAllowedColor(h, rules.palette));
  const offFonts = [...new Set(metrics.fonts.map((f) => f.replace(/["']/g, '').trim()))]
    .filter((f) => f && !rules.fonts.some((b) => fontKey(f).includes(b) || b.includes(fontKey(f))));
  const tall = rules.controlHeight ? metrics.controls.filter((c) => c.height > rules.controlHeight.max + HEIGHT_TOLERANCE_PX) : [];
  const round = rules.controlRadius ? metrics.controls.filter((c) => c.radius > rules.controlRadius.max && c.radius < c.height / 2) : [];
  return [
    ...offColors.map((h) => `rendered colour ${h} is not in the design system`),
    ...offFonts.map((f) => `rendered font "${f}" is not a brand font`),
    ...tall.map((c) => `control "${c.label}" is ${c.height}px high; this surface allows ${rules.controlHeight.min}–${rules.controlHeight.max}px`),
    ...round.map((c) => `control "${c.label}" has ${c.radius}px radius; the design system allows up to ${rules.controlRadius.max}px`),
  ].slice(0, MAX_VIOLATIONS);
}

/** Opens a probed copy of the file next to the original (so relative assets still load) and reads the metrics back. */
export function measureFile(browser, file, [width, height] = [1440, 900]) {
  const probed = join(dirname(file), `.qontext-probe-${basename(file)}`);
  try {
    writeFileSync(probed, `${readFileSync(file, 'utf8')}\n<script>window.addEventListener('load', () => {${PROBE}});</script>`);
    const run = spawnSync(browser, ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', `--window-size=${width},${height}`,
      '--dump-dom', pathToFileURL(probed).href], { timeout: MEASURE_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const match = String(run.stdout).match(new RegExp(`<script type="application/json" id="${MARKER}">([\\s\\S]*?)</script>`));
    if (!match) throw new Error(`Could not measure ${file}: ${run.error?.message ?? 'page did not report metrics'}`);
    return JSON.parse(match[1]);
  } finally {
    rmSync(probed, { force: true });
  }
}
