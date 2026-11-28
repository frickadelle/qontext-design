// Renders the always-loaded design brief for one tree branch: master tokens + intent,
// the branch's overrides/rules, and a component catalog (code is fetched on demand via `retrieve`).
import { findSubLayer, isInScope, normalizeTreePath } from './scope.mjs';

export function renderBrief(profile, treePath = '/') {
  const path = normalizeTreePath(treePath);
  const { master } = profile;
  const sub = findSubLayer(profile, path);
  const assets = profile.assets.filter((a) => isInScope(a.treePath, path));
  const lines = [
    `# ${master.brandName} design system — scope \`${path}\`${sub ? ` (${sub.name})` : ''}`,
    '',
    `Audience: ${master.intent.targetAudience}`,
    `Values: ${master.intent.brandValues.join(', ')} · Tone: ${master.intent.toneKeywords.join(', ')}`,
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
    ...master.intent.voiceRules.map((r) => `- ${r}`),
  ];
  if (profile.images?.length) {
    lines.push('', '## Brand Imagery',
      ...profile.images.slice(0, 3).map((img) => `- [${img.kind}] ${img.alt || 'Brand visual'}: ${img.url}`));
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
  return `${lines.join('\n')}\n`;
}

export function renderAsset(asset) {
  return [`### ${asset.title} (${asset.id}, ${asset.category}, ${asset.treePath})`, asset.description,
    asset.specCode ? `\`\`\`html\n${asset.specCode}\n\`\`\`` : ''].filter(Boolean).join('\n');
}
