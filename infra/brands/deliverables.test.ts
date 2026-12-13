import { describe, expect, test } from "bun:test";
import { SAMPLE_BRAND_PROFILES } from "../../apps/web/src/data/onboardingPresets";
import { GeminiClient } from "../ai/gemini";
import { researchBrandVoiceWithTavily } from "../ai/tavily";
import { handleMcpRequest } from "../mcp/handler";
import { BrandRagService } from "../rag/service";
import {
  buildBrandChannelDeliverable,
  DELIVERABLE_CHANNELS,
  renderChannelDeliverableMarkdown,
} from "./deliverables";
import { handleBrandRoute } from "./routes";
import { BrandStore } from "./store";
import { extractBrandToneWithLlm } from "./toneContext";

describe("Tavily brand & social voice research", () => {
  test("returns empty string cleanly when API key is absent", async () => {
    const res = await researchBrandVoiceWithTavily("FINN", "https://finn.com", { apiKey: "" });
    expect(res).toBe("");
  });

  test("aggregates deduplicated website and social snippets tagged by channel", async () => {
    const calls: string[] = [];
    const mockFetch = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { query?: string };
      calls.push(body.query ?? "");
      const isSocial = (body.query ?? "").includes("linkedin.com");
      return new Response(
        JSON.stringify({
          results: isSocial
            ? [
                {
                  title: "FINN on LinkedIn",
                  url: "https://www.linkedin.com/company/finn-auto",
                  content: "Flexible car subscriptions without paperwork. Drive in days.",
                },
                {
                  title: "FINN on Instagram",
                  url: "https://www.instagram.com/finn.auto",
                  content: "Neues Auto vor der Tür. Einfach einsteigen.",
                },
              ]
            : [
                {
                  title: "FINN About",
                  url: "https://finn.com/about",
                  content: "Simple, transparent monthly car subscriptions.",
                },
              ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const digest = await researchBrandVoiceWithTavily("FINN", "https://finn.com", {
      apiKey: "tvly-test-key",
      fetchImpl: mockFetch,
    });
    expect(calls.length).toBe(2);
    expect(digest).toContain("[linkedin]");
    expect(digest).toContain("[instagram]");
    expect(digest).toContain("[web]");
  });

  test("extractBrandToneWithLlm synthesizes channelVoice using Tavily snippets", async () => {
    const profile = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
    const mockTavily = (async () =>
      new Response(
        JSON.stringify({
          results: [
            {
              title: "FINN LinkedIn",
              url: "https://www.linkedin.com/company/finn-auto",
              content: "We make mobility effortless with transparent monthly subscriptions.",
            },
          ],
        }),
        { status: 200 }
      )) as unknown as typeof fetch;

    let capturedPrompt = "";
    const fakeGemini = {
      isConfigured: () => true,
      generateStructuredJson: async (req: { userParts: { text?: string }[] }) => {
        capturedPrompt = req.userParts[0]?.text ?? "";
        return {
          data: {
            targetAudience: "Urban drivers who want flexible car ownership.",
            brandValues: ["Simplicity", "Transparency"],
            toneKeywords: ["Direct", "Calm", "Helpful"],
            voiceRules: ["Lead with concrete numbers."],
            signals: {
              pronoun: "Du (informal)",
              headingCase: "Sentence case",
              ctaVerbs: ["Entdecken", "Starten"],
              avoid: ["Hype adjectives"],
              axes: [{ id: "formality", left: "Formal", right: "Casual", value: 4 }],
              channelVoice: {
                linkedin: {
                  tone: "Credible, mobility-insight driven",
                  wording: ["Lead with real fleet data", "Keep posts to 3 short paragraphs"],
                  avoid: ["Clickbait hooks"],
                },
                email: {
                  tone: "Warm, clear, single CTA",
                  wording: ["Subject line under 45 chars"],
                },
              },
            },
          },
          model: "gemini-test",
        };
      },
    } as unknown as GeminiClient;

    const intent = await extractBrandToneWithLlm(profile, fakeGemini, undefined, undefined, {
      tavilyApiKey: "tvly-test-key",
      fetchImpl: mockTavily,
    });

    expect(capturedPrompt).toContain("[linkedin]");
    expect(intent?.toneStatus).toBe("ready");
    expect(intent?.signals?.channelVoice?.linkedin?.tone).toBe("Credible, mobility-insight driven");
    expect(intent?.signals?.channelVoice?.email?.wording).toEqual(["Subject line under 45 chars"]);
  });
});

describe("7-channel deliverables, HTTP routes, MCP resources & prompts", () => {
  test("email passes the same logo and non-excluded hero to HTML and Markdown", () => {
    const profile = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
    profile.logos = { onLight: { surface: "light", imageUrl: "https://cdn.example/logo.png" } };
    const hero = { id: "h", kind: "hero" as const, url: "https://cdn.example/car.jpg?a=1&b=2", alt: 'Car "A"' };
    profile.images = [{ ...hero, id: "x", url: "https://cdn.example/skip.jpg", excluded: true }, hero];
    const kit = buildBrandChannelDeliverable(profile, "email");
    const html = kit.starter.code;
    expect(html.match(/<img /g)).toHaveLength(2);
    expect(html).toContain('src="https://cdn.example/logo.png"');
    expect(html).toContain('src="https://cdn.example/car.jpg?a=1&amp;b=2"');
    expect(html).not.toContain("skip.jpg");
    expect(html).toContain('alt="Car &quot;A&quot;"');
    expect(renderChannelDeliverableMarkdown(kit)).toContain(html);
  });

  test("email names missing media instead of embedding private or incompatible references", () => {
    const profile = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
    profile.logos = { onLight: { surface: "light", svgMarkup: "<svg/>" } };
    profile.images = ["https://localhost/a.jpg", "https://REPLACE-ME/b.jpg", "data:image/png;base64,abc",
      "https://user:pass@cdn.example/c.jpg", "http://cdn.example/d.jpg",
      "https://192.168.1.1/e.jpg", "https://cdn.example/f.SVG?size=2"].map((url, i) => ({
      id: String(i), kind: "hero", alt: "", url,
    }));
    const kit = buildBrandChannelDeliverable(profile, "email", "https://brand.example");
    expect(kit.starter.code).not.toContain("<img");
    expect(kit.layout.rules.join(" ")).toContain("Missing header logo");
    expect(kit.layout.rules.join(" ")).toContain("Missing hero");
  });

  test("builds structured and markdown deliverables for all 7 taxonomy channels", () => {
    const profile = structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]);
    for (const ch of DELIVERABLE_CHANNELS) {
      const d = buildBrandChannelDeliverable(profile, ch, "https://qontext.example");
      expect(d.channel).toBe(ch);
      expect(d.tokensCssUrl).toBe("https://qontext.example/api/brands/finn/tokens.css");
      expect(d.palette.primary.startsWith("#")).toBe(true);
      expect(d.starter.code.length).toBeGreaterThan(20);
      const md = renderChannelDeliverableMarkdown(d);
      expect(md).toContain(`# FINN — ${ch} Deliverable`);
    }
  });

  test("serves /api/brands/:id/deliverables and /:channel in JSON and Markdown", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = {
      store,
      rag,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    const listReq = new Request("https://qontext.example/api/brands/finn/deliverables");
    const listRes = await handleBrandRoute(listReq, new URL(listReq.url), deps);
    expect(listRes?.status).toBe(200);
    const listJson = (await listRes?.json()) as { channels: { channel: string }[] };
    expect(listJson.channels.map((c) => c.channel)).toEqual([...DELIVERABLE_CHANNELS]);

    const slidesReq = new Request("https://qontext.example/api/brands/finn/deliverables/slides?format=md");
    const slidesRes = await handleBrandRoute(slidesReq, new URL(slidesReq.url), deps);
    expect(slidesRes?.status).toBe(200);
    expect(await slidesRes?.text()).toContain("16:9 Presentation Deck");

    const badReq = new Request("https://qontext.example/api/brands/finn/deliverables/fax");
    const badRes = await handleBrandRoute(badReq, new URL(badReq.url), deps);
    expect(badRes?.status).toBe(400);
  });

  test("exposes channel MCP resources, get_brand_deliverable tool, and task prompts", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag, defaultBrandId: "finn", origin: "https://qontext.example" };

    const resRead = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "resources/read",
        params: { uri: "qontext://brand/finn/channel/email" },
      },
      deps
    )) as { result: { contents: { text: string }[] } };
    expect(resRead.result.contents[0].text).toContain("# FINN — email Deliverable");
    expect(resRead.result.contents[0].text).toContain("Inline-CSS safe");

    const toolRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_brand_deliverable", arguments: { channel: "linkedin" } },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(toolRes.result.content[0].text).toContain("LinkedIn Post");

    const promptsList = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 3, method: "prompts/list" },
      deps
    )) as { result: { prompts: { name: string }[] } };
    expect(promptsList.result.prompts.map((p) => p.name)).toContain("pitch-deck");

    const promptGet = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "prompts/get",
        params: { name: "pitch-deck", arguments: { topic: "Q4 Board Update" } },
      },
      deps
    )) as { result: { messages: { content: { text: string } }[] } };
    expect(promptGet.result.messages[0].content.text).toContain("Q4 Board Update");
    expect(promptGet.result.messages[0].content.text).toContain("# FINN — slides Deliverable");
  });
});
