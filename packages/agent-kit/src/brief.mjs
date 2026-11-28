// Renders the always-loaded design brief for one tree branch: master tokens + intent,
// the branch's overrides/rules, and a component catalog (code is fetched on demand via `retrieve`).
import { findSubLayer, isInScope, normalizeTreePath } from './scope.mjs';

function describeLogo(logo, label) {
  const surfaceHint =
    logo.surface === 'dark'
      ? 'light/white logo for dark or saturated brand bars — place directly on dark/brand background, NEVER inside a white box'
      : logo.surface === 'light'
        ? 'dark logo for white/light backgrounds — place on light surface, NEVER on a dark bar'
        : 'check contrast against header background before placing';
  const ref = logo.imageUrl || logo.sourceUrl || 'inline SVG via `qontext retrieve "logo"`';
  return `- ${label} (${surfaceHint}): ${ref}`;
}

function describeImage(img) {
  const w = Number(img.width) || 0;
  const h = Number(img.height) || 0;
  let geom = '';
  if (w > 0 && h > 0) {
    const ratio = w / h;
    if (ratio >= 1.7 || img.kind === 'hero') {
      geom = ` (${w}×${h} wide banner — render full-width; do NOT crop into a narrow vertical column or wash out with heavy white gradients)`;
    } else if (ratio >= 1.15) {
      geom = ` (${w}×${h} landscape)`;
    } else {
      geom = ` (${w}×${h})`;
    }
  } else if (img.kind === 'hero') {
    geom = ' (wide hero banner — render full-width; do NOT crop into a narrow vertical column or wash out with heavy white gradients)';
  }
  return `- [${img.kind}] ${img.alt || 'Brand visual'}${geom}: ${img.url}`;
}

export function renderBrief(profile, treePath = '/') {
  const path = normalizeTreePath(treePath);
  const { master } = profile;
  const sub = findSubLayer(profile, path);
  const assets = profile.assets.filter((a) => isInScope(a.treePath, path));
  const signals = master.intent.signals;
  const axesLine = signals?.axes?.length
    ? signals.axes.map((a) => `${a.left}↔${a.right} ${a.value}/5`).join(' · ')
    : '';
  const lines = [
    `# ${master.brandName} design system — scope \`${path}\`${sub ? ` (${sub.name})` : ''}`,
    '',
    `Audience: ${master.intent.targetAudience}`,
    `Values: ${master.intent.brandValues.join(', ')} · Tone: ${master.intent.toneKeywords.join(', ')}`,
    ...(axesLine ? [`Voice spectrum: ${axesLine}`] : []),
    ...(signals?.pronoun ? [`Pronoun: ${signals.pronoun}${signals.headingCase ? ` · Headings: ${signals.headingCase}` : ''}`] : []),
    ...(signals?.ctaVerbs?.length ? [`CTA verbs: ${signals.ctaVerbs.join(' · ')}`] : []),
    ...(signals?.avoid?.length ? [`Avoid: ${signals.avoid.join(' · ')}`] : []),
    '',
    '## Brand Palette (anchor primary actions & identity here; whites, blacks, neutral grays, opacity variants, and soft surface tints are always allowed for hierarchy and contrast)',
    ...master.colors.map((c) => `- ${c.hex} ${c.name}: ${c.usage}`),
    '',
    '## Typography',
    ...master.typography.map((t) => `- ${t.role}: ${t.family} ${t.weight} ${t.size}/${t.lineHeight}`),
    '',
    '## Spacing',
    ...master.spacing.map((s) => `- ${s.token} ${s.value}: ${s.usage}`),
    '',
    '## Rules & Creative Direction',
    '- Aim for high visual craft: clear focal hierarchy, generous breathing room, and expressive layout—use these tokens as a creative foundation, not a minimalist straitjacket.',
    '- Anti-slop: do NOT default to generic SaaS templates (no invented 3-column KPI stat strips, no eyebrow status dots, no floating discount badges pasted over photos that already contain text, no dark-mode hero on a light-mode brand).',
    '- Layout polish: center primary search/action cards cleanly over full-width hero banners, keep headlines balanced without orphaned currency symbols (e.g. wrap "ab 4,99 €" with `white-space: nowrap`), and never hide a white logo inside a white box.',
    ...master.intent.voiceRules.map((r) => `- ${r}`),
  ];
  const logoLines = [];
  if (profile.logos?.onDark?.imageUrl || profile.logos?.onDark?.sourceUrl || profile.logos?.onDark?.svgMarkup) {
    logoLines.push(describeLogo(profile.logos.onDark, 'On-dark / brand-bar logo'));
  }
  if (profile.logos?.onLight?.imageUrl || profile.logos?.onLight?.sourceUrl || profile.logos?.onLight?.svgMarkup) {
    logoLines.push(describeLogo(profile.logos.onLight, 'On-light logo'));
  }
  if (logoLines.length) {
    lines.push('', '## Brand Logo (use real logo, never a text placeholder)', ...logoLines);
  }
  if (profile.images?.length) {
    lines.push('', '## Brand Imagery',
      ...profile.images.slice(0, 3).map(describeImage));
  }
  if (sub) {
    lines.push('', `## This surface: ${sub.name}`, `Goal: ${sub.goal}`);
    if (sub.formats?.length) lines.push(`Formats: ${sub.formats.join(', ')}`);
    lines.push(...sub.overrides.map((o) => `- OVERRIDE ${o.property}: ${o.layerValue} (master: ${o.masterValue}) — ${o.reason}`));
    lines.push(...sub.rules.map((r) => `- ${r}`));
  }
  if (assets.length) {
    lines.push('', '## Catalog (get code with `qontext retrieve "<what you need>"`)',
      ...assets.map((a) => `- ${a.id} [${a.category}] ${a.title}: ${a.description}`));
  }
  lines.push(
    '',
    '## Post-Generation Self-Check',
    'After generating UI or visual media, visually inspect the rendered output against the tokens and reference assets above (using a VLM or screenshot check when available) before delivering:',
    '- Logo fidelity: verify the rendered logo matches the provided reference asset and surface polarity — never approximate or hallucinate logos from memory.',
    '- Spec fidelity: verify colors, corner radii, shadows, typography, and casing match the extracted tokens with no unrequested visual effects (such as extra rounding or text drop-shadows) that contradict the spec.',
    '- Targeted revision: if any mismatch is detected, run one focused revision pass to fix the specific deviations before returning the final output.'
  );
  return `${lines.join('\n')}\n`;
}

export function renderAsset(asset) {
  return [`### ${asset.title} (${asset.id}, ${asset.category}, ${asset.treePath})`, asset.description,
    asset.specCode ? `\`\`\`html\n${asset.specCode}\n\`\`\`` : ''].filter(Boolean).join('\n');
}

/**
 * Token-efficient compact brief (~350-450 tokens vs ~1,400+ for full brief) for hook injection.
 * Keeps 100% of core brand tokens (palette, fonts, voice, surface overrides, logos) and points
 * the agent to MCP / CLI `retrieve` for full component code on demand.
 */
export function renderCompactBrief(profile, treePath = '/', { hasMcp = false } = {}) {
  const path = normalizeTreePath(treePath);
  const { master } = profile;
  const sub = findSubLayer(profile, path);
  const signals = master.intent.signals;
  const colors = master.colors.map((c) => `${c.hex} (${c.name})`).join(', ');
  const fonts = [...new Set(master.typography.map((t) => `${t.family} ${t.weight}`))].join(', ');
  const spacing = master.spacing.slice(0, 6).map((s) => `${s.token}:${s.value}`).join(', ');
  const fetchHint = hasMcp
    ? 'Call MCP `retrieve_brand_assets` (or `qontext retrieve "<intent>"`) for component code & logos.'
    : 'Run `qontext retrieve "<intent>"` for component code & logos.';

  const lines = [
    `# ${master.brandName} design system — scope \`${path}\`${sub ? ` (${sub.name})` : ''}`,
    `Palette: ${colors} (neutrals/tints allowed for contrast)`,
    `Typography: ${fonts}`,
    ...(spacing ? [`Spacing: ${spacing}`] : []),
    `Voice: ${master.intent.toneKeywords.join(', ')}${signals?.pronoun ? ` · ${signals.pronoun}` : ''}${signals?.avoid?.length ? ` · Avoid: ${signals.avoid.join(', ')}` : ''}`,
  ];
  if (profile.logos?.onDark?.imageUrl || profile.logos?.onLight?.imageUrl) {
    const darkUrl = profile.logos?.onDark?.imageUrl || profile.logos?.onDark?.sourceUrl;
    const lightUrl = profile.logos?.onLight?.imageUrl || profile.logos?.onLight?.sourceUrl;
    lines.push(`Logos: ${[darkUrl ? `on-dark=${darkUrl}` : '', lightUrl ? `on-light=${lightUrl}` : ''].filter(Boolean).join(' · ')}`);
  }
  if (sub) {
    lines.push(`Surface (${sub.name}): ${sub.goal}`);
    for (const o of sub.overrides) lines.push(`- OVERRIDE ${o.property}: ${o.layerValue} (${o.reason})`);
    for (const r of sub.rules.slice(0, 4)) lines.push(`- ${r}`);
  }
  lines.push(`On-demand: ${fetchHint}`);
  return `${lines.join('\n')}\n`;
}

/** Tiny ~35-token reminder used on follow-up UI turns when the brief was already injected in this session. */
export function renderBriefReminder(profile, treePath = '/') {
  const path = normalizeTreePath(treePath);
  const topColors = profile.master.colors.slice(0, 4).map((c) => c.hex).join(', ');
  const primaryFont = profile.master.typography[0]?.family ?? 'brand font';
  return `[qontext] Active scope \`${path}\` (${profile.master.brandName}) already loaded in session — stay on palette (${topColors}) & ${primaryFont}.`;
}
