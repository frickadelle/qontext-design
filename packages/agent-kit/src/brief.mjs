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
    '## Colors (use ONLY these; opacity variants are fine)',
    ...master.colors.map((c) => `- ${c.hex} ${c.name}: ${c.usage}`),
    '',
    '## Typography',
    ...master.typography.map((t) => `- ${t.role}: ${t.family} ${t.weight} ${t.size}/${t.lineHeight}`),
    '',
    '## Spacing',
    ...master.spacing.map((s) => `- ${s.token} ${s.value}: ${s.usage}`),
    '',
    '## Rules',
    ...master.intent.voiceRules.map((r) => `- ${r}`),
  ];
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
