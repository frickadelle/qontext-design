import type { BrandSystemProfile } from '../types/brandSystem';
import { buildAgentPrompt, resolveVoiceSignals } from './brandExports';

export type ArtifactGroupId = 'spec' | 'tokens' | 'agents' | 'prompts';

export interface BrandArtifactFile {
  id: string;
  group: ArtifactGroupId;
  filename: string;
  mimeType: string;
  description: string;
  content: string;
}

export interface BrandArtifactGroup {
  id: ArtifactGroupId;
  label: string;
  files: BrandArtifactFile[];
}

function slugify(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand';
}

function tokenKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'token';
}

function pickColor(profile: BrandSystemProfile, pattern: RegExp, fallback: string): string {
  return (
    profile.master.colors.find((c) => pattern.test(`${c.role} ${c.name}`))?.hex ??
    profile.master.colors[0]?.hex ??
    fallback
  );
}

/**
 * Generates an agent-ready DESIGN.md following the open DESIGN.md + designlang
 * YAML-frontmatter structure: machine-parseable tokens on top, clear Markdown
 * tables and build guardrails below.
 */
export function buildDesignMd(profile: BrandSystemProfile): string {
  const { master, subLayers } = profile;
  const signals = resolveVoiceSignals(profile);
  const primary = pickColor(profile, /primary|accent|action/i, '#412BCF');
  const background = pickColor(profile, /background|canvas|surface/i, '#141415');
  const foreground = pickColor(profile, /foreground|text|ink/i, '#EDEDED');
  const sans = master.typography[0]?.family ?? 'Geist';
  const bodySize = master.typography.find((t) => /body/i.test(t.role))?.size ?? '14px';

  const lines: string[] = [
    '---',
    `brand: "${master.brandName}"`,
    ...(profile.sourceUrl ? [`url: "${profile.sourceUrl}"`] : []),
    `updated_at: "${profile.updatedAt}"`,
    'generator: "qontext-design"',
    'tokens:',
    '  colors:',
    `    primary: "${primary}"`,
    `    background: "${background}"`,
    `    foreground: "${foreground}"`,
    '  typography:',
    `    sans: "${sans}"`,
    `    base: "${bodySize}"`,
    '  spacing:',
    `    scale: [${master.spacing.map((s) => `"${s.value}"`).join(', ')}]`,
    '---',
    '',
    `# ${master.brandName} — Design System`,
    '',
    `> ${master.tagline}`,
    '',
    `Target audience: **${master.intent.targetAudience}**.`,
    `Tone: **${master.intent.toneKeywords.join(', ')}** · Pronoun stance: **${signals.pronoun}** · Headings: **${signals.headingCase}**.`,
    '',
    '## Colors',
    '',
    '| Name | Role | Hex | Usage |',
    '| --- | --- | --- | --- |',
    ...master.colors.map((c) => `| ${c.name} | ${c.role} | \`${c.hex}\` | ${c.usage} |`),
    '',
    '## Typography',
    '',
    '| Role | Family | Weight | Size | Line height |',
    '| --- | --- | --- | --- | --- |',
    ...master.typography.map(
      (t) => `| ${t.role} | \`${t.family}\` | ${t.weight} | \`${t.size}\` | \`${t.lineHeight}\` |`
    ),
    '',
    '## Spacing & Controls',
    '',
    ...master.spacing.map((s) => `- \`${s.token}\`: \`${s.value}\` — ${s.usage}`),
    ...(profile.constraints?.controlHeight
      ? [`- Control height: \`${profile.constraints.controlHeight.min}–${profile.constraints.controlHeight.max}px\``]
      : []),
    ...(profile.constraints?.controlRadius
      ? [`- Control radius: \`${profile.constraints.controlRadius.min}–${profile.constraints.controlRadius.max}px\``]
      : []),
    '',
    '## Voice & Copy Rules',
    '',
    ...signals.axes.map((a) => `- ${a.left} ↔ ${a.right}: **${a.value}/5**`),
    `- Preferred CTA verbs: ${signals.ctaVerbs.map((v) => `\`${v}\``).join(' · ')}`,
    `- Avoid: ${signals.avoid.join(', ')}`,
    ...signals.examples.map((ex) => `- ${ex.context} — Say: "${ex.say}" · Not: "${ex.avoid}"`),
    ...master.intent.voiceRules.map((r) => `- ${r}`),
  ];

  if (subLayers.length > 0) {
    lines.push('', '## Sub-Design Systems', '');
    for (const sub of subLayers) {
      lines.push(`### ${sub.name} (\`${sub.treePath}\`)`, '', sub.goal, '');
      for (const o of sub.overrides) {
        lines.push(`- **${o.property}**: \`${o.layerValue}\` *(overrides \`${o.masterValue}\` — ${o.reason})*`);
      }
      for (const r of sub.rules) {
        lines.push(`- ${r}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

export function buildAgentsMd(profile: BrandSystemProfile, origin: string): string {
  const slug = slugify(profile.id || profile.master.brandName);
  const signals = resolveVoiceSignals(profile);
  return [
    `# AGENTS.md — ${profile.master.brandName} Design Contract`,
    '',
    `Before generating or editing UI components, read \`DESIGN.md\` or fetch live scoped rules from Qontext MCP (\`${origin}/mcp\`).`,
    '',
    '## Hard Build Rules',
    '',
    '1. **Never invent raw hex colors.** Use only semantic tokens from `DESIGN.md` / `variables.css`.',
    `2. **Typography:** Use \`${profile.master.typography[0]?.family ?? 'Geist'}\` and respect the defined heading/body scale.`,
    '3. **Spacing & radii:** Snap padding, gaps, and border radii to the brand scale.',
    `4. **Voice:** ${signals.pronoun}, ${signals.headingCase}. Avoid: ${signals.avoid.join(', ')}.`,
    '5. **Scope overrides:** Match the active surface folder (`/internal-tooling`, `/customer-facing`, `/social-media`, etc.) rather than flattening everything to one default.',
    '',
    '## Live Sync & Enforcement',
    '',
    '```bash',
    `qontext init --source ${origin}/api/brands/${encodeURIComponent(slug)}`,
    '```',
    '',
  ].join('\n');
}

export function buildVariablesCss(profile: BrandSystemProfile): string {
  const colorVars = profile.master.colors.map(
    (c) => `  --brand-${tokenKey(c.name)}: ${c.hex}; /* ${c.role} */`
  );
  const spaceVars = profile.master.spacing.map(
    (s) => `  ${s.token.startsWith('--') ? s.token : `--${tokenKey(s.token)}`}: ${s.value};`
  );
  const primaryFont = profile.master.typography[0]?.family ?? 'Geist';
  const bodyFont =
    profile.master.typography.find((t) => /body/i.test(t.role))?.family ?? primaryFont;

  return [
    `/* ${profile.master.brandName} — CSS Custom Properties (generated by Qontext Design) */`,
    ':root {',
    ...colorVars,
    `  --font-display: "${primaryFont}", -apple-system, BlinkMacSystemFont, sans-serif;`,
    `  --font-sans: "${bodyFont}", -apple-system, BlinkMacSystemFont, sans-serif;`,
    ...spaceVars,
    '}',
    '',
  ].join('\n');
}

export function buildTailwindV4Css(profile: BrandSystemProfile): string {
  const colorLines = profile.master.colors.map(
    (c) => `  --color-brand-${tokenKey(c.name)}: ${c.hex};`
  );
  const primaryFont = profile.master.typography[0]?.family ?? 'Geist';
  return [
    `/* ${profile.master.brandName} — Tailwind CSS v4 @theme */`,
    '@import "tailwindcss";',
    '',
    '@theme {',
    ...colorLines,
    `  --font-sans: "${primaryFont}", ui-sans-serif, system-ui, sans-serif;`,
    '}',
    '',
  ].join('\n');
}

export function buildDtcgTokensJson(profile: BrandSystemProfile): string {
  const colorGroup: Record<string, { $value: string; $type: string; $description: string }> = {};
  for (const c of profile.master.colors) {
    colorGroup[tokenKey(c.name)] = {
      $value: c.hex,
      $type: 'color',
      $description: `${c.role}: ${c.usage}`,
    };
  }
  const spacingGroup: Record<string, { $value: string; $type: string; $description: string }> = {};
  for (const s of profile.master.spacing) {
    spacingGroup[tokenKey(s.token)] = {
      $value: s.value,
      $type: 'dimension',
      $description: s.usage,
    };
  }
  return JSON.stringify(
    {
      $schema: 'https://tr.designtokens.org/format/',
      brand: profile.master.brandName,
      color: colorGroup,
      spacing: spacingGroup,
    },
    null,
    2
  );
}

export function buildMcpConfigJson(profile: BrandSystemProfile, origin: string): string {
  const slug = slugify(profile.id || profile.master.brandName);
  return JSON.stringify(
    {
      mcpServers: {
        'qontext-design': {
          type: 'http',
          url: `${origin}/mcp`,
          headers: {
            'X-Qontext-Brand': slug,
          },
        },
      },
    },
    null,
    2
  );
}

export function buildCursorRulesMdc(profile: BrandSystemProfile): string {
  const signals = resolveVoiceSignals(profile);
  return [
    '---',
    `description: ${profile.master.brandName} brand design system tokens, typography, and voice rules`,
    'globs: ["**/*.tsx", "**/*.jsx", "**/*.css", "**/*.html"]',
    'alwaysApply: true',
    '---',
    '',
    `# ${profile.master.brandName} Design Rules`,
    '',
    '## Approved Hex Palette',
    ...profile.master.colors.map((c) => `- \`${c.hex}\` — ${c.name} (${c.role})`),
    '',
    '## Fonts',
    ...profile.master.typography.map((t) => `- ${t.role}: \`${t.family}\` ${t.weight} (${t.size})`),
    '',
    '## Copy & Guardrails',
    `- Tone: ${profile.master.intent.toneKeywords.join(', ')} (${signals.pronoun}, ${signals.headingCase})`,
    ...signals.axes.map((a) => `- ${a.left} ↔ ${a.right}: ${a.value}/5`),
    `- Avoid: ${signals.avoid.join(', ')}`,
    ...profile.master.intent.voiceRules.map((r) => `- ${r}`),
    '',
  ].join('\n');
}

export function buildBrandArtifactGroups(
  profile: BrandSystemProfile,
  origin: string,
  treePath = '/'
): BrandArtifactGroup[] {
  const slug = slugify(profile.id || profile.master.brandName);
  const liveProfileUrl = `${origin}/api/brands/${encodeURIComponent(slug)}`;

  const claudeCodeGuide = [
    `# Connect ${profile.master.brandName} to Claude Code`,
    '',
    '## 1. Install Qontext enforcement hooks (recommended)',
    '```bash',
    `qontext init --source ${liveProfileUrl}`,
    '```',
    '',
    '## 2. Or fetch DESIGN.md directly into your repo root',
    '```bash',
    `curl -s ${liveProfileUrl}/design.md > DESIGN.md`,
    '```',
    '',
    '## 3. Add Streamable HTTP MCP server',
    '```bash',
    `claude mcp add --transport http qontext-design ${origin}/mcp`,
    '```',
    '',
  ].join('\n');

  return [
    {
      id: 'spec',
      label: 'Spec',
      files: [
        {
          id: 'design-md',
          group: 'spec',
          filename: 'DESIGN.md',
          mimeType: 'text/markdown',
          description: 'YAML frontmatter + structured Markdown tokens, scale, voice, and sub-systems',
          content: buildDesignMd(profile),
        },
        {
          id: 'agents-md',
          group: 'spec',
          filename: 'AGENTS.md',
          mimeType: 'text/markdown',
          description: 'Short operating contract for coding agents referencing DESIGN.md and MCP',
          content: buildAgentsMd(profile, origin),
        },
      ],
    },
    {
      id: 'tokens',
      label: 'Tokens & emitters',
      files: [
        {
          id: 'variables-css',
          group: 'tokens',
          filename: 'variables.css',
          mimeType: 'text/css',
          description: 'Bare CSS custom properties for any web framework',
          content: buildVariablesCss(profile),
        },
        {
          id: 'tailwind-v4',
          group: 'tokens',
          filename: 'tailwind-v4.css',
          mimeType: 'text/css',
          description: 'Tailwind CSS v4 @theme token block',
          content: buildTailwindV4Css(profile),
        },
        {
          id: 'dtcg-json',
          group: 'tokens',
          filename: 'tokens.json',
          mimeType: 'application/json',
          description: 'W3C Design Tokens Community Group (DTCG) format',
          content: buildDtcgTokensJson(profile),
        },
      ],
    },
    {
      id: 'agents',
      label: 'Connect agents',
      files: [
        {
          id: 'claude-code',
          group: 'agents',
          filename: 'claude-code.md',
          mimeType: 'text/markdown',
          description: 'CLI hook install, DESIGN.md fetch, and Claude Code MCP setup',
          content: claudeCodeGuide,
        },
        {
          id: 'mcp-json',
          group: 'agents',
          filename: 'mcp.json',
          mimeType: 'application/json',
          description: 'Streamable HTTP MCP server config for Claude Code, Cursor, and Windsurf',
          content: buildMcpConfigJson(profile, origin),
        },
        {
          id: 'cursor-mdc',
          group: 'agents',
          filename: 'brand-design.mdc',
          mimeType: 'text/markdown',
          description: 'Drop into .cursor/rules/brand-design.mdc for automatic Cursor enforcement',
          content: buildCursorRulesMdc(profile),
        },
      ],
    },
    {
      id: 'prompts',
      label: 'Prompt pack',
      files: [
        {
          id: 'prompt-claude',
          group: 'prompts',
          filename: 'claude-gpt.md',
          mimeType: 'text/markdown',
          description: 'Self-contained brand prompt for Claude or ChatGPT',
          content: buildAgentPrompt(profile, 'claude', treePath),
        },
        {
          id: 'prompt-cursor',
          group: 'prompts',
          filename: 'cursor.md',
          mimeType: 'text/markdown',
          description: 'Repository-focused prompt for Cursor',
          content: buildAgentPrompt(profile, 'cursor', treePath),
        },
        {
          id: 'prompt-lovable',
          group: 'prompts',
          filename: 'lovable.md',
          mimeType: 'text/markdown',
          description: 'React + Tailwind prompt tuned for Lovable',
          content: buildAgentPrompt(profile, 'lovable', treePath),
        },
        {
          id: 'prompt-v0',
          group: 'prompts',
          filename: 'v0.md',
          mimeType: 'text/markdown',
          description: 'Component-focused prompt tuned for Vercel v0',
          content: buildAgentPrompt(profile, 'v0', treePath),
        },
      ],
    },
  ];
}
