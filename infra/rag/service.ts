/**
 * High-level Brand RAG service for qontext-core.
 *
 * Accepts either Jan's BrandSystemProfile payload (master + subLayers + assets)
 * or direct RagAssetInput arrays, indexes them with 4-dimension metadata and
 * Gemini embeddings into Firestore Native Vector Search, and serves sub-200ms
 * hierarchically scoped retrieval for MCP tools and prompt hooks.
 */

import {
  FirestoreRagStore,
  RAG_EMBEDDING_DIMENSIONS,
  RAG_FIRESTORE_COLLECTION,
  type FirestoreRagOptions,
} from "./firestore";
import {
  computeAncestors,
  inferAudience,
  mergeAndRankResults,
  normalizeRagAsset,
  normalizeTreePath,
  type RagAssetInput,
  type RagAudience,
  type RagCategory,
  type RagChannel,
  type RagRankedResult,
} from "./taxonomy";

export interface RagIndexRequest {
  companyId: string;
  assets: RagAssetInput[];
}

export interface RagIndexResult {
  companyId: string;
  indexed: number;
  mode: "firestore" | "memory";
  embeddingProvider: "gemini" | "deterministic";
  durationMs: number;
}

export interface RagRetrieveRequest {
  companyId: string;
  query: string;
  treePath?: string;
  audience?: RagAudience;
  category?: RagCategory;
  channel?: RagChannel;
  format?: string;
  limit?: number;
}

export interface RagRetrieveResult {
  companyId: string;
  mode: "firestore" | "memory";
  embeddingProvider: "gemini" | "deterministic";
  durationMs: number;
  scope: {
    treePath: string;
    ancestors: string[];
    audience?: RagAudience;
  };
  results: RagRankedResult[];
  overriddenIds: string[];
}

export class RagValidationError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "invalid_request") {
    super(message);
    this.name = "RagValidationError";
    this.status = status;
    this.code = code;
  }
}

export class BrandRagService {
  private readonly store: FirestoreRagStore;

  constructor(options: FirestoreRagOptions = {}) {
    this.store = new FirestoreRagStore(options);
  }

  getStatus() {
    return {
      mode: this.store.getMode(),
      projectId: this.store.projectId || null,
      collection: this.store.collection || RAG_FIRESTORE_COLLECTION,
      embeddingModel: this.store.embeddingModel,
      embeddingDimensions: RAG_EMBEDDING_DIMENSIONS,
      memoryIndexedCount: this.store.getMemoryCount(),
    };
  }

  hasIndexedCompany(companyId: string): boolean {
    return this.store.getCompanyMemoryCount(companyId) > 0;
  }

  async index(request: RagIndexRequest, overrideGeminiKey?: string): Promise<RagIndexResult> {
    const startedAt = Date.now();
    const companyId = (request.companyId ?? "").trim().toLowerCase();
    if (!companyId) {
      throw new RagValidationError("companyId is required.");
    }
    if (!Array.isArray(request.assets) || request.assets.length === 0) {
      throw new RagValidationError("assets must be a non-empty array.");
    }
    if (request.assets.length > 200) {
      throw new RagValidationError("Maximum 200 assets per index batch.", 413, "batch_too_large");
    }

    let finalMode: "firestore" | "memory" = "memory";
    let embeddingProvider: "gemini" | "deterministic" = "deterministic";

    for (const rawAsset of request.assets) {
      if (!rawAsset || typeof rawAsset.id !== "string" || typeof rawAsset.title !== "string") {
        throw new RagValidationError("Each asset must include string id and title.");
      }
    }

    const INDEX_CONCURRENCY = 6;
    for (let start = 0; start < request.assets.length; start += INDEX_CONCURRENCY) {
      const slice = request.assets.slice(start, start + INDEX_CONCURRENCY);
      const results = await Promise.all(
        slice.map(async (rawAsset) => {
          const record = normalizeRagAsset(companyId, rawAsset);
          const embedded = await this.store.embedText(
            record.embeddingText,
            "RETRIEVAL_DOCUMENT",
            overrideGeminiKey
          );
          const mode = await this.store.upsert(record, embedded.vector);
          return { provider: embedded.provider, mode };
        })
      );
      const last = results[results.length - 1];
      if (last) {
        embeddingProvider = last.provider;
        finalMode = last.mode;
      }
    }

    return {
      companyId,
      indexed: request.assets.length,
      mode: finalMode,
      embeddingProvider,
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  }

  async retrieve(
    request: RagRetrieveRequest,
    overrideGeminiKey?: string
  ): Promise<RagRetrieveResult> {
    const startedAt = Date.now();
    const companyId = (request.companyId ?? "").trim().toLowerCase();
    const query = (request.query ?? "").trim();
    if (!companyId) {
      throw new RagValidationError("companyId is required.");
    }
    if (!query) {
      throw new RagValidationError("query must not be empty.");
    }

    const treePath = normalizeTreePath(request.treePath ?? "/");
    const ancestors = computeAncestors(treePath);
    const audience =
      request.audience ?? (treePath !== "/" ? inferAudience(treePath) : undefined);
    const limit = Math.min(20, Math.max(1, Math.trunc(request.limit ?? 6)));

    const embedded = await this.store.embedText(
      `[${treePath}] ${audience ? `[audience:${audience}] ` : ""}${query}`,
      "RETRIEVAL_QUERY",
      overrideGeminiKey
    );

    const { mode, candidates } = await this.store.search({
      companyId,
      treePath,
      audience,
      category: request.category,
      channel: request.channel,
      format: request.format,
      queryVector: embedded.vector,
      limit,
    });

    const { results, overriddenIds } = mergeAndRankResults(candidates, treePath, query, limit);

    return {
      companyId,
      mode,
      embeddingProvider: embedded.provider,
      durationMs: Math.max(1, Date.now() - startedAt),
      scope: { treePath, ancestors, audience },
      results,
      overriddenIds,
    };
  }
}

let singleton: BrandRagService | null = null;

export function getBrandRagService(): BrandRagService {
  if (!singleton) {
    singleton = new BrandRagService();
  }
  return singleton;
}
