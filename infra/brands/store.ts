/**
 * Persistent Brand & Human-Review store backed by Firestore REST v1 on Cloud Run
 * with automatic in-memory fallback (seeded with FINN) for local dev and offline tests.
 */
import { SAMPLE_BRAND_PROFILES } from "../../apps/web/src/data/onboardingPresets";
import type { BrandReviewItem, BrandSourceRecord, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { serializeProfileToDesignMd, slugifyBrandId } from "./bridge";

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

const LEGACY_BRAND_ALIASES: Record<string, string> = {
  "finn-brand-book-2025": "finn",
};

export interface BrandStoreOptions {
  projectId?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
  seedDefault?: boolean;
}

export interface BrandSummary {
  id: string;
  brandName: string;
  tagline: string;
  updatedAt: string;
  completenessScore: number;
  sourceSummary: string;
}

export class BrandStore {
  readonly projectId: string;
  private readonly staticToken: string;
  private readonly fetchImpl: typeof fetch;
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private readonly brands = new Map<string, BrandSystemProfile>();
  private readonly reviews = new Map<string, BrandReviewItem>();
  private readonly sources = new Map<string, BrandSourceRecord>();
  private mode: "firestore" | "memory" = "memory";
  private brandsHydration: Promise<void> | null = null;
  private hydratedReviews = false;
  private hydratedSources = false;

  constructor(options: BrandStoreOptions = {}) {
    this.projectId = (options.projectId ?? process.env.GCP_PROJECT_ID ?? "").trim();
    this.staticToken = (options.accessToken ?? process.env.GCP_ACCESS_TOKEN ?? "").trim();
    this.fetchImpl = options.fetchImpl ?? fetch;

    if (options.seedDefault !== false) {
      const finn = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
      finn.id = "finn";
      this.brands.set("finn", finn);
    }
  }

  getStatus(): { mode: "firestore" | "memory"; count: number; pendingReviews: number } {
    let pendingReviews = 0;
    for (const r of this.reviews.values()) {
      if (r.status === "pending") pendingReviews += 1;
    }
    return { mode: this.mode, count: this.brands.size, pendingReviews };
  }

  private async resolveAccessToken(): Promise<string | null> {
    if (this.staticToken) return this.staticToken;
    if (!this.projectId) return null;
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt) return this.cachedToken.value;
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

  private docUrl(collection: string, docId: string): string {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
  }

  private async writeJsonDoc(collection: string, docId: string, payload: unknown): Promise<"firestore" | "memory"> {
    const token = await this.resolveAccessToken();
    if (!token || !this.projectId) {
      this.mode = "memory";
      return "memory";
    }
    try {
      const res = await this.fetchImpl(this.docUrl(collection, docId), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            id: { stringValue: docId },
            json: { stringValue: JSON.stringify(payload) },
            updatedAt: { stringValue: new Date().toISOString() },
          },
        }),
        signal: AbortSignal.timeout(6000),
      });
      this.mode = res.ok ? "firestore" : "memory";
      return this.mode;
    } catch {
      this.mode = "memory";
      return "memory";
    }
  }

  private async readJsonDoc<T>(collection: string, docId: string): Promise<T | null> {
    const token = await this.resolveAccessToken();
    if (!token || !this.projectId) return null;
    try {
      const res = await this.fetchImpl(this.docUrl(collection, docId), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { fields?: { json?: { stringValue?: string } } };
      const raw = body.fields?.json?.stringValue;
      if (!raw) return null;
      this.mode = "firestore";
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private collectionUrl(collection: string, pageSize = 50): string {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents/${encodeURIComponent(collection)}?pageSize=${pageSize}`;
  }

  private async listJsonDocs<T>(collection: string, pageSize = 50): Promise<T[] | null> {
    const token = await this.resolveAccessToken();
    if (!token || !this.projectId) return null;
    try {
      const res = await this.fetchImpl(this.collectionUrl(collection, pageSize), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as {
        documents?: { fields?: { json?: { stringValue?: string } } }[];
      };
      this.mode = "firestore";
      const items: T[] = [];
      for (const doc of body.documents ?? []) {
        const raw = doc.fields?.json?.stringValue;
        if (!raw) continue;
        try {
          items.push(JSON.parse(raw) as T);
        } catch {
          // Skip malformed stored document.
        }
      }
      return items;
    } catch {
      return null;
    }
  }

  /** Shared promise so concurrent callers wait for Firestore instead of reading the in-memory FINN seed. */
  hydrateBrands(): Promise<void> {
    this.brandsHydration ??= this.loadBrandsFromFirestore();
    return this.brandsHydration;
  }

  private async loadBrandsFromFirestore(): Promise<void> {
    const remote = await this.listJsonDocs<BrandSystemProfile>("brands", 50);
    if (!remote) return;
    for (const item of remote) {
      if (item && typeof item.id === "string" && item.master) {
        const id = slugifyBrandId(item.id);
        this.brands.set(id, { ...item, id });
      }
    }
  }

  async hydrateReviews(): Promise<void> {
    if (this.hydratedReviews) return;
    this.hydratedReviews = true;
    const remote = await this.listJsonDocs<BrandReviewItem>("brand_reviews", 100);
    if (!remote) return;
    for (const item of remote) {
      if (item && typeof item.id === "string" && item.brandId) {
        this.reviews.set(item.id, item);
      }
    }
  }

  async hydrateSources(): Promise<void> {
    if (this.hydratedSources) return;
    this.hydratedSources = true;
    const remote = await this.listJsonDocs<BrandSourceRecord>("brand_sources", 200);
    if (!remote) return;
    for (const item of remote) {
      if (item && typeof item.id === "string" && item.brandId) {
        this.sources.set(item.id, item);
      }
    }
  }

  async getBrand(rawId: string): Promise<BrandSystemProfile | null> {
    const slug = slugifyBrandId(rawId);
    const id = LEGACY_BRAND_ALIASES[slug] ?? slug;
    // Without this, a cold instance serves the FINN seed and a client PUT of it wipes the stored profile.
    await this.hydrateBrands();
    const local = this.brands.get(id);
    if (local) return local;
    const remote = await this.readJsonDoc<BrandSystemProfile>("brands", id);
    if (remote) {
      this.brands.set(id, remote);
      return remote;
    }
    return null;
  }

  async saveBrand(
    rawId: string,
    profile: BrandSystemProfile,
    opts: { preserveCustomDesignMd?: boolean } = {}
  ): Promise<{ profile: BrandSystemProfile; mode: "firestore" | "memory" }> {
    const id = slugifyBrandId(rawId || profile.id || profile.master.brandName);
    // A late hydration would otherwise overwrite this save with the older Firestore copy.
    await this.hydrateBrands();
    const base: BrandSystemProfile = {
      ...profile,
      id,
      updatedAt: new Date().toISOString(),
    };
    const normalized: BrandSystemProfile = {
      ...base,
      designMd:
        opts.preserveCustomDesignMd && base.designMd
          ? base.designMd
          : serializeProfileToDesignMd(base),
    };
    this.brands.set(id, normalized);
    // Guard Firestore's 1 MiB document ceiling: strip inline image dataUris when URL/GCS refs exist and payload nears limit.
    let firestorePayload = normalized;
    if (JSON.stringify(normalized).length > 820_000 && normalized.images?.some((i) => i.dataUri && (i.url || i.gcsUri))) {
      firestorePayload = {
        ...normalized,
        images: normalized.images.map((img) =>
          img.dataUri && (img.url || img.gcsUri) ? { ...img, dataUri: undefined } : img
        ),
      };
    }
    const mode = await this.writeJsonDoc("brands", id, firestorePayload);
    return { profile: normalized, mode };
  }

  listBrands(): BrandSummary[] {
    return [...this.brands.values()]
      .map((b) => ({
        id: b.id,
        brandName: b.master.brandName,
        tagline: b.master.tagline,
        updatedAt: b.updatedAt,
        completenessScore: b.master.completenessScore,
        sourceSummary: b.sourceSummary,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async listBrandsAsync(): Promise<BrandSummary[]> {
    await this.hydrateBrands();
    return this.listBrands();
  }

  getAllProfiles(): BrandSystemProfile[] {
    return [...this.brands.values()];
  }

  async addReview(item: Omit<BrandReviewItem, "id" | "status" | "createdAt">): Promise<BrandReviewItem> {
    const review: BrandReviewItem = {
      ...item,
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      brandId: slugifyBrandId(item.brandId),
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.reviews.set(review.id, review);
    await this.writeJsonDoc("brand_reviews", review.id, review);
    return review;
  }

  listReviews(brandId?: string): BrandReviewItem[] {
    const target = brandId ? slugifyBrandId(brandId) : null;
    return [...this.reviews.values()]
      .filter((r) => !target || r.brandId === target)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listReviewsAsync(brandId?: string): Promise<BrandReviewItem[]> {
    await this.hydrateReviews();
    return this.listReviews(brandId);
  }

  async updateReviewStatus(
    reviewId: string,
    status: "approved" | "rejected"
  ): Promise<BrandReviewItem | null> {
    let existing = this.reviews.get(reviewId);
    if (!existing) {
      const remote = await this.readJsonDoc<BrandReviewItem>("brand_reviews", reviewId);
      if (remote) {
        this.reviews.set(reviewId, remote);
        existing = remote;
      }
    }
    if (!existing) return null;
    const updated: BrandReviewItem = { ...existing, status };
    this.reviews.set(reviewId, updated);
    await this.writeJsonDoc("brand_reviews", reviewId, updated);
    return updated;
  }

  async addSource(
    item: Omit<BrandSourceRecord, "id" | "createdAt"> & { id?: string }
  ): Promise<BrandSourceRecord> {
    const record: BrandSourceRecord = {
      ...item,
      id: item.id || `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      brandId: slugifyBrandId(item.brandId),
      createdAt: new Date().toISOString(),
    };
    this.sources.set(record.id, record);
    await this.writeJsonDoc("brand_sources", record.id, record);
    return record;
  }

  listSources(brandId?: string): BrandSourceRecord[] {
    const target = brandId ? slugifyBrandId(brandId) : null;
    return [...this.sources.values()]
      .filter((s) => !target || s.brandId === target)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listSourcesAsync(brandId?: string): Promise<BrandSourceRecord[]> {
    await this.hydrateSources();
    return this.listSources(brandId);
  }

  findSourceByHash(brandId: string, sha256: string): BrandSourceRecord | null {
    const target = slugifyBrandId(brandId);
    for (const s of this.sources.values()) {
      if (s.brandId === target && s.sha256 === sha256 && s.status !== "error" && s.status !== "failed") return s;
    }
    return null;
  }
}

let singleton: BrandStore | null = null;

export function getBrandStore(): BrandStore {
  if (!singleton) singleton = new BrandStore();
  return singleton;
}
