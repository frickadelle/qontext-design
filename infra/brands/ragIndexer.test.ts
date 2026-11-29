import { describe, expect, test } from "bun:test";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { handleMcpRequest } from "../mcp/handler";
import { BrandRagService } from "../rag/service";
import { buildProfileRagAssets, indexBrandProfileInRag } from "./ragIndexer";
import { BrandStore } from "./store";

function makeLookAndFeelProfile(): BrandSystemProfile {
  return {
    id: "nordic-roast",
    updatedAt: "2026-11-29T00:00:00Z",
    track: "existing-brand",
    sourceSummary: "nordicroast.example",
    contextTree: [{ id: "root", label: "Nordic Roast", path: "/", kind: "root" }],
    master: {
      brandName: "Nordic Roast",
      tagline: "Light-roasted specialty coffee from Oslo.",
      completenessScore: 90,
      intent: {
        targetAudience: "Specialty coffee drinkers",
        brandValues: ["Craft", "Transparency"],
        toneKeywords: ["Warm", "Direct"],
        voiceRules: ["State roast date and origin clearly", "Never use hype words"],
        signals: { pronoun: "You-focused", headingCase: "Sentence case", ctaVerbs: ["Explore", "Brew"] },
      },
      colors: [
        { name: "Roast Amber", role: "primary", hex: "#C86D2D", usage: "Primary CTAs and highlights" },
        { name: "Oat Paper", role: "background", hex: "#F7F3EC", usage: "Warm light canvas" },
      ],
      typography: [
        { role: "Heading", family: "Fraunces", weight: "600", size: "40px", lineHeight: "1.15", sample: "Nordic Roast" },
        { role: "Body", family: "Plus Jakarta Sans", weight: "400", size: "16px", lineHeight: "1.5", sample: "Single origin." },
      ],
      spacing: [
        { token: "base-unit", value: "4px", usage: "Grid" },
        { token: "control-radius", value: "10px", usage: "Buttons and inputs" },
      ],
      gaps: [],
    },
    subLayers: [
      {
        id: "social",
        name: "Social & Instagram",
        treePath: "/social",
        contextHint: "Instagram 4:5",
        goal: "Zero web chrome, pure editorial coffee stories",
        formats: ["Instagram 4:5"],
        inheritedFromMaster: ["Colors", "Typography"],
        overrides: [{ property: "Display scale", masterValue: "40px", layerValue: "56px bold", reason: "Mobile feed legibility" }],
        rules: ["Never render web navbars on social slides"],
      },
      {
        id: "internal-tooling",
        name: "Internal Tooling",
        treePath: "/internal-tooling",
        contextHint: "Roastery Ops",
        goal: "Compact batch-tracking tables",
        inheritedFromMaster: ["Colors"],
        overrides: [{ property: "Control height", masterValue: "40px", layerValue: "28px", reason: "Dense operator tables" }],
        rules: ["Use tabular numerals for roast weights"],
      },
    ],
    logos: {
      onDark: { surface: "dark", svgMarkup: "<svg/>" },
      onLight: { surface: "light", svgMarkup: "<svg/>" },
    },
    assets: [],
  };
}

describe("Complete Look & Feel RAG indexing", () => {
  test("emits compact master chunks for colors, typography/fonts, spacing, voice, logos, and scoped sub-layers", async () => {
    const profile = makeLookAndFeelProfile();
    const docs = buildProfileRagAssets(profile);
    const ids = docs.map((d) => d.id);
    expect(ids).toEqual([
      "master-colors",
      "master-typography",
      "master-spacing",
      "master-voice",
      "master-logos",
      "surface-social",
      "surface-internal-tooling",
    ]);

    const typo = docs.find((d) => d.id === "master-typography")!;
    expect(typo.description).toContain("Fraunces");
    expect(typo.description).toContain("Plus Jakarta Sans");
    expect(typo.specCode).toContain("/api/brands/nordic-roast/tokens.css");

    const colors = docs.find((d) => d.id === "master-colors")!;
    expect(colors.description).toContain("#C86D2D");
    expect(colors.specCode).toContain("--brand-roast-amber: #C86D2D");

    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    await store.saveBrand(profile.id, profile);
    await indexBrandProfileInRag(rag, profile);

    // MCP retrieve_brand_assets surfaces fonts, colors, logos, and scoped surface rules cleanly
    const fontRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "retrieve_brand_assets", arguments: { brandId: "nordic-roast", query: "heading font Fraunces typography css" } },
      },
      { store, rag }
    )) as { result: { content: { text: string }[] } };
    expect(fontRes.result.content[0].text).toContain("master-typography");
    expect(fontRes.result.content[0].text).toContain("Fraunces");

    const logoRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "retrieve_brand_assets", arguments: { brandId: "nordic-roast", query: "official dark logo polarity svg" } },
      },
      { store, rag }
    )) as { result: { content: { text: string }[] } };
    expect(logoRes.result.content[0].text).toContain("master-logos");

    // Audience isolation: querying /social gets surface-social and NEVER leaks surface-internal-tooling
    const socialRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "retrieve_brand_assets", arguments: { brandId: "nordic-roast", query: "surface layout rules", treePath: "/social" } },
      },
      { store, rag }
    )) as { result: { content: { text: string }[] } };
    expect(socialRes.result.content[0].text).toContain("surface-social");
    expect(socialRes.result.content[0].text).not.toContain("surface-internal-tooling");
  });
});
