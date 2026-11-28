import { describe, expect, test } from "bun:test";
import {
  GEMINI_DEFAULT_BASE_URL,
  GEMINI_DEFAULT_MODEL,
  GEMINI_FALLBACK_MODEL,
  GeminiApiError,
  GeminiClient,
  parseGeminiReply,
} from "./gemini";

describe("GeminiClient", () => {
  test("calls generateContent with x-goog-api-key header and parses canvas-node output", async () => {
    const calls: { url: string; apiKey: string | null; body: Record<string, unknown> }[] = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      calls.push({ url, apiKey: headers.get("x-goog-api-key"), body });

      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: 'Created a dark card frame.\n```canvas-node\n{"kind":"component","title":"Token Card","subtitle":"Qontext UI","tag":"Component","width":320,"height":180,"content":"Dark surface card","bullets":["Radius 12px"]}\n```',
                },
              ],
            },
          },
        ],
      });
    }) as typeof fetch;

    const client = new GeminiClient({
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch,
    });

    const result = await client.chat({
      mode: "design",
      prompt: "Create a token card",
      history: [{ role: "user", text: "Hi" }],
      contextTree: [{ name: "baam", children: [{ name: "brand.md", content: "# Brand" }] }],
      activeBoard: { name: "Main", nodes: [1, 2] },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      `${GEMINI_DEFAULT_BASE_URL}/models/${GEMINI_DEFAULT_MODEL}:generateContent`
    );
    expect(calls[0].apiKey).toBe("test-gemini-key");
    expect(result.model).toBe(GEMINI_DEFAULT_MODEL);
    expect(result.reply).toBe("Created a dark card frame.");
    expect(result.generatedNode).toEqual({
      kind: "component",
      title: "Token Card",
      subtitle: "Qontext UI",
      tag: "Component",
      width: 320,
      height: 180,
      content: "Dark surface card",
      bullets: ["Radius 12px"],
    });
  });

  test("falls back to gemini-flash-latest when primary model returns 404", async () => {
    const requestedModels: string[] = [];

    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      requestedModels.push(url);
      if (url.includes(GEMINI_DEFAULT_MODEL)) {
        return Response.json(
          { error: { code: 404, message: "Model not found" } },
          { status: 404 }
        );
      }
      return Response.json({
        candidates: [{ content: { parts: [{ text: "Fallback response" }] } }],
      });
    }) as typeof fetch;

    const client = new GeminiClient({ apiKey: "test-key", fetchImpl: mockFetch });
    const result = await client.chat({ mode: "context", prompt: "Summarize docs" });

    expect(requestedModels).toHaveLength(2);
    expect(requestedModels[0]).toContain(GEMINI_DEFAULT_MODEL);
    expect(requestedModels[1]).toContain(GEMINI_FALLBACK_MODEL);
    expect(result.model).toBe(GEMINI_FALLBACK_MODEL);
    expect(result.reply).toBe("Fallback response");
  });

  test("validates empty/oversized prompts and missing key before calling network", async () => {
    let called = false;
    const mockFetch = (async () => {
      called = true;
      return new Response("", { status: 200 });
    }) as typeof fetch;

    const client = new GeminiClient({ apiKey: "", fetchImpl: mockFetch });

    await expect(client.chat({ mode: "context", prompt: "  " })).rejects.toThrow(
      "Prompt must not be empty."
    );
    await expect(client.chat({ mode: "context", prompt: "a".repeat(16_001) })).rejects.toThrow(
      "exceeds 16000"
    );

    let missingErr: unknown;
    try {
      await client.chat({ mode: "context", prompt: "Hello" });
    } catch (err) {
      missingErr = err;
    }
    expect(missingErr).toBeInstanceOf(GeminiApiError);
    expect((missingErr as GeminiApiError).code).toBe("missing_api_key");
    expect((missingErr as GeminiApiError).status).toBe(401);
    expect(called).toBe(false);
  });

  test("verifies API key via GET /models and ignores malformed canvas-node JSON", async () => {
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      expect(url).toBe(`${GEMINI_DEFAULT_BASE_URL}/models`);
      expect(headers.get("x-goog-api-key")).toBe("override-gemini-key");
      return Response.json({
        models: [{ name: `models/${GEMINI_DEFAULT_MODEL}` }, { name: "models/gemini-flash-latest" }],
      });
    }) as typeof fetch;

    const client = new GeminiClient({ apiKey: "", fetchImpl: mockFetch });
    const verify = await client.verifyKey("override-gemini-key");
    expect(verify).toEqual({ ok: true, status: 200, models: [GEMINI_DEFAULT_MODEL] });

    const parsed = parseGeminiReply("Plain reply\n```canvas-node\n{not-json}\n```");
    expect(parsed.reply).toBe("Plain reply");
    expect(parsed.generatedNode).toBeUndefined();
  });
});
