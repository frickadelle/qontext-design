import { describe, expect, it } from "bun:test";
import type { ExtractedBrandData, ExtractedLogo } from "@qontext/schema";
import {
  applyGeminiLogoDecision,
  parseGeminiLogoDecision,
  pickLogoCandidatesForVision,
  selectLogosWithGemini,
} from "./logoSelector";

function makeLogo(overrides: Partial<ExtractedLogo> & { id: string }): ExtractedLogo {
  return {
    kind: "svg",
    surface: "light",
    placement: "header",
    sourceUrl: "https://www.meiller.com/assets/logo.svg",
    pageUrl: "https://www.meiller.com/",
    width: 140,
    height: 36,
    ...overrides,
  };
}

function makeBaseExtracted(logos: ExtractedLogo[]): ExtractedBrandData {
  return {
    url: "https://www.meiller.com/",
    domain: "meiller.com",
    brandName: "MEILLER",
    tagline: "Kipper & Aufbauten",
    extractedAt: "2026-11-28T22:00:00.000Z",
    durationMs: 1200,
    pagesCrawled: [],
    logos: {
      onLight: logos[0],
      all: logos,
    },
    colors: [],
    typography: [],
    buttons: [],
    spacing: { baseUnitPx: 8, borderRadii: ["6px"] },
    images: [],
    confidence: 80,
    questions: [
      {
        id: "q-internal-theme",
        field: "internal_tooling_theme",
        question: "Internal theme?",
        reason: "Light site",
        options: [{ label: "Dark", value: "dark-compact" }],
      },
    ],
  };
}

describe("Gemini Vision logo selector", () => {
  it("selects the real company header SVG and rejects a TÜV certification badge", async () => {
    const meillerLogo = makeLogo({
      id: "logo-1",
      kind: "svg",
      placement: "header",
      alt: "MEILLER Kipper",
      sourceUrl: "https://www.meiller.com/fileadmin/meiller_logo.svg",
      svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 36"><path fill="#111" d="M0 0h140v36H0z"/></svg>',
    });
    const tuevBadge = makeLogo({
      id: "logo-2",
      kind: "image",
      placement: "header",
      alt: "TÜV Süd Zertifiziert",
      imageUrl: "https://www.meiller.com/assets/tuev-sued.png",
      sourceUrl: "https://www.meiller.com/assets/tuev-sued.png",
      dataUri: "data:image/png;base64,iVBORw0KGgo=",
    });

    const captured: { url: string; apiKey: string | null; partsCount: number }[] = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body || "{}")) as {
        contents?: { parts?: unknown[] }[];
      };
      captured.push({
        url,
        apiKey: headers.get("x-goog-api-key"),
        partsCount: body.contents?.[0]?.parts?.length ?? 0,
      });

      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    onLightLogoId: "logo-1",
                    onDarkLogoId: null,
                    markLogoId: null,
                    rejectedIds: ["logo-2"],
                    confidence: 0.97,
                    reason: "logo-1 is the MEILLER header wordmark; logo-2 is a third-party TÜV seal.",
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as typeof fetch;

    const selected = await selectLogosWithGemini(
      {
        brandName: "MEILLER",
        domain: "meiller.com",
        pageTitle: "MEILLER Kipper",
        headerScreenshotBase64: "dGVzdA==",
        candidates: [
          { logo: meillerLogo, previewBase64: "iVBORw0KGgo=", previewMimeType: "image/png" },
          { logo: tuevBadge, previewBase64: "iVBORw0KGgo=", previewMimeType: "image/png" },
        ],
      },
      { apiKey: "test-gemini-key", fetchImpl: mockFetch }
    );

    expect(selected).not.toBeNull();
    expect(captured).toHaveLength(1);
    expect(captured[0]!.apiKey).toBe("test-gemini-key");
    // Prompt text + header label/image + 2x (candidate label/image) = 7 parts
    expect(captured[0]!.partsCount).toBe(7);

    const updated = applyGeminiLogoDecision(
      makeBaseExtracted([tuevBadge, meillerLogo]),
      selected!.decision,
      selected!.model
    );

    expect(updated.logos.onLight?.id).toBe("logo-1");
    expect(updated.logos.onDark).toBeUndefined();
    expect(updated.logos.all.map((l) => l.id)).toEqual(["logo-1"]);
    expect(updated.logos.verification).toEqual({
      verifiedBy: "gemini-vision",
      model: selected!.model,
      confidence: 0.97,
      reason: "logo-1 is the MEILLER header wordmark; logo-2 is a third-party TÜV seal.",
      rejectedCount: 1,
    });
    expect(updated.questions.some((q) => q.field === "dark_logo")).toBe(true);
    expect(updated.questions.some((q) => q.field === "internal_tooling_theme")).toBe(true);
  });

  it("clears extracted logos and surfaces upload prompt when Gemini rejects all candidates (e.g. only TÜV found)", () => {
    const tuevBadge = makeLogo({
      id: "logo-tuv",
      kind: "image",
      placement: "footer",
      alt: "TÜV Rheinland",
    });

    const updated = applyGeminiLogoDecision(
      makeBaseExtracted([tuevBadge]),
      {
        onLightLogoId: null,
        onDarkLogoId: null,
        markLogoId: null,
        rejectedIds: ["logo-tuv"],
        confidence: 0.94,
        reason: "Only a third-party TÜV certification badge was found, not the company logo.",
      },
      "gemini-3.8-flash"
    );

    expect(updated.logos.onLight).toBeUndefined();
    expect(updated.logos.onDark).toBeUndefined();
    expect(updated.logos.all).toEqual([]);
    expect(updated.logos.verification?.verifiedBy).toBe("gemini-vision");
    expect(updated.logos.verification?.rejectedCount).toBe(1);
    expect(updated.questions.some((q) => q.id === "q-missing-logos")).toBe(true);
  });

  it("falls back to gemini-flash-latest on 404 and returns null cleanly when unconfigured or hallucinated", async () => {
    const candidate = makeLogo({ id: "logo-1" });
    const noKey = await selectLogosWithGemini(
      { brandName: "FINN", domain: "finn.com", candidates: [{ logo: candidate }] },
      { apiKey: "" }
    );
    expect(noKey).toBeNull();

    const hallucinated = parseGeminiLogoDecision(
      JSON.stringify({ onLightLogoId: "logo-999", onDarkLogoId: null, rejectedIds: [] }),
      new Set(["logo-1"])
    );
    expect(hallucinated).toBeNull();

    const requested: string[] = [];
    const fallbackFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      requested.push(url);
      if (requested.length === 1) {
        return Response.json({ error: { message: "Not found" } }, { status: 404 });
      }
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    onLightLogoId: "logo-1",
                    onDarkLogoId: "logo-1",
                    markLogoId: null,
                    rejectedIds: [],
                    confidence: 0.92,
                    reason: "Verified header logo.",
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as typeof fetch;

    const result = await selectLogosWithGemini(
      { brandName: "FINN", domain: "finn.com", candidates: [{ logo: candidate }] },
      { apiKey: "test-key", fetchImpl: fallbackFetch }
    );
    expect(requested).toHaveLength(2);
    expect(result?.model).toBe("gemini-flash-latest");
    expect(result?.decision.onLightLogoId).toBe("logo-1");
  });

  it("prioritizes header SVGs and images ahead of footer and favicon candidates", () => {
    const favicon = makeLogo({ id: "fav", kind: "favicon", placement: "meta" });
    const footerImg = makeLogo({ id: "foot", kind: "image", placement: "footer" });
    const headerPng = makeLogo({ id: "hdr-png", kind: "image", placement: "header" });
    const headerSvg = makeLogo({ id: "hdr-svg", kind: "svg", placement: "header" });

    const ordered = pickLogoCandidatesForVision({
      mark: favicon,
      all: [favicon, footerImg, headerPng, headerSvg],
    });
    expect(ordered.map((l) => l.id)).toEqual(["hdr-svg", "hdr-png", "foot", "fav"]);
  });
});
