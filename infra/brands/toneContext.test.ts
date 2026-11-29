import { describe, expect, test } from "bun:test";
import { buildPendingCrawlStages } from "../../apps/web/src/components/onboarding/onboardingFlowUtils";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import type { ExtractedBrandData } from "../../packages/schema/src/index";
import { GeminiClient } from "../ai/gemini";
import { BrandRagService } from "../rag/service";
import { extractedToBrandProfile } from "./bridge";
import { handleBrandRoute } from "./routes";
import { BrandStore } from "./store";
import { buildCopyContextFromExtracted, extractBrandToneWithLlm } from "./toneContext";

const SAMPLE_EXTRACTED: ExtractedBrandData = {
  url: "https://higgsfield.ai",
  domain: "higgsfield.ai",
  brandName: "Higgsfield",
  tagline: "Cinematic AI video generation for directors and creators.",
  extractedAt: "2026-11-29T11:00:00.000Z",
  durationMs: 1100,
  pagesCrawled: [
    {
      url: "https://higgsfield.ai",
      archetype: "landing",
      title: "Higgsfield — Cinematic AI Video",
      status: "ok",
      durationMs: 700,
      colorCount: 4,
      logoCount: 1,
      imageCount: 2,
    },
  ],
  logos: { all: [] },
  colors: [
    { hex: "#0A0A0B", role: "background", occurrences: 12, areaWeight: 600, sampleUsage: "body" },
    { hex: "#D1FE17", role: "primary", occurrences: 6, areaWeight: 140, sampleUsage: "button-bg" },
  ],
  typography: [
    {
      role: "display",
      family: "Inter",
      weight: "700",
      size: "48px",
      lineHeight: "52px",
      letterSpacing: "-0.03em",
      sample: "Direct cinema from a single prompt",
    },
  ],
  buttons: [
    {
      variant: "primary",
      label: "Create video",
      backgroundHex: "#D1FE17",
      textHex: "#0A0A0B",
      borderRadius: "10px",
      padding: "10px 18px",
      fontSize: "14px",
      fontWeight: "600",
      count: 3,
    },
  ],
  spacing: { baseUnitPx: 4, borderRadii: ["10px", "14px"] },
  images: [],
  confidence: 0.9,
  questions: [],
  extractorEngine: "dembrandt+playwright",
};

function makeMockGemini(payload: Record<string, unknown>, delayMs = 0) {
  const fetchImpl = (async () => {
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as unknown as typeof fetch;

  return new GeminiClient({ apiKey: "test-key", fetchImpl });
}

describe("Async LLM Tone-of-Voice Extraction", () => {
  test("splits Spacing and Corner radii in onboarding stages and omits Tone from blocking crawl", () => {
    const stages = buildPendingCrawlStages("higgsfield.ai");
    const ids = stages.map((s) => s.id);
    const labels = stages.map((s) => s.runningLabel.toLowerCase()).join(" | ");
    expect(ids).toContain("spacing");
    expect(ids).toContain("radii");
    expect(labels).not.toContain("tone");
  });

  test("builds grounded copy context and sanitizes Gemini structured Tone JSON", async () => {
    const ctx = buildCopyContextFromExtracted(SAMPLE_EXTRACTED);
    expect(ctx).toContain("Higgsfield");
    expect(ctx).toContain("Direct cinema from a single prompt");
    expect(ctx).toContain("Create video");

    const profile = extractedToBrandProfile(SAMPLE_EXTRACTED);
    const unconfigured = new GeminiClient({ apiKey: "" });
    expect(await extractBrandToneWithLlm(profile, unconfigured)).toBeNull();

    const gemini = makeMockGemini({
      targetAudience: "Film directors, creative studios, and AI video creators.",
      brandValues: ["Cinematic craft", "Speed", "Creative control"],
      toneKeywords: ["Cinematic", "Direct", "Bold", "Creator-first"],
      voiceRules: [
        "Lead with concrete director controls rather than abstract AI buzzwords",
        "Keep headlines punchy and under 7 words",
      ],
      signals: {
        pronoun: "You-focused",
        headingCase: "Sentence case",
        ctaVerbs: ["Create", "Direct", "Render"],
        avoid: ["Generic 'unleash the power of AI' clichés"],
        axes: [
          { id: "formality", left: "Formal", right: "Casual", value: 3.6 },
          { id: "directness", left: "Reserved", right: "Bold", value: 9 }, // clamped to 5
        ],
        examples: [
          {
            context: "Hero headline",
            say: "Direct cinema from one prompt.",
            avoid: "Revolutionize your content workflow with next-gen AI!",
          },
        ],
      },
    });

    const intent = await extractBrandToneWithLlm(profile, gemini, undefined, ctx);
    expect(intent).not.toBeNull();
    expect(intent?.toneStatus).toBe("ready");
    expect(intent?.toneSource).toBe("llm");
    expect(intent?.toneKeywords).toEqual(["Cinematic", "Direct", "Bold", "Creator-first"]);
    expect(intent?.signals?.axes?.[0].value).toBe(4);
    expect(intent?.signals?.axes?.[1].value).toBe(5);
    expect(intent?.signals?.examples?.length).toBe(1);
  });

  test("returns immediately with toneStatus='extracting', merges LLM tone without clobbering user edits, and protects finished tone on stale PUT", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const gemini = makeMockGemini(
      {
        targetAudience: "Directors and motion designers.",
        brandValues: ["Precision", "Cinema"],
        toneKeywords: ["Cinematic", "Sharp", "Bold"],
        voiceRules: ["Speak like a film director, never generic SaaS copy"],
        signals: {
          pronoun: "You-focused",
          headingCase: "Sentence case",
          ctaVerbs: ["Direct", "Create", "Export"],
          avoid: ["Vague hype"],
          axes: [{ id: "directness", left: "Reserved", right: "Bold", value: 5 }],
        },
      },
      35
    );
    const deps = {
      store,
      rag,
      gemini,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    // 1. POST /api/brands/from-extract returns immediately before LLM resolves
    const res = await handleBrandRoute(
      new Request("http://localhost/api/brands/from-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extracted: SAMPLE_EXTRACTED }),
      }),
      new URL("http://localhost/api/brands/from-extract"),
      deps
    );
    expect(res?.status).toBe(200);
    const initial = (await res?.json()) as { profile: BrandSystemProfile };
    expect(initial.profile.master.intent.toneStatus).toBe("extracting");

    // 2. User edits primary color while background LLM tone extraction is still running
    const editedWhileExtracting: BrandSystemProfile = {
      ...initial.profile,
      master: {
        ...initial.profile.master,
        colors: initial.profile.master.colors.map((c) =>
          c.role === "primary" ? { ...c, hex: "#FF3366" } : c
        ),
      },
    };
    const editRes = await handleBrandRoute(
      new Request(`http://localhost/api/brands/${initial.profile.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editedWhileExtracting),
      }),
      new URL(`http://localhost/api/brands/${initial.profile.id}`),
      deps
    );
    expect(editRes?.status).toBe(200);

    // 3. Wait for background LLM tone extraction to finish
    await new Promise((r) => setTimeout(r, 90));
    const afterLlm = await store.getBrand(initial.profile.id);
    expect(afterLlm?.master.intent.toneStatus).toBe("ready");
    expect(afterLlm?.master.intent.toneSource).toBe("llm");
    expect(afterLlm?.master.intent.toneKeywords).toEqual(["Cinematic", "Sharp", "Bold"]);
    // Concurrent user color edit MUST be preserved!
    expect(afterLlm?.master.colors.find((c) => c.role === "primary")?.hex).toBe("#FF3366");

    // 4. Stale client PUT still carrying toneStatus='extracting' must NOT overwrite finished LLM tone
    const stalePutRes = await handleBrandRoute(
      new Request(`http://localhost/api/brands/${initial.profile.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editedWhileExtracting),
      }),
      new URL(`http://localhost/api/brands/${initial.profile.id}`),
      deps
    );
    expect(stalePutRes?.status).toBe(200);
    const staleSaved = (await stalePutRes?.json()) as { profile: BrandSystemProfile };
    expect(staleSaved.profile.master.intent.toneStatus).toBe("ready");
    expect(staleSaved.profile.master.intent.toneSource).toBe("llm");
    expect(staleSaved.profile.master.intent.toneKeywords).toEqual(["Cinematic", "Sharp", "Bold"]);
  });
});
