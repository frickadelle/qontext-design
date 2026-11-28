import type {
  AssetCategory,
  BrandSystemProfile,
  BrandTreeNode,
  TaggedBrandAsset,
} from '../types/brandSystem.ts';

export interface RagQueryFilters {
  query: string;
  /** Active node in the dynamic Brand Context Tree (e.g. "/", "/customer-facing-portal", "/brand-film-tv") */
  treePath: string;
  category: AssetCategory | 'all';
}

export interface RagRankedAsset {
  asset: TaggedBrandAsset;
  score: number;
  matchedTerms: string[];
  inheritedFromRoot: boolean;
}

export function flattenTreeNodes(nodes: BrandTreeNode[]): BrandTreeNode[] {
  const result: BrandTreeNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children?.length) {
      result.push(...flattenTreeNodes(node.children));
    }
  }
  return result;
}

/**
 * Checks whether an asset belongs to the active context location:
 * - Root ("/") matches everything
 * - Branch "/customer-facing-portal" matches exact branch, its child surfaces ("/customer-facing-portal/..."),
 *   AND global Master DNA assets at "/" (inherited automatically)
 */
export function isAssetInContextScope(assetPath: string, selectedPath: string): boolean {
  if (!selectedPath || selectedPath === '/') return true;
  if (assetPath === '/') return true;
  return (
    assetPath === selectedPath ||
    assetPath.startsWith(`${selectedPath}/`) ||
    selectedPath.startsWith(`${assetPath}/`)
  );
}

export function searchBrandRag(
  profile: BrandSystemProfile,
  filters: RagQueryFilters
): RagRankedAsset[] {
  const terms = filters.query
    .toLowerCase()
    .split(/[^a-z0-9äöüß:-]+/i)
    .filter((t) => t.length >= 2);

  return profile.assets
    .filter((a) => {
      if (!isAssetInContextScope(a.treePath, filters.treePath)) return false;
      if (filters.category !== 'all' && a.category !== filters.category) return false;
      return true;
    })
    .map((asset) => {
      const inheritedFromRoot = filters.treePath !== '/' && asset.treePath === '/';
      if (terms.length === 0) {
        return {
          asset,
          score: inheritedFromRoot ? 0.85 : 1,
          matchedTerms: [],
          inheritedFromRoot,
        };
      }
      const haystack =
        `${asset.title} ${asset.description} ${asset.contextLabel} ${asset.treePath} ${asset.tags.join(' ')} ${asset.category} ${asset.format ?? ''}`.toLowerCase();
      const matchedTerms = terms.filter((t) => haystack.includes(t));
      const tagBoost =
        terms.filter((t) => asset.tags.some((tag) => tag.includes(t))).length * 0.22;
      const pathBoost =
        filters.treePath !== '/' && asset.treePath.startsWith(filters.treePath) ? 0.08 : 0;
      const score =
        matchedTerms.length === 0
          ? 0
          : Math.min(0.99, (matchedTerms.length / terms.length) * 0.72 + tagBoost + pathBoost);
      return {
        asset,
        score: Number(score.toFixed(2)),
        matchedTerms,
        inheritedFromRoot,
      };
    })
    .filter((item) => terms.length === 0 || item.score > 0)
    .sort((a, b) => b.score - a.score);
}

function renderTreeMarkdown(nodes: BrandTreeNode[], depth = 0): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    const indent = '  '.repeat(depth);
    const hint = node.contextHint ? ` _(${node.contextHint})_` : '';
    out.push(`${indent}- **${node.label}** \`${node.path}\`${hint}`);
    if (node.children?.length) {
      out.push(...renderTreeMarkdown(node.children, depth + 1));
    }
  }
  return out;
}

export function serializeBrandToMarkdown(profile: BrandSystemProfile): string {
  const { master, subLayers, assets, contextTree } = profile;
  return [
    `# ${master.brandName} — Brand DNA & Adaptive Context Tree`,
    '',
    `> ${master.tagline}`,
    `> **Sources:** ${profile.sourceSummary} · **Agent Readiness:** ${master.completenessScore}%`,
    '',
    '## 1. Company Brand Context Tree',
    ...renderTreeMarkdown(contextTree),
    '',
    '## 2. Master Layer · Design Intent & Voice (`/`)',
    `- **Target Audience:** ${master.intent.targetAudience}`,
    `- **Brand Values:** ${master.intent.brandValues.join(', ')}`,
    `- **Tone:** ${master.intent.toneKeywords.join(', ')}`,
    ...master.intent.voiceRules.map((r) => `- **Voice/Styling Rule:** ${r}`),
    '',
    '### Core Palette',
    ...master.colors.map((c) => `- **${c.name}** (\`${c.hex}\` · \`${c.role}\`): ${c.usage}`),
    '',
    '### Typography',
    ...master.typography.map(
      (t) => `- **${t.role}:** ${t.family} ${t.weight} · ${t.size}/${t.lineHeight}`
    ),
    '',
    '## 3. Context Branches (Inheritance & Overrides)',
    ...subLayers.flatMap((layer) => [
      `### ${layer.name} (\`${layer.treePath}\` · ${layer.contextHint})`,
      `- **Goal:** ${layer.goal}`,
      layer.formats?.length ? `- **Formats:** ${layer.formats.join(', ')}` : '',
      `- **Inherits:** ${layer.inheritedFromMaster.join(', ')}`,
      ...layer.overrides.map(
        (o) =>
          `- **Override (${o.property}):** \`${o.masterValue}\` → \`${o.layerValue}\` *(${o.reason})*`
      ),
      ...layer.rules.map((r) => `- ${r}`),
      '',
    ]),
    '## 4. Context-Scoped Assets (RAG Catalog)',
    ...assets.flatMap((a) => [
      `### ${a.title} [\`${a.treePath}\` · \`${a.category}\`]`,
      `- **Context:** ${a.contextLabel}`,
      `- **Tags:** ${a.tags.map((t) => `\`${t}\``).join(' ')}`,
      `- **Description:** ${a.description}`,
      a.specCode ? `\`\`\`html\n${a.specCode}\n\`\`\`` : '',
      '',
    ]),
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function serializeBrandToVertexRagJsonl(profile: BrandSystemProfile): string {
  return profile.assets
    .map((asset) =>
      JSON.stringify({
        id: `${profile.id}:${asset.id}`,
        brand: profile.master.brandName,
        hierarchyPath: asset.treePath,
        metadata: {
          treePath: asset.treePath,
          contextLabel: asset.contextLabel,
          category: asset.category,
          format: asset.format ?? 'default',
          tags: asset.tags,
          inheritsMaster: profile.master.brandName,
        },
        embeddingText: `[${asset.treePath}][${asset.contextLabel}][${asset.category}] ${asset.title}. ${asset.description} Tags: ${asset.tags.join(', ')}.`,
        specCode: asset.specCode ?? null,
      })
    )
    .join('\n');
}
