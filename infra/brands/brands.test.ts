import { describe, expect, test } from "bun:test";
import { buildAgentPrompt } from "../../apps/web/src/lib/brandExports";
import type { ExtractedBrandData } from "../../packages/schema/src/index";
import { GeminiClient } from "../ai/gemini";
import { BrandRagService } from "../rag/service";
import { extractedToBrandProfile, serializeProfileToDesignMd } from "./bridge";
import { runBrandPlayground } from "./playground";
import { handleBrandRoute } from "./routes";
import { SAMPLE_BRAND_PROFILES } from "../../apps/web/src/data/onboardingPresets";
import { BrandStore } from "./store";

const SAMPLE_EXTRACTED: ExtractedBrandData = {
  url: "https://acme.example",
  domain: "acme.example",
  brandName: "Acme",
  tagline: "Precision industrial sensors",
  extractedAt: "2026-11-28T16:00:00.000Z",
  durationMs: 1200,
  pagesCrawled: [{ url: "https://acme.example", archetype: "landing", title: "Acme", status: "ok", durationMs: 800, colorCount: 3, logoCount: 1, imageCount: 1 }],
  logos: {
    onDark: { id: "logo-1", kind: "svg", surface: "dark", placement: "header", sourceUrl: "https://acme.example/logo.svg", pageUrl: "https://acme.example", svgMarkup: "<svg><rect/></svg>", width: 120, height: 32 },
    all: [],
  },
  colors: [
    { hex: "#0F172A", role: "background", occurrences: 10, areaWeight: 500, sampleUsage: "body" },
    { hex: "#2563EB", role: "primary", occurrences: 6, areaWeight: 120, sampleUsage: "button-bg" },
  ],
  typography: [
    { role: "heading", family: "Geist", weight: "600", size: "32px", lineHeight: "38px", letterSpacing: "-0.02em", sample: "Precision" },
  ],
  buttons: [
    { variant: "primary", label: "Get started", backgroundHex: "#2563EB", textHex: "#FFFFFF", borderRadius: "8px", padding: "8px 16px", fontSize: "14px", fontWeight: "500", count: 4 },
  ],
  spacing: { baseUnitPx: 4, borderRadii: ["8px", "12px"] },
  images: [],
  confidence: 0.88,
  questions: [
    { id: "q-light-logo", field: "light_logo", question: "Upload a light-surface logo?", reason: "Only a dark-surface logo was detected.", options: [{ label: "Invert primary mark", value: "invert" }] },
  ],
  extractorEngine: "dembrandt+playwright",
  constraints: { controlHeight: { min: 32, max: 40 }, controlRadius: { min: 6, max: 8 } },
};

describe("Unified Brand Bridge, Store & Routes", () => {
  test("converts ExtractedBrandData to BrandSystemProfile with constraints, logos, questions and DESIGN.md", () => {
    const profile = extractedToBrandProfile(SAMPLE_EXTRACTED);
    expect(profile.id).toBe("acme");
    expect(profile.master.brandName).toBe("Acme");
    expect(profile.master.colors[1].hex).toBe("#2563EB");
    expect(profile.logos?.onDark?.svgMarkup).toBe("<svg><rect/></svg>");
    expect(profile.questions?.length).toBe(1);
    expect(profile.constraints?.controlHeight).toEqual({ min: 32, max: 40 });
    expect(profile.designMd).toContain("# Acme — DESIGN.md");
    expect(profile.master.intent.signals?.ctaVerbs).toContain("Get");
    const serialized = serializeProfileToDesignMd(profile);
    expect(serialized).toContain('brand: "Acme"');
    expect(serialized).toContain("#2563EB");
    expect(serialized).toContain("Top CTA verbs");
    expect(serialized).toContain("## Brand Logo");
    expect(serialized).toContain("https://acme.example/logo.svg");
    expect(serialized).toContain("## Post-Generation Self-Check");

    // Prompt pack across all 4 AI builder targets (zero [object Object] bugs)
    for (const target of ["claude", "lovable", "v0", "cursor"] as const) {
      const prompt = buildAgentPrompt(profile, target);
      expect(prompt).toContain("#2563EB");
      expect(prompt).toContain("Geist");
      expect(prompt).toContain("Preferred CTA verbs: Get");
      expect(prompt).not.toContain("[object Object]");
    }
  });

  test("routes persist brands, auto-index into RAG, serve DESIGN.md, and approve human review rules", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = {
      store,
      rag,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    // 1. Convert & persist from extractor payload
    const fromExtractRes = await handleBrandRoute(
      new Request("http://localhost/api/brands/from-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extracted: SAMPLE_EXTRACTED }),
      }),
      new URL("http://localhost/api/brands/from-extract"),
      deps
    );
    expect(fromExtractRes?.status).toBe(200);
    expect(rag.getStatus().memoryIndexedCount).toBeGreaterThan(0);

    // 2. Fetch live profile JSON & DESIGN.md
    const getRes = await handleBrandRoute(
      new Request("http://localhost/api/brands/acme"),
      new URL("http://localhost/api/brands/acme"),
      deps
    );
    expect(getRes?.status).toBe(200);
    const mdRes = await handleBrandRoute(
      new Request("http://localhost/api/brands/acme/design.md"),
      new URL("http://localhost/api/brands/acme/design.md"),
      deps
    );
    expect(await mdRes?.text()).toContain("Precision industrial sensors");

    // 2b. Fetch shareable HTML/PDF Brand Book
    const bookRes = await handleBrandRoute(
      new Request("http://localhost/api/brands/acme/brand-book.html"),
      new URL("http://localhost/api/brands/acme/brand-book.html"),
      deps
    );
    expect(bookRes?.status).toBe(200);
    expect(bookRes?.headers.get("Content-Type")).toContain("text/html");
    const bookHtml = await bookRes?.text();
    expect(bookHtml).toContain("Acme — Brand Book");
    expect(bookHtml).toContain("window.print()");
    expect(bookHtml).toContain("#2563EB");

    // 3. Create & approve human review proposal -> appends rule to profile
    const createRev = await handleBrandRoute(
      new Request("http://localhost/api/brands/acme/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "proposal",
          title: "Ban purple gradients",
          summary: "Keep surfaces strictly slate neutral.",
          proposedRule: "Never use purple gradients on cards",
        }),
      }),
      new URL("http://localhost/api/brands/acme/reviews"),
      deps
    );
    expect(createRev?.status).toBe(201);
    const created = (await createRev?.json()) as { id: string };

    const approveRes = await handleBrandRoute(
      new Request(`http://localhost/api/brands/acme/reviews/${created.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      }),
      new URL(`http://localhost/api/brands/acme/reviews/${created.id}`),
      deps
    );
    expect(approveRes?.status).toBe(200);
    const updatedBrand = await store.getBrand("acme");
    expect(updatedBrand?.master.intent.voiceRules).toContain("Never use purple gradients on cards");
  });

  test("elects filled primary CTA, saturated primary color, white background, clean radius, and evidence-based voice rules (tegut regression)", () => {
    const tegutLike: ExtractedBrandData = {
      ...SAMPLE_EXTRACTED,
      url: "https://www.tegut.com/",
      domain: "tegut.com",
      brandName: "tegut",
      tagline: "Gute Lebensmittel für jeden Tag!",
      colors: [
        { hex: "#38424A", role: "primary", occurrences: 40, areaWeight: 900, sampleUsage: "Dembrandt semantic primary" },
        { hex: "#E3ED55", role: "accent", occurrences: 11, areaWeight: 320, sampleUsage: "CTA fill" },
        { hex: "#FF661E", role: "accent", occurrences: 9, areaWeight: 280, sampleUsage: "Brand orange" },
        { hex: "#FFFFFF", role: "surface", occurrences: 30, areaWeight: 1200, sampleUsage: "Canvas" },
      ],
      typography: [
        { role: "display", family: "Barlow Condensed", weight: "700", size: "48px", lineHeight: "52px", letterSpacing: "0", sample: "ANGEBOTE DER WOCHE!" },
      ],
      buttons: [
        { variant: "ghost", label: "Menü", backgroundHex: "transparent", textHex: "#38424A", borderRadius: "0px", padding: "4px 8px", fontSize: "14px", fontWeight: "400", count: 42 },
        { variant: "primary", label: "Angebote entdecken", backgroundHex: "#E3ED55", textHex: "#38424A", borderRadius: "25px", padding: "12px 24px", fontSize: "15px", fontWeight: "700", count: 11 },
      ],
      spacing: { baseUnitPx: 8, borderRadii: ["0px 25px 25px 0px", "25px", "12px"] },
      designMd: "# tegut\nPrimary: #38424A",
    };

    const profile = extractedToBrandProfile(tegutLike);
    expect(profile.master.colors.find((c) => c.role === "primary")?.hex).toBe("#E3ED55");
    expect(profile.assets.find((a) => a.id.endsWith("-primary-button"))?.swatches?.[0]).toBe("#E3ED55");
    expect(profile.master.spacing.find((s) => s.token === "control-radius")?.value).toBe("25px");
    expect(profile.subLayers[0].rules.join(" ")).toContain("#FFFFFF");
    expect(profile.subLayers[0].rules.join(" ")).not.toContain("aligned with #38424A");
    expect(profile.master.intent.signals?.headingCase).toBe("Uppercase display");
    expect(profile.master.intent.voiceRules.join(" ")).not.toMatch(/avoid exclamation/i);
    expect(profile.designMd).toContain("#E3ED55");
    expect(profile.subLayers.map((s) => s.treePath)).toEqual(["/customer-web", "/social", "/internal-tooling"]);
    expect(profile.designMd).toContain("Anti-Slop Guidelines");
    expect(profile.designMd).toContain("### Social & Instagram (`/social`)");
  });

  test("derives /customer-web cleanly when sourceChannel is social (bidirectional IG -> Web)", () => {
    const profile = extractedToBrandProfile(SAMPLE_EXTRACTED, { sourceChannel: "social" });
    expect(profile.contextTree[0].contextHint).toContain("(social)");
    expect(profile.subLayers.some((s) => s.treePath === "/customer-web")).toBe(true);
    expect(profile.subLayers.some((s) => s.treePath === "/social")).toBe(true);
  });

  test("never elects pill radii (999px/9999px) as card-radius and avoids duplicate viewport % strings", () => {
    const profile = extractedToBrandProfile({
      ...SAMPLE_EXTRACTED,
      colors: [
        { hex: "#2F5D3A", role: "primary", occurrences: 8, areaWeight: 200, sampleUsage: "Dominant brand color (~14% viewport)", coveragePct: 14 },
      ],
      buttons: [
        { variant: "primary", label: "Order", backgroundHex: "#2F5D3A", textHex: "#FFFFFF", borderRadius: "999px", padding: "12px 24px", fontSize: "14px", fontWeight: "700", count: 4 },
      ],
      spacing: { baseUnitPx: 8, borderRadii: ["999px", "9999px", "12px"] },
    });
    expect(profile.master.spacing.find((s) => s.token === "card-radius")?.value).toBe("12px");
    expect(profile.master.colors[0].usage).toBe("Dominant brand color (~14% viewport)");
  });

  test("regenerates DESIGN.md on brand edits, serves SVG logo endpoints, and runs Brand Playground with MCP trace + Judge", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const gemini = new GeminiClient({ apiKey: "" });
    const deps = {
      store,
      rag,
      gemini,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    // 1. Editing primary color + voice spectrum axes immediately updates GET /design.md
    const finn = await store.getBrand("finn");
    expect(finn).not.toBeNull();
    const edited = structuredClone(finn!);
    edited.master.colors[3].hex = "#0055CC";
    edited.master.intent.signals = {
      ...edited.master.intent.signals,
      axes: [{ id: "formality", left: "Formal", right: "Casual", value: 2 }],
    };
    await store.saveBrand("finn", edited);

    const mdRes = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/finn/design.md"),
      new URL("https://qontext.example/api/brands/finn/design.md"),
      deps
    );
    const md = await mdRes!.text();
    expect(md).toContain("#0055CC");
    expect(md).toContain("Formal↔Casual 2/5");
    expect(md).toContain("https://qontext.example/api/brands/finn/logos/dark.svg");

    // 2. Logo SVG endpoint serves real image/svg+xml
    const logoRes = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/finn/logos/dark.svg"),
      new URL("https://qontext.example/api/brands/finn/logos/dark.svg"),
      deps
    );
    expect(logoRes?.status).toBe(200);
    expect(logoRes?.headers.get("Content-Type")).toContain("image/svg+xml");
    expect(await logoRes!.text()).toContain("<svg");

    // 3. Brand Playground runs MCP brief + RAG + compliance + judge (offline fallback mode)
    const pg = await runBrandPlayground(
      { brandId: "finn", prompt: "Fleet handover ops queue", treePath: "/internal-tooling", origin: "https://qontext.example" },
      { store, rag, gemini }
    );
    expect(pg.trace.some((t) => t.tool === "mcp.get_brand_brief")).toBe(true);
    expect(pg.trace.some((t) => t.tool === "mcp.retrieve_brand_assets")).toBe(true);
    expect(pg.baseline.totalViolations).toBeGreaterThan(0);
    expect(pg.qontext.totalViolations).toBe(0);
    expect(pg.qontext.judge.overallScore).toBeGreaterThanOrEqual(80);
  });
});

describe("BrandStore cold start", () => {
  test("getBrand waits for Firestore instead of serving the in-memory FINN seed", async () => {
    const stored = { ...structuredClone(SAMPLE_BRAND_PROFILES["existing-brand"]), id: "finn", images: [{ id: "img-1", url: "https://cdn.example/1.jpg", kind: "hero", alt: "x" }] };
    const fetchImpl = (async () => {
      await new Promise((r) => setTimeout(r, 20));
      return Response.json({ documents: [{ fields: { json: { stringValue: JSON.stringify(stored) } } }] });
    }) as unknown as typeof fetch;
    const store = new BrandStore({ projectId: "p", accessToken: "t", fetchImpl });
    const [a, b] = await Promise.all([store.getBrand("finn"), store.getBrand("finn")]);
    expect(a?.images?.length).toBe(1);
    expect(b?.images?.length).toBe(1);
  });
});

describe("PATCH /api/brands/:id Tone of Voice partial updates", () => {
  test("merges partial tone of voice fields (tagline, axes, ctaVerbs, voiceRules, avoid) and persists", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = {
      store,
      rag,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    const patchRes = await handleBrandRoute(
      new Request("http://localhost/api/brands/finn", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tone: {
            tagline: "Cars by subscription, zero hassle.",
            pronoun: "Du (informal)",
            ctaVerbs: ["Configure", "Subscribe", "Explore"],
            voiceRules: ["Keep headlines under 8 words", "Lead with clarity"],
            avoid: ["Corporate jargon", "Exclamation spam"],
            axes: [
              { id: "formality", left: "Formal", right: "Casual", value: 4 },
              { id: "directness", left: "Reserved", right: "Bold", value: 99 },
            ],
          },
        }),
      }),
      new URL("http://localhost/api/brands/finn"),
      deps
    );
    expect(patchRes?.status).toBe(200);
    const body = (await patchRes!.json()) as { profile: typeof SAMPLE_BRAND_PROFILES["existing-brand"] };
    expect(body.profile.master.tagline).toBe("Cars by subscription, zero hassle.");
    expect(body.profile.master.intent.toneSource).toBe("manual");
    expect(body.profile.master.intent.toneStatus).toBe("ready");
    expect(body.profile.master.intent.signals?.pronoun).toBe("Du (informal)");
    expect(body.profile.master.intent.signals?.ctaVerbs).toEqual(["Configure", "Subscribe", "Explore"]);
    expect(body.profile.master.intent.voiceRules).toEqual(["Keep headlines under 8 words", "Lead with clarity"]);
    expect(body.profile.master.intent.signals?.avoid).toEqual(["Corporate jargon", "Exclamation spam"]);
    expect(body.profile.master.intent.signals?.axes).toEqual([
      { id: "formality", left: "Formal", right: "Casual", value: 4 },
      { id: "directness", left: "Reserved", right: "Bold", value: 5 },
    ]);

    // Verify single-axis shortcut via /api/brands/:id/tone
    const axisRes = await handleBrandRoute(
      new Request("http://localhost/api/brands/finn/tone", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ axisUpdate: { id: "formality", value: 2 } }),
      }),
      new URL("http://localhost/api/brands/finn/tone"),
      deps
    );
    expect(axisRes?.status).toBe(200);
    const updated = await store.getBrand("finn");
    expect(updated?.master.intent.signals?.axes?.[0]?.value).toBe(2);
    expect(updated?.master.tagline).toBe("Cars by subscription, zero hassle.");
  });
});
