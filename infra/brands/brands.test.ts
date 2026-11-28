import { describe, expect, test } from "bun:test";
import { buildAgentPrompt } from "../../apps/web/src/lib/brandExports";
import type { ExtractedBrandData } from "../../packages/schema/src/index";
import { BrandRagService } from "../rag/service";
import { extractedToBrandProfile, serializeProfileToDesignMd } from "./bridge";
import { handleBrandRoute } from "./routes";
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
});
