import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import { compileSchema, encodeBinarySchema, parseSchema } from "kiwi-schema";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { extractBrandFromFigFile } from "../../services/extractor/src/figFileExtract";
import { BrandRagService } from "../rag/service";
import { GcsAssetStore } from "../storage/gcs";
import { handleBrandRoute } from "./routes";
import { BrandStore } from "./store";

/** Minimal valid ZIP archive builder (DEFLATE method 8) for offline tests. */
function buildZip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    const compressed = new Uint8Array(deflateRawSync(entry.data));

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lfh, compressed);
    cdParts.push(cd);
    offset += lfh.length + compressed.length;
  }

  const cdSize = cdParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + eocd.length);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function makeFakePng(sizeBytes = 3200): Uint8Array {
  const buf = new Uint8Array(sizeBytes);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d], 0);
  return buf;
}

function makeFakeJpg(sizeBytes = 3200): Uint8Array {
  const buf = new Uint8Array(sizeBytes);
  buf.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01], 0);
  return buf;
}

const FIG_KIWI_SCHEMA_SRC = `
enum NodeType {
  DOCUMENT = 0;
  CANVAS = 1;
  FRAME = 2;
  COMPONENT = 3;
  COMPONENT_SET = 4;
  TEXT = 5;
  RECTANGLE = 6;
}
enum PaintType {
  SOLID = 0;
  GRADIENT_LINEAR = 1;
}
struct Color {
  float r;
  float g;
  float b;
  float a;
}
message Paint {
  PaintType type = 1;
  Color color = 2;
  float opacity = 3;
  bool visible = 4;
}
message FontName {
  string family = 1;
  string style = 2;
}
message TextData {
  string characters = 1;
}
message NodeChange {
  NodeType type = 1;
  string name = 2;
  bool visible = 3;
  Paint[] fillPaints = 4;
  Paint[] strokePaints = 5;
  FontName fontName = 6;
  float fontSize = 7;
  float cornerRadius = 8;
  TextData textData = 9;
}
message Message {
  NodeChange[] nodeChanges = 1;
}
`;

// Real Zstandard-compressed Kiwi message matching FIG_KIWI_SCHEMA_SRC (works on Bun 1.2.x without runtime zstd compressor).
const PRECOMPRESSED_ZSTD_DATA_B64 =
  "KLUv/WAHAK0GAMLMLi5AjZoDD0nCNotz/OSvAH7XMQro3j2FrQvB8wrwxpvLkDQW9Zz4+sjW/60bNSJT//+K6Z9dZTBvgZ3GdmyBlpysVGUCXw8WWB2L9j8EpBzXpipMrVfp5ThiIH0I+4j8FtN/qaSEHVJU1nYrGTQAbDwSgSYgXmhehNWlH4XlfBQW7SO/B/JxcAoEMjq0xoazGZi1/cRP4fg26L8ExkZExwHy2UQDGhz23bbQo6w1I+GDyoSv2RacCgzatgEIAAAZggh4mhXB4IBUgW9FjlSTAEGBAg==";

function buildSyntheticCanvasFig(useZstd: boolean): Uint8Array {
  const schema = parseSchema(FIG_KIWI_SCHEMA_SRC);
  const schemaBin = encodeBinarySchema(schema);
  const compiled = compileSchema(schema) as { encodeMessage: (msg: unknown) => Uint8Array };
  const dataBin = compiled.encodeMessage({
    nodeChanges: [
      {
        type: "COMPONENT",
        name: "Primary CTA Button",
        visible: true,
        fillPaints: [{ type: "SOLID", visible: true, opacity: 1, color: { r: 0.255, g: 0.169, b: 0.812, a: 1 } }],
        cornerRadius: 12,
      },
      {
        type: "COMPONENT_SET",
        name: "Button Variants",
        visible: true,
        // Figma purple component-set chrome (#9747FF) must be filtered out
        fillPaints: [{ type: "SOLID", visible: true, opacity: 1, color: { r: 0.592, g: 0.278, b: 1, a: 1 } }],
        cornerRadius: 5,
      },
      {
        type: "TEXT",
        name: "Hero Headline",
        visible: true,
        fillPaints: [{ type: "SOLID", visible: true, opacity: 1, color: { r: 0.067, g: 0.094, b: 0.153, a: 1 } }],
        fontName: { family: "Satoshi", style: "Bold" },
        fontSize: 40,
        textData: { characters: "Design Systems That Ship" },
      },
      {
        type: "TEXT",
        name: "Sticky Note",
        visible: true,
        // Sticky-note handwriting font must be filtered out
        fontName: { family: "Comic Sans", style: "Regular" },
        fontSize: 16,
      },
    ],
  });

  const schemaChunk = new Uint8Array(deflateRawSync(schemaBin));
  const dataChunk = useZstd
    ? new Uint8Array(Buffer.from(PRECOMPRESSED_ZSTD_DATA_B64, "base64"))
    : new Uint8Array(deflateRawSync(dataBin));

  const out = new Uint8Array(12 + 4 + schemaChunk.length + 4 + dataChunk.length);
  out.set(new TextEncoder().encode("fig-kiwi"), 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, 92, true);
  view.setUint32(12, schemaChunk.length, true);
  out.set(schemaChunk, 16);
  const secondOff = 16 + schemaChunk.length;
  view.setUint32(secondOff, dataChunk.length, true);
  out.set(dataChunk, secondOff + 4);
  return out;
}

async function createMinimalBrand(store: BrandStore, id: string) {
  const base = (await store.getBrand("finn")) as BrandSystemProfile;
  const minimal: BrandSystemProfile = {
    ...structuredClone(base),
    id,
    master: { ...structuredClone(base.master), brandName: id, colors: [], typography: [] },
    logos: {},
    images: [],
    fontStylesheetUrls: [],
    visualGuidelines: [],
  };
  await store.saveBrand(id, minimal);
}

describe("Multi-format Universal Dump (.fig, .html, .pptx, .docx)", () => {
  test("extractBrandFromFigFile decodes Zstd-compressed canvas.fig, filters Figma chrome, and detects extensionless images/*", () => {
    const canvasFig = buildSyntheticCanvasFig(true);
    const figZip = buildZip([
      { name: "canvas.fig", data: canvasFig },
      { name: "meta.json", data: new TextEncoder().encode(JSON.stringify({ file_name: "Nordic Mobility System" })) },
      { name: "images/a1b2c3d4e5f6070809", data: makeFakePng(4096) },
    ]);

    const parsed = extractBrandFromFigFile(figZip, { sourceName: "nordic.fig" });
    expect(parsed.brandName).toBe("Nordic Mobility System");
    expect(parsed.colors.some((c) => c.hex === "#412BCF")).toBe(true);
    expect(parsed.colors.some((c) => c.hex === "#9747FF")).toBe(false);
    expect(parsed.typography.some((t) => t.family === "Satoshi" && t.weight === "700")).toBe(true);
    expect(parsed.typography.some((t) => /comic sans/i.test(t.family))).toBe(false);
    expect(parsed.radii).toContain("12px");
    expect(parsed.componentNames).toContain("Primary CTA Button");
    expect(parsed.images).toHaveLength(1);
    expect(parsed.images[0].mimeType).toBe("image/png");
    expect(parsed.images[0].name.endsWith(".png")).toBe(true);
  });

  test("POST /api/brands/:id/sources ingests .fig, .html, .pptx, and .docx end-to-end into profile, GCS, and Brand RAG", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "" });
    await createMinimalBrand(store, "multi-doc-brand");

    const figZip = buildZip([
      { name: "canvas.fig", data: buildSyntheticCanvasFig(true) },
      { name: "images/998877665544332211", data: makeFakePng(4096) },
    ]);

    const pngB64 = Buffer.from(makeFakePng(2048)).toString("base64");
    const htmlContent = `<!doctype html>
<html>
<head>
  <title>Nordic Landing Spec</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;700&display=swap" />
  <style>
    :root { --brand-coral: #E85D4A; }
    body { font-family: "Space Grotesk", sans-serif; }
  </style>
</head>
<body>
  <header><svg class="brand-logo" viewBox="0 0 100 24"><rect width="100" height="24" fill="#111111"/></svg></header>
  <h1>Precision Electric Fleet</h1>
  <img src="data:image/png;base64,${pngB64}" />
</body>
</html>`;

    const pptxZip = buildZip([
      {
        name: "ppt/theme/theme1.xml",
        data: new TextEncoder().encode(`
          <a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:themeElements>
              <a:clrScheme name="Brand">
                <a:accent1><a:srgbClr val="00875A"/></a:accent1>
                <a:dk1><a:srgbClr val="101828"/></a:dk1>
              </a:clrScheme>
              <a:fontScheme name="BrandFonts">
                <a:majorFont><a:latin typeface="Instrument Sans"/></a:majorFont>
                <a:minorFont><a:latin typeface="Plus Jakarta Sans"/></a:minorFont>
              </a:fontScheme>
            </a:themeElements>
          </a:theme>`),
      },
      {
        name: "ppt/slides/slide1.xml",
        data: new TextEncoder().encode(`<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>Always use daylight documentary photography with authentic grain.</a:t></p:sld>`),
      },
      { name: "ppt/media/hero-slide.jpg", data: makeFakeJpg(4096) },
    ]);

    const docxZip = buildZip([
      {
        name: "word/document.xml",
        data: new TextEncoder().encode(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Tone of voice: concise, warm, active sentences. Accent #F59E0B.</w:t></w:r></w:p></w:body></w:document>`),
      },
      { name: "word/media/editorial.png", data: makeFakePng(3600) },
    ]);

    const form = new FormData();
    form.append("files", new File([figZip], "design-system.fig", { type: "application/octet-stream" }));
    form.append("files", new File([htmlContent], "landing-reference.html", { type: "text/html" }));
    form.append("files", new File([pptxZip], "brand-deck.pptx", { type: "application/octet-stream" }));
    form.append("files", new File([docxZip], "voice-guide.docx", { type: "application/octet-stream" }));

    const res = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/multi-doc-brand/sources", { method: "POST", body: form }),
      new URL("https://qontext.example/api/brands/multi-doc-brand/sources"),
      {
        store,
        rag,
        assetStore,
        jsonHeaders: () => ({ "Content-Type": "application/json" }),
        securityHeaders: {},
      }
    );

    expect(res?.status).toBe(201);
    const body = (await res!.json()) as {
      ingested: number;
      addedImages: number;
      sources: { kind: string; name: string; extractedImageCount?: number }[];
      profile: BrandSystemProfile;
    };

    // 4 parent documents + 4 extracted embedded images = 8 ingested records
    expect(body.addedImages).toBe(4);
    expect(body.sources.some((s) => s.kind === "figma" && s.extractedImageCount === 1)).toBe(true);
    expect(body.sources.some((s) => s.kind === "html" && s.extractedImageCount === 1)).toBe(true);
    expect(body.sources.filter((s) => s.kind === "office")).toHaveLength(2);

    // Colors merged from .fig (#412BCF), .html (#E85D4A), .pptx (#00875A), .docx (#F59E0B)
    const hexes = body.profile.master.colors.map((c) => c.hex);
    expect(hexes).toContain("#412BCF");
    expect(hexes).toContain("#E85D4A");
    expect(hexes).toContain("#00875A");
    expect(hexes).toContain("#F59E0B");

    // Typography & webfont stylesheets merged
    const families = body.profile.master.typography.map((t) => t.family);
    expect(families).toContain("Satoshi");
    expect(body.profile.fontStylesheetUrls?.some((u) => u.includes("fonts.googleapis.com"))).toBe(true);

    // Inline SVG logo populated from HTML because brand had no logo yet
    expect(body.profile.logos?.onLight?.svgMarkup).toContain("<svg");

    // Guidelines captured from all sources
    const joinedGuides = (body.profile.visualGuidelines ?? []).join(" | ");
    expect(joinedGuides).toContain("Primary CTA Button");
    expect(joinedGuides).toContain("Precision Electric Fleet");
    expect(joinedGuides).toContain("daylight documentary photography");
    expect(joinedGuides).toContain("concise, warm, active");
  });
});
