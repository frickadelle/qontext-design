import type {
  BrandSystemProfile,
  BrandVoiceAxis,
  BrandVoiceExample,
  BrandVoiceSignals,
} from '../types/brandSystem';
import { resolveLogoForSurface } from './logoAsset';

export type PromptTarget = 'claude' | 'lovable' | 'v0' | 'cursor';

export interface ResolvedVoiceSignals {
  pronoun: string;
  headingCase: string;
  ctaVerbs: string[];
  avoid: string[];
  axes: BrandVoiceAxis[];
  examples: BrandVoiceExample[];
}

function clampAxisValue(val: number): number {
  return Math.min(5, Math.max(1, Math.round(val)));
}

function inferDefaultAxes(profile: BrandSystemProfile, rulesText: string): BrandVoiceAxis[] {
  const toneText = profile.master.intent.toneKeywords.join(' ').toLowerCase();
  const combined = `${toneText} ${rulesText}`;

  const formality =
    /sie\b|formal|enterprise|executive/.test(combined)
      ? 2
      : /du\b|casual|approachable|friendly/.test(combined)
        ? 4
        : 3;
  const warmth =
    /warm|friendly|human|approachable|customer-centric/.test(combined)
      ? 4
      : /technical|crisp|understated|clinical/.test(combined)
        ? 2
        : 3;
  const seriousness =
    /playful|witty|fun|quirky/.test(combined)
      ? 2
      : /serious|trust|precision|technical|understated/.test(combined)
        ? 4
        : 3;
  const directness =
    /direct|concise|zero hype|crisp|simple|jargon/.test(combined)
      ? 5
      : /expressive|bold|storytelling/.test(combined)
        ? 2
        : 4;

  return [
    { id: 'formality', left: 'Formal', right: 'Casual', value: formality },
    { id: 'warmth', left: 'Matter-of-fact', right: 'Friendly', value: warmth },
    { id: 'seriousness', left: 'Playful', right: 'Serious', value: seriousness },
    { id: 'directness', left: 'Expressive', right: 'Direct', value: directness },
  ];
}

function buildVoiceExamples(
  profile: BrandSystemProfile,
  axes: BrandVoiceAxis[],
  ctaVerbs: string[],
  pronoun: string
): BrandVoiceExample[] {
  const byId = Object.fromEntries(axes.map((a) => [a.id, a.value]));
  const casual = (byId.formality ?? 3) >= 3;
  const friendly = (byId.warmth ?? 3) >= 4;
  const playful = (byId.seriousness ?? 3) <= 2;
  const expressive = (byId.directness ?? 4) <= 2;

  const isGerman =
    /\b(du|sie)\b/i.test(pronoun) ||
    /[äöüß]|fahren|entdecken|abonnieren/i.test(
      `${profile.master.tagline} ${ctaVerbs.join(' ')}`
    );

  const primaryVerb = ctaVerbs[0] || (isGerman ? 'Entdecken' : 'Explore');

  if (isGerman) {
    const headline = expressive
      ? casual
        ? 'Dein neues Auto wartet schon'
        : 'Ihr neues Fahrzeug wartet bereits'
      : playful
        ? 'Schlüssel rein, Kopf frei'
        : profile.master.tagline.split(/[—–-]/)[0]?.trim() || 'Einfach Auto fahren.';

    const cta = expressive ? `${primaryVerb} — in 5 Minuten` : primaryVerb;

    const error = !casual
      ? friendly
        ? 'Bitte prüfen Sie Ihre Kartendaten — es wurde nichts abgebucht.'
        : 'Zahlung fehlgeschlagen. Bitte Kartendaten prüfen.'
      : friendly
        ? 'Prüf kurz deine Karte — es wurde nichts abgebucht.'
        : 'Kartendaten ungültig. Bitte erneut versuchen.';

    return [
      { context: 'Headline', say: headline, avoid: 'Revolutioniere deine Mobilität jetzt!! 🚀' },
      { context: 'CTA', say: cta, avoid: 'JETZT UNVERBINDLICH ANFRAGEN! ✨' },
      { context: 'Error', say: error, avoid: 'FEHLER 402: Transaktion abgebrochen!' },
    ];
  }

  const headline = expressive
    ? `Build faster with ${profile.master.brandName}`
    : playful
      ? `${profile.master.brandName}, minus the busywork.`
      : profile.master.tagline || `Clear workflows for ${profile.master.brandName}.`;

  const cta = expressive ? `${primaryVerb} now` : primaryVerb;

  const error = !casual
    ? friendly
      ? 'Please check your billing details. No charge was made.'
      : 'Payment failed. Verify card details and retry.'
    : friendly
      ? 'Check your card details — nothing was charged.'
      : 'Invalid card details. Try again.';

  return [
    { context: 'Headline', say: headline, avoid: `Supercharge ${profile.master.brandName} with AI!! 🚀` },
    { context: 'CTA', say: cta, avoid: 'UNLOCK MAGIC NOW! ✨' },
    { context: 'Error', say: error, avoid: 'ERROR 402: Transaction rejected!' },
  ];
}

export function resolveVoiceSignals(profile: BrandSystemProfile): ResolvedVoiceSignals {
  const s: BrandVoiceSignals = profile.master.intent.signals ?? {};
  const rulesText = profile.master.intent.voiceRules.join(' ').toLowerCase();

  const defaultAxes = inferDefaultAxes(profile, rulesText);
  const axes: BrandVoiceAxis[] =
    s.axes && s.axes.length > 0
      ? s.axes.map((a) => ({ ...a, value: clampAxisValue(a.value) }))
      : defaultAxes;

  const formalityScore = axes.find((a) => a.id === 'formality')?.value ?? 3;
  const isGermanRule =
    /\b(du|sie)\b/i.test(s.pronoun ?? '') ||
    /\b(du|sie)\b/i.test(rulesText) ||
    /[äöüß]/i.test(profile.master.tagline);

  const pronoun =
    s.pronoun ||
    (isGermanRule
      ? formalityScore >= 3
        ? 'Du (informal)'
        : 'Sie (formal)'
      : formalityScore >= 4
        ? 'Casual you'
        : formalityScore <= 2
          ? 'Formal you'
          : 'You-focused');

  const headingCase =
    s.headingCase ||
    (rulesText.includes('title case') ? 'Title Case' : 'Sentence case');

  const ctaVerbs =
    s.ctaVerbs && s.ctaVerbs.length > 0
      ? s.ctaVerbs
      : ['Start', 'Explore', 'Compare', 'Continue'];

  const inferredAvoid: string[] = [];
  if (rulesText.includes('no emoji') || rulesText.includes('avoid emoji')) inferredAvoid.push('Emojis');
  if (rulesText.includes('exclamation')) inferredAvoid.push('Exclamation marks');
  if (rulesText.includes('jargon')) inferredAvoid.push('Jargon');
  if (inferredAvoid.length === 0) inferredAvoid.push('Generic marketing fluff', 'Off-palette hexes');

  const examples =
    s.examples && s.examples.length > 0
      ? s.examples
      : buildVoiceExamples(profile, axes, ctaVerbs, pronoun);

  return {
    pronoun,
    headingCase,
    ctaVerbs,
    avoid: s.avoid && s.avoid.length > 0 ? s.avoid : inferredAvoid,
    axes,
    examples,
  };
}

const TARGET_PREAMBLE: Record<PromptTarget, string> = {
  claude:
    'You are building UI and copy for this brand. Follow every token, voice signal, and build rule below strictly.',
  lovable:
    'Build this web app using Tailwind CSS and React matching this exact brand system. Keep layouts clean, scannable, and faithful to the palette and voice.',
  v0:
    'Generate React + Tailwind UI components using these exact brand tokens, typography roles, and voice rules. Do not introduce default indigo/purple accents.',
  cursor:
    'Apply this brand system across all UI components and copy in this repository. Prefer semantic CSS variables mapped to the exact hex tokens below.',
};

export function buildAgentPrompt(
  profile: BrandSystemProfile,
  target: PromptTarget,
  treePath = '/'
): string {
  const { master, subLayers } = profile;
  const signals = resolveVoiceSignals(profile);
  const activeSub =
    treePath !== '/'
      ? subLayers.find((s) => s.treePath === treePath || treePath.startsWith(`${s.treePath}/`))
      : undefined;

  const lines: string[] = [
    `# ${master.brandName} — Brand System Prompt (${target})`,
    ``,
    TARGET_PREAMBLE[target],
    ``,
    `## Brand at a glance`,
    `- Name: ${master.brandName}`,
    `- Tagline: ${master.tagline}`,
    `- Audience: ${master.intent.targetAudience}`,
    `- Values: ${master.intent.brandValues.join(' · ')}`,
    ...(profile.sourceUrl ? [`- Source: ${profile.sourceUrl}`] : []),
    ``,
    `## Color palette (exact hex only)`,
    ...master.colors.map((c) => `- ${c.name} (${c.role}): ${c.hex} — ${c.usage}`),
    ``,
    `## Typography`,
    ...master.typography.map(
      (t) => `- ${t.role}: ${t.family} ${t.weight}, ${t.size} / ${t.lineHeight}`
    ),
    ``,
    `## Spacing & controls`,
    ...master.spacing.map((s) => `- ${s.token}: ${s.value} (${s.usage})`),
    ...(profile.constraints?.controlHeight
      ? [
          `- Control height: ${profile.constraints.controlHeight.min}–${profile.constraints.controlHeight.max}px`,
        ]
      : []),
    ...(profile.constraints?.controlRadius
      ? [
          `- Control radius: ${profile.constraints.controlRadius.min}–${profile.constraints.controlRadius.max}px`,
        ]
      : []),
    ``,
    `## Voice & copy signals`,
    `- Tone: ${master.intent.toneKeywords.join(' · ')}`,
    `- Pronoun stance: ${signals.pronoun}`,
    `- Headings: ${signals.headingCase}`,
    ...signals.axes.map((a) => `- Spectrum (${a.left} 1–5 ${a.right}): ${a.value}/5`),
    `- Preferred CTA verbs: ${signals.ctaVerbs.join(' · ')}`,
    `- Avoid: ${signals.avoid.join(' · ')}`,
    ...signals.examples.map((ex) => `- ${ex.context}: say "${ex.say}" (not "${ex.avoid}")`),
    ...master.intent.voiceRules.map((r) => `- Rule: ${r}`),
  ];

  if (activeSub) {
    lines.push(
      ``,
      `## Active surface scope: ${activeSub.name} (${activeSub.treePath})`,
      `- Goal: ${activeSub.goal}`,
      ...activeSub.overrides.map((o) => `- Override ${o.property}: ${o.layerValue} (${o.reason})`),
      ...activeSub.rules.map((r) => `- ${r}`)
    );
  } else if (subLayers.length > 0) {
    lines.push(
      ``,
      `## Surface scopes`,
      ...subLayers.map((s) => `- ${s.name} (${s.treePath}): ${s.goal}`)
    );
  }

  lines.push(
    ``,
    `## Build guardrails`,
    `1. Never invent new brand hex colors; use only the palette above.`,
    `2. Use the listed font families and keep heading hierarchy consistent.`,
    `3. Match the voice signals (pronoun stance, heading case, and CTA verbs) in all UI labels and buttons.`,
    `4. Respect the avoid list (${signals.avoid.join(', ')}).`
  );

  return lines.join('\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a clean, self-contained, print-ready HTML Brand Book that founders
 * and marketing teams can share via URL or save directly as PDF (Cmd/Ctrl+P).
 */
export function renderBrandBookHtml(profile: BrandSystemProfile): string {
  const { master, subLayers } = profile;
  const signals = resolveVoiceSignals(profile);
  const darkLogo = resolveLogoForSurface(profile.logos, 'dark')?.src ?? null;
  const lightLogo = resolveLogoForSurface(profile.logos, 'light')?.src ?? null;
  const accentHex =
    master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
    master.colors[0]?.hex ??
    '#111111';

  const colorCards = master.colors
    .map(
      (c) => `
      <div class="swatch-card">
        <div class="swatch-chip" style="background:${escapeHtml(c.hex)}"></div>
        <div class="swatch-meta">
          <div class="swatch-name">${escapeHtml(c.name)}</div>
          <div class="swatch-hex">${escapeHtml(c.hex)} · ${escapeHtml(c.role)}</div>
          <div class="swatch-usage">${escapeHtml(c.usage)}</div>
        </div>
      </div>`
    )
    .join('');

  const typeRows = master.typography
    .map(
      (t) => `
      <div class="type-row">
        <div class="type-meta">
          <div class="type-role">${escapeHtml(t.role)}</div>
          <div class="type-spec">${escapeHtml(t.family)} · ${escapeHtml(t.weight)} · ${escapeHtml(t.size)} / ${escapeHtml(t.lineHeight)}</div>
        </div>
        <div class="type-sample" style="font-family:${escapeHtml(t.family)}, -apple-system, BlinkMacSystemFont, sans-serif; font-size:${escapeHtml(t.size)}; line-height:${escapeHtml(t.lineHeight)}">
          ${escapeHtml(t.sample || master.brandName)}
        </div>
      </div>`
    )
    .join('');

  const surfaceCards = subLayers
    .map(
      (s) => `
      <div class="surface-card">
        <div class="surface-head">
          <strong>${escapeHtml(s.name)}</strong>
          <code>${escapeHtml(s.treePath)}</code>
        </div>
        <p class="muted">${escapeHtml(s.goal)}</p>
        ${
          s.overrides.length > 0
            ? `<ul class="compact-list">${s.overrides
                .map(
                  (o) =>
                    `<li><strong>${escapeHtml(o.property)}:</strong> ${escapeHtml(o.layerValue)} <span class="muted">— ${escapeHtml(o.reason)}</span></li>`
                )
                .join('')}</ul>`
            : ''
        }
      </div>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(master.brandName)} — Brand Book</title>
  <style>
    :root { --ink: #141416; --muted: #5c5e66; --line: #e6e7eb; --bg: #ffffff; --panel: #f7f8fa; --accent: ${escapeHtml(accentHex)}; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; color: var(--ink); background: var(--bg); line-height: 1.5; }
    .toolbar { position: sticky; top: 0; z-index: 10; background: rgba(255,255,255,0.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    .toolbar-title { font-size: 13px; color: var(--muted); }
    .btn { appearance: none; border: 1px solid var(--ink); background: var(--ink); color: #fff; padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; }
    .btn:hover { opacity: 0.9; }
    .page { max-width: 960px; margin: 0 auto; padding: 48px 28px 80px; }
    .hero { border-bottom: 1px solid var(--line); padding-bottom: 32px; margin-bottom: 40px; }
    .eyebrow { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin-bottom: 8px; }
    h1 { font-size: 40px; line-height: 1.1; letter-spacing: -0.025em; margin: 0 0 12px; }
    .tagline { font-size: 18px; color: var(--muted); margin: 0 0 20px; max-width: 680px; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill { font-size: 12px; padding: 4px 10px; border-radius: 999px; background: var(--panel); border: 1px solid var(--line); color: var(--ink); }
    section { margin-bottom: 44px; break-inside: avoid; }
    h2 { font-size: 18px; letter-spacing: -0.01em; margin: 0 0 16px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
    .logo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
    .logo-box { border: 1px solid var(--line); border-radius: 12px; padding: 28px; min-height: 132px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; }
    .logo-box.dark { background: #121214; color: #f5f5f7; }
    .logo-box.light { background: #fafafa; color: #141416; }
    .logo-box img { max-height: 56px; max-width: 100%; object-fit: contain; }
    .logo-caption { font-size: 11px; opacity: 0.7; }
    .swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
    .swatch-card { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #fff; }
    .swatch-chip { height: 64px; border-bottom: 1px solid rgba(0,0,0,0.06); }
    .swatch-meta { padding: 10px 12px; }
    .swatch-name { font-size: 14px; font-weight: 600; }
    .swatch-hex { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); margin-top: 2px; }
    .swatch-usage { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .type-row { padding: 14px 0; border-bottom: 1px solid var(--line); }
    .type-row:last-child { border-bottom: none; }
    .type-meta { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--muted); margin-bottom: 6px; }
    .type-role { font-weight: 600; color: var(--ink); }
    .type-spec { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .voice-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .voice-cell { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
    .voice-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin-bottom: 4px; }
    .voice-val { font-size: 14px; font-weight: 500; }
    .compact-list { margin: 8px 0 0; padding-left: 18px; font-size: 14px; }
    .compact-list li { margin-bottom: 6px; }
    .surface-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
    .surface-card { border: 1px solid var(--line); border-radius: 12px; padding: 16px; background: var(--panel); }
    .surface-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 6px; }
    .surface-head code { font-size: 12px; color: var(--muted); }
    .muted { color: var(--muted); font-size: 13px; margin: 0; }
    footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted); display: flex; justify-content: space-between; }
    @media print {
      .toolbar { display: none !important; }
      .page { padding: 0; max-width: none; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span class="toolbar-title">${escapeHtml(master.brandName)} Brand Book · Generated by Qontext</span>
    <button class="btn" type="button" onclick="window.print()">Save as PDF / Print</button>
  </div>
  <main class="page">
    <header class="hero">
      <div class="eyebrow">Brand Book</div>
      <h1>${escapeHtml(master.brandName)}</h1>
      <p class="tagline">${escapeHtml(master.tagline)}</p>
      <div class="meta-pills">
        <span class="pill">Readiness ${master.completenessScore}%</span>
        <span class="pill">${master.colors.length} colors</span>
        <span class="pill">${master.typography.length} type roles</span>
        <span class="pill">${subLayers.length} surface scopes</span>
        ${master.intent.brandValues.map((v) => `<span class="pill">${escapeHtml(v)}</span>`).join('')}
      </div>
    </header>

    <section>
      <h2>Logo marks</h2>
      <div class="logo-grid">
        <div class="logo-box dark">
          ${darkLogo ? `<img src="${escapeHtml(darkLogo)}" alt="${escapeHtml(master.brandName)} dark logo" />` : `<span class="logo-caption">No dark-surface logo extracted</span>`}
          <span class="logo-caption">On dark surface</span>
        </div>
        <div class="logo-box light">
          ${lightLogo ? `<img src="${escapeHtml(lightLogo)}" alt="${escapeHtml(master.brandName)} light logo" />` : `<span class="logo-caption">No light-surface logo extracted</span>`}
          <span class="logo-caption">On light surface</span>
        </div>
      </div>
    </section>

    <section>
      <h2>Color palette</h2>
      <div class="swatch-grid">${colorCards}</div>
    </section>

    <section>
      <h2>Typography</h2>
      <div>${typeRows}</div>
    </section>

    <section>
      <h2>Voice &amp; copy</h2>
      <div class="voice-grid">
        <div class="voice-cell">
          <div class="voice-label">Tone</div>
          <div class="voice-val">${escapeHtml(master.intent.toneKeywords.join(' · '))}</div>
        </div>
        <div class="voice-cell">
          <div class="voice-label">Pronoun stance</div>
          <div class="voice-val">${escapeHtml(signals.pronoun)}</div>
        </div>
        <div class="voice-cell">
          <div class="voice-label">Headings</div>
          <div class="voice-val">${escapeHtml(signals.headingCase)}</div>
        </div>
        <div class="voice-cell">
          <div class="voice-label">Top CTA verbs</div>
          <div class="voice-val">${escapeHtml(signals.ctaVerbs.join(' · '))}</div>
        </div>
      </div>
      <p class="muted" style="margin-bottom:8px"><strong>Avoid:</strong> ${escapeHtml(signals.avoid.join(' · '))}</p>
      <ul class="compact-list">
        ${master.intent.voiceRules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>

    ${
      subLayers.length > 0
        ? `<section><h2>Surface scopes</h2><div class="surface-grid">${surfaceCards}</div></section>`
        : ''
    }

    <footer>
      <span>${escapeHtml(master.brandName)} · ${escapeHtml(profile.sourceSummary)}</span>
      <span>Updated ${escapeHtml(profile.updatedAt)}</span>
    </footer>
  </main>
</body>
</html>`;
}
