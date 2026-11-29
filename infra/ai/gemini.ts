/**
 * Server-side client for Google's Gemini API (v1beta).
 *
 * Keeps GEMINI_API_KEY in Cloud Run / Secret Manager (`gemini-api-key`) off the
 * browser while still allowing an optional per-request override header for
 * local testing. Defaults to `gemini-3.8-flash` (replacing deprecated
 * `gemini-2.5-flash`) with automatic fallback to `gemini-flash-latest`.
 */

import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import type { BrandPatchPayload } from "../brands/patch";
import {
  coerceBrandPatchArgs,
  summarizeBrandProfileForChat,
  UPDATE_BRAND_CONTEXT_DECLARATION,
  UPDATE_BRAND_CONTEXT_TOOL_NAME,
} from "./brandChatTool";

export const GEMINI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
export const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";
export const GEMINI_FALLBACK_MODEL = "gemini-flash-latest";
export const GEMINI_MAX_PROMPT_CHARS = 16_000;
export const GEMINI_DEFAULT_TIMEOUT_MS = 45_000;

export interface GeminiContextNodeInput {
  name: string;
  children?: { name: string; content?: string }[];
}

export interface GeminiHistoryMessageInput {
  role: "user" | "assistant";
  text: string;
}

export interface GeminiGeneratedNode {
  kind: "artboard" | "component" | "note" | "context-ref";
  title: string;
  subtitle: string;
  tag: string;
  width: number;
  height: number;
  content: string;
  bullets?: string[];
}

export interface GeminiChatRequest {
  mode: "context" | "design";
  prompt: string;
  history?: GeminiHistoryMessageInput[];
  contextTree?: GeminiContextNodeInput[];
  activeBoard?: { name?: string; nodes?: unknown[] };
  brandProfile?: BrandSystemProfile;
  onApplyBrandPatch?: (patch: BrandPatchPayload) => Promise<{ appliedFields: string[] }>;
}

export interface GeminiChatResult {
  model: string;
  reply: string;
  generatedNode?: GeminiGeneratedNode;
  brandUpdated?: boolean;
  updatedFields?: string[];
  durationMs: number;
}

export interface GeminiVerifyResult {
  ok: boolean;
  status: number;
  models: string[];
  error?: string;
}

export class GeminiApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "GeminiApiError";
    this.status = status;
    this.code = code;
  }
}

export interface GeminiClientOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fallbackModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface GeminiFunctionCallPart {
  name?: string;
  args?: Record<string, unknown>;
}

interface GenerateContentResponse {
  candidates?: {
    content?: {
      parts?: { text?: string; functionCall?: GeminiFunctionCallPart }[];
    };
  }[];
  error?: { code?: number; message?: string; status?: string };
}

function normalizeBaseUrl(raw?: string): string {
  return (raw?.trim() || GEMINI_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export function summarizeContextTree(tree: GeminiContextNodeInput[] = []): string {
  const lines: string[] = [];
  for (const folder of tree) {
    lines.push(`/${folder.name}/`);
    for (const file of folder.children ?? []) {
      const snippet = (file.content ?? "").slice(0, 320).replace(/\s+/g, " ");
      lines.push(`  - ${file.name}: ${snippet}`);
    }
  }
  return lines.join("\n");
}

export function buildGeminiSystemPrompt(request: GeminiChatRequest): string {
  const contextSummary = summarizeContextTree(request.contextTree);
  if (request.mode === "design") {
    const boardName = request.activeBoard?.name ?? "Canvas";
    const nodeCount = Array.isArray(request.activeBoard?.nodes)
      ? request.activeBoard.nodes.length
      : 0;
    return `You are Qontext Design, an AI design systems assistant embedded inside Qontext (dark theme: #0d0d10 sidebar, #111114 surface, #27272a accent, #412bcf primary button, Geist typography).
Workspace context files:
${contextSummary}

Active canvas: "${boardName}" with ${nodeCount} nodes.

Reply concisely in the user's language (max 3 short sentences).
If the user asks to create, design, draft, or add a UI element, artboard, component, note, or token card on the canvas, ALSO append a JSON block fenced with \`\`\`canvas-node ... \`\`\` matching:
{"kind":"artboard"|"component"|"note"|"context-ref","title":"Short title","subtitle":"Short subtitle","tag":"Artboard|Component|Note|Context","width":340,"height":210,"content":"Concise UI description","bullets":["Point 1","Point 2"]}`;
  }

  const brandSummary = request.brandProfile
    ? `\n\nActive brand profile:\n${summarizeBrandProfileForChat(request.brandProfile)}`
    : "";
  const toolHint = request.onApplyBrandPatch
    ? `\nYou have access to the "${UPDATE_BRAND_CONTEXT_TOOL_NAME}" tool. When the user asks to change, tweak, add, or update Tone of Voice (sliders/axes, keywords, CTA verbs, Do's/Don'ts, avoid list, copy examples, pronoun stance, heading case), Value Proposition/tagline, target audience, brand values, or visual guidelines, call "${UPDATE_BRAND_CONTEXT_TOOL_NAME}" to persist the change immediately, then concisely confirm what was updated.`
    : "";

  return `You are Qontext Brand Assistant, an AI assistant for the active brand context repository.${brandSummary}
Here are the available files in the repository:
${contextSummary}${toolHint}

Answer clearly and concisely in the user's language, referencing exact brand attributes or file paths when relevant.`;
}

export function parseGeminiReply(rawText: string): {
  reply: string;
  generatedNode?: GeminiGeneratedNode;
} {
  const trimmed = rawText.trim() || "No response returned.";
  const match = trimmed.match(/```canvas-node\s*([\s\S]*?)```/);
  if (!match) {
    return { reply: trimmed };
  }

  const cleanReply = trimmed.replace(match[0], "").trim() || "Added a new frame to your canvas.";
  try {
    const parsed = JSON.parse(match[1]) as Partial<GeminiGeneratedNode>;
    const generatedNode: GeminiGeneratedNode = {
      kind:
        parsed.kind === "component" ||
        parsed.kind === "note" ||
        parsed.kind === "context-ref"
          ? parsed.kind
          : "artboard",
      title: parsed.title || "Generated Frame",
      subtitle: parsed.subtitle || "Generated with Gemini",
      tag: parsed.tag || "Draft",
      width: typeof parsed.width === "number" ? parsed.width : 340,
      height: typeof parsed.height === "number" ? parsed.height : 210,
      content: parsed.content || "",
      bullets: Array.isArray(parsed.bullets) ? parsed.bullets.slice(0, 4) : undefined,
    };
    return { reply: cleanReply, generatedNode };
  } catch {
    return { reply: cleanReply };
  }
}

export class GeminiClient {
  private readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly fallbackModel: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GeminiClientOptions = {}) {
    this.apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? process.env.GEMINI_BASE_URL);
    this.model = (options.model ?? process.env.GEMINI_MODEL ?? GEMINI_DEFAULT_MODEL).trim();
    this.fallbackModel = (
      options.fallbackModel ??
      process.env.GEMINI_FALLBACK_MODEL ??
      GEMINI_FALLBACK_MODEL
    ).trim();
    this.timeoutMs = options.timeoutMs ?? GEMINI_DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private resolveKey(overrideKey?: string): string {
    const key = (overrideKey?.trim() || this.apiKey).trim();
    if (!key) {
      throw new GeminiApiError(
        "GEMINI_API_KEY is not configured on the server. Add it to Secret Manager or paste a key in the chat key drawer.",
        401,
        "missing_api_key"
      );
    }
    return key;
  }

  async verifyKey(overrideKey?: string): Promise<GeminiVerifyResult> {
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
          "x-goog-api-key": key,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15_000),
      });

      const body = (await res.json().catch(() => null)) as
        | { models?: { name?: string }[]; error?: { message?: string } }
        | null;

      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          models: [],
          error: body?.error?.message || `Gemini /models returned HTTP ${res.status}`,
        };
      }

      const models = (body?.models ?? [])
        .map((m) => (m.name ?? "").replace(/^models\//, ""))
        .filter((id) => id.length > 0);
      const preferred = models.includes(this.model)
        ? [this.model]
        : models.slice(0, 3);

      return { ok: true, status: res.status, models: preferred };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        models: [],
        error: err instanceof Error ? err.message : "Failed to reach Gemini API",
      };
    }
  }

  async chat(request: GeminiChatRequest, overrideKey?: string): Promise<GeminiChatResult> {
    const prompt = (request.prompt ?? "").trim();
    if (!prompt) {
      throw new GeminiApiError("Prompt must not be empty.", 400, "invalid_request");
    }
    if (prompt.length > GEMINI_MAX_PROMPT_CHARS) {
      throw new GeminiApiError(
        `Prompt exceeds ${GEMINI_MAX_PROMPT_CHARS} characters.`,
        413,
        "request_too_large"
      );
    }

    const key = this.resolveKey(overrideKey);
    const systemPrompt = buildGeminiSystemPrompt(request);
    const history = Array.isArray(request.history) ? request.history.slice(-8) : [];
    const contents = [
      ...history.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: String(m.text ?? "") }],
      })),
      { role: "user", parts: [{ text: prompt }] },
    ];

    const payload: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 700,
      },
      ...(request.onApplyBrandPatch
        ? { tools: [{ functionDeclarations: [UPDATE_BRAND_CONTEXT_DECLARATION] }] }
        : {}),
    };

    const candidates = [this.model, this.fallbackModel].filter(
      (value, idx, arr) => value.length > 0 && arr.indexOf(value) === idx
    );

    const startedAt = Date.now();
    let lastError: GeminiApiError | null = null;

    for (const modelId of candidates) {
      let res: Response;
      try {
        res = await this.fetchImpl(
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
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        throw new GeminiApiError(
          isTimeout
            ? "Gemini request timed out."
            : err instanceof Error
              ? `Failed to reach Gemini API: ${err.message}`
              : "Failed to reach Gemini API.",
          isTimeout ? 504 : 502,
          isTimeout ? "timeout" : "upstream_network_error"
        );
      }

      const body = (await res.json().catch(() => null)) as GenerateContentResponse | null;
      if (res.ok) {
        const parts = body?.candidates?.[0]?.content?.parts ?? [];
        const fnCall = parts.find(
          (p) => p.functionCall?.name === UPDATE_BRAND_CONTEXT_TOOL_NAME
        )?.functionCall;

        if (fnCall && request.onApplyBrandPatch) {
          const patch = coerceBrandPatchArgs(fnCall.args);
          const { appliedFields } = await request.onApplyBrandPatch(patch);
          const followUpContents = [
            ...contents,
            { role: "model", parts: [{ functionCall: fnCall }] },
            {
              role: "user",
              parts: [
                {
                  functionResponse: {
                    name: UPDATE_BRAND_CONTEXT_TOOL_NAME,
                    response: { ok: true, appliedFields },
                  },
                },
              ],
            },
          ];
          let replyText = "";
          try {
            const followUpRes = await this.fetchImpl(
              `${this.baseUrl}/models/${encodeURIComponent(modelId)}:generateContent`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Accept: "application/json",
                  "x-goog-api-key": key,
                },
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: systemPrompt }] },
                  contents: followUpContents,
                  generationConfig: { temperature: 0.4, maxOutputTokens: 400 },
                }),
                signal: AbortSignal.timeout(this.timeoutMs),
              }
            );
            if (followUpRes.ok) {
              const followUpBody = (await followUpRes.json().catch(() => null)) as
                | GenerateContentResponse
                | null;
              replyText =
                followUpBody?.candidates?.[0]?.content?.parts
                  ?.map((p) => p.text ?? "")
                  .join("")
                  .trim() ?? "";
            }
          } catch {
            // Fall back to deterministic confirmation below.
          }
          const fallbackReply =
            appliedFields.length > 0
              ? `Updated brand context (${appliedFields.join(", ")}) and saved to your workspace.`
              : "No changes were needed for the brand context.";
          return {
            model: modelId,
            reply: replyText || fallbackReply,
            brandUpdated: appliedFields.length > 0,
            updatedFields: appliedFields,
            durationMs: Math.max(1, Date.now() - startedAt),
          };
        }

        const rawText = parts.map((p) => p.text ?? "").join("");
        const parsed = parseGeminiReply(rawText);
        return {
          model: modelId,
          reply: parsed.reply,
          generatedNode: parsed.generatedNode,
          durationMs: Math.max(1, Date.now() - startedAt),
        };
      }

      const detail = body?.error?.message || `Gemini API returned HTTP ${res.status}.`;
      const code =
        res.status === 401 || res.status === 403
          ? "invalid_api_key"
          : res.status === 429
            ? "rate_limit_exceeded"
            : `http_${res.status}`;
      lastError = new GeminiApiError(detail, res.status, code);

      // Retry with fallback only if the model itself is unavailable or overloaded.
      if (res.status !== 404 && res.status !== 503) {
        throw lastError;
      }
    }

    throw lastError ?? new GeminiApiError("Gemini request failed.", 502, "upstream_error");
  }

  async generateStructuredJson(
    request: {
      systemInstruction: string;
      userParts: Record<string, unknown>[];
      temperature?: number;
      maxOutputTokens?: number;
      thinkingBudget?: number;
    },
    overrideKey?: string
  ): Promise<{ model: string; data: Record<string, unknown>; durationMs: number }> {
    if (!request.systemInstruction?.trim() || !Array.isArray(request.userParts) || request.userParts.length === 0) {
      throw new GeminiApiError("systemInstruction and userParts are required.", 400, "invalid_request");
    }

    const key = this.resolveKey(overrideKey);
    const payload = {
      systemInstruction: { parts: [{ text: request.systemInstruction }] },
      contents: [{ role: "user", parts: request.userParts }],
      generationConfig: {
        temperature: request.temperature ?? 0.25,
        maxOutputTokens: request.maxOutputTokens ?? 16384,
        responseMimeType: "application/json",
        ...(typeof request.thinkingBudget === "number"
          ? { thinkingConfig: { thinkingBudget: request.thinkingBudget } }
          : {}),
      },
    };

    const candidates = [this.model, this.fallbackModel].filter(
      (value, idx, arr) => value.length > 0 && arr.indexOf(value) === idx
    );

    const startedAt = Date.now();
    let lastError: GeminiApiError | null = null;

    for (const modelId of candidates) {
      let res: Response;
      try {
        res = await this.fetchImpl(
          `${this.baseUrl}/models/${encodeURIComponent(modelId)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              "x-goog-api-key": key,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(Math.max(this.timeoutMs, 90_000)),
          }
        );
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        throw new GeminiApiError(
          isTimeout ? "Gemini structured request timed out." : "Failed to reach Gemini API.",
          isTimeout ? 504 : 502,
          isTimeout ? "timeout" : "upstream_network_error"
        );
      }

      const body = (await res.json().catch(() => null)) as GenerateContentResponse | null;
      if (res.ok) {
        const raw =
          body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("")?.trim() ?? "";
        const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        try {
          const parsed = JSON.parse(cleaned) as Record<string, unknown>;
          return { model: modelId, data: parsed, durationMs: Math.max(1, Date.now() - startedAt) };
        } catch {
          throw new GeminiApiError("Gemini returned invalid JSON.", 502, "invalid_model_json");
        }
      }

      const detail = body?.error?.message || `Gemini API returned HTTP ${res.status}.`;
      const code =
        res.status === 401 || res.status === 403
          ? "invalid_api_key"
          : res.status === 429
            ? "rate_limit_exceeded"
            : `http_${res.status}`;
      lastError = new GeminiApiError(detail, res.status, code);
      if (res.status !== 404 && res.status !== 503) throw lastError;
    }

    throw lastError ?? new GeminiApiError("Gemini structured request failed.", 502, "upstream_error");
  }
}

let singleton: GeminiClient | null = null;

export function getGeminiClient(): GeminiClient {
  if (!singleton) {
    singleton = new GeminiClient();
  }
  return singleton;
}
