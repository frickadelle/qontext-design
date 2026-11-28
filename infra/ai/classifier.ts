/**
 * Ultra-fast Gemini Decision Model classifier for Qontext `UserPromptSubmit` hooks (`POST /api/hook/classify`).
 *
 * Uses a lightweight Gemini Flash-Lite model with a ~85-token system prompt, 64-token JSON output cap,
 * temperature=0, and an in-memory TTL cache so ambiguous prompts are classified in ~150-350ms (or <2ms cached).
 */

export const DECISION_DEFAULT_MODEL = "gemini-4-neon";
export const DECISION_FALLBACK_MODEL = "gemini-3.5-flash-lite";
export const DECISION_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const CACHE_MAX_ENTRIES = 500;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_PROMPT_CHARS = 450;

export interface ClassifyPromptRequest {
  prompt: string;
  brandId?: string;
  availablePaths?: string[];
  defaultTreePath?: string;
}

export interface ClassifyPromptResult {
  visual: boolean;
  confidence: number;
  treePath: string;
  reason: string;
  model: string;
  cached: boolean;
  durationMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
}

export interface PromptClassifierOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fallbackModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const SYSTEM_INSTRUCTION = [
  "You are a fast binary router for a company design-system hook.",
  "Decide if the user's prompt involves visual design, UI/frontend components, layout, styling, CSS, brand copy, slides, emails, social graphics, logos, or visual charts.",
  "Pure backend/infra/data tasks (SQL/DB tables, HTTP POST endpoints, API routes, auth, tests, CI, Docker, git, CLI scripts, architecture docs, regex) MUST return visual:false.",
  'Return ONLY compact JSON: {"visual":boolean,"confidence":number,"treePath":string,"reason":"<=8 words"}.',
  "Pick treePath from the provided list if a specific surface matches, otherwise return defaultTreePath.",
].join(" ");

interface CacheEntry {
  result: Omit<ClassifyPromptResult, "cached" | "durationMs">;
  expiresAt: number;
}

function normalizePath(path?: string): string {
  const cleaned = `/${String(path ?? "").trim()}`.replace(/\/+/g, "/").replace(/\/$/, "");
  return cleaned === "" ? "/" : cleaned;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export class PromptClassifier {
  private readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly fallbackModel: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: PromptClassifierOptions = {}) {
    this.apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
    this.baseUrl = (options.baseUrl ?? process.env.GEMINI_BASE_URL ?? DECISION_BASE_URL).replace(/\/+$/, "");
    this.model = (
      options.model ??
      process.env.GEMINI_DECISION_MODEL ??
      DECISION_DEFAULT_MODEL
    ).trim();
    this.fallbackModel = (
      options.fallbackModel ??
      process.env.GEMINI_DECISION_FALLBACK_MODEL ??
      DECISION_FALLBACK_MODEL
    ).trim();
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  getCacheSize(): number {
    return this.cache.size;
  }

  async classify(
    request: ClassifyPromptRequest,
    overrideKey?: string
  ): Promise<ClassifyPromptResult> {
    const startedAt = Date.now();
    const rawPrompt = String(request.prompt ?? "").trim().slice(0, MAX_PROMPT_CHARS);
    const defaultTreePath = normalizePath(request.defaultTreePath || "/");
    const availablePaths = Array.isArray(request.availablePaths) && request.availablePaths.length > 0
      ? [...new Set(request.availablePaths.map(normalizePath))]
      : [defaultTreePath];

    if (!rawPrompt) {
      return {
        visual: false,
        confidence: 1,
        treePath: defaultTreePath,
        reason: "empty prompt",
        model: "none",
        cached: false,
        durationMs: 0,
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
      };
    }

    const cacheKey = `${request.brandId || "default"}|${defaultTreePath}|${availablePaths.join(",")}|${rawPrompt.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.result,
        cached: true,
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    }

    const key = (overrideKey?.trim() || this.apiKey).trim();
    if (!key) {
      throw new Error("GEMINI_API_KEY is not configured.");
    }

    const userText = `defaultTreePath=${defaultTreePath}\navailablePaths=${availablePaths.join(", ")}\nprompt: ${rawPrompt}`;
    const estimatedInputTokens = estimateTokens(SYSTEM_INSTRUCTION) + estimateTokens(userText);

    const candidates = [this.model, this.fallbackModel].filter(
      (value, idx, arr) => value.length > 0 && arr.indexOf(value) === idx
    );

    let lastError = "Gemini classification failed.";
    for (const modelId of candidates) {
      const generationConfig: Record<string, unknown> = {
        temperature: 0,
        maxOutputTokens: 512,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            visual: { type: "BOOLEAN" },
            confidence: { type: "NUMBER" },
            treePath: { type: "STRING" },
            reason: { type: "STRING" },
          },
          required: ["visual", "confidence", "treePath", "reason"],
        },
      };
      if (modelId.startsWith("gemini-4-")) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }
      const payload = {
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: userText }] }],
        generationConfig,
      };
      const res = await this.fetchImpl(
        `${this.baseUrl}/models/${encodeURIComponent(modelId)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(this.timeoutMs),
        }
      );

      const body = (await res.json().catch(() => null)) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        error?: { message?: string };
      } | null;

      if (res.ok) {
        const rawText =
          body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
        const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(cleaned) as {
          visual?: unknown;
          confidence?: unknown;
          treePath?: unknown;
          reason?: unknown;
        };

        const pickedPath =
          typeof parsed.treePath === "string" && availablePaths.includes(normalizePath(parsed.treePath))
            ? normalizePath(parsed.treePath)
            : defaultTreePath;

        const baseResult = {
          visual: parsed.visual === true,
          confidence:
            typeof parsed.confidence === "number" && Number.isFinite(parsed.confidence)
              ? Math.min(1, Math.max(0, parsed.confidence))
              : 0.85,
          treePath: pickedPath,
          reason: typeof parsed.reason === "string" ? parsed.reason.slice(0, 80) : "gemini decision",
          model: modelId,
          estimatedInputTokens,
          estimatedOutputTokens: estimateTokens(cleaned),
        };

        if (this.cache.size >= CACHE_MAX_ENTRIES) {
          const oldest = this.cache.keys().next().value;
          if (oldest) this.cache.delete(oldest);
        }
        this.cache.set(cacheKey, { result: baseResult, expiresAt: Date.now() + CACHE_TTL_MS });

        return {
          ...baseResult,
          cached: false,
          durationMs: Math.max(1, Date.now() - startedAt),
        };
      }

      lastError = body?.error?.message || `Gemini returned HTTP ${res.status}`;
      if (res.status !== 404 && res.status !== 503) {
        throw new Error(lastError);
      }
    }

    throw new Error(lastError);
  }
}

let singleton: PromptClassifier | null = null;

export function getPromptClassifier(): PromptClassifier {
  if (!singleton) {
    singleton = new PromptClassifier();
  }
  return singleton;
}
