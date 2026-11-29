import { describe, expect, it } from "bun:test";
import { extractedToBrandProfile, serializeProfileToDesignMd } from "../../../infra/brands/bridge";
import {
  parseFigmaDocumentToBrandData,
  parseFigmaFileKey,
  parseFigmaNodeId,
  runFigmaExtraction,
} from "./figmaConnector";
import { runInstagramGraphExtraction } from "./socialConnector";
import { parseTokensJsonToBrandData } from "./tokensConnector";
import {
  extractBrandFromPdf,
  extractFontsFromPdfText,
  extractHexColorsFromText,
  pdfExtractionToBrandData,
} from "./pdfExtract";

describe("Figma File Connector", () => {
  it("parses Figma file/design URLs and raw file keys, rejecting invalid values", () => {
    expect(parseFigmaFileKey("https://www.figma.com/design/AbCdEf123456/Acme-Design-System?node-id=0-1")).toBe("AbCdEf123456");
    expect(parseFigmaFileKey("https://www.figma.com/file/XyZ987654321/Brand")).toBe("XyZ987654321");
    expect(parseFigmaFileKey("RawKey12345678")).toBe("RawKey12345678");
    expect(() => parseFigmaFileKey("https://example.com/not-figma")).toThrow();
  });

  it("extracts deterministic colors, variables, typography, buttons, constraints, and converts to BrandSystemProfile", async () => {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/variables/local")) {
        return new Response(
          JSON.stringify({
            meta: {
              variables: {
                v1: { name: "color/brand/primary", resolvedType: "COLOR", valuesByMode: { m1: { r: 1, g: 0.4, b: 0.12 } } },
                v2: { name: "radius/button", resolvedType: "FLOAT", valuesByMode: { m1: 10 } },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          name: "NordicBio Design System",
          document: {
            id: "0:0",
            type: "DOCUMENT",
            children: [
              {
                id: "1:1",
                name: "Canvas",
                type: "FRAME",
                fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }],
                children: [
                  {
                    id: "1:2",
                    name: "Display Title",
                    type: "TEXT",
                    characters: "ORGANIC NORDIC CRAFT",
                    fills: [{ type: "SOLID", color: { r: 0.1, g: 0.14, b: 0.12 } }],
                    style: { fontFamily: "Space Grotesk", fontWeight: 700, fontSize: 44, lineHeightPx: 50 },
                  },
                  {
                    id: "1:3",
                    name: "Primary Button",
                    type: "COMPONENT",
                    cornerRadius: 10,
                    paddingTop: 12,
                    paddingLeft: 24,
                    absoluteBoundingBox: { width: 160, height: 44 },
                    fills: [{ type: "SOLID", color: { r: 1, g: 0.4, b: 0.12 } }],
                    children: [
                      {
                        id: "1:4",
                        name: "Label",
                        type: "TEXT",
                        characters: "Explore",
                        fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }],
                        style: { fontFamily: "Inter", fontWeight: 600, fontSize: 15 },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const extracted = await runFigmaExtraction(
      { fileUrlOrKey: "https://www.figma.com/design/NordicBioKey99/NordicBio" },
      "figd_test_token",
      mockFetch
    );

    expect(extracted.extractorEngine).toBe("figma");
    expect(extracted.brandName).toBe("NordicBio");
    expect(extracted.colors.some((c) => c.hex === "#FF661F" && c.role === "primary")).toBe(true);
    expect(extracted.typography.some((t) => t.family === "Space Grotesk" && t.role === "display")).toBe(true);
    expect(extracted.buttons[0]?.backgroundHex).toBe("#FF661F");
    expect(extracted.constraints?.controlHeight).toEqual({ min: 44, max: 44 });
    expect(extracted.constraints?.controlRadius).toEqual({ min: 10, max: 10 });

    const profile = extractedToBrandProfile(extracted, { sourceChannel: "figma" });
    expect(profile.contextTree[0].contextHint).toContain("(figma)");
    expect(profile.subLayers.map((s) => s.treePath)).toEqual(["/customer-web", "/social", "/internal-tooling"]);
  });

  it("resolves Figma VARIABLE_ALIAS chains deterministically", () => {
    const data = parseFigmaDocumentToBrandData(
      "AliasKey1234",
      { name: "AliasBrand" },
      {
        variables: {
          meta: {
            variables: {
              "var-prim": { name: "primitive/orange", resolvedType: "COLOR", valuesByMode: { m1: { r: 1, g: 0.4, b: 0.12 } } },
              "var-sem": { name: "semantic/primary", resolvedType: "COLOR", valuesByMode: { m1: { type: "VARIABLE_ALIAS", id: "var-prim" } } },
            },
          },
        },
      }
    );
    expect(data.colors.some((c) => c.hex === "#FF661F" && c.role === "primary")).toBe(true);
  });

  it("handles empty document gracefully", () => {
    const empty = parseFigmaDocumentToBrandData("EmptyKey1234", { name: "Minimal" });
    expect(empty.brandName).toBe("Minimal");
    expect(empty.extractorEngine).toBe("figma");
  });

  it("filters Figma purple chrome & sticky-note fonts, exports SVG wordmarks, and surfaces componentSets in DESIGN.md", async () => {
    expect(parseFigmaNodeId("https://www.figma.com/design/Key12345678/File?node-id=43303-54763")).toBe("43303:54763");

    const svgPayload = '<svg width="150" height="10" viewBox="0 0 150 10"><path fill="#010205" d="M0 0h150v10H0z"/></svg>';
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/variables/local")) return new Response("{}", { status: 403 });
      if (url.includes("/v1/images/")) {
        return new Response(JSON.stringify({ images: { "10:9": "https://cdn.example.test/wordmark.svg" } }), { status: 200 });
      }
      if (url.includes("cdn.example.test/wordmark.svg")) {
        return new Response(svgPayload, { status: 200 });
      }
      if (url.includes("/nodes?ids=")) {
        return new Response(
          JSON.stringify({
            nodes: {
              "10:1": {
                document: {
                  id: "10:1",
                  name: "Patterns",
                  type: "CANVAS",
                  children: [
                    {
                      id: "10:2",
                      name: "header-pattern",
                      type: "COMPONENT_SET",
                      strokes: [{ type: "SOLID", color: { r: 0.592, g: 0.278, b: 1 } }],
                      children: [
                        {
                          id: "10:3",
                          name: "theme=light",
                          type: "COMPONENT",
                          fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }],
                          children: [
                            {
                              id: "10:9",
                              name: "wordmark",
                              type: "INSTANCE",
                              absoluteBoundingBox: { width: 150, height: 10 },
                            },
                            {
                              id: "10:10",
                              name: "Headline",
                              type: "TEXT",
                              characters: "Performance crafted",
                              fills: [{ type: "SOLID", color: { r: 0.004, g: 0.008, b: 0.02 } }],
                              style: { fontFamily: "Porsche Next", fontWeight: 400, fontSize: 48, lineHeightPx: 56 },
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          name: "Marketing Templates (Community)",
          componentSets: {
            "10:2": { name: "header-pattern", description: "Global top navigation" },
          },
          document: {
            id: "0:0",
            type: "DOCUMENT",
            children: [
              {
                id: "1:0",
                name: "About",
                type: "CANVAS",
                children: [
                  {
                    id: "1:1",
                    name: "Note",
                    type: "TEXT",
                    characters: "read before start designing",
                    style: { fontFamily: "Covered By Your Grace", fontWeight: 400, fontSize: 175 },
                  },
                ],
              },
              { id: "10:1", name: "Patterns", type: "CANVAS", children: [{ id: "10:2", name: "header-pattern", type: "COMPONENT_SET" }] },
            ],
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const extracted = await runFigmaExtraction(
      { fileUrlOrKey: "https://www.figma.com/design/PorscheKey123/Marketing-Templates?node-id=10-1" },
      "figd_test",
      mockFetch
    );

    expect(extracted.brandName).toContain("Porsche");
    expect(extracted.colors.some((c) => c.hex === "#9747FF")).toBe(false);
    expect(extracted.typography.some((t) => t.family === "Porsche Next")).toBe(true);
    expect(extracted.typography.some((t) => t.family === "Covered By Your Grace")).toBe(false);
    expect(extracted.logos.onLight?.svgMarkup).toContain("<svg");
    expect(extracted.logos.onDark?.svgMarkup).toContain("#FFFFFF");
    expect(extracted.patternComponents?.[0]?.name).toBe("header-pattern");
    expect(extracted.patternComponents?.[0]?.variants).toContain("theme=light");

    const profile = extractedToBrandProfile(extracted, { sourceChannel: "figma" });
    const designMd = serializeProfileToDesignMd(profile);
    expect(designMd).toContain("## Component & Pattern Library (1)");
    expect(designMd).toContain("header-pattern");
    expect(designMd).toContain("theme=light");
  });
});

describe("Tokens Studio / W3C DTCG JSON Connector", () => {
  it("resolves {alias.path} references and extracts colors, composite typography, spacing & radii", () => {
    const tokens = {
      global: {
        color: {
          orange: { $type: "color", $value: "#ff661e" },
          canvas: { $type: "color", $value: "#ffffff" },
          ink: { $type: "color", $value: "#1a1a1a" },
        },
        radius: {
          button: { $type: "borderRadius", $value: "12px" },
        },
      },
      semantic: {
        brand: {
          primary: { $type: "color", $value: "{global.color.orange}" },
          background: { $type: "color", $value: "{global.color.canvas}" },
          text: { $type: "color", $value: "{global.color.ink}" },
        },
        typography: {
          display: {
            $type: "typography",
            $value: { fontFamily: "Space Grotesk", fontWeight: "700", fontSize: "48px", lineHeight: "52px" },
          },
        },
      },
    };

    const extracted = parseTokensJsonToBrandData(tokens, { brandName: "StudioBrand", sourceName: "tokens.json" });
    expect(extracted.extractorEngine).toBe("tokens-json");
    expect(extracted.colors.some((c) => c.hex === "#FF661E" && c.role === "primary")).toBe(true);
    expect(extracted.colors.some((c) => c.hex === "#FFFFFF" && c.role === "background")).toBe(true);
    expect(extracted.typography.some((t) => t.family === "Space Grotesk" && t.role === "display")).toBe(true);
    expect(extracted.spacing.borderRadii).toContain("12px");

    const profile = extractedToBrandProfile(extracted, { sourceChannel: "figma" });
    expect(profile.subLayers.map((s) => s.treePath)).toEqual(["/customer-web", "/social", "/internal-tooling"]);
  });
});

describe("Instagram Graph Connector", () => {
  it("extracts profile handle, caption voice, and post imagery via official Graph API", async () => {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/me?")) {
        return new Response(JSON.stringify({ id: "17841", username: "nordicbio", name: "NordicBio" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          data: [
            { id: "m1", media_type: "IMAGE", media_url: "https://cdn.example/ig1.jpg", caption: "FRESH HARVEST WEEK!", permalink: "https://instagram.com/p/1" },
            { id: "m2", media_type: "VIDEO", thumbnail_url: "https://cdn.example/ig2.jpg", caption: "Behind the roast", permalink: "https://instagram.com/p/2" },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const extracted = await runInstagramGraphExtraction({ platform: "instagram", limit: 4 }, "ig_oauth_test", mockFetch);
    expect(extracted.extractorEngine).toBe("instagram-graph");
    expect(extracted.brandName).toBe("NordicBio");
    expect(extracted.images.length).toBe(2);
    expect(extracted.tagline).toContain("FRESH HARVEST WEEK!");
  });

  it("rejects missing token before hitting network", async () => {
    await expect(runInstagramGraphExtraction({ platform: "instagram" }, "")).rejects.toThrow(/token is required/i);
  });
});

describe("Universal PDF Brandbook Extractor", () => {
  it("extracts HEX, RGB, CMYK colors, typography families, and compact cover logo candidates from PDFs", () => {
    const sampleText = `
      Nordic Craft Brand Guidelines 2026
      Primary Color: #005186
      Secondary RGB: rgb(255, 102, 30)
      Print Accent: C: 0 M: 100 Y: 100 K: 0
      Primary Font: Space Grotesk
      Body Font: Inter
    `;
    const colors = extractHexColorsFromText(sampleText);
    expect(colors).toContain("#005186");
    expect(colors).toContain("#FF661E");
    expect(colors).toContain("#FF0000");

    const fonts = extractFontsFromPdfText(sampleText);
    expect(fonts).toContain("Space Grotesk");
    expect(fonts).toContain("Inter");

    const brand = pdfExtractionToBrandData(
      {
        brandName: "Nordic Craft",
        totalPages: 4,
        text: sampleText,
        colors,
        fonts,
        images: [
          {
            id: "pdf-p1-img-1",
            page: 1,
            width: 320,
            height: 96,
            channels: 4,
            mimeType: "image/png",
            dataUri: "data:image/png;base64,iVBORw0KGgo=",
            byteLength: 2048,
          },
          {
            id: "pdf-p2-img-2",
            page: 2,
            width: 1200,
            height: 800,
            channels: 3,
            mimeType: "image/png",
            dataUri: "data:image/png;base64,iVBORw0KGgo=",
            byteLength: 40000,
          },
        ],
        durationMs: 12,
      },
      { sourceName: "nordic-craft.pdf" }
    );

    expect(brand.colors.some((c) => c.hex === "#005186" && c.role === "primary")).toBe(true);
    expect(brand.typography.some((t) => t.family === "Space Grotesk" && t.role === "heading")).toBe(true);
    expect(brand.typography.some((t) => t.family === "Inter" && t.role === "body")).toBe(true);
    expect(brand.logos.onLight?.dataUri).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(brand.images.length).toBe(1);
    expect(brand.designMd).toContain("Space Grotesk");
  });

  it("parses a real minimal PDF end-to-end via unpdf without throwing on cleanup", async () => {
    const stream = "BT /F1 18 Tf 20 120 Td (Acme Brandbook Primary #E20612 Secondary #0D5287) Tj ET\n";
    const objs = [
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
      `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
      "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /ABCDEE+Montserrat-Bold >>\nendobj\n",
    ];
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [];
    for (const o of objs) {
      offsets.push(pdf.length);
      pdf += o;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

    const extracted = await extractBrandFromPdf(new TextEncoder().encode(pdf), { brandName: "Acme PDF" });
    expect(extracted.brandName).toBe("Acme PDF");
    expect(extracted.totalPages).toBe(1);
    expect(extracted.colors).toContain("#E20612");
    expect(extracted.colors).toContain("#0D5287");
  });
});
