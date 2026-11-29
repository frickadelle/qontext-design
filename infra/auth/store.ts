/**
 * Persistent Auth & Team Directory store for Qontext Design (Firestore REST v1 + memory fallback):
 * - auth_users: team members (displayName, phoneHash, phoneMasked, AES-256-GCM encrypted personal MCP token)
 * - auth_api_keys: SHA-256 hashed Bearer tokens (personal MCP tokens, custom keys, OAuth 2.1 tokens)
 * - auth_oauth_clients + short-lived PKCE S256 auth codes
 * - 30-day HMAC-SHA256 HttpOnly session cookies + HMAC signed read-only media URLs
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { maskPhone, type AllowedPhoneEntry } from "./vonage";

const METADATA_TOKEN_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

export type AuthScope = "mcp" | "read" | "write" | "admin";

export interface AuthUserRecord {
  id: string;
  phoneHash: string;
  phoneMasked: string;
  displayName: string;
  role: "admin" | "member";
  disabled?: boolean;
  personalKeyId?: string;
  encryptedPersonalToken?: string;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface PublicUserView {
  id: string;
  displayName: string;
  initials: string;
  phoneMasked: string;
  role: "admin" | "member";
  disabled: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  brandId: string;
  scopes: AuthScope[];
  tokenType: "personal" | "api_key" | "oauth_access";
  ownerUserId?: string;
  ownerName: string;
  clientName?: string;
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
  tokenType: "personal" | "api_key" | "oauth_access";
  ownerName: string;
  clientName?: string;
  status: "Active" | "Revoked" | "Expired";
  createdAt: string;
  expiresAt?: string;
  revokedAt?: string | null;
  lastUsedAt?: string | null;
}

export interface SessionPayload {
  sub: string;
  userId: string;
  displayName: string;
  phoneMasked: string;
  iat: number;
  exp: number;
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
  userId: string;
  ownerName: string;
  expiresAt: number;
}

export interface AuthStoreOptions {
  projectId?: string;
  accessToken?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
}

const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days — sign in once per month
const OAUTH_CODE_TTL_MS = 5 * 60 * 1000;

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

export function computeInitials(name: string): string {
  const words = String(name || "")
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w));
  if (words.length === 0) return "QD";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export class AuthStore {
  readonly projectId: string;
  private readonly staticToken: string;
  private readonly secret: string;
  private readonly encKey: Buffer;
  private readonly fetchImpl: typeof fetch;
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private readonly usersById = new Map<string, AuthUserRecord>();
  private readonly usersByPhoneHash = new Map<string, AuthUserRecord>();
  private readonly keysById = new Map<string, ApiKeyRecord>();
  private readonly keysByHash = new Map<string, ApiKeyRecord>();
  private readonly oauthClients = new Map<string, OAuthClientRecord>();
  private readonly oauthCodes = new Map<string, OAuthAuthCodeRecord>();
  private mode: "firestore" | "memory" = "memory";
  private hydratedUsers = false;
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
    this.encKey = createHash("sha256").update(`enc:${this.secret}`).digest();
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getStatus(): { mode: "firestore" | "memory"; userCount: number; keyCount: number } {
    return { mode: this.mode, userCount: this.usersById.size, keyCount: this.keysById.size };
  }

  private hashToken(raw: string): string {
    return createHmac("sha256", this.secret).update(raw).digest("hex");
  }

  hashPhone(normalizedE164: string): string {
    return createHmac("sha256", this.secret).update(`phone:${normalizedE164}`).digest("hex").slice(0, 32);
  }

  private encryptSecret(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.encKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${b64urlEncode(iv)}.${b64urlEncode(tag)}.${b64urlEncode(encrypted)}`;
  }

  private decryptSecret(encoded: string | undefined): string | null {
    if (!encoded) return null;
    const parts = encoded.split(".");
    if (parts.length !== 3) return null;
    try {
      const iv = Buffer.from(parts[0], "base64url");
      const tag = Buffer.from(parts[1], "base64url");
      const data = Buffer.from(parts[2], "base64url");
      const decipher = createDecipheriv("aes-256-gcm", this.encKey, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }

  // --- Sessions & Signed Media URLs ---

  createSessionToken(user: AuthUserRecord, nowMs = Date.now()): string {
    const iat = Math.floor(nowMs / 1000);
    const payload: SessionPayload = {
      sub: user.phoneHash,
      userId: user.id,
      displayName: user.displayName,
      phoneMasked: user.phoneMasked,
      iat,
      exp: iat + SESSION_TTL_SEC,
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
    const expected = b64urlEncode(createHmac("sha256", this.secret).update(encoded).digest());
    if (!safeEqualString(sig, expected)) return null;
    try {
      const payload = JSON.parse(b64urlDecode(encoded)) as SessionPayload;
      if (!payload || typeof payload.exp !== "number" || payload.exp <= Math.floor(nowMs / 1000)) {
        return null;
      }
      return payload;
    } catch {
      return null;
    }
  }

  signAssetToken(brandId: string): string {
    return createHmac("sha256", this.secret).update(`asset:${brandId.toLowerCase()}`).digest("hex").slice(0, 24);
  }

  verifyAssetToken(brandId: string, sig: string | null | undefined): boolean {
    if (!sig) return false;
    return safeEqualString(sig.trim(), this.signAssetToken(brandId));
  }

  // --- Firestore REST v1 helpers ---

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

  private async writeJsonDoc(collection: string, docId: string, payload: unknown): Promise<void> {
    const token = await this.resolveAccessToken();
    if (!token || !this.projectId) {
      this.mode = "memory";
      return;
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
    } catch {
      this.mode = "memory";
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

  async hydrate(seedEntries: AllowedPhoneEntry[] = []): Promise<void> {
    await Promise.all([this.hydrateUsers(seedEntries), this.hydrateKeys(), this.hydrateOAuthClients()]);
  }

  async hydrateUsers(seedEntries: AllowedPhoneEntry[] = []): Promise<void> {
    if (!this.hydratedUsers) {
      this.hydratedUsers = true;
      const remote = await this.listJsonDocs<AuthUserRecord>("auth_users", 200);
      for (const u of remote ?? []) {
        if (u?.id && u.phoneHash) {
          this.usersById.set(u.id, u);
          this.usersByPhoneHash.set(u.phoneHash, u);
        }
      }
    }
    for (const entry of seedEntries) {
      const phoneHash = this.hashPhone(entry.phone);
      const existing = this.usersByPhoneHash.get(phoneHash);
      if (!existing) {
        const id = `usr_${phoneHash.slice(0, 12)}`;
        const user: AuthUserRecord = {
          id,
          phoneHash,
          phoneMasked: maskPhone(entry.phone),
          displayName: entry.displayName || maskPhone(entry.phone),
          role: "admin",
          disabled: false,
          createdAt: new Date().toISOString(),
          lastLoginAt: null,
        };
        this.usersById.set(user.id, user);
        this.usersByPhoneHash.set(phoneHash, user);
      } else if (entry.displayName && existing.displayName === existing.phoneMasked) {
        existing.displayName = entry.displayName;
      }
    }
  }

  async hydrateKeys(): Promise<void> {
    if (this.hydratedKeys) return;
    this.hydratedKeys = true;
    const remote = await this.listJsonDocs<ApiKeyRecord>("auth_api_keys", 250);
    for (const rec of remote ?? []) {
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
    for (const c of remote ?? []) {
      if (c?.clientId && Array.isArray(c.redirectUris)) this.oauthClients.set(c.clientId, c);
    }
  }

  // --- Team Directory & Personal MCP Tokens ---

  toPublicUser(u: AuthUserRecord): PublicUserView {
    return {
      id: u.id,
      displayName: u.displayName,
      initials: computeInitials(u.displayName),
      phoneMasked: u.phoneMasked,
      role: u.role,
      disabled: Boolean(u.disabled),
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt ?? null,
    };
  }

  async isPhoneAllowed(
    normalizedE164: string,
    seedEntries: AllowedPhoneEntry[] = []
  ): Promise<{ allowed: boolean; displayName?: string }> {
    await this.hydrateUsers(seedEntries);
    const activeUsers = [...this.usersById.values()].filter((u) => !u.disabled);
    if (activeUsers.length === 0) return { allowed: true };
    const hit = this.usersByPhoneHash.get(this.hashPhone(normalizedE164));
    if (!hit || hit.disabled) return { allowed: false };
    return {
      allowed: true,
      displayName: hit.displayName !== hit.phoneMasked ? hit.displayName : undefined,
    };
  }

  async upsertUserOnLogin(input: {
    phoneNormalized: string;
    phoneMasked: string;
    displayName?: string;
  }): Promise<{ user: AuthUserRecord; personalMcpToken: string }> {
    await this.hydrateUsers();
    const phoneHash = this.hashPhone(input.phoneNormalized);
    let user = this.usersByPhoneHash.get(phoneHash);
    const cleanName = input.displayName?.trim().slice(0, 80);
    if (!user) {
      user = {
        id: `usr_${phoneHash.slice(0, 12)}`,
        phoneHash,
        phoneMasked: input.phoneMasked,
        displayName: cleanName || input.phoneMasked,
        role: "admin",
        disabled: false,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
    } else {
      user.phoneMasked = input.phoneMasked;
      if (cleanName) user.displayName = cleanName;
      user.lastLoginAt = new Date().toISOString();
    }
    this.usersById.set(user.id, user);
    this.usersByPhoneHash.set(phoneHash, user);
    const personalMcpToken = await this.ensurePersonalMcpToken(user);
    await this.writeJsonDoc("auth_users", user.id, user);
    return { user, personalMcpToken };
  }

  async addTeamMember(input: {
    phoneNormalized: string;
    displayName: string;
    role?: "admin" | "member";
  }): Promise<PublicUserView> {
    await this.hydrateUsers();
    const phoneHash = this.hashPhone(input.phoneNormalized);
    const phoneMasked = maskPhone(input.phoneNormalized);
    const existing = this.usersByPhoneHash.get(phoneHash);
    const user: AuthUserRecord = existing
      ? {
          ...existing,
          displayName: input.displayName.trim().slice(0, 80) || existing.displayName,
          role: input.role ?? existing.role,
          disabled: false,
        }
      : {
          id: `usr_${phoneHash.slice(0, 12)}`,
          phoneHash,
          phoneMasked,
          displayName: input.displayName.trim().slice(0, 80) || phoneMasked,
          role: input.role ?? "member",
          disabled: false,
          createdAt: new Date().toISOString(),
          lastLoginAt: null,
        };
    this.usersById.set(user.id, user);
    this.usersByPhoneHash.set(phoneHash, user);
    await this.writeJsonDoc("auth_users", user.id, user);
    return this.toPublicUser(user);
  }

  async updateUserDisplayName(userId: string, displayName: string): Promise<AuthUserRecord | null> {
    await this.hydrateUsers();
    const user = this.usersById.get(userId);
    if (!user) return null;
    const clean = displayName.trim().slice(0, 80);
    if (!clean) return user;
    user.displayName = clean;
    await this.writeJsonDoc("auth_users", user.id, user);
    return user;
  }

  async disableTeamMember(userId: string): Promise<PublicUserView | null> {
    await this.hydrateUsers();
    const user = this.usersById.get(userId);
    if (!user) return null;
    user.disabled = true;
    if (user.personalKeyId) await this.revokeKey(user.personalKeyId);
    await this.writeJsonDoc("auth_users", user.id, user);
    return this.toPublicUser(user);
  }

  async getUserById(userId: string, seedEntries: AllowedPhoneEntry[] = []): Promise<AuthUserRecord | null> {
    await this.hydrateUsers(seedEntries);
    return this.usersById.get(userId) ?? null;
  }

  async listTeamMembers(seedEntries: AllowedPhoneEntry[] = []): Promise<PublicUserView[]> {
    await this.hydrateUsers(seedEntries);
    return [...this.usersById.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((u) => this.toPublicUser(u));
  }

  async ensurePersonalMcpToken(user: AuthUserRecord): Promise<string> {
    await this.hydrateKeys();
    const existingRaw = this.decryptSecret(user.encryptedPersonalToken);
    if (existingRaw && user.personalKeyId) {
      const rec = this.keysById.get(user.personalKeyId);
      if (rec && !rec.revokedAt) return existingRaw;
    }
    const created = await this.createApiKey({
      name: `${user.displayName} (Personal MCP)`,
      brandId: "*",
      scopes: ["mcp", "read", "write"],
      ownerUserId: user.id,
      ownerName: user.displayName,
      tokenType: "personal",
    });
    user.personalKeyId = created.record.id;
    user.encryptedPersonalToken = this.encryptSecret(created.rawKey);
    this.usersById.set(user.id, user);
    this.usersByPhoneHash.set(user.phoneHash, user);
    await this.writeJsonDoc("auth_users", user.id, user);
    return created.rawKey;
  }

  async rotatePersonalMcpToken(userId: string): Promise<{ personalMcpToken: string; record: PublicApiKeyRecord } | null> {
    await this.hydrateUsers();
    const user = this.usersById.get(userId);
    if (!user) return null;
    if (user.personalKeyId) await this.revokeKey(user.personalKeyId);
    const created = await this.createApiKey({
      name: `${user.displayName} (Personal MCP)`,
      brandId: "*",
      scopes: ["mcp", "read", "write"],
      ownerUserId: user.id,
      ownerName: user.displayName,
      tokenType: "personal",
    });
    user.personalKeyId = created.record.id;
    user.encryptedPersonalToken = this.encryptSecret(created.rawKey);
    await this.writeJsonDoc("auth_users", user.id, user);
    return { personalMcpToken: created.rawKey, record: created.record };
  }

  // --- API Keys & OAuth 2.1 ---

  toPublicKey(rec: ApiKeyRecord, nowMs = Date.now()): PublicApiKeyRecord {
    const expired = Boolean(rec.expiresAt && Date.parse(rec.expiresAt) <= nowMs);
    const status: PublicApiKeyRecord["status"] = rec.revokedAt ? "Revoked" : expired ? "Expired" : "Active";
    return {
      id: rec.id,
      name: rec.name,
      maskedKey: `${rec.prefix}••••••••`,
      brandId: rec.brandId,
      scopes: rec.scopes,
      tokenType: rec.tokenType,
      ownerName: rec.ownerName,
      ...(rec.clientName ? { clientName: rec.clientName } : {}),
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
    ownerUserId?: string;
    ownerName: string;
    expiresInDays?: number;
    tokenType?: "personal" | "api_key" | "oauth_access";
    clientName?: string;
  }): Promise<{ rawKey: string; record: PublicApiKeyRecord }> {
    const tokenType = input.tokenType ?? "api_key";
    const prefixTag = tokenType === "oauth_access" ? "qtx_oat_" : "qtx_live_";
    const rawKey = `${prefixTag}${randomBytes(24).toString("hex")}`;
    const rec: ApiKeyRecord = {
      id: `key_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`,
      name: input.name.trim().slice(0, 80) || "MCP Key",
      prefix: rawKey.slice(0, prefixTag.length + 6),
      keyHash: this.hashToken(rawKey),
      brandId: (input.brandId || "*").trim() || "*",
      scopes: input.scopes?.length ? input.scopes : ["mcp", "read"],
      tokenType,
      ...(input.ownerUserId ? { ownerUserId: input.ownerUserId } : {}),
      ownerName: input.ownerName,
      ...(input.clientName ? { clientName: input.clientName.slice(0, 80) } : {}),
      createdAt: new Date().toISOString(),
      ...(typeof input.expiresInDays === "number" && input.expiresInDays > 0
        ? { expiresAt: new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString() }
        : {}),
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
    if (!rec || rec.revokedAt) return null;
    if (rec.expiresAt && Date.parse(rec.expiresAt) <= Date.now()) return null;
    if (rec.ownerUserId) {
      const owner = await this.getUserById(rec.ownerUserId);
      if (owner?.disabled) return null;
    }
    const nowIso = new Date().toISOString();
    if (!rec.lastUsedAt || Date.now() - Date.parse(rec.lastUsedAt) > 5 * 60 * 1000) {
      rec.lastUsedAt = nowIso;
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
    await this.writeJsonDoc("auth_api_keys", rec.id, rec);
    return this.toPublicKey(rec);
  }

  async registerOAuthClient(input: { clientName?: string; redirectUris: string[] }): Promise<OAuthClientRecord> {
    const client: OAuthClientRecord = {
      clientId: `qtx_cli_${randomBytes(12).toString("hex")}`,
      clientName: (input.clientName || "MCP Client").trim().slice(0, 80),
      redirectUris: input.redirectUris,
      createdAt: new Date().toISOString(),
    };
    this.oauthClients.set(client.clientId, client);
    await this.writeJsonDoc("auth_oauth_clients", client.clientId, client);
    return client;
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

  createOAuthCode(input: Omit<OAuthAuthCodeRecord, "codeHash" | "codeChallengeMethod" | "expiresAt">): string {
    const now = Date.now();
    for (const [k, v] of this.oauthCodes) {
      if (v.expiresAt <= now) this.oauthCodes.delete(k);
    }
    const rawCode = `qtx_code_${randomBytes(24).toString("hex")}`;
    this.oauthCodes.set(this.hashToken(rawCode), {
      ...input,
      codeHash: this.hashToken(rawCode),
      codeChallengeMethod: "S256",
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
    const computed = b64urlEncode(createHash("sha256").update(codeVerifier).digest());
    if (!safeEqualString(computed, entry.codeChallenge)) return null;
    return entry;
  }
}

let singleton: AuthStore | null = null;

export function getAuthStore(): AuthStore {
  if (!singleton) singleton = new AuthStore();
  return singleton;
}
