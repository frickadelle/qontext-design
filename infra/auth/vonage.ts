/**
 * Zero-dependency Vonage Verify v2 REST client for Qontext Design.
 * Supports Basic Auth (VONAGE_API_KEY + VONAGE_API_SECRET) for SMS/WhatsApp/Email OTP
 * and RS256 JWT Auth (VONAGE_APPLICATION_ID + VONAGE_PRIVATE_KEY) for Silent Auth + multi-channel.
 * Includes E.164 normalization, phone allowlisting, anti-SMS-pumping rate limits, and offline test mocks.
 */
import { createPrivateKey, createSign, randomUUID } from "node:crypto";

export type VonageChannel = "sms" | "whatsapp" | "silent_auth";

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
  mode: "vonage-basic" | "vonage-jwt" | "dev-mock";
  checkUrl?: string;
  devCodeHint?: string;
}

export interface VerifyCheckResult {
  ok: boolean;
  requestId: string;
  phoneNormalized: string;
  phoneMasked: string;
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
  channel: VonageChannel;
  mode: "vonage-basic" | "vonage-jwt" | "dev-mock";
  devCode?: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
}

const DEFAULT_BASE_URL = "https://api.nexmo.com/v2/verify";
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_STARTS_PER_IP = 8;
const MAX_STARTS_PER_PHONE = 4;
const MAX_CHECKS_PER_REQUEST = 6;

export function normalizeE164(raw: string): string {
  const trimmed = String(raw || "").trim();
  const stripped = trimmed.replace(/^00/, "").replace(/[^\d]/g, "");
  if (stripped.length < 7 || stripped.length > 15) {
    throw new VonageAuthError(
      "invalid_phone",
      "Enter a valid international phone number (e.g. +491701234567).",
      400
    );
  }
  return stripped;
}

export function maskPhone(normalizedE164: string): string {
  const digits = normalizedE164.replace(/[^\d]/g, "");
  if (digits.length <= 4) return `+${digits}`;
  const prefix = digits.slice(0, 2);
  const suffix = digits.slice(-4);
  return `+${prefix} ••• ••• ${suffix}`;
}

export function parseAllowedPhones(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const clean = part.trim().replace(/^00/, "").replace(/[^\d]/g, "");
    if (clean.length >= 7 && clean.length <= 15) out.push(clean);
  }
  return [...new Set(out)];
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
    JSON.stringify({
      application_id: applicationId,
      iat: now,
      exp: now + 300,
      jti: randomUUID(),
    })
  );
  const signingInput = `${header}.${payload}`;
  const normalizedPem = privateKeyPem.includes("\\n")
    ? privateKeyPem.replace(/\\n/g, "\n")
    : privateKeyPem;
  const key = createPrivateKey(normalizedPem);
  const signature = createSign("RSA-SHA256").update(signingInput).sign(key);
  return `${signingInput}.${base64Url(signature)}`;
}

export class VonageVerifyClient {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly applicationId: string;
  private readonly privateKey: string;
  private readonly brand: string;
  private readonly allowedPhones: Set<string>;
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
    const envPhones = parseAllowedPhones(
      process.env.QONTEXT_ALLOWED_PHONES ?? process.env.ALLOWED_PHONES
    );
    this.allowedPhones = new Set(config.allowedPhones ?? envPhones);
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

  isAllowlistEnabled(): boolean {
    return this.allowedPhones.size > 0;
  }

  getSupportedChannels(): VonageChannel[] {
    if (this.hasJwtAuth()) return ["sms", "whatsapp", "silent_auth"];
    return ["sms", "whatsapp"];
  }

  getAuthHeader(): { header: string; mode: "vonage-jwt" | "vonage-basic" } {
    if (this.hasJwtAuth()) {
      return {
        header: `Bearer ${createVonageJwt(this.applicationId, this.privateKey)}`,
        mode: "vonage-jwt",
      };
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
  }): Promise<VerifyStartResult> {
    this.pruneExpired();
    const phoneNormalized = normalizeE164(input.phone);
    const phoneMasked = maskPhone(phoneNormalized);

    if (this.allowedPhones.size > 0 && !this.allowedPhones.has(phoneNormalized)) {
      throw new VonageAuthError(
        "phone_not_allowed",
        "This phone number is not authorized for this Qontext workspace.",
        403
      );
    }

    const ipKey = (input.clientIp || "unknown").trim();
    this.checkRateLimit(this.ipHits, ipKey, MAX_STARTS_PER_IP, "IP limit");
    this.checkRateLimit(this.phoneHits, phoneNormalized, MAX_STARTS_PER_PHONE, "phone limit");

    const requestedChannel: VonageChannel =
      input.channel === "whatsapp" || input.channel === "silent_auth" ? input.channel : "sms";

    if (!this.isConfigured()) {
      if (!this.allowDevMock) {
        throw new VonageAuthError(
          "vonage_unconfigured",
          "Vonage Verify v2 is not configured yet. Add VONAGE_API_KEY and VONAGE_API_SECRET.",
          503
        );
      }
      const requestId = `dev-${randomUUID()}`;
      const devCode = "000000";
      this.pending.set(requestId, {
        requestId,
        phoneNormalized,
        phoneMasked,
        channel: requestedChannel,
        mode: "dev-mock",
        devCode,
        attempts: 0,
        createdAt: Date.now(),
        expiresAt: Date.now() + CHALLENGE_TTL_MS,
      });
      return {
        requestId,
        channel: requestedChannel,
        phoneMasked,
        phoneNormalized,
        mode: "dev-mock",
        devCodeHint: devCode,
      };
    }

    const { header, mode } = this.getAuthHeader();
    const effectiveChannel: VonageChannel =
      requestedChannel === "silent_auth" && mode !== "vonage-jwt" ? "sms" : requestedChannel;

    const workflow: { channel: string; to: string }[] =
      effectiveChannel === "silent_auth"
        ? [
            { channel: "silent_auth", to: phoneNormalized },
            { channel: "sms", to: phoneNormalized },
          ]
        : effectiveChannel === "whatsapp"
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
      body: JSON.stringify({
        brand: this.brand,
        code_length: 6,
        workflow,
      }),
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
      channel: effectiveChannel,
      mode,
      attempts: 0,
      createdAt: Date.now(),
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    return {
      requestId: data.request_id,
      channel: effectiveChannel,
      phoneMasked,
      phoneNormalized,
      mode,
      ...(data.check_url ? { checkUrl: data.check_url } : {}),
    };
  }

  async checkVerification(requestId: string, rawCode: string): Promise<VerifyCheckResult> {
    this.pruneExpired();
    const id = String(requestId || "").trim();
    const code = String(rawCode || "").trim().replace(/\s+/g, "");
    if (!id) {
      throw new VonageAuthError("invalid_request", "Verification requestId is required.", 400);
    }
    if (!/^\d{4,10}$/.test(code)) {
      throw new VonageAuthError("invalid_code", "Enter the numeric verification code.", 400);
    }

    const challenge = this.pending.get(id);
    if (!challenge || challenge.expiresAt <= Date.now()) {
      this.pending.delete(id);
      throw new VonageAuthError(
        "verification_expired",
        "Verification request expired or not found. Request a new code.",
        404
      );
    }

    challenge.attempts += 1;
    if (challenge.attempts > MAX_CHECKS_PER_REQUEST) {
      this.pending.delete(id);
      throw new VonageAuthError(
        "too_many_attempts",
        "Too many failed code attempts. Request a new verification code.",
        429
      );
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

    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      title?: string;
      detail?: string;
    };

    if (!res.ok) {
      const msg = data.detail || data.title || "Invalid or expired verification code.";
      const status = res.status === 404 || res.status === 410 ? 404 : res.status === 429 ? 429 : 400;
      if (status === 404) this.pending.delete(id);
      throw new VonageAuthError("verification_failed", msg, status);
    }

    this.pending.delete(id);
    return {
      ok: true,
      requestId: id,
      phoneNormalized: challenge.phoneNormalized,
      phoneMasked: challenge.phoneMasked,
      status: data.status || "completed",
    };
  }
}

let singleton: VonageVerifyClient | null = null;

export function getVonageVerifyClient(): VonageVerifyClient {
  if (!singleton) singleton = new VonageVerifyClient();
  return singleton;
}
