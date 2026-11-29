import { describe, expect, it } from "bun:test";
import { SAMPLE_BRAND_PROFILES } from "../../apps/web/src/data/onboardingPresets";
import { GeminiClient } from "../ai/gemini";
import { UPDATE_BRAND_CONTEXT_TOOL_NAME } from "../ai/brandChatTool";
import { applyBrandPatch } from "./patch";

describe("applyBrandPatch", () => {
  it("patches tone of voice sliders, CTA verbs, avoid list, and tagline while marking toneSource manual", () => {
    const base = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
    const { profile, appliedFields } = applyBrandPatch(base, {
      tagline: "Cars made effortless.",
      toneKeywords: ["Direct", "Friendly", "Clear"],
      signals: {
        ctaVerbs: ["Start now", "Explore"],
        avoid: ["synergy", "disrupt"],
        axes: [{ id: "formality", value: 5 }],
      },
    });

    expect(profile.master.tagline).toBe("Cars made effortless.");
    expect(profile.master.intent.toneKeywords).toEqual(["Direct", "Friendly", "Clear"]);
    expect(profile.master.intent.signals?.ctaVerbs).toEqual(["Start now", "Explore"]);
    expect(profile.master.intent.signals?.avoid).toEqual(["synergy", "disrupt"]);
    const formality = profile.master.intent.signals?.axes?.find((a) => a.id === "formality");
    expect(formality?.value).toBe(5);
    expect(profile.master.intent.toneSource).toBe("manual");
    expect(profile.master.intent.toneStatus).toBe("ready");
    expect(appliedFields).toContain("tagline");
    expect(appliedFields).toContain("signals.axes");
  });

  it("clamps axis values to 1..5", () => {
    const base = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
    const { profile } = applyBrandPatch(base, {
      signals: {
        axes: [{ id: "formality", value: 99 }],
      },
    });
    const formality = profile.master.intent.signals?.axes?.find((a) => a.id === "formality");
    expect(formality?.value).toBe(5);
  });
});

describe("GeminiClient Brand Assistant tool calling", () => {
  it("executes update_brand_context function call and returns updatedFields", async () => {
    let callCount = 0;
    let appliedPatch: unknown = null;

    const fakeFetch: typeof fetch = (async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: UPDATE_BRAND_CONTEXT_TOOL_NAME,
                        args: {
                          tagline: "Mobility without the hassle.",
                          signals: { ctaVerbs: ["Subscribe", "Drive"] },
                        },
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: "Updated your tagline and CTA verbs." }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const client = new GeminiClient({ apiKey: "test-server-key", fetchImpl: fakeFetch });
    const base = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);

    const result = await client.chat({
      mode: "context",
      prompt: "Update tagline and CTA verbs",
      brandProfile: base,
      onApplyBrandPatch: async (patch) => {
        appliedPatch = patch;
        const { appliedFields } = applyBrandPatch(base, patch);
        return { appliedFields };
      },
    });

    expect(callCount).toBe(2);
    expect(appliedPatch).toEqual({
      tagline: "Mobility without the hassle.",
      signals: { ctaVerbs: ["Subscribe", "Drive"] },
    });
    expect(result.brandUpdated).toBe(true);
    expect(result.updatedFields).toEqual(["tagline", "signals.ctaVerbs"]);
    expect(result.reply).toBe("Updated your tagline and CTA verbs.");
  });
});
