import { resolveVoiceSignals } from './brandExports';
import { contrastRatio, normalizeHexInput, pickReadableTextHex } from '../components/onboarding/onboardingFlowUtils';
import type { BrandSpacingToken, BrandSystemProfile } from '../types/brandSystem';

export interface RadiusRoleSpec {
  id: 'badge' | 'button' | 'card' | 'pill';
  label: string;
  usage: string;
  value: string;
  previewRadius: string;
  isDefault?: boolean;
}

export interface StatusBadgeSpec {
  label: string;
  hex: string;
  extracted: boolean;
}

export interface ButtonSpec {
  role: string;
  label: string;
  heightPx: number;
  paddingX: number;
  radius: string;
  fontSize: string;
  specNote: string;
  cssSnippet: string;
}

export interface SpaceCornerSpec {
  brandName: string;
  spacingScale: BrandSpacingToken[];
  radiusRoles: RadiusRoleSpec[];
  defaultCanvasMode: 'light' | 'dark';
  surface: {
    primaryHex: string;
    primaryPressedHex: string;
    primaryTextHex: string;
    canvasHex: string;
    cardHex: string;
    inkHex: string;
    mutedInkHex: string;
    borderHex: string;
    isLightCanvas: boolean;
  };
  typography: { headingFont: string; bodyFont: string };
  elevationNote: string;
  buttons: { primary: ButtonSpec; secondary: ButtonSpec; ghost: ButtonSpec; compact: ButtonSpec };
  input: { label: string; placeholder: string; heightPx: number; paddingX: number; radius: string; cssSnippet: string };
  badges: { radius: string; heightPx: number; fontSize: string; items: StatusBadgeSpec[]; cssSnippet: string };
  card: { paddingPx: number; gapPx: number; radius: string; elevationNote: string; cssSnippet: string };
}

const parsePx = (raw: string): number[] => (raw.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter(Number.isFinite);

function normalizeRadius(raw: string): { value: string; px: number } {
  const s = raw.trim().toLowerCase();
  if (s === 'full' || s === '9999px' || s === '999px' || s === '50%') return { value: '999px', px: 999 };
  const nums = parsePx(s);
  if (!nums.length) return { value: '6px', px: 6 };
  const px = Math.round(nums[nums.length - 1]);
  return px >= 99 ? { value: '999px', px: 999 } : { value: `${px}px`, px };
}

function darkenHex(hex: string, factor = 0.88): string {
  const norm = normalizeHexInput(hex);
  if (!norm) return '#1a1a1a';
  return (
    '#' +
    [1, 3, 5]
      .map((i) => Math.max(0, Math.min(255, Math.round(parseInt(norm.slice(i, i + 2), 16) * factor))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function extractButtonMarkup(code?: string): string | undefined {
  return code?.match(/<button\b[^>]*>[\s\S]*?<\/button>/i)?.[0] ?? code;
}

function extractButtonText(code?: string): string | null {
  const m = code?.match(/<button\b[^>]*>([\s\S]*?)<\/button>/i);
  if (!m?.[1]) return null;
  const text = m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return text.length >= 2 && text.length <= 28 ? text : null;
}

function parseTwPx(code: string | undefined, prefix: 'h' | 'px'): number | null {
  if (!code) return null;
  const exact = code.match(new RegExp(`\\b${prefix}-\\[(\\d+)px\\]`));
  if (exact?.[1]) return Number(exact[1]);
  const scale = code.match(new RegExp(`\\b${prefix}-(\\d+(?:\\.\\d+)?)\\b`));
  if (scale?.[1]) return Math.round(Number(scale[1]) * 4);
  if (prefix === 'px') {
    const css = code.match(/padding\s*:\s*[^;]*?\b\d+px\s+(\d+)px/i);
    if (css?.[1]) return Number(css[1]);
  }
  return null;
}

function parseCodeRadius(code?: string): string | null {
  if (!code) return null;
  const tw = code.match(/\brounded-\[([^\]]+)\]/);
  if (tw?.[1]) return tw[1].trim();
  if (/\brounded-full\b/.test(code)) return '999px';
  return code.match(/border-radius\s*:\s*([^;\n}]+)/i)?.[1]?.trim() ?? null;
}

function buildSpacingScale(spacing: BrandSpacingToken[]): BrandSpacingToken[] {
  const nonRadius = spacing.filter((s) => !/radius/i.test(s.token));
  if (nonRadius.length >= 2) return nonRadius.slice(0, 6);
  const rawBase = nonRadius[0] ? parsePx(nonRadius[0].value)[0] || 4 : 4;
  const step = rawBase >= 2 && rawBase <= 12 ? rawBase : 4;
  return [
    { token: '--space-xs', value: `${step}px`, usage: 'Tight control gaps' },
    { token: '--space-sm', value: `${step * 2}px`, usage: 'Default element gap' },
    { token: '--space-md', value: `${step * 4}px`, usage: 'Card & control padding' },
    { token: '--space-lg', value: `${step * 6}px`, usage: 'Section spacing' },
  ];
}

function pickDistinctVerbs(primaryLabel: string, ctaVerbs: string[]): [string, string] {
  const lowerPrimary = primaryLabel.toLowerCase();
  const distinct = ctaVerbs.filter((v) => !lowerPrimary.includes(v.toLowerCase()));
  return [distinct[0] ?? 'Compare', distinct[1] ?? 'Details'];
}

export function deriveSpaceCornerSpec(profile: BrandSystemProfile): SpaceCornerSpec {
  const { master, subLayers, assets } = profile;
  const voice = resolveVoiceSignals(profile);

  const primaryToken =
    master.colors.find((c) => /primary|action|accent/i.test(`${c.role} ${c.name}`) && !/pressed|hover/i.test(`${c.role} ${c.name}`)) ??
    master.colors[0];
  const primaryHex = normalizeHexInput(primaryToken?.hex ?? '') ?? '#412BCF';
  const pressedToken = master.colors.find((c) => /pressed|hover|active/i.test(`${c.role} ${c.name}`));
  const primaryPressedHex = normalizeHexInput(pressedToken?.hex ?? '') ?? darkenHex(primaryHex);
  const primaryTextHex = pickReadableTextHex(primaryHex);

  const bgToken = master.colors.find(
    (c) => /background|canvas|--bg\b|white/i.test(`${c.role} ${c.name}`) && !/pure white|--surface-card/i.test(`${c.role} ${c.name}`)
  );
  const cardToken = master.colors.find((c) => /surface|card|pure white/i.test(`${c.role} ${c.name}`));
  const canvasHex = normalizeHexInput(bgToken?.hex ?? '') ?? '#141415';
  const isLightCanvas = pickReadableTextHex(canvasHex) === '#111114';
  const cardHex = normalizeHexInput(cardToken?.hex ?? '') ?? (isLightCanvas ? '#FFFFFF' : '#1C1C20');

  const fgToken = master.colors.find((c) => /foreground|black|ink|text/i.test(`${c.role} ${c.name}`));
  const fgHex = normalizeHexInput(fgToken?.hex ?? '');
  const inkHex = fgHex && contrastRatio(canvasHex, fgHex) >= 7 ? fgHex : pickReadableTextHex(canvasHex);
  const mutedInkHex = isLightCanvas ? '#5C5E66' : '#A1A1A6';
  const borderToken = master.colors.find((c) => /border|line/i.test(`${c.role} ${c.name}`));
  const borderHex =
    normalizeHexInput(borderToken?.hex ?? '') ??
    (isLightCanvas ? 'rgba(26, 26, 26, 0.14)' : 'rgba(237, 237, 237, 0.14)');

  const headingFont = master.typography[0]?.family ?? 'Geist';
  const bodyFont = master.typography.find((t) => /body|regular/i.test(t.role))?.family ?? headingFont;
  const spacingScale = buildSpacingScale(master.spacing);
  const spaceSm = parsePx(spacingScale[1]?.value ?? '8px')[0] || 8;
  const spaceMd = parsePx(spacingScale[2]?.value ?? '16px')[0] || 16;

  const primaryAsset = assets.find(
    (a) => a.category === 'component' && /primary|cta|button/i.test(`${a.title} ${a.tags.join(' ')}`) && !/compact|internal|ops|pill/i.test(a.title)
  );
  const compactAsset = assets.find(
    (a) => a.category === 'component' && /compact|ops|internal|pill/i.test(`${a.title} ${a.tags.join(' ')}`)
  );
  const primaryBtnCode = extractButtonMarkup(primaryAsset?.specCode);
  const compactBtnCode = extractButtonMarkup(compactAsset?.specCode);

  const rulesText = [
    ...subLayers.flatMap((s) => [...s.rules, ...s.overrides.map((o) => `${o.property} ${o.layerValue} ${o.reason}`)]),
    ...assets.map((a) => `${a.title} ${a.description}`),
  ].join(' ');
  const isFlat = /no[- ]shadow|zero drop shadow|prohibited on.*cards|flat 0px/i.test(rulesText);
  const elevationNote = isFlat ? 'Flat 0px · shadows on overlays only' : '1px hairline border · crisp flat controls';

  const radiusTokens = master.spacing.filter((s) => /radius/i.test(s.token));
  const controlRadiusToken = radiusTokens.find((s) => !/card|modal/i.test(s.token)) ?? radiusTokens[0];
  const cardRadiusToken = radiusTokens.find((s) => /card|panel|container/i.test(s.token));
  const rawControlRange = controlRadiusToken ? parsePx(controlRadiusToken.value) : [];

  const buttonRadius = parseCodeRadius(primaryBtnCode)
    ? normalizeRadius(parseCodeRadius(primaryBtnCode)!)
    : controlRadiusToken
      ? normalizeRadius(controlRadiusToken.value)
      : profile.constraints?.controlRadius
        ? normalizeRadius(`${profile.constraints.controlRadius.max}px`)
        : { value: '6px', px: 6 };

  const badgeRule = rulesText.match(/badge[^.]{0,50}?(\d+)px\s*radius/i);
  const badgePx = badgeRule?.[1]
    ? Number(badgeRule[1])
    : rawControlRange.length >= 2
      ? Math.round(rawControlRange[0])
      : buttonRadius.px >= 99
        ? 999
        : Math.max(2, Math.round(buttonRadius.px / 2));
  const badgeRadius = badgePx >= 99 ? '999px' : `${badgePx}px`;

  const cardRadius = cardRadiusToken
    ? normalizeRadius(cardRadiusToken.value)
    : buttonRadius.px >= 99
      ? { value: '16px', px: 16 }
      : buttonRadius.px <= 4
        ? { value: `${Math.max(6, buttonRadius.px * 2)}px`, px: Math.max(6, buttonRadius.px * 2) }
        : { value: `${Math.min(20, buttonRadius.px + 4)}px`, px: Math.min(20, buttonRadius.px + 4) };

  const portalOverride = subLayers
    .flatMap((s) => s.overrides)
    .find((o) => /cta.*height|button height/i.test(o.property) && !/28|32|compact/i.test(o.layerValue));
  const primaryHeight =
    parseTwPx(primaryBtnCode, 'h') ??
    (portalOverride ? parsePx(portalOverride.layerValue)[0] : undefined) ??
    profile.constraints?.controlHeight?.max ??
    40;
  const primaryPadX = parseTwPx(primaryBtnCode, 'px') ?? (primaryHeight >= 44 ? 24 : 16);
  const primaryFontSize = primaryHeight >= 44 ? '15px' : '14px';
  const primaryLabel = extractButtonText(primaryBtnCode) ?? voice.ctaVerbs[0] ?? 'Continue';
  const [secondaryLabel, ghostLabel] = pickDistinctVerbs(primaryLabel, voice.ctaVerbs);
  const secondaryHeight = Math.min(primaryHeight, 40);

  const internalSub = subLayers.find((s) => /internal|ops|compact/i.test(`${s.id} ${s.name}`));
  const compactHeight = parseTwPx(compactBtnCode, 'h') ?? internalSub?.constraints?.controlHeight?.min ?? 28;
  const compactPadX = parseTwPx(compactBtnCode, 'px') ?? 10;
  const compactRadius =
    parseCodeRadius(compactBtnCode) ??
    (internalSub?.constraints?.controlRadius ? `${internalSub.constraints.controlRadius.min}px` : buttonRadius.value);
  const compactLabel = extractButtonText(compactBtnCode) ?? 'Filter view';
  const inputHeight = Math.min(44, Math.max(36, primaryHeight - 4));

  const ok = master.colors.find((c) => /status-ok|available|success|green|mint/i.test(`${c.role} ${c.name}`));
  const warn = master.colors.find((c) => /status-warn|pending|warn|orange|amber/i.test(`${c.role} ${c.name}`));
  const err = master.colors.find((c) => /status-error|error|alert|red|destructive/i.test(`${c.role} ${c.name}`));

  return {
    brandName: master.brandName,
    spacingScale,
    radiusRoles: [
      { id: 'badge', label: badgeRadius === '999px' ? 'full' : badgeRadius, usage: 'Badges & tags', value: badgeRadius, previewRadius: badgeRadius },
      { id: 'button', label: buttonRadius.value === '999px' ? 'full' : buttonRadius.value, usage: 'Main buttons', value: buttonRadius.value, previewRadius: buttonRadius.value, isDefault: true },
      { id: 'card', label: cardRadius.value === '999px' ? 'full' : cardRadius.value, usage: 'Cards & panels', value: cardRadius.value, previewRadius: cardRadius.value },
      { id: 'pill', label: 'full', usage: 'Pills & avatars', value: '999px', previewRadius: '999px' },
    ],
    defaultCanvasMode: isLightCanvas ? 'light' : 'dark',
    surface: { primaryHex, primaryPressedHex, primaryTextHex, canvasHex, cardHex, inkHex, mutedInkHex, borderHex, isLightCanvas },
    typography: { headingFont, bodyFont },
    elevationNote,
    buttons: {
      primary: {
        role: 'Main CTA',
        label: primaryLabel,
        heightPx: primaryHeight,
        paddingX: primaryPadX,
        radius: buttonRadius.value,
        fontSize: primaryFontSize,
        specNote: isFlat ? 'Flat · no drop shadow' : 'Filled primary action',
        cssSnippet: `.btn-primary {\n  height: ${primaryHeight}px;\n  padding: 0 ${primaryPadX}px;\n  border-radius: ${buttonRadius.value};\n  background: ${primaryHex};\n  color: ${primaryTextHex};\n  font: 500 ${primaryFontSize} ${bodyFont}, sans-serif;${isFlat ? '\n  box-shadow: none;' : ''}\n}`,
      },
      secondary: {
        role: 'Secondary',
        label: secondaryLabel,
        heightPx: secondaryHeight,
        paddingX: 16,
        radius: buttonRadius.value,
        fontSize: '14px',
        specNote: '1px border · neutral surface',
        cssSnippet: `.btn-secondary {\n  height: ${secondaryHeight}px;\n  padding: 0 16px;\n  border-radius: ${buttonRadius.value};\n  background: ${cardHex};\n  color: ${inkHex};\n  border: 1px solid ${borderHex};\n}`,
      },
      ghost: {
        role: 'Ghost',
        label: ghostLabel,
        heightPx: secondaryHeight,
        paddingX: 12,
        radius: buttonRadius.value,
        fontSize: '14px',
        specNote: 'Text-only tertiary',
        cssSnippet: `.btn-ghost { height: ${secondaryHeight}px; padding: 0 12px; border-radius: ${buttonRadius.value}; }`,
      },
      compact: {
        role: 'Compact / Ops',
        label: compactLabel,
        heightPx: compactHeight,
        paddingX: compactPadX,
        radius: compactRadius,
        fontSize: '12.5px',
        specNote: 'Dense tables & toolbars',
        cssSnippet: `.btn-compact {\n  height: ${compactHeight}px;\n  padding: 0 ${compactPadX}px;\n  border-radius: ${compactRadius};\n  background: ${primaryHex};\n  color: ${primaryTextHex};\n  font: 500 12.5px ${bodyFont}, sans-serif;\n}`,
      },
    },
    input: {
      label: 'Search or filter',
      placeholder: `Search ${master.brandName}…`,
      heightPx: inputHeight,
      paddingX: 12,
      radius: buttonRadius.value,
      cssSnippet: `.input-field {\n  height: ${inputHeight}px;\n  padding: 0 12px;\n  border-radius: ${buttonRadius.value};\n  border: 1px solid ${borderHex};\n  background: ${cardHex};\n  color: ${inkHex};\n}`,
    },
    badges: {
      radius: badgeRadius,
      heightPx: 22,
      fontSize: '12px',
      items: [
        { label: ok?.name.split(/\s+/)[0] || 'Active', hex: normalizeHexInput(ok?.hex ?? '') ?? '#26BC58', extracted: Boolean(ok) },
        { label: warn ? 'Pending' : 'Review', hex: normalizeHexInput(warn?.hex ?? '') ?? '#E5A93C', extracted: Boolean(warn) },
        { label: err ? 'Alert' : 'Blocked', hex: normalizeHexInput(err?.hex ?? '') ?? '#E5484D', extracted: Boolean(err) },
      ],
      cssSnippet: `.status-badge {\n  height: 22px;\n  padding: 0 8px;\n  border-radius: ${badgeRadius};\n  font: 500 12px ${bodyFont}, sans-serif;\n}`,
    },
    card: {
      paddingPx: spaceMd,
      gapPx: spaceSm,
      radius: cardRadius.value,
      elevationNote,
      cssSnippet: `.surface-card {\n  padding: ${spaceMd}px;\n  gap: ${spaceSm}px;\n  border-radius: ${cardRadius.value};\n  background: ${cardHex};\n  border: 1px solid ${borderHex};${isFlat ? '\n  box-shadow: none;' : ''}\n}`,
    },
  };
}
