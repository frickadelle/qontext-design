/**
 * 4-dimension brand RAG taxonomy & hierarchical scope resolution.
 *
 * Compatible with Jan's BrandSystemProfile (apps/web/src/types/brandSystem.ts)
 * while adding explicit `audience` (global | external | internal | content),
 * `channel`, and a first-class `logo` category so coding/content agents never
 * leak internal-tooling tokens into customer-facing or social outputs.
 */

export type RagAudience = "global" | "external" | "internal" | "content";

export type RagCategory =
  | "logo"
  | "component"
  | "token"
  | "imagery"
  | "voice-rule"
  | "layout"
  | "motion";

export type RagChannel =
  | "all"
  | "web"
  | "internal-app"
  | "instagram"
  | "linkedin"
  | "tv"
  | "slides"
  | "email";

export interface RagAssetInput {
  id: string;
  title: string;
  category: RagCategory;
  treePath: string;
  contextLabel?: string;
  audience?: RagAudience;
  channel?: RagChannel;
  format?: string;
  tags?: string[];
  description: string;
  specCode?: string;
  sourceFile?: string;
  gcsUri?: string;
  overrideKey?: string;
}

export interface RagAssetRecord {
  docId: string;
  companyId: string;
  id: string;
  title: string;
  category: RagCategory;
  treePath: string;
  ancestors: string[];
  contextLabel: string;
  audience: RagAudience;
  channel: RagChannel;
  format: string;
  tags: string[];
  description: string;
  specCode?: string;
  sourceFile?: string;
  gcsUri?: string;
  overrideKey?: string;
  embeddingText: string;
  updatedAt: string;
}

export interface RagRankedResult {
  asset: RagAssetRecord;
  score: number;
  vectorScore: number;
  keywordBoost: number;
  inherited: boolean;
  depth: number;
}

const VALID_AUDIENCES = new Set<RagAudience>(["global", "external", "internal", "content"]);
const VALID_CATEGORIES = new Set<RagCategory>([
  "logo",
  "component",
  "token",
  "imagery",
  "voice-rule",
  "layout",
  "motion",
]);
const VALID_CHANNELS = new Set<RagChannel>([
  "all",
  "web",
  "internal-app",
  "instagram",
  "linkedin",
  "tv",
  "slides",
  "email",
]);

export function normalizeTreePath(raw?: string): string {
  const trimmed = (raw ?? "/").trim();
  if (!trimmed || trimmed === "/") return "/";
  const segments = trimmed
    .split("/")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0 && s !== "." && s !== "..");
  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
}

export function computeAncestors(rawPath?: string): string[] {
  const normalized = normalizeTreePath(rawPath);
  if (normalized === "/") return ["/"];
  const segments = normalized.slice(1).split("/");
  const ancestors: string[] = ["/"];
  let current = "";
  for (const segment of segments) {
    current += `/${segment}`;
    ancestors.push(current);
  }
  return ancestors;
}

export function pathDepth(rawPath?: string): number {
  const normalized = normalizeTreePath(rawPath);
  if (normalized === "/") return 0;
  return normalized.slice(1).split("/").length;
}

export function inferAudience(treePath: string, explicit?: string): RagAudience {
  if (explicit && VALID_AUDIENCES.has(explicit as RagAudience)) {
    return explicit as RagAudience;
  }
  const normalized = normalizeTreePath(treePath);
  if (normalized === "/") return "global";
  if (
    normalized.startsWith("/internal") ||
    normalized.includes("sally") ||
    normalized.includes("baam") ||
    normalized.includes("ops") ||
    normalized.includes("admin")
  ) {
    return "internal";
  }
  if (
    normalized.startsWith("/content") ||
    normalized.startsWith("/social") ||
    normalized.startsWith("/brand-film") ||
    normalized.includes("instagram") ||
    normalized.includes("linkedin") ||
    normalized.includes("tv") ||
    normalized.includes("media") ||
    normalized.includes("slides")
  ) {
    return "content";
  }
  return "external";
}

export function inferChannel(
  treePath: string,
  format?: string,
  tags: string[] = [],
  explicit?: string
): RagChannel {
  if (explicit && VALID_CHANNELS.has(explicit as RagChannel)) {
    return explicit as RagChannel;
  }
  const haystack = `${treePath} ${format ?? ""} ${tags.join(" ")}`.toLowerCase();
  if (treePath === "/") return "all";
  if (haystack.includes("instagram") || haystack.includes("9:16") || haystack.includes("1:1")) {
    return "instagram";
  }
  if (haystack.includes("linkedin")) return "linkedin";
  if (haystack.includes("tv") || haystack.includes("broadcast") || haystack.includes("film")) {
    return "tv";
  }
  if (haystack.includes("slide") || haystack.includes("deck") || haystack.includes("presentation")) {
    return "slides";
  }
  if (haystack.includes("email") || haystack.includes("newsletter")) return "email";
  if (
    haystack.includes("internal") ||
    haystack.includes("sally") ||
    haystack.includes("baam") ||
    haystack.includes("dense")
  ) {
    return "internal-app";
  }
  return "web";
}

export function normalizeCategory(raw?: string, title = "", tags: string[] = []): RagCategory {
  if (raw && VALID_CATEGORIES.has(raw as RagCategory)) {
    return raw as RagCategory;
  }
  const haystack = `${title} ${tags.join(" ")}`.toLowerCase();
  if (haystack.includes("logo") || haystack.includes("wordmark") || haystack.includes("logotype")) {
    return "logo";
  }
  return "token";
}

export function buildEmbeddingText(record: Omit<RagAssetRecord, "embeddingText">): string {
  const parts = [
    `[${record.treePath}]`,
    `[audience:${record.audience}]`,
    `[category:${record.category}]`,
    `[channel:${record.channel}]`,
    record.format ? `[format:${record.format}]` : "",
    `${record.title}.`,
    record.description,
    record.tags.length > 0 ? `Tags: ${record.tags.join(", ")}.` : "",
  ];
  return parts.filter(Boolean).join(" ").trim();
}

export function normalizeRagAsset(
  companyId: string,
  input: RagAssetInput,
  updatedAt = new Date().toISOString()
): RagAssetRecord {
  const cleanCompany = companyId.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "default";
  const cleanId = input.id.trim().replace(/[^a-zA-Z0-9_-]+/g, "-") || "asset";
  const treePath = normalizeTreePath(input.treePath);
  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : [];
  const category = normalizeCategory(input.category, input.title, tags);
  const audience = inferAudience(treePath, input.audience);
  const channel = inferChannel(treePath, input.format, tags, input.channel);
  const base: Omit<RagAssetRecord, "embeddingText"> = {
    docId: `${cleanCompany}__${cleanId}`,
    companyId: cleanCompany,
    id: cleanId,
    title: input.title.trim(),
    category,
    treePath,
    ancestors: computeAncestors(treePath),
    contextLabel: (input.contextLabel ?? treePath).trim(),
    audience,
    channel,
    format: (input.format ?? "default").trim(),
    tags,
    description: (input.description ?? "").trim(),
    specCode: input.specCode,
    sourceFile: input.sourceFile,
    gcsUri: input.gcsUri,
    overrideKey: input.overrideKey?.trim() || undefined,
    updatedAt,
  };
  return {
    ...base,
    embeddingText: buildEmbeddingText(base),
  };
}

export function isAssetInScope(
  asset: Pick<RagAssetRecord, "treePath" | "audience">,
  queryPath: string,
  queryAudience?: RagAudience
): boolean {
  const normalizedQuery = normalizeTreePath(queryPath);
  if (queryAudience && asset.audience !== "global" && asset.audience !== queryAudience) {
    return false;
  }
  if (normalizedQuery === "/") return true;
  if (asset.treePath === "/") return true;
  const queryAncestors = computeAncestors(normalizedQuery);
  return queryAncestors.includes(asset.treePath);
}

export function computeKeywordBoost(asset: RagAssetRecord, query: string): number {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9äöüß:-]+/i)
    .filter((t) => t.length >= 2);
  if (terms.length === 0) return 0;
  const haystack = `${asset.title} ${asset.description} ${asset.category} ${asset.channel} ${asset.format}`.toLowerCase();
  let boost = 0;
  for (const term of terms) {
    if (asset.tags.some((tag) => tag === term || tag.includes(term))) {
      boost += 0.12;
    } else if (haystack.includes(term)) {
      boost += 0.06;
    }
  }
  return Math.min(0.3, Number(boost.toFixed(4)));
}

/**
 * Merges inherited + branch-specific hits so deeper paths win on shared
 * `overrideKey` (e.g. `/internal/tooling` 28px button overrides `/` default).
 */
export function mergeAndRankResults(
  candidates: { asset: RagAssetRecord; vectorScore: number }[],
  queryPath: string,
  query: string,
  limit: number
): { results: RagRankedResult[]; overriddenIds: string[] } {
  const normalizedQuery = normalizeTreePath(queryPath);
  const scored: RagRankedResult[] = candidates.map(({ asset, vectorScore }) => {
    const depth = pathDepth(asset.treePath);
    const inherited = normalizedQuery !== "/" && asset.treePath !== normalizedQuery;
    const keywordBoost = computeKeywordBoost(asset, query);
    const specificityBoost = asset.treePath === normalizedQuery ? 0.08 : depth * 0.02;
    const score = Math.min(
      0.999,
      Number((Math.max(0, vectorScore) + keywordBoost + specificityBoost).toFixed(4))
    );
    return {
      asset,
      score,
      vectorScore: Number(vectorScore.toFixed(4)),
      keywordBoost,
      inherited,
      depth,
    };
  });

  // Resolve overrideKey collisions: deeper path wins; tie-breaker is higher score.
  const winnersByOverrideKey = new Map<string, RagRankedResult>();
  const overriddenIds: string[] = [];
  for (const item of scored) {
    const key = item.asset.overrideKey;
    if (!key) continue;
    const prev = winnersByOverrideKey.get(key);
    if (!prev || item.depth > prev.depth || (item.depth === prev.depth && item.score > prev.score)) {
      if (prev) overriddenIds.push(prev.asset.id);
      winnersByOverrideKey.set(key, item);
    } else {
      overriddenIds.push(item.asset.id);
    }
  }

  const overriddenSet = new Set(overriddenIds);
  const filtered = scored
    .filter((item) => !overriddenSet.has(item.asset.id))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return { results: filtered, overriddenIds };
}
