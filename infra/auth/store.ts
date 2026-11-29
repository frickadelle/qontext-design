/**
 * Persistent Auth store (API keys, OAuth 2.1 clients/codes/tokens, HMAC sessions, signed media URLs)
 * backed by Firestore REST v1 on Cloud Run with automatic in-memory fallback for local dev/tests.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

export type AuthScope = "mcp" | "read" | "write" | "admin";

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  brandId: string; // "*" for all brands or a specific brand slug
  scopes: AuthScope[];
  tokenType: "api_key" | "oauth_access";
  clientName?: string;
  verifiedPhoneMasked: string;
  createdAt: string;
  expiresAt?: string;
  revokedAt?: string | null;
  lastUsedAt?: string | null;
}

export interface PublicApiKeyRecord {
  id: string;
  name: string;
  maskedKey: string;
  brandId: string;
  scopes: AuthScope[];
  tokenType: "api_key" | "oauth_access";
  clientName?: string;
  verifiedPhoneMasked: string;
  status: "Active" | "Revoked" | "Expired";
  createdAt: string;
  expiresAt?: string;
  revokedAt?: string | null;
  lastUsedAt?: string | null;
}

export interface SessionPayload {
  sub: string;
  phoneMasked: string;
  role: "admin";
  iat: number;
  exp: number;
  stepUpAt: number;
}

export interface OAuthClientRecord {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  createdAt: string;
}

export interface OAuthAuthCodeRecord {
  codeHash: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  brandId: string;
  scopes: AuthScope[];
  verifiedPhoneMasked: string;
  expiresAt: number;
}

export interface AuthStoreOptions {
  projectId?: string;
  accessToken?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
}

const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const OAUTH_CODE_TTL_MS = 5 * 60 * 1000;
const STEP_UP_WINDOW_MS = 20 * 60 * 1000;

function b64urlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function b64urlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, "base64").toString("utf8");
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export class AuthStore {
  readonly projectId: string;
  private readonly staticToken: string;
  private readonly secret: string;
  private readonly fetchImpl: typeof fetch;
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private readonly keysById = new Map<string, ApiKeyRecord>();
  private readonly keysByHash = new Map<string, ApiKeyRecord>();
  private readonly oauthClients = new Map<string, OAuthClientRecord>();
  private readonly oauthCodes = new Map<string, OAuthAuthCodeRecord>();
  private mode: "firestore" | "memory" = "memory";
  private hydratedKeys = false;
  private hydratedClients = false;

  constructor(options: AuthStoreOptions = {}) {
    this.projectId = (options.projectId ?? process.env.GCP_PROJECT_ID ?? "").trim();
    this.staticToken = (options.accessToken ?? process.env.GCP_ACCESS_TOKEN ?? "").trim();
    const envSecret = (
      options.secret ??
      process.env.QONTEXT_AUTH_SECRET ??
      process.env.AUTH_SECRET ??
      process.env.VONAGE_API_SECRET ??
      ""
    ).trim();
    this.secret = envSecret || createHash("sha256").update(`qontext-local-${this.projectId || "dev"}`).digest("hex");
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getStatus(): { mode: "firestore" | "memory"; keyCount: number; oauthClientCount: number } {
    return {
      mode: this.mode,
      keyCount: this.keysById.size,
      oauthClientCount: this.oauthClients.size,
    };
  }

  private hashToken(rawToken: string): string {
    return createHmac("sha256", this.secret).update(rawToken).digest("hex");
  }

  hashPhoneSubject(normalizedE164: string): string {
    return createHmac("sha256", this.secret).update(`phone:${normalizedE164}`).digest("hex").slice(0, 24);
  }

  createSessionToken(phoneNormalized: string, phoneMasked: string, nowMs = Date.now()): string {
    const iat = Math.floor(nowMs / 1000);
    const payload: SessionPayload = {
      sub: this.hashPhoneSubject(phoneNormalized),
      phoneMasked,
      role: "admin",
      iat,
      exp: iat + SESSION_TTL_SEC,
      stepUpAt: iat,
    };
    const encoded = b64urlEncode(JSON.stringify(payload));
    const sig = b64urlEncode(createHmac("sha256", this.secret).update(encoded).digest());
    return `${encoded}.${sig}`;
  }

  verifySessionToken(token: string | undefined, nowMs = Date.now()): SessionPayload | null {
    if (!token) return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = b64urlEncode(createHmac("sha256", this.secret).update(encoded).digest());
    if (!safeEqualString(sig, expectedSig)) return null;
    try {
      const payload = JSON.parse(b64urlDecode(encoded)) as SessionPayload;
      const nowSec = Math.floor(nowMs / 1000);
      if (!payload || typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
      return payload;
    } catch {
      return null;
    }
  }

  hasRecentStepUp(session: SessionPayload, nowMs = Date.now()): boolean {
    const nowSec = Math.floor(nowMs / 1000);
    return typeof session.stepUpAt === "number" && nowSec - session.stepUpAt <= STEP_UP_WINDOW_MS / 1000;
  }

  signAssetToken(brandId: string): string {
    return createHmac("sha256", this.secret).update(`asset:${brandId.toLowerCase()}`).digest("hex").slice(0, 24);
  }

  verifyAssetToken(brandId: string, sig: string | null | undefined): boolean {
    if (!sig) return false;
    return safeEqualString(sig.trim(), this.signAssetToken(brandId));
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

  private collectionUrl(collection: string, pageSize = 200): string {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents/${encodeURIComponent(collection)}?pageSize=${pageSize}`;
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
        signal: AbortSignal.timeout(5000),
      });
      this.mode = res.ok ? "firestore" : "memory";
      return this.mode;
    } catch {
      this.mode = "memory";
      return "memory";
    }
  }

  private async listJsonDocs<T>(collection: string, pageSize = 200): Promise<T[] | null> {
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

  async hydrate(): Promise<void> {
    await Promise.all([this.hydrateKeys(), this.hydrateOAuthClients()]);
  }

  async hydrateKeys(): Promise<void> {
    if (this.hydratedKeys) return;
    this.hydratedKeys = true;
    const remote = await this.listJsonDocs<ApiKeyRecord>("auth_api_keys", 250);
    if (!remote) return;
    for (const rec of remote) {
      if (rec?.id && rec.keyHash) {
        this.keysById.set(rec.id, rec);
        this.keysByHash.set(rec.keyHash, rec);
      }
    }
  }

  async hydrateOAuthClients(): Promise<void> {
    if (this.hydratedClients) return;
    this.hydratedClients = true;
    const remote = await this.listJsonDocs<OAuthClientRecord>("auth_oauth_clients", 200);
    if (!remote) return;
    for (const client of remote) {
      if (client?.clientId && Array.isArray(client.redirectUris)) {
        this.oauthClients.set(client.clientId, client);
      }
    }
  }

  toPublicKey(rec: ApiKeyRecord, nowMs = Date.now()): PublicApiKeyRecord {
    const expired = Boolean(rec.expiresAt && Date.parse(rec.expiresAt) <= nowMs);
    const status: PublicApiKeyRecord["status"] = rec.revokedAt
      ? "Revoked"
      : expired
        ? "Expired"
        : "Active";
    return {
      id: rec.id,
      name: rec.name,
      maskedKey: `${rec.prefix}••••••••`,
      brandId: rec.brandId,
      scopes: rec.scopes,
      tokenType: rec.tokenType,
      ...(rec.clientName ? { clientName: rec.clientName } : {}),
      verifiedPhoneMasked: rec.verifiedPhoneMasked,
      status,
      createdAt: rec.createdAt,
      ...(rec.expiresAt ? { expiresAt: rec.expiresAt } : {}),
      revokedAt: rec.revokedAt ?? null,
      lastUsedAt: rec.lastUsedAt ?? null,
    };
  }

  async createApiKey(input: {
    name: string;
    brandId?: string;
    scopes?: AuthScope[];
    verifiedPhoneMasked: string;
    expiresInDays?: number;
    tokenType?: "api_key" | "oauth_access";
    clientName?: string;
  }): Promise<{ rawKey: string; record: PublicApiKeyRecord }> {
    const tokenType = input.tokenType ?? "api_key";
    const keyPrefixTag = tokenType === "oauth_access" ? "qtx_oat_" : "qtx_live_";
    const rawKey = `${keyPrefixTag}${randomBytes(24).toString("hex")}`;
    const id = `key_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
    const keyHash = this.hashToken(rawKey);
    const createdAt = new Date().toISOString();
    const expiresAt =
      typeof input.expiresInDays === "number" && input.expiresInDays > 0
        ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
        : undefined;
    const rec: ApiKeyRecord = {
      id,
      name: input.name.trim().slice(0, 80) || "MCP Key",
      prefix: rawKey.slice(0, keyPrefixTag.length + 6),
      keyHash,
      brandId: (input.brandId || "*").trim() || "*",
      scopes: input.scopes?.length ? input.scopes : ["mcp", "read"],
      tokenType,
      ...(input.clientName ? { clientName: input.clientName.slice(0, 80) } : {}),
      verifiedPhoneMasked: input.verifiedPhoneMasked,
      createdAt,
      ...(expiresAt ? { expiresAt } : {}),
      revokedAt: null,
      lastUsedAt: null,
    };
    this.keysById.set(rec.id, rec);
    this.keysByHash.set(rec.keyHash, rec);
    await this.writeJsonDoc("auth_api_keys", rec.id, rec);
    return { rawKey, record: this.toPublicKey(rec) };
  }

  async verifyBearerToken(rawToken: string): Promise<ApiKeyRecord | null> {
    const token = rawToken.trim();
    if (!token) return null;
    await this.hydrateKeys();
    const hash = this.hashToken(token);
    let rec = this.keysByHash.get(hash);
    if (!rec && this.projectId) {
      this.hydratedKeys = false;
      await this.hydrateKeys();
      rec = this.keysByHash.get(hash);
    }
    if (!rec) return null;
    if (rec.revokedAt) return null;
    if (rec.expiresAt && Date.parse(rec.expiresAt) <= Date.now()) return null;

    const nowIso = new Date().toISOString();
    const shouldPersistUsage =
      !rec.lastUsedAt || Date.now() - Date.parse(rec.lastUsedAt) > 5 * 60 * 1000;
    rec.lastUsedAt = nowIso;
    if (shouldPersistUsage) {
      void this.writeJsonDoc("auth_api_keys", rec.id, rec);
    }
    return rec;
  }

  async listKeys(): Promise<PublicApiKeyRecord[]> {
    await this.hydrateKeys();
    return [...this.keysById.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((rec) => this.toPublicKey(rec));
  }

  async revokeKey(keyId: string): Promise<PublicApiKeyRecord | null> {
    await this.hydrateKeys();
    const rec = this.keysById.get(keyId);
    if (!rec) return null;
    rec.revokedAt = new Date().toISOString();
    this.keysById.set(rec.id, rec);
    this.keysByHash.set(rec.keyHash, rec);
    await this.writeJsonDoc("auth_api_keys", rec.id, rec);
    return this.toPublicKey(rec);
  }

  async registerOAuthClient(input: {
    clientName?: string;
    redirectUris: string[];
  }): Promise<OAuthClientRecord> {
    const clientId = `qtx_cli_${randomBytes(12).toString("hex")}`;
    const record: OAuthClientRecord = {
      clientId,
      clientName: (input.clientName || "MCP Client").trim().slice(0, 80),
      redirectUris: input.redirectUris,
      createdAt: new Date().toISOString(),
    };
    this.oauthClients.set(clientId, record);
    await this.writeJsonDoc("auth_oauth_clients", clientId, record);
    return record;
  }

  async getOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
    await this.hydrateOAuthClients();
    let client = this.oauthClients.get(clientId);
    if (!client && this.projectId) {
      this.hydratedClients = false;
      await this.hydrateOAuthClients();
      client = this.oauthClients.get(clientId);
    }
    return client ?? null;
  }

  createOAuthCode(input: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    brandId: string;
    scopes: AuthScope[];
    verifiedPhoneMasked: string;
  }): string {
    const now = Date.now();
    for (const [k, v] of this.oauthCodes) {
      if (v.expiresAt <= now) this.oauthCodes.delete(k);
    }
    const rawCode = `qtx_code_${randomBytes(24).toString("hex")}`;
    const codeHash = this.hashToken(rawCode);
    this.oauthCodes.set(codeHash, {
      codeHash,
      clientId: input.clientId,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      codeChallengeMethod: "S256",
      brandId: input.brandId,
      scopes: input.scopes,
      verifiedPhoneMasked: input.verifiedPhoneMasked,
      expiresAt: now + OAUTH_CODE_TTL_MS,
    });
    return rawCode;
  }

  consumeOAuthCode(rawCode: string, clientId: string, redirectUri: string, codeVerifier: string): OAuthAuthCodeRecord | null {
    const codeHash = this.hashToken(rawCode.trim());
    const entry = this.oauthCodes.get(codeHash);
    if (!entry) return null;
    this.oauthCodes.delete(codeHash);
    if (entry.expiresAt <= Date.now()) return null;
    if (entry.clientId !== clientId || entry.redirectUri !== redirectUri) return null;
    const computedChallenge = b64urlEncode(createHash("sha256").update(codeVerifier).digest());
    if (!safeEqualString(computedChallenge, entry.codeChallenge)) return null;
    return entry;
  }
}

let singleton: AuthStore | null = null;

export function getAuthStore(): AuthStore {
  if (!singleton) singleton = new AuthStore();
  return singleton;
}
