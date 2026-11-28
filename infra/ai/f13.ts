/**
 * Server-side client for the F13 Espresso SVG vector generation API.
 *
 * F13 Espresso speaks OpenAI's Chat Completions format and returns one complete
 * SVG document per request (no streaming, no browser CORS — must be called from
 * the backend so ESPRESSO_API_KEY stays off the client).
 */

export const ESPRESSO_DEFAULT_BASE_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1";
export const ESPRESSO_MODEL = "espresso";
export const ESPRESSO_MAX_PROMPT_CHARS = 8_000;
export const ESPRESSO_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ESPRESSO_MAX_BODY_BYTES = 8 * 1024 * 1024;
export const ESPRESSO_DEFAULT_TIMEOUT_MS = 300_000;

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\r\n]+)$/i;

export const ESPRESSO_SUPPORTED_LANGUAGES = new Set([
  "en", "fr", "de", "es", "it", "pt-PT", "pt-BR", "nl", "ca", "eu", "gl", "cy",
  "ga", "mt", "sv", "da", "nb", "fi", "is", "pl", "cs", "sk", "hu", "sl", "hr",
  "ro", "et", "lv", "lt", "bg", "sr", "sr-Latn", "bs", "mk", "sq", "el", "tr",
  "uk", "ru", "be", "zh-Hans", "zh-Hant", "ja", "ko", "id", "ms", "fil", "vi",
  "th", "hi", "bn", "ar", "fa", "ur", "he",
]);

export interface F13DrawRequest {
  prompt?: string;
  referenceImage?: string;
  labels?: boolean;
  language?: string;
  photo?: boolean;
}

export interface F13DrawResult {
  model: string;
  prompt: string;
  svg: string;
  photoDataUrl?: string;
  durationMs: number;
  bytes: number;
}

export interface F13VerifyResult {
  ok: boolean;
  status: number;
  models: string[];
  error?: string;
}

export class F13ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;

  constructor(message: string, status: number, code: string, retryAfter?: number) {
    super(message);
    this.name = "F13ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface F13ClientOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface EspressoCompletionResponse {
  choices?: {
    message?: {
      content?: string | null;
    };
  }[];
  generated_image?: {
    svg?: string;
    image?: {
      format?: string;
      width?: number;
      height?: number;
      b64_json?: string;
    };
  };
  error?: {
    message?: string;
    code?: string;
    type?: string;
    param?: string;
  };
}

/**
 * Defensively strip any <script> tags or inline event handlers from returned SVG
 * before passing it to clients (F13 guarantees script-free SVG; belt-and-suspenders).
 */
export function sanitizeSvgDocument(raw: string): string {
  const trimmed = raw.trim();
  const svgStart = trimmed.indexOf("<svg");
  const svgEnd = trimmed.lastIndexOf("</svg>");
  if (svgStart === -1 || svgEnd === -1) {
    throw new F13ApiError(
      "Espresso response did not contain a valid <svg> document.",
      502,
      "invalid_svg_response"
    );
  }
  const slice = trimmed.slice(svgStart, svgEnd + "</svg>".length);
  return slice.replace(/<script\b[\s\S]*?<\/script>/gi, "");
}

function normalizeBaseUrl(raw?: string): string {
  return (raw?.trim() || ESPRESSO_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function validateReferenceImage(raw?: string): string | undefined {
  if (raw === undefined || raw === "") return undefined;
  const trimmed = raw.trim();
  const match = DATA_IMAGE_RE.exec(trimmed);
  if (!match) {
    throw new F13ApiError(
      "Reference image must be a base64 data URL (PNG, JPEG, or WebP). Remote links are not supported.",
      400,
      "invalid_request"
    );
  }
  const mimeSubtype = match[1].toLowerCase() === "jpg" ? "jpeg" : match[1].toLowerCase();
  const cleanB64 = match[2].replace(/\s+/g, "");
  const padding = cleanB64.endsWith("==") ? 2 : cleanB64.endsWith("=") ? 1 : 0;
  const estimatedBytes = Math.floor((cleanB64.length * 3) / 4) - padding;
  if (estimatedBytes <= 0 || estimatedBytes > ESPRESSO_MAX_IMAGE_BYTES) {
    throw new F13ApiError(
      "Reference image exceeds the 5 MB F13 Espresso limit.",
      413,
      "request_too_large"
    );
  }
  return `data:image/${mimeSubtype};base64,${cleanB64}`;
}

export class F13EspressoClient {
  private readonly apiKey: string;
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: F13ClientOptions = {}) {
    this.apiKey = (options.apiKey ?? process.env.ESPRESSO_API_KEY ?? "").trim();
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? process.env.ESPRESSO_BASE_URL);
    this.timeoutMs = options.timeoutMs ?? ESPRESSO_DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private resolveKey(overrideKey?: string): string {
    const key = (overrideKey?.trim() || this.apiKey).trim();
    if (!key) {
      throw new F13ApiError(
        "ESPRESSO_API_KEY is not configured on the server. Add it to Secret Manager or paste a 48h F13 key in the chat key drawer.",
        401,
        "missing_api_key"
      );
    }
    return key;
  }

  async verifyKey(overrideKey?: string): Promise<F13VerifyResult> {
    let key: string;
    try {
      key = this.resolveKey(overrideKey);
    } catch (err) {
      return {
        ok: false,
        status: 401,
        models: [],
        error: err instanceof Error ? err.message : "Missing API key",
      };
    }

    try {
      const res = await this.fetchImpl(`${this.baseUrl}/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15_000),
      });

      const body = (await res.json().catch(() => null)) as
        | { data?: { id?: string }[]; error?: { message?: string } }
        | null;

      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          models: [],
          error: body?.error?.message || `F13 /models returned HTTP ${res.status}`,
        };
      }

      const models = (body?.data ?? [])
        .map((m) => m.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);

      return { ok: true, status: res.status, models };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        models: [],
        error: err instanceof Error ? err.message : "Failed to reach F13 Espresso API",
      };
    }
  }

  async draw(request: F13DrawRequest, overrideKey?: string): Promise<F13DrawResult> {
    const prompt = (request.prompt ?? "").trim();
    const referenceImage = validateReferenceImage(request.referenceImage);
    if (!prompt && !referenceImage) {
      throw new F13ApiError(
        "Provide a text prompt or a reference image (PNG, JPEG, or WebP).",
        400,
        "invalid_request"
      );
    }
    if (prompt.length > ESPRESSO_MAX_PROMPT_CHARS) {
      throw new F13ApiError(
        `Prompt exceeds ${ESPRESSO_MAX_PROMPT_CHARS} characters.`,
        413,
        "request_too_large"
      );
    }
    if (request.language !== undefined && !ESPRESSO_SUPPORTED_LANGUAGES.has(request.language)) {
      throw new F13ApiError(
        `Unsupported language code "${request.language}".`,
        400,
        "invalid_request"
      );
    }

    const key = this.resolveKey(overrideKey);
    const userContent: unknown = referenceImage
      ? [
          ...(prompt ? [{ type: "text", text: prompt }] : []),
          { type: "image_url", image_url: { url: referenceImage } },
        ]
      : prompt;

    const payload: Record<string, unknown> = {
      model: ESPRESSO_MODEL,
      messages: [{ role: "user", content: userContent }],
    };
    if (request.labels) {
      payload.labels = true;
    }
    if (request.language) {
      payload.language = request.language;
    }
    if (request.photo) {
      payload.photo = true;
    }

    const serializedBody = JSON.stringify(payload);
    if (Buffer.byteLength(serializedBody, "utf8") > ESPRESSO_MAX_BODY_BYTES) {
      throw new F13ApiError(
        "Request body exceeds the 8 MB F13 Espresso limit. Use a smaller image.",
        413,
        "request_too_large"
      );
    }

    const startedAt = Date.now();
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: serializedBody,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      throw new F13ApiError(
        isTimeout
          ? "F13 Espresso request timed out after waiting for vector generation."
          : err instanceof Error
            ? `Failed to reach F13 Espresso API: ${err.message}`
            : "Failed to reach F13 Espresso API.",
        isTimeout ? 504 : 502,
        isTimeout ? "timeout" : "upstream_network_error"
      );
    }

    const body = (await res.json().catch(() => null)) as EspressoCompletionResponse | null;
    if (!res.ok) {
      const retryAfterRaw = res.headers.get("retry-after");
      const retryAfter = retryAfterRaw ? Number(retryAfterRaw) : undefined;
      const code = body?.error?.code || `http_${res.status}`;
      const message =
        body?.error?.message ||
        (res.status === 401
          ? "F13 Espresso API key is invalid or expired (48h TTL)."
          : res.status === 422
            ? "This request cannot be drawn. Describe an object, diagram, chart with data, or map."
            : res.status === 429
              ? "F13 rate limit reached (max 2 requests/sec). Wait a second and retry."
              : `F13 Espresso API returned HTTP ${res.status}.`);
      throw new F13ApiError(
        message,
        res.status,
        code,
        Number.isFinite(retryAfter) ? retryAfter : undefined
      );
    }

    const rawContent = body?.choices?.[0]?.message?.content ?? body?.generated_image?.svg ?? "";
    const svg = sanitizeSvgDocument(rawContent);
    const b64Photo = body?.generated_image?.image?.b64_json;
    const photoDataUrl =
      typeof b64Photo === "string" && b64Photo.length > 0
        ? `data:image/${body?.generated_image?.image?.format || "png"};base64,${b64Photo}`
        : undefined;

    return {
      model: ESPRESSO_MODEL,
      prompt,
      svg,
      photoDataUrl,
      durationMs: Math.max(1, Date.now() - startedAt),
      bytes: new TextEncoder().encode(svg).byteLength,
    };
  }
}

let singleton: F13EspressoClient | null = null;

export function getF13Client(): F13EspressoClient {
  if (!singleton) {
    singleton = new F13EspressoClient();
  }
  return singleton;
}
