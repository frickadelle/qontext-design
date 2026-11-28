// Deterministic check of generated code against the brand profile: colours and font families.
import { isInScope } from './scope.mjs';

export const CHECKED_EXTENSIONS = ['.html', '.htm', '.css', '.scss', '.jsx', '.tsx', '.vue', '.svelte', '.svg'];
const MAX_VIOLATIONS = 12;
const GENERIC_FONTS = ['inherit', 'initial', 'unset', 'sans-serif', 'serif', 'monospace', 'system-ui', 'ui-sans-serif', 'ui-monospace', 'material'];

const HEX = /(?<![&\w])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const RGB = /rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/g;
const FONT = /font-family\s*:\s*["']?([^,;}{"'<>]+)/gi; // first family in the stack

export function normalizeHex(raw) {
  const h = raw.replace('#', '');
  const six = h.length <= 4 ? [...h.slice(0, 3)].map((c) => c + c).join('') : h.slice(0, 6);
  return `#${six.toUpperCase()}`;
}

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const distance = (a, b) => Math.hypot(...toRgb(a).map((c, i) => c - toRgb(b)[i]));
const fontKey = (name) => name.toLowerCase().replace(/[^a-z]/g, '');

/**
 * Allows exact brand palette colors plus universal achromatic neutrals (white, black, grays)
 * and ultra-light surface tints so agents retain visual craft & contrast freedom without
 * introducing foreign saturated hues.
 */
export function isAllowedColor(hex, palette) {
  if (palette.includes(hex)) return true;
  const [r, g, b] = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (chroma <= 24) return true; // pure & slate neutrals: white, black, grays for borders/surfaces/text
  const lightness = (max + min) / 510;
  const sat = max === 0 ? 0 : chroma / max;
  if (lightness >= 0.92 && sat <= 0.28) return true; // soft pastel surface tints
  // Allow subtle darker hover/active shades of an existing palette color (never brighter foreign hues).
  if (palette.some((p) => {
    const [pr, pg, pb] = toRgb(p);
    return r <= pr && g <= pg && b <= pb && Math.hypot(r - pr, g - pg, b - pb) <= 32;
  })) return true;
  return false;
}

export function allowedColors(profile, treePath = '/') {
  const fromAssets = profile.assets.filter((a) => isInScope(a.treePath, treePath))
    .flatMap((a) => [...(a.swatches ?? []), ...((a.specCode ?? '').match(HEX) ?? [])]);
  return [...new Set([...profile.master.colors.map((c) => c.hex), ...fromAssets].map(normalizeHex))];
}

function colorViolations(line, lineNo, palette) {
  const found = [
    ...[...line.matchAll(HEX)].filter((m) => !/(href|id|for)=["']$/.test(line.slice(0, m.index))).map((m) => normalizeHex(m[0])),
    ...[...line.matchAll(RGB)].map((m) => normalizeHex(m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join(''))),
  ];
  return found.filter((hex) => !isAllowedColor(hex, palette)).map((hex) => {
    const nearest = [...palette].sort((a, b) => distance(hex, a) - distance(hex, b))[0];
    return { line: lineNo, kind: 'color', value: hex, fix: `use ${nearest}` };
  });
}

function fontViolations(line, lineNo, families) {
  return [...line.matchAll(FONT)].map((m) => m[1].trim())
    .filter((first) => first && !first.startsWith('var(') && !GENERIC_FONTS.some((g) => fontKey(first).includes(fontKey(g)))
      && !families.some((f) => fontKey(first).includes(f) || f.includes(fontKey(first))))
    .map((first) => ({ line: lineNo, kind: 'font', value: first, fix: 'use a brand font family' }));
}

const EMOJI = /\p{Extended_Pictographic}/u;

function voiceViolations(line, lineNo, voiceRules = []) {
  const out = [];
  const bansExclamation = voiceRules.some((r) => /no exclamation|zero exclamation|avoid exclamation|keine ausrufezeichen|never use !/i.test(r));
  const bansEmoji = voiceRules.some((r) => /no emoji|zero emoji|avoid emoji|keine emoji/i.test(r));
  if (bansExclamation) {
    // Match visible HTML/JSX text nodes containing '!' while ignoring code expressions and '!important'.
    const textMatch = line.match(/>([^<>{}]*![^<>{}]*)</);
    if (textMatch && !/!important/i.test(textMatch[1])) {
      out.push({ line: lineNo, kind: 'voice', value: `"${textMatch[1].trim().slice(0, 48)}"`, fix: 'remove exclamation mark per brand voice rules' });
    }
  }
  if (bansEmoji) {
    const emojiMatch = line.match(EMOJI);
    if (emojiMatch) {
      out.push({ line: lineNo, kind: 'voice', value: emojiMatch[0], fix: 'remove emoji per brand voice rules' });
    }
  }
  return out;
}

export function checkText(content, profile, treePath = '/') {
  const palette = allowedColors(profile, treePath);
  const families = [...new Set(profile.master.typography.map((t) => fontKey(t.family)))];
  const voiceRules = profile.master.intent?.voiceRules ?? [];
  const all = content.split('\n').flatMap((line, i) => [
    ...colorViolations(line, i + 1, palette),
    ...fontViolations(line, i + 1, families),
    ...voiceViolations(line, i + 1, voiceRules),
  ]);
  const unique = all.filter((v, i) => all.findIndex((o) => o.kind === v.kind && o.value === v.value) === i);
  return { ok: unique.length === 0, total: unique.length, violations: unique.slice(0, MAX_VIOLATIONS), palette };
}

export function formatReport(file, result, brandName) {
  if (result.ok) return `qontext check: ${file} follows the ${brandName} design system.`;
  return [`qontext check: ${file} breaks the ${brandName} design system (${result.total} issue(s)). Fix these before continuing:`,
    ...result.violations.map((v) => `- line ${v.line}: ${v.kind} ${v.value} is not in the design system → ${v.fix}`),
    `Allowed colours: ${result.palette.join(' ')} (opacity variants are fine).`].join('\n');
}
