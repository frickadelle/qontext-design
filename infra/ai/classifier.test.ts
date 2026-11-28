import { describe, expect, test } from "bun:test";
import { PromptClassifier } from "./classifier";

describe("PromptClassifier (Gemini Decision Model)", () => {
  test("short-circuits empty prompts without calling Gemini", async () => {
    let calls = 0;
    const classifier = new PromptClassifier({
      apiKey: "test-key",
      fetchImpl: (async () => {
        calls++;
        return new Response("{}");
      }) as typeof fetch,
    });
    const res = await classifier.classify({ prompt: "   ", defaultTreePath: "/portal" });
    expect(res.visual).toBe(false);
    expect(res.treePath).toBe("/portal");
    expect(calls).toBe(0);
  });

  test("classifies structured JSON, validates treePath, and caches repeat prompts", async () => {
    let calls = 0;
    const classifier = new PromptClassifier({
      apiKey: "test-key",
      fetchImpl: (async () => {
        calls++;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        visual: true,
                        confidence: 0.94,
                        treePath: "/social",
                        reason: "Instagram campaign card",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });

    const first = await classifier.classify({
      prompt: "Make a campaign card for Instagram",
      brandId: "finn",
      availablePaths: ["/", "/portal", "/social"],
      defaultTreePath: "/",
    });
    expect(first.visual).toBe(true);
    expect(first.treePath).toBe("/social");
    expect(first.cached).toBe(false);
    expect(calls).toBe(1);

    const second = await classifier.classify({
      prompt: "make a campaign card for instagram",
      brandId: "finn",
      availablePaths: ["/", "/portal", "/social"],
      defaultTreePath: "/",
    });
    expect(second.cached).toBe(true);
    expect(second.visual).toBe(true);
    expect(calls).toBe(1);
  });

  test("falls back to secondary model on 404 and clamps unknown treePath to default", async () => {
    const modelsTried: string[] = [];
    const classifier = new PromptClassifier({
      apiKey: "test-key",
      model: "primary-model",
      fallbackModel: "fallback-model",
      fetchImpl: (async (url: string | URL | Request) => {
        const u = String(url);
        modelsTried.push(u);
        if (u.includes("primary-model")) {
          return new Response(JSON.stringify({ error: { message: "not found" } }), { status: 404 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        visual: false,
                        confidence: 0.98,
                        treePath: "/nonexistent",
                        reason: "SQL migration task",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });

    const res = await classifier.classify({
      prompt: "Add created_at column to users table",
      availablePaths: ["/", "/portal"],
      defaultTreePath: "/portal",
    });
    expect(modelsTried).toHaveLength(2);
    expect(res.model).toBe("fallback-model");
    expect(res.visual).toBe(false);
    expect(res.treePath).toBe("/portal");
  });
});
