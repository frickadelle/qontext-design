/**
 * Zero-dependency Cloud Storage (GCS) JSON API adapter for binary brand assets.
 *
 * Uses the Cloud Run metadata server token when running on GCP (targeting
 * `gs://${GCP_PROJECT_ID}-design-assets`, provisioned by `infra/bootstrap.sh`)
 * and falls back cleanly to an in-memory/optional-disk store for local dev and
 * offline tests.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
const MAX_MEMORY_ENTRIES = 64;
const MAX_MEMORY_BYTES = 48 * 1024 * 1024;

export interface GcsAssetStoreOptions {
  projectId?: string;
  bucket?: string;
  accessToken?: string;
  localDir?: string;
  fetchImpl?: typeof fetch;
}

export interface StoredBinaryObject {
  data: Uint8Array;
  contentType: string;
}

export interface PutObjectResult {
  gcsUri: string;
  objectPath: string;
  mode: "gcs" | "local";
  sizeBytes: number;
}

export function parseGcsUri(uri: string): { bucket: string; objectPath: string } | null {
  const m = uri.trim().match(/^gs:\/\/([^/]+)\/(.+)$/);
  if (!m) return null;
  return { bucket: m[1], objectPath: m[2] };
}

function safeObjectPath(raw: string): string {
  return raw
    .replace(/^\/+/, "")
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .join("/");
}

export class GcsAssetStore {
  readonly projectId: string;
  readonly bucket: string;
  private readonly staticToken: string;
  private readonly localDir: string;
  private readonly fetchImpl: typeof fetch;
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private readonly memory = new Map<string, StoredBinaryObject>();
  private memoryBytes = 0;
  private mode: "gcs" | "local" = "local";

  constructor(options: GcsAssetStoreOptions = {}) {
    this.projectId = (options.projectId ?? process.env.GCP_PROJECT_ID ?? "").trim();
    this.bucket = (
      options.bucket ??
      process.env.GCS_ASSETS_BUCKET ??
      (this.projectId ? `${this.projectId}-design-assets` : "")
    ).trim();
    this.staticToken = (options.accessToken ?? process.env.GCP_ACCESS_TOKEN ?? "").trim();
    this.localDir = (options.localDir ?? process.env.QONTEXT_LOCAL_ASSETS_DIR ?? "").trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getStatus(): { mode: "gcs" | "local"; bucket: string | null; cachedObjects: number } {
    return {
      mode: this.mode,
      bucket: this.bucket || null,
      cachedObjects: this.memory.size,
    };
  }

  private async resolveAccessToken(): Promise<string | null> {
    if (this.staticToken) return this.staticToken;
    if (!this.bucket) return null;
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

  private cacheInMemory(objectPath: string, entry: StoredBinaryObject): void {
    const prev = this.memory.get(objectPath);
    if (prev) {
      this.memoryBytes -= prev.data.byteLength;
      this.memory.delete(objectPath);
    }
    const size = entry.data.byteLength;
    if (size > MAX_MEMORY_BYTES) return;
    while (
      this.memory.size >= MAX_MEMORY_ENTRIES ||
      this.memoryBytes + size > MAX_MEMORY_BYTES
    ) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.memory.get(oldestKey);
      if (oldest) this.memoryBytes -= oldest.data.byteLength;
      this.memory.delete(oldestKey);
    }
    this.memory.set(objectPath, entry);
    this.memoryBytes += size;
  }

  private resolveLocalTarget(objectPath: string): string | null {
    if (!this.localDir) return null;
    const root = resolve(this.localDir);
    const target = resolve(root, objectPath);
    return target.startsWith(`${root}${sep}`) ? target : null;
  }

  private writeLocal(objectPath: string, data: Uint8Array, contentType: string): void {
    this.cacheInMemory(objectPath, { data, contentType });
    const target = this.resolveLocalTarget(objectPath);
    if (!target) return;
    try {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data);
      writeFileSync(`${target}.meta.json`, JSON.stringify({ contentType }));
    } catch {
      // Non-fatal: in-memory copy remains available.
    }
  }

  private readLocal(objectPath: string): StoredBinaryObject | null {
    const cached = this.memory.get(objectPath);
    if (cached) return cached;
    const target = this.resolveLocalTarget(objectPath);
    if (!target || !existsSync(target)) return null;
    try {
      const data = new Uint8Array(readFileSync(target));
      let contentType = "application/octet-stream";
      const metaPath = `${target}.meta.json`;
      if (existsSync(metaPath)) {
        const parsed = JSON.parse(readFileSync(metaPath, "utf-8")) as { contentType?: string };
        if (parsed.contentType) contentType = parsed.contentType;
      }
      const entry = { data, contentType };
      this.cacheInMemory(objectPath, entry);
      return entry;
    } catch {
      return null;
    }
  }

  async putObject(
    rawPath: string,
    data: Uint8Array,
    contentType: string
  ): Promise<PutObjectResult> {
    const objectPath = safeObjectPath(rawPath);
    const bucketName = this.bucket || "local-design-assets";
    const gcsUri = `gs://${bucketName}/${objectPath}`;
    this.writeLocal(objectPath, data, contentType);

    const token = await this.resolveAccessToken();
    if (!token || !this.bucket) {
      this.mode = "local";
      return { gcsUri, objectPath, mode: "local", sizeBytes: data.byteLength };
    }

    try {
      const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(this.bucket)}/o?uploadType=media&name=${encodeURIComponent(objectPath)}`;
      const res = await this.fetchImpl(uploadUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": contentType || "application/octet-stream",
        },
        body: Buffer.from(data),
        signal: AbortSignal.timeout(15_000),
      });
      this.mode = res.ok ? "gcs" : "local";
      return { gcsUri, objectPath, mode: this.mode, sizeBytes: data.byteLength };
    } catch {
      this.mode = "local";
      return { gcsUri, objectPath, mode: "local", sizeBytes: data.byteLength };
    }
  }

  async getObject(rawPathOrUri: string): Promise<StoredBinaryObject | null> {
    const parsed = parseGcsUri(rawPathOrUri);
    const objectPath = safeObjectPath(parsed ? parsed.objectPath : rawPathOrUri);
    const bucket = parsed?.bucket || this.bucket;

    const local = this.readLocal(objectPath);
    if (local) return local;

    const token = await this.resolveAccessToken();
    if (!token || !bucket) return null;

    try {
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectPath)}?alt=media`;
      const res = await this.fetchImpl(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) return null;
      const data = new Uint8Array(await res.arrayBuffer());
      const contentType = res.headers.get("Content-Type") || "application/octet-stream";
      this.mode = "gcs";
      this.writeLocal(objectPath, data, contentType);
      return { data, contentType };
    } catch {
      return null;
    }
  }
}

let singleton: GcsAssetStore | null = null;

export function getGcsAssetStore(): GcsAssetStore {
  if (!singleton) singleton = new GcsAssetStore();
  return singleton;
}
