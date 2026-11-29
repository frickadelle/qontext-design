/**
 * Zero-dependency Firestore Native Vector Search + Gemini Embeddings adapter.
 *
 * Uses Firestore REST API v1 (`:runQuery` + `findNearest` with COSINE distance
 * and `treePath IN ancestors` pre-filtering) and GCP Metadata Server OAuth2
 * tokens on Cloud Run. Falls back gracefully to an in-memory cosine store in
 * local dev / unit tests when no GCP credentials are present.
 */

import { GEMINI_DEFAULT_BASE_URL } from "../ai/gemini";
import {
  computeAncestors,
  isAssetInScope,
  normalizeTreePath,
  type RagAssetRecord,
  type RagAudience,
  type RagCategory,
  type RagChannel,
} from "./taxonomy";

export const RAG_EMBEDDING_MODEL = "gemini-embedding-001";
export const RAG_EMBEDDING_FALLBACK_MODEL = "text-embedding-004";
export const RAG_EMBEDDING_DIMENSIONS = 768;
export const RAG_FIRESTORE_COLLECTION = "brand_assets";

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

export interface FirestoreRagOptions {
  projectId?: string;
  collection?: string;
  geminiApiKey?: string;
  geminiBaseUrl?: string;
  embeddingModel?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
}

export interface VectorSearchParams {
  companyId: string;
  treePath: string;
  audience?: RagAudience;
  category?: RagCategory;
  channel?: RagChannel;
  format?: string;
  queryVector: number[];
  limit: number;
}

interface FirestoreFieldValue {
  stringValue?: string;
  doubleValue?: number;
  arrayValue?: { values?: FirestoreFieldValue[] };
  mapValue?: { fields?: Record<string, FirestoreFieldValue> };
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreFieldValue>;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Deterministic hashed token embedding for offline/unit-test fallback when
 * GEMINI_API_KEY is not configured. Produces a unit-normalized 768-dim vector.
 */
export function buildDeterministicVector(text: string, dims = RAG_EMBEDDING_DIMENSIONS): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9äöüß/_-]+/i)
    .filter((t) => t.length >= 2);
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  if (norm > 0) {
    for (let i = 0; i < dims; i++) vec[i] /= norm;
  }
  return vec;
}

export function encodeFirestoreVector(vector: number[]): FirestoreFieldValue {
  return {
    mapValue: {
      fields: {
        __type__: { stringValue: "__vector__" },
        value: {
          arrayValue: {
            values: vector.map((n) => ({ doubleValue: Number.isFinite(n) ? n : 0 })),
          },
        },
      },
    },
  };
}

export function encodeAssetDocument(asset: RagAssetRecord, embedding: number[]): FirestoreDocument {
  const fields: Record<string, FirestoreFieldValue> = {
    docId: { stringValue: asset.docId },
    companyId: { stringValue: asset.companyId },
    id: { stringValue: asset.id },
    title: { stringValue: asset.title },
    category: { stringValue: asset.category },
    treePath: { stringValue: asset.treePath },
    ancestors: { arrayValue: { values: asset.ancestors.map((a) => ({ stringValue: a })) } },
    contextLabel: { stringValue: asset.contextLabel },
    audience: { stringValue: asset.audience },
    channel: { stringValue: asset.channel },
    format: { stringValue: asset.format },
    tags: { arrayValue: { values: asset.tags.map((t) => ({ stringValue: t })) } },
    description: { stringValue: asset.description },
    embeddingText: { stringValue: asset.embeddingText },
    updatedAt: { stringValue: asset.updatedAt },
    embedding: encodeFirestoreVector(embedding),
  };
  if (asset.specCode) fields.specCode = { stringValue: asset.specCode };
  if (asset.sourceFile) fields.sourceFile = { stringValue: asset.sourceFile };
  if (asset.gcsUri) fields.gcsUri = { stringValue: asset.gcsUri };
  if (asset.overrideKey) fields.overrideKey = { stringValue: asset.overrideKey };
  return { fields };
}

function readString(fields: Record<string, FirestoreFieldValue>, key: string, fallback = ""): string {
  return fields[key]?.stringValue ?? fallback;
}

function readStringArray(fields: Record<string, FirestoreFieldValue>, key: string): string[] {
  return (fields[key]?.arrayValue?.values ?? [])
    .map((v) => v.stringValue ?? "")
    .filter((s) => s.length > 0);
}

export function decodeAssetDocument(doc: FirestoreDocument): {
  asset: RagAssetRecord;
  distance?: number;
} | null {
  const f = doc.fields;
  if (!f || !f.id?.stringValue) return null;
  const distance = typeof f.vector_distance?.doubleValue === "number" ? f.vector_distance.doubleValue : undefined;
  return {
    distance,
    asset: {
      docId: readString(f, "docId"),
      companyId: readString(f, "companyId"),
      id: readString(f, "id"),
      title: readString(f, "title"),
      category: readString(f, "category", "token") as RagCategory,
      treePath: readString(f, "treePath", "/"),
      ancestors: readStringArray(f, "ancestors"),
      contextLabel: readString(f, "contextLabel", "/"),
      audience: readString(f, "audience", "global") as RagAudience,
      channel: readString(f, "channel", "all") as RagChannel,
      format: readString(f, "format", "default"),
      tags: readStringArray(f, "tags"),
      description: readString(f, "description"),
      specCode: f.specCode?.stringValue,
      sourceFile: f.sourceFile?.stringValue,
      gcsUri: f.gcsUri?.stringValue,
      overrideKey: f.overrideKey?.stringValue,
      embeddingText: readString(f, "embeddingText"),
      updatedAt: readString(f, "updatedAt"),
    },
  };
}

export function buildFirestoreVectorQuery(
  collection: string,
  params: VectorSearchParams
): Record<string, unknown> {
  const ancestors = computeAncestors(params.treePath);
  const filters: Record<string, unknown>[] = [
    {
      fieldFilter: {
        field: { fieldPath: "companyId" },
        op: "EQUAL",
        value: { stringValue: params.companyId },
      },
    },
  ];
  if (normalizeTreePath(params.treePath) !== "/") {
    filters.push({
      fieldFilter: {
        field: { fieldPath: "treePath" },
        op: "IN",
        value: { arrayValue: { values: ancestors.map((a) => ({ stringValue: a })) } },
      },
    });
  }

  return {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where:
        filters.length === 1
          ? filters[0]
          : { compositeFilter: { op: "AND", filters } },
      findNearest: {
        vectorField: { fieldPath: "embedding" },
        queryVector: encodeFirestoreVector(params.queryVector),
        distanceMeasure: "COSINE",
        limit: Math.min(40, Math.max(params.limit * 3, 12)),
        distanceResultField: "vector_distance",
      },
    },
  };
}

export class FirestoreRagStore {
  readonly projectId: string;
  readonly collection: string;
  readonly embeddingModel: string;
  private readonly geminiApiKey: string;
  private readonly geminiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private staticToken: string;
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private readonly memoryStore = new Map<string, { asset: RagAssetRecord; vector: number[] }>();
  private lastBackendMode: "firestore" | "memory" = "memory";

  constructor(options: FirestoreRagOptions = {}) {
    this.projectId = (options.projectId ?? process.env.GCP_PROJECT_ID ?? "").trim();
    this.collection = (options.collection ?? RAG_FIRESTORE_COLLECTION).trim();
    this.geminiApiKey = (options.geminiApiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
    this.geminiBaseUrl = (options.geminiBaseUrl ?? process.env.GEMINI_BASE_URL ?? GEMINI_DEFAULT_BASE_URL)
      .trim()
      .replace(/\/+$/, "");
    this.embeddingModel = (options.embeddingModel ?? process.env.RAG_EMBEDDING_MODEL ?? RAG_EMBEDDING_MODEL).trim();
    this.staticToken = (options.accessToken ?? process.env.GCP_ACCESS_TOKEN ?? "").trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getMode(): "firestore" | "memory" {
    return this.lastBackendMode;
  }

  getMemoryCount(): number {
    return this.memoryStore.size;
  }

  getCompanyMemoryCount(companyId: string): number {
    const clean = companyId.trim().toLowerCase();
    let count = 0;
    for (const entry of this.memoryStore.values()) {
      if (entry.asset.companyId === clean) count += 1;
    }
    return count;
  }

  async resolveAccessToken(): Promise<string | null> {
    if (this.staticToken) return this.staticToken;
    if (!this.projectId) return null;
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt) {
      return this.cachedToken.value;
    }
    try {
      const res = await this.fetchImpl(METADATA_TOKEN_URL, {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!body.access_token) return null;
      const ttlMs = Math.max(60, (body.expires_in ?? 300) - 60) * 1000;
      this.cachedToken = { value: body.access_token, expiresAt: Date.now() + ttlMs };
      return body.access_token;
    } catch {
      return null;
    }
  }

  async embedText(
    text: string,
    taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
    overrideApiKey?: string
  ): Promise<{ vector: number[]; provider: "gemini" | "deterministic" }> {
    const key = (overrideApiKey?.trim() || this.geminiApiKey).trim();
    if (!key) {
      return { vector: buildDeterministicVector(text), provider: "deterministic" };
    }
    const candidates = [this.embeddingModel, RAG_EMBEDDING_FALLBACK_MODEL].filter(
      (v, i, arr) => v.length > 0 && arr.indexOf(v) === i
    );
    for (const model of candidates) {
      try {
        const res = await this.fetchImpl(
          `${this.geminiBaseUrl}/models/${encodeURIComponent(model)}:embedContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              "x-goog-api-key": key,
            },
            body: JSON.stringify({
              model: `models/${model}`,
              content: { parts: [{ text }] },
              taskType,
              outputDimensionality: RAG_EMBEDDING_DIMENSIONS,
            }),
            signal: AbortSignal.timeout(10_000),
          }
        );
        if (!res.ok) {
          if (res.status === 404 || res.status === 503) continue;
          break;
        }
        const body = (await res.json()) as { embedding?: { values?: number[] } };
        const values = body.embedding?.values;
        if (Array.isArray(values) && values.length > 0) {
          return { vector: values, provider: "gemini" };
        }
      } catch {
        break;
      }
    }
    return { vector: buildDeterministicVector(text), provider: "deterministic" };
  }

  async upsert(asset: RagAssetRecord, vector: number[]): Promise<"firestore" | "memory"> {
    this.memoryStore.set(asset.docId, { asset, vector });
    const token = await this.resolveAccessToken();
    if (!token || !this.projectId) {
      this.lastBackendMode = "memory";
      return "memory";
    }
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents/${encodeURIComponent(this.collection)}/${encodeURIComponent(asset.docId)}`;
    try {
      const res = await this.fetchImpl(url, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(encodeAssetDocument(asset, vector)),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        this.lastBackendMode = "memory";
        return "memory";
      }
      this.lastBackendMode = "firestore";
      return "firestore";
    } catch {
      this.lastBackendMode = "memory";
      return "memory";
    }
  }

  async search(params: VectorSearchParams): Promise<{
    mode: "firestore" | "memory";
    candidates: { asset: RagAssetRecord; vectorScore: number }[];
  }> {
    const token = await this.resolveAccessToken();
    if (token && this.projectId) {
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents:runQuery`;
        const res = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildFirestoreVectorQuery(this.collection, params)),
          signal: AbortSignal.timeout(8_000),
        });
        if (res.ok) {
          const rows = (await res.json()) as { document?: FirestoreDocument }[];
          const candidates: { asset: RagAssetRecord; vectorScore: number }[] = [];
          for (const row of rows) {
            if (!row.document) continue;
            const decoded = decodeAssetDocument(row.document);
            if (!decoded) continue;
            if (!matchesFineFilters(decoded.asset, params)) continue;
            // Firestore COSINE distance is in [0, 2]; convert to similarity in [0, 1].
            const vectorScore =
              typeof decoded.distance === "number" ? Math.max(0, 1 - decoded.distance) : 0.75;
            candidates.push({ asset: decoded.asset, vectorScore });
          }
          this.lastBackendMode = "firestore";
          return { mode: "firestore", candidates };
        }
      } catch {
        // Fall through to memory cache if Firestore query fails transiently.
      }
    }

    const candidates: { asset: RagAssetRecord; vectorScore: number }[] = [];
    for (const entry of this.memoryStore.values()) {
      if (entry.asset.companyId !== params.companyId) continue;
      if (!matchesFineFilters(entry.asset, params)) continue;
      candidates.push({
        asset: entry.asset,
        vectorScore: cosineSimilarity(params.queryVector, entry.vector),
      });
    }
    this.lastBackendMode = "memory";
    return { mode: "memory", candidates };
  }
}

function matchesFineFilters(asset: RagAssetRecord, params: VectorSearchParams): boolean {
  if (!isAssetInScope(asset, params.treePath, params.audience)) return false;
  if (params.category && asset.category !== params.category) return false;
  if (params.channel && params.channel !== "all" && asset.channel !== "all" && asset.channel !== params.channel) {
    return false;
  }
  if (
    params.format &&
    asset.format !== "default" &&
    !asset.format.toLowerCase().includes(params.format.toLowerCase())
  ) {
    return false;
  }
  return true;
}
