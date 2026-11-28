import { describe, expect, test } from "bun:test";
import {
  buildFirestoreVectorQuery,
  decodeAssetDocument,
  encodeAssetDocument,
  FirestoreRagStore,
  RAG_EMBEDDING_DIMENSIONS,
  RAG_EMBEDDING_FALLBACK_MODEL,
  RAG_EMBEDDING_MODEL,
} from "./firestore";
import { BrandRagService, RagValidationError } from "./service";
import {
  computeAncestors,
  inferAudience,
  isAssetInScope,
  mergeAndRankResults,
  normalizeCategory,
  normalizeRagAsset,
  normalizeTreePath,
} from "./taxonomy";

describe("RAG taxonomy", () => {
  test("normalizes tree paths and computes hierarchical ancestors", () => {
    expect(normalizeTreePath("")).toBe("/");
    expect(normalizeTreePath("/Customer-Facing/Checkout/")).toBe("/customer-facing/checkout");
    expect(computeAncestors("/internal/baam/tables")).toEqual([
      "/",
      "/internal",
      "/internal/baam",
      "/internal/baam/tables",
    ]);
  });

  test("infers audience (global | external | internal | content) and logo category", () => {
    expect(inferAudience("/")).toBe("global");
    expect(inferAudience("/internal/sally-ops")).toBe("internal");
    expect(inferAudience("/social/instagram-reels")).toBe("content");
    expect(inferAudience("/customer-facing-portal/checkout")).toBe("external");

    expect(normalizeCategory(undefined, "Primary FINN Wordmark", ["brand"])).toBe("logo");
    expect(normalizeCategory("logo", "Monochrome Mark")).toBe("logo");
    expect(normalizeCategory("component", "Primary Button")).toBe("component");
  });

  test("enforces audience isolation and overrideKey precedence", () => {
    const rootBtn = normalizeRagAsset("finn", {
      id: "btn-root",
      title: "Primary Button",
      category: "component",
      treePath: "/",
      description: "Default 44px CTA button",
      overrideKey: "component.button.primary",
      tags: ["button", "cta"],
    });
    const internalBtn = normalizeRagAsset("finn", {
      id: "btn-internal",
      title: "Compact Ops Button",
      category: "component",
      treePath: "/internal/baam",
      description: "Dense 28px table action button",
      overrideKey: "component.button.primary",
      tags: ["button", "dense"],
    });
    const externalLogo = normalizeRagAsset("finn", {
      id: "logo-ext",
      title: "Customer Wordmark",
      category: "logo",
      treePath: "/customer-portal",
      description: "SVG wordmark for web header",
      tags: ["logo"],
    });

    expect(isAssetInScope(internalBtn, "/customer-portal", "external")).toBe(false);
    expect(isAssetInScope(rootBtn, "/internal/baam", "internal")).toBe(true);
    expect(isAssetInScope(externalLogo, "/internal/baam", "internal")).toBe(false);

    const { results, overriddenIds } = mergeAndRankResults(
      [
        { asset: rootBtn, vectorScore: 0.9 },
        { asset: internalBtn, vectorScore: 0.85 },
      ],
      "/internal/baam",
      "dense button",
      5
    );

    expect(overriddenIds).toEqual(["btn-root"]);
    expect(results.map((r) => r.asset.id)).toEqual(["btn-internal"]);
    expect(results[0].inherited).toBe(false);
  });
});

describe("FirestoreRagStore & BrandRagService", () => {
  test("encodes/decodes Firestore vector documents and builds scoped findNearest query", () => {
    const record = normalizeRagAsset("finn", {
      id: "logo-primary",
      title: "FINN Primary Logo",
      category: "logo",
      treePath: "/brand-film-tv/look-and-feel",
      description: "Broadcast safe white wordmark",
      tags: ["logo", "broadcast"],
      overrideKey: "logo.primary",
    });
    const vec = Array.from({ length: 4 }, (_, i) => i * 0.25);
    const encoded = encodeAssetDocument(record, vec);
    const decoded = decodeAssetDocument({
      fields: {
        ...encoded.fields,
        vector_distance: { doubleValue: 0.12 },
      },
    });

    expect(decoded?.distance).toBe(0.12);
    expect(decoded?.asset.category).toBe("logo");
    expect(decoded?.asset.audience).toBe("content");
    expect(decoded?.asset.channel).toBe("tv");
    expect(decoded?.asset.overrideKey).toBe("logo.primary");

    const query = buildFirestoreVectorQuery("brand_assets", {
      companyId: "finn",
      treePath: "/internal/baam",
      queryVector: vec,
      limit: 5,
    }) as {
      structuredQuery: {
        where: { compositeFilter: { filters: unknown[] } };
        findNearest: { distanceMeasure: string; vectorField: { fieldPath: string } };
      };
    };

    expect(query.structuredQuery.where.compositeFilter.filters).toHaveLength(2);
    expect(query.structuredQuery.findNearest.distanceMeasure).toBe("COSINE");
    expect(query.structuredQuery.findNearest.vectorField.fieldPath).toBe("embedding");
  });

  test("indexes and retrieves via mocked Gemini embeddings + Firestore REST API", async () => {
    const storedDocs = new Map<string, Record<string, unknown>>();
    const embedModels: string[] = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes(":embedContent")) {
        embedModels.push(url);
        if (url.includes(RAG_EMBEDDING_MODEL)) {
          return Response.json({ error: { code: 404, message: "Not found" } }, { status: 404 });
        }
        return Response.json({
          embedding: { values: new Array<number>(RAG_EMBEDDING_DIMENSIONS).fill(0.05) },
        });
      }

      if (url.includes("firestore.googleapis.com") && init?.method === "PATCH") {
        const docId = decodeURIComponent(url.split("/").pop() || "");
        storedDocs.set(docId, JSON.parse(String(init.body || "{}")) as Record<string, unknown>);
        return Response.json({ name: `projects/test-proj/databases/(default)/documents/brand_assets/${docId}` });
      }

      if (url.includes(":runQuery")) {
        const rows = Array.from(storedDocs.values()).map((doc) => ({
          document: {
            fields: {
              ...((doc.fields as Record<string, unknown>) ?? {}),
              vector_distance: { doubleValue: 0.1 },
            },
          },
        }));
        return Response.json(rows);
      }

      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const service = new BrandRagService({
      projectId: "test-proj",
      geminiApiKey: "test-gemini-key",
      accessToken: "test-gcp-token",
      fetchImpl: mockFetch,
    });

    const indexed = await service.index({
      companyId: "FINN",
      assets: [
        {
          id: "logo-main",
          title: "Primary Wordmark SVG",
          category: "logo",
          treePath: "/",
          description: "Use on dark navy and pure white backgrounds with 16px clearspace.",
          tags: ["logo", "svg"],
        },
        {
          id: "ops-table",
          title: "BAAM Dense Table",
          category: "component",
          treePath: "/internal/baam",
          description: "Compact 28px row height for internal fleet ops tables.",
          tags: ["table", "internal"],
        },
      ],
    });

    expect(indexed.indexed).toBe(2);
    expect(indexed.mode).toBe("firestore");
    expect(indexed.embeddingProvider).toBe("gemini");
    expect(embedModels.some((u) => u.includes(RAG_EMBEDDING_FALLBACK_MODEL))).toBe(true);

    const retrieved = await service.retrieve({
      companyId: "finn",
      query: "wordmark logo clearspace",
      treePath: "/customer-portal/checkout",
      audience: "external",
      limit: 4,
    });

    expect(retrieved.mode).toBe("firestore");
    expect(retrieved.embeddingProvider).toBe("gemini");
    // Internal BAAM table must be filtered out of external checkout retrieval.
    expect(retrieved.results.map((r) => r.asset.id)).toEqual(["logo-main"]);
    expect(retrieved.results[0].inherited).toBe(true);
  });

  test("falls back to in-memory deterministic retrieval offline and validates bad inputs", async () => {
    const service = new BrandRagService({
      projectId: "",
      geminiApiKey: "",
      accessToken: "",
    });

    const idx = await service.index({
      companyId: "finn",
      assets: [
        {
          id: "ig-logo",
          title: "Instagram Avatar Logo",
          category: "logo",
          treePath: "/content/instagram",
          format: "1:1",
          description: "Square monogram logo for Instagram profile and stories.",
          tags: ["instagram", "logo", "1:1"],
        },
      ],
    });

    expect(idx.mode).toBe("memory");
    expect(idx.embeddingProvider).toBe("deterministic");
    expect(service.getStatus().memoryIndexedCount).toBe(1);

    const res = await service.retrieve({
      companyId: "finn",
      query: "instagram logo",
      treePath: "/content/instagram",
    });
    expect(res.mode).toBe("memory");
    expect(res.results).toHaveLength(1);
    expect(res.results[0].asset.channel).toBe("instagram");

    await expect(service.index({ companyId: "", assets: [] })).rejects.toBeInstanceOf(
      RagValidationError
    );
    await expect(service.retrieve({ companyId: "finn", query: "   " })).rejects.toBeInstanceOf(
      RagValidationError
    );
  });
});
