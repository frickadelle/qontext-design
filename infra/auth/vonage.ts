/**
 * Zero-dependency Vonage Verify v2 REST client for Qontext Design.
 * Supports Basic Auth (VONAGE_API_KEY + VONAGE_API_SECRET) for SMS/WhatsApp OTP
 * and RS256 JWT Auth (VONAGE_APPLICATION_ID + VONAGE_PRIVATE_KEY) for Silent Auth.
 * Supports named allowlists ("491602465291:Julius Frick"), dynamic Firestore allowlist checks,
 * anti-SMS-pumping rate limits, and offline mock mode for CI tests.
 */
import { createPrivateKey, createSign, randomUUID } from "node:crypto";

export type VonageChannel = "sms" | "whatsapp" | "silent_auth";

export interface AllowedPhoneEntry {
  phone: string;
  displayName?: string;
}

export interface VonageConfig {
  apiKey?: string;
  apiSecret?: string;
  applicationId?: string;
  privateKey?: string;
  brand?: string;
  allowedPhones?: string[];
  allowDevMock?: boolean;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
}

export interface VerifyStartResult {
  requestId: string;
  channel: VonageChannel;
  phoneMasked: string;
  phoneNormalized: string;
  displayName?: string;
  mode: "vonage-basic" | "vonage-jwt" | "dev-mock";
  checkUrl?: string;
  devCodeHint?: string;
}

export interface VerifyCheckResult {
  ok: boolean;
  requestId: string;
  phoneNormalized: string;
  phoneMasked: string;
  displayName?: string;
  status: string;
}

export class VonageAuthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface PendingChallenge {
  requestId: string;
  phoneNormalized: string;
  phoneMasked: string;
  displayName?: string;
  channel: VonageChannel;
  mode: "vonage-basic" | "vonage-jwt" | "dev-mock";
  devCode?: string;
  attempts: number;
  expiresAt: number;
}

const DEFAULT_BASE_URL = "https://api.nexmo.com/v2/verify";
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_STARTS_PER_IP = 8;
const MAX_STARTS_PER_PHONE = 4;
const MAX_CHECKS_PER_REQUEST = 6;

export function normalizeE164(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^00/, "")
    .replace(/[^\d]/g, "");
  if (cleaned.length < 7 || cleaned.length > 15) {
    throw new VonageAuthError(
      "invalid_phone",
      "Enter a valid international phone number (e.g. +49 160 2465291).",
      400
    );
  }
  return cleaned;
}

export function maskPhone(normalizedE164: string): string {
  const digits = normalizedE164.replace(/[^\d]/g, "");
  if (digits.length <= 4) return `+${digits}`;
  return `+${digits.slice(0, 2)} ••• ${digits.slice(-4)}`;
}

export function parseAllowedPhoneEntries(raw: string | undefined): AllowedPhoneEntry[] {
  if (!raw || !raw.trim()) return [];
  const byPhone = new Map<string, string | undefined>();
  for (const rawPart of raw.split(/[,;\n]+/)) {
    const part = rawPart.trim();
    if (!part) continue;
    const sepIdx = part.search(/[:=]/);
    const phonePart = sepIdx >= 0 ? part.slice(0, sepIdx) : part;
    const namePart = sepIdx >= 0 ? part.slice(sepIdx + 1).trim().slice(0, 80) : undefined;
    const clean = phonePart.trim().replace(/^00/, "").replace(/[^\d]/g, "");
    if (clean.length >= 7 && clean.length <= 15) {
      byPhone.set(clean, namePart || byPhone.get(clean));
    }
  }
  return [...byPhone.entries()].map(([phone, displayName]) => ({
    phone,
    ...(displayName ? { displayName } : {}),
  }));
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createVonageJwt(applicationId: string, privateKeyPem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({ application_id: applicationId, iat: now, exp: now + 300, jti: randomUUID() })
  );
  const signingInput = `${header}.${payload}`;
  const pem = privateKeyPem.includes("\\n") ? privateKeyPem.replace(/\\n/g, "\n") : privateKeyPem;
  const sig = createSign("RSA-SHA256").update(signingInput).sign(createPrivateKey(pem));
  return `${signingInput}.${base64Url(sig)}`;
}

export class VonageVerifyClient {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly applicationId: string;
  private readonly privateKey: string;
  private readonly brand: string;
  private readonly seedEntries: AllowedPhoneEntry[];
  private readonly allowDevMock: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  private readonly pending = new Map<string, PendingChallenge>();
  private readonly ipHits = new Map<string, number[]>();
  private readonly phoneHits = new Map<string, number[]>();

  constructor(config: VonageConfig = {}) {
    this.apiKey = (config.apiKey ?? process.env.VONAGE_API_KEY ?? "").trim();
    this.apiSecret = (config.apiSecret ?? process.env.VONAGE_API_SECRET ?? "").trim();
    this.applicationId = (config.applicationId ?? process.env.VONAGE_APPLICATION_ID ?? "").trim();
    this.privateKey = (config.privateKey ?? process.env.VONAGE_PRIVATE_KEY ?? "").trim();
    this.brand = (config.brand ?? process.env.VONAGE_VERIFY_BRAND ?? "Qontext Design").trim().slice(0, 18);
    this.seedEntries = config.allowedPhones
      ? parseAllowedPhoneEntries(config.allowedPhones.join(","))
      : parseAllowedPhoneEntries(process.env.QONTEXT_ALLOWED_PHONES ?? process.env.ALLOWED_PHONES);
    this.allowDevMock =
      config.allowDevMock ??
      (process.env.QONTEXT_AUTH_DEV_MOCK === "1" || process.env.NODE_ENV === "test");
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  }

  hasJwtAuth(): boolean {
    return Boolean(this.applicationId && this.privateKey);
  }

  hasBasicAuth(): boolean {
    return Boolean(this.apiKey && this.apiSecret);
  }

  isConfigured(): boolean {
    return this.hasJwtAuth() || this.hasBasicAuth();
  }

  getSeedAllowedEntries(): AllowedPhoneEntry[] {
    return this.seedEntries;
  }

  getSupportedChannels(): VonageChannel[] {
    return this.hasJwtAuth() ? ["sms", "whatsapp", "silent_auth"] : ["sms", "whatsapp"];
  }

  private getAuthHeader(): { header: string; mode: "vonage-jwt" | "vonage-basic" } {
    if (this.hasJwtAuth()) {
      return { header: `Bearer ${createVonageJwt(this.applicationId, this.privateKey)}`, mode: "vonage-jwt" };
    }
    if (this.hasBasicAuth()) {
      const encoded = Buffer.from(`${this.apiKey}:${this.apiSecret}`, "utf8").toString("base64");
      return { header: `Basic ${encoded}`, mode: "vonage-basic" };
    }
    throw new VonageAuthError(
      "vonage_unconfigured",
      "Vonage Verify v2 credentials are not configured on the server.",
      503
    );
  }

  private checkRateLimit(bucket: Map<string, number[]>, key: string, max: number, label: string): void {
    const now = Date.now();
    const recent = (bucket.get(key) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length >= max) {
      throw new VonageAuthError(
        "rate_limited",
        `Too many verification attempts (${label}). Please wait 15 minutes.`,
        429
      );
    }
    recent.push(now);
    bucket.set(key, recent);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, entry] of this.pending) {
      if (entry.expiresAt <= now) this.pending.delete(id);
    }
  }

  async startVerification(input: {
    phone: string;
    channel?: VonageChannel;
    clientIp?: string;
    displayName?: string;
    isAllowed?: (normalizedE164: string) => Promise<{ allowed: boolean; displayName?: string }>;
  }): Promise<VerifyStartResult> {
    this.pruneExpired();
    const phoneNormalized = normalizeE164(input.phone);
    const phoneMasked = maskPhone(phoneNormalized);

    let knownName = this.seedEntries.find((e) => e.phone === phoneNormalized)?.displayName;
    if (input.isAllowed) {
      const verdict = await input.isAllowed(phoneNormalized);
      if (!verdict.allowed) {
        throw new VonageAuthError(
          "phone_not_allowed",
          "This phone number is not on the Qontext workspace team list.",
          403
        );
      }
      if (verdict.displayName) knownName = verdict.displayName;
    } else if (this.seedEntries.length > 0 && !this.seedEntries.some((e) => e.phone === phoneNormalized)) {
      throw new VonageAuthError(
        "phone_not_allowed",
        "This phone number is not on the Qontext workspace team list.",
        403
      );
    }

    const displayName =
      (typeof input.displayName === "string" && input.displayName.trim()
        ? input.displayName.trim().slice(0, 80)
        : undefined) || knownName;

    this.checkRateLimit(this.ipHits, (input.clientIp || "unknown").trim(), MAX_STARTS_PER_IP, "IP limit");
    this.checkRateLimit(this.phoneHits, phoneNormalized, MAX_STARTS_PER_PHONE, "phone limit");

    const requested: VonageChannel =
      input.channel === "whatsapp" || input.channel === "silent_auth" ? input.channel : "sms";

    if (!this.isConfigured()) {
      if (!this.allowDevMock) {
        throw new VonageAuthError("vonage_unconfigured", "Vonage Verify v2 is not configured.", 503);
      }
      const requestId = `dev-${randomUUID()}`;
      const devCode = "000000";
      this.pending.set(requestId, {
        requestId,
        phoneNormalized,
        phoneMasked,
        ...(displayName ? { displayName } : {}),
        channel: requested,
        mode: "dev-mock",
        devCode,
        attempts: 0,
        expiresAt: Date.now() + CHALLENGE_TTL_MS,
      });
      return {
        requestId,
        channel: requested,
        phoneMasked,
        phoneNormalized,
        ...(displayName ? { displayName } : {}),
        mode: "dev-mock",
        devCodeHint: devCode,
      };
    }

    const { header, mode } = this.getAuthHeader();
    const channel: VonageChannel =
      requested === "silent_auth" && mode !== "vonage-jwt" ? "sms" : requested;
    const workflow =
      channel === "silent_auth"
        ? [
            { channel: "silent_auth", to: phoneNormalized },
            { channel: "sms", to: phoneNormalized },
          ]
        : channel === "whatsapp"
          ? [
              { channel: "whatsapp", to: phoneNormalized },
              { channel: "sms", to: phoneNormalized },
            ]
          : [{ channel: "sms", to: phoneNormalized }];

    const res = await this.fetchImpl(this.baseUrl, {
      method: "POST",
      headers: {
        Authorization: header,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ brand: this.brand, code_length: 6, workflow }),
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      request_id?: string;
      check_url?: string;
      title?: string;
      detail?: string;
    };

    if (!res.ok || !data.request_id) {
      const msg = data.detail || data.title || `Vonage Verify start failed (HTTP ${res.status}).`;
      const status = res.status === 429 ? 429 : res.status >= 400 && res.status < 500 ? 400 : 502;
      throw new VonageAuthError("vonage_start_failed", msg, status);
    }

    this.pending.set(data.request_id, {
      requestId: data.request_id,
      phoneNormalized,
      phoneMasked,
      ...(displayName ? { displayName } : {}),
      channel,
      mode,
      attempts: 0,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    return {
      requestId: data.request_id,
      channel,
      phoneMasked,
      phoneNormalized,
      ...(displayName ? { displayName } : {}),
      mode,
      ...(data.check_url ? { checkUrl: data.check_url } : {}),
    };
  }

  async checkVerification(requestId: string, rawCode: string): Promise<VerifyCheckResult> {
    this.pruneExpired();
    const id = String(requestId || "").trim();
    const code = String(rawCode || "").trim().replace(/\s+/g, "");
    if (!id || !/^\d{4,10}$/.test(code)) {
      throw new VonageAuthError("invalid_code", "Enter the 6-digit verification code.", 400);
    }

    const challenge = this.pending.get(id);
    if (!challenge || challenge.expiresAt <= Date.now()) {
      this.pending.delete(id);
      throw new VonageAuthError("verification_expired", "Code expired. Request a new code.", 404);
    }

    challenge.attempts += 1;
    if (challenge.attempts > MAX_CHECKS_PER_REQUEST) {
      this.pending.delete(id);
      throw new VonageAuthError("too_many_attempts", "Too many attempts. Request a new code.", 429);
    }

    if (challenge.mode === "dev-mock") {
      if (code !== challenge.devCode) {
        throw new VonageAuthError("invalid_code", "Invalid verification code.", 400);
      }
      this.pending.delete(id);
      return {
        ok: true,
        requestId: id,
        phoneNormalized: challenge.phoneNormalized,
        phoneMasked: challenge.phoneMasked,
        ...(challenge.displayName ? { displayName: challenge.displayName } : {}),
        status: "completed",
      };
    }

    const { header } = this.getAuthHeader();
    const res = await this.fetchImpl(`${this.baseUrl}/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: {
        Authorization: header,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json().catch(() => ({}))) as { status?: string; title?: string; detail?: string };
    if (!res.ok) {
      const status = res.status === 404 || res.status === 410 ? 404 : res.status === 429 ? 429 : 400;
      if (status === 404) this.pending.delete(id);
      throw new VonageAuthError(
        "verification_failed",
        data.detail || data.title || "Invalid or expired verification code.",
        status
      );
    }

    this.pending.delete(id);
    return {
      ok: true,
      requestId: id,
      phoneNormalized: challenge.phoneNormalized,
      phoneMasked: challenge.phoneMasked,
      ...(challenge.displayName ? { displayName: challenge.displayName } : {}),
      status: data.status || "completed",
    };
  }
}

let singleton: VonageVerifyClient | null = null;

export function getVonageVerifyClient(): VonageVerifyClient {
  if (!singleton) singleton = new VonageVerifyClient();
  return singleton;
}
