// Deterministic check of generated code against the brand profile: colours and font families.
import { isInScope } from './scope.mjs';

export const CHECKED_EXTENSIONS = ['.html', '.htm', '.css', '.scss', '.jsx', '.tsx', '.vue', '.svelte', '.svg'];
const MAX_VIOLATIONS = 12;
const GENERIC_FONTS = ['inherit', 'initial', 'unset', 'sans-serif', 'serif', 'monospace', 'system-ui', 'ui-sans-serif', 'ui-monospace', 'material'];

const HEX = /(?<![&\w])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const RGB = /rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/g;
const FONT = /font-family\s*:\s*["']?([^,;}{"'<>]+)/gi; // first family in the stack
const TW_COLOR = /\b(?:bg|text|border|from|to|via|ring|fill|stroke)-(purple|violet|fuchsia|pink|rose|indigo|cyan|teal|emerald|lime|amber|orange|yellow|red|blue|sky|green)-(400|500|600|700|800|900)\b/g;
const TW_PALETTE_HEX = {
  purple: '#9333EA',
  violet: '#7C3AED',
  fuchsia: '#C026D3',
  pink: '#DB2777',
  rose: '#E11D48',
  indigo: '#4F46E5',
  cyan: '#0891B2',
  teal: '#0D9488',
  emerald: '#059669',
  lime: '#65A30D',
  amber: '#D97706',
  orange: '#EA580C',
  yellow: '#CA8A04',
  red: '#DC2626',
  blue: '#2563EB',
  sky: '#0284C7',
  green: '#16A34A',
};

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
  const hexIssues = found.filter((hex) => !isAllowedColor(hex, palette)).map((hex) => {
    const nearest = [...palette].sort((a, b) => distance(hex, a) - distance(hex, b))[0];
    return { line: lineNo, kind: 'color', value: hex, fix: `use ${nearest}` };
  });
  const twIssues = [...line.matchAll(TW_COLOR)].flatMap((m) => {
    const familyHex = TW_PALETTE_HEX[m[1]];
    if (!familyHex || isAllowedColor(familyHex, palette)) return [];
    const nearest = [...palette].sort((a, b) => distance(familyHex, a) - distance(familyHex, b))[0];
    return [{ line: lineNo, kind: 'color', value: m[0], fix: `replace off-brand Tailwind class with ${nearest}` }];
  });
  return [...hexIssues, ...twIssues];
}

function fontViolations(line, lineNo, families) {
  return [...line.matchAll(FONT)].map((m) => m[1].trim())
    .filter((first) => first && !first.startsWith('var(') && !GENERIC_FONTS.some((g) => fontKey(first).includes(fontKey(g)))
      && !families.some((f) => fontKey(first).includes(f) || f.includes(fontKey(first))))
    .map((first) => ({ line: lineNo, kind: 'font', value: first, fix: 'use a brand font family' }));
}

const EMOJI = /(?!©|®|™)\p{Extended_Pictographic}/u;
const AI_SLOP_HYPE_RE = /\b(supercharge|revolutionize|game-changing|unlock the power|elevate your)\b/i;
const META_AVOID_RE = /\b(no |zero |avoid |never |generic |unrelated |placeholder|exclamation|emoji|foreign|color|colour|palette|slop|jargon|hype)\b/i;

function extractBannedTerms(avoidList = []) {
  const terms = [];
  for (const raw of avoidList) {
    const entry = String(raw || '').trim();
    if (!entry) continue;
    // Quoted banned words/phrases like 'avoid "cheap" or "discount"'
    for (const m of entry.matchAll(/["'“”]([^"'“”]{2,32})["'“”]/g)) {
      if (m[1]?.trim()) terms.push(m[1].trim());
    }
    // Concise literal banned terms (1-2 words) that aren't meta-instructions
    if (!META_AVOID_RE.test(entry) && entry.length >= 3 && entry.length <= 24 && entry.split(/\s+/).length <= 2) {
      terms.push(entry);
    }
  }
  return [...new Set(terms)];
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function voiceViolations(line, lineNo, voiceRules = [], signals = undefined) {
  const out = [];
  const avoidList = Array.isArray(signals?.avoid) ? signals.avoid : [];
  const rulesAndAvoid = [...voiceRules, ...avoidList];
  const bansExclamation = rulesAndAvoid.some((r) => /no exclamation|zero exclamation|avoid exclamation|exclamation mark|keine ausrufezeichen|never use !/i.test(r));
  const bansEmoji = rulesAndAvoid.some((r) => /no emoji|zero emoji|avoid emoji|^emojis?$|keine emoji/i.test(String(r).trim()));
  const textMatch = line.match(/>([^<>{}]*)</);
  const visibleText = textMatch?.[1]?.trim() ?? '';

  if (bansExclamation && visibleText.includes('!') && !/!important/i.test(visibleText)) {
    out.push({ line: lineNo, kind: 'voice', value: `"${visibleText.slice(0, 48)}"`, fix: 'remove exclamation mark per brand voice rules' });
  }
  if (bansEmoji) {
    const emojiMatch = line.match(EMOJI);
    if (emojiMatch) {
      out.push({ line: lineNo, kind: 'voice', value: emojiMatch[0], fix: 'remove emoji per brand voice rules' });
    }
  }
  if (visibleText) {
    const hypeMatch = visibleText.match(AI_SLOP_HYPE_RE);
    if (hypeMatch) {
      out.push({
        line: lineNo,
        kind: 'voice',
        value: `"${hypeMatch[1]}"`,
        fix: 'replace generic AI hype word with concrete brand language',
      });
    }
    for (const term of extractBannedTerms(avoidList)) {
      const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');
      if (re.test(visibleText)) {
        out.push({
          line: lineNo,
          kind: 'voice',
          value: `"${term}"`,
          fix: `avoid "${term}" per brand voice rules`,
        });
      }
    }
  }
  if (visibleText && signals?.pronoun) {
    const wantsDu = /\bdu\b/i.test(signals.pronoun) && !/\bsie\b/i.test(signals.pronoun);
    const wantsSie = /\bsie\b/i.test(signals.pronoun) && !/\bdu\b/i.test(signals.pronoun);
    const formalMatch = wantsDu ? visibleText.match(/\b(Sie|Ihnen|Ihr|Ihre|Ihren)\b/) : null;
    const informalMatch = wantsSie ? visibleText.match(/\b(du|dir|dich|dein|deine|deinen)\b/i) : null;
    if (formalMatch) {
      out.push({ line: lineNo, kind: 'voice', value: `formal "${formalMatch[1]}"`, fix: 'use informal "Du" instead of formal "Sie"' });
    } else if (informalMatch) {
      out.push({ line: lineNo, kind: 'voice', value: `informal "${informalMatch[1]}"`, fix: 'use formal "Sie" instead of informal "Du"' });
    }
  }
  return out;
}

const META_LEAK_RE = /\b(?:qontext\s*ci|extracted\s+(?:qontext|ci)|design\s+system\s+extracted)\b/i;
const RAW_TOKEN_LEAK_RE = /(?:#[0-9a-fA-F]{6}\b|\b\d+px\s+(?:border-?)?radius\b)/i;

function metaLeakViolations(line, lineNo) {
  const out = [];
  const matches = [...line.matchAll(/>([^<>{}]+)</g)];
  for (const m of matches) {
    const visibleText = m[1].trim();
    if (!visibleText) continue;
    const leak = visibleText.match(META_LEAK_RE) ?? visibleText.match(RAW_TOKEN_LEAK_RE);
    if (leak) {
      out.push({
        line: lineNo,
        kind: 'meta-leak',
        value: `"${leak[0]}"`,
        fix: 'remove internal Qontext/CI metadata or raw token specs from end-user copy',
      });
    }
  }
  return out;
}

function assetViolations(line, lineNo) {
  const unfinished = /(?:^|\s)src\s*=\s*["']?((?:https?:)?\/\/(?:replace[-_]?me|todo|placeholder)(?=[/?#"'\s>]|$)[^"'\s>]*)/gi;
  return Array.from(line.matchAll(unfinished), ([, value]) => ({
    line: lineNo, kind: 'asset', value, fix: 'use a verified asset URL or omit the image',
  }));
}

export function checkText(content, profile, treePath = '/') {
  const palette = allowedColors(profile, treePath);
  const families = [...new Set(profile.master.typography.map((t) => fontKey(t.family)))];
  const voiceRules = profile.master.intent?.voiceRules ?? [];
  const signals = profile.master.intent?.signals;
  const all = content.split('\n').flatMap((line, i) => [
    ...assetViolations(line, i + 1),
    ...colorViolations(line, i + 1, palette),
    ...fontViolations(line, i + 1, families),
    ...voiceViolations(line, i + 1, voiceRules, signals),
    ...metaLeakViolations(line, i + 1),
  ]);
  const unique = all.filter((v, i) => all.findIndex((o) => o.kind === v.kind && o.value === v.value && o.fix === v.fix) === i);
  return { ok: unique.length === 0, total: unique.length, violations: unique.slice(0, MAX_VIOLATIONS), palette };
}

export function formatReport(file, result, brandName) {
  if (result.ok) return `qontext check: ${file} follows the ${brandName} design system.`;
  return [`qontext check: ${file} breaks the ${brandName} design system (${result.total} issue(s)). Fix these before continuing:`,
    ...result.violations.map((v) => `- line ${v.line}: ${v.kind} ${v.value} is not in the design system → ${v.fix}`),
    `Allowed colours: ${result.palette.join(' ')} (opacity variants are fine).`].join('\n');
}
