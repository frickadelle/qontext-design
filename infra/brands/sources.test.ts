import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { GeminiClient } from "../ai/gemini";
import { BrandRagService } from "../rag/service";
import { GcsAssetStore } from "../storage/gcs";
import { extractZipEntries } from "../storage/zip";
import { analyzeBrandPhotos, isSafePublicImageUrl } from "./photoContext";
import { handleBrandRoute } from "./routes";
import { resolvePublicOrigin } from "./sources";
import { BrandStore } from "./store";

const SAMPLE_JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const SAMPLE_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

/** Minimal valid ZIP builder (DEFLATE method 8) for offline ZIP ingestion tests. */
function buildTestZip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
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
    lv.setUint16(8, 8, true); // DEFLATE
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

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

describe("GCS Asset Storage, ZIP extraction & Universal Brand Sources", () => {
  test("extractZipEntries unpacks deflated files and skips __MACOSX and traversal paths", () => {
    const zip = buildTestZip([
      { name: "brand/hero.jpg", data: SAMPLE_JPG },
      { name: "__MACOSX/brand/._hero.jpg", data: SAMPLE_JPG },
      { name: "../evil.jpg", data: SAMPLE_JPG },
      { name: "brand/product.png", data: SAMPLE_PNG },
    ]);
    const entries = extractZipEntries(zip);
    expect(entries.map((e) => e.name)).toEqual(["brand/hero.jpg", "brand/product.png"]);
    expect(entries[0].data).toEqual(SAMPLE_JPG);
    expect(entries[1].data).toEqual(SAMPLE_PNG);
  });

  test("GcsAssetStore uploads via GCS JSON API when token is present and falls back locally offline", async () => {
    const uploads: string[] = [];
    const store = new GcsAssetStore({
      bucket: "test-bucket",
      accessToken: "fake-token",
      fetchImpl: (async (url: string) => {
        uploads.push(url);
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    const put = await store.putObject("brands/finn/raw/abc.jpg", SAMPLE_JPG, "image/jpeg");
    expect(put.mode).toBe("gcs");
    expect(put.gcsUri).toBe("gs://test-bucket/brands/finn/raw/abc.jpg");
    expect(uploads[0]).toContain("storage.googleapis.com/upload/storage/v1/b/test-bucket/o");

    const got = await store.getObject(put.gcsUri);
    expect(got?.contentType).toBe("image/jpeg");
    expect(got?.data).toEqual(SAMPLE_JPG);
  });

  test("POST /api/brands/:id/sources ingests images + ZIP, deduplicates by SHA-256, serves /media, and labels via GCS without base64 bloat", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "" });
    const geminiCalls: number[] = [];
    const gemini = new GeminiClient({
      apiKey: "test-key",
      fetchImpl: (async () => {
        geminiCalls.push(1);
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        photos: [
                          { index: 0, role: "lifestyle", subject: "SUV by lake", description: "Warm dusk", tags: ["suv"] },
                          { index: 1, role: "product", subject: "Studio car", description: "Clean side", tags: ["car"] },
                        ],
                        style: {
                          summary: "Warm daylight automotive photography.",
                          lighting: "Golden hour",
                          color: "Warm neutrals",
                          composition: "Wide open sky",
                          people: "Smart casual",
                          settings: "Lakeside",
                          mood: "Effortless",
                          avoid: ["harsh flash"],
                          generationPrompt: "Warm daylight automotive lifestyle photo.",
                        },
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const deps = {
      store,
      rag,
      gemini,
      assetStore,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    const form = new FormData();
    form.append("files", new File([SAMPLE_JPG], "hero-lake.jpg", { type: "image/jpeg" }));
    // Duplicate of hero-lake.jpg with a different filename -> must dedup by SHA-256!
    form.append("files", new File([SAMPLE_JPG], "hero-lake-copy.jpg", { type: "image/jpeg" }));
    // ZIP containing one new PNG and one duplicate JPG
    const zipBytes = buildTestZip([
      { name: "pack/studio-car.png", data: SAMPLE_PNG },
      { name: "pack/dup.jpg", data: SAMPLE_JPG },
    ]);
    form.append("files", new File([zipBytes], "brand-pack.zip", { type: "application/zip" }));
    form.append("notes", "Always keep warm afternoon lighting.");

    const res = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/finn/sources", { method: "POST", body: form }),
      new URL("https://qontext.example/api/brands/finn/sources"),
      deps
    );
    expect(res?.status).toBe(201);
    const body = (await res!.json()) as {
      ingested: number;
      deduped: number;
      addedImages: number;
      profile: BrandSystemProfile;
    };

    expect(body.addedImages).toBe(2);
    expect(body.deduped).toBe(2);
    expect(geminiCalls).toHaveLength(1);

    // No inline base64 dataUri stored on uploaded GCS-backed images!
    const uploadedImgs = (body.profile.images ?? []).filter((img) => img.gcsUri);
    expect(uploadedImgs).toHaveLength(2);
    expect(uploadedImgs.every((img) => !img.dataUri)).toBe(true);
    expect(uploadedImgs[0].role).toBe("lifestyle");
    expect(uploadedImgs[1].role).toBe("product");

    // GET /api/brands/finn/media/:assetId serves the raw image bytes back
    const mediaUrl = new URL(uploadedImgs[0].url);
    const mediaRes = await handleBrandRoute(new Request(mediaUrl.toString()), mediaUrl, deps);
    expect(mediaRes?.status).toBe(200);
    expect(mediaRes?.headers.get("Content-Type")).toBe("image/jpeg");
    expect(new Uint8Array(await mediaRes!.arrayBuffer())).toEqual(SAMPLE_JPG);

    // GET /api/brands/finn/sources lists persisted source records
    const listRes = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/finn/sources"),
      new URL("https://qontext.example/api/brands/finn/sources"),
      deps
    );
    expect(listRes?.status).toBe(200);
    const listData = (await listRes!.json()) as { sources: { kind: string }[] };
    expect(listData.sources.some((s) => s.kind === "zip")).toBe(true);
    expect(listData.sources.some((s) => s.kind === "note")).toBe(true);
  });

  test("POST /api/brands/:id/sources harvests webpage URLs, isolates blocked 403 URLs, and feeds .md guidelines into Vision + Brand RAG", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "" });
    const largeJpg = new Uint8Array(16 * 1024);
    largeJpg.set(SAMPLE_JPG, 0);

    const visionPrompts: string[] = [];
    const gemini = new GeminiClient({
      apiKey: "test-key",
      fetchImpl: (async (_u: string, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body)) as { contents?: { parts?: { text?: string }[] }[] };
        visionPrompts.push(parsed.contents?.[0]?.parts?.[0]?.text ?? "");
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        photos: [
                          { index: 0, role: "lifestyle", referenceScore: 9, goldenCandidate: true, subject: "Harvester in green field", description: "Morning sun", tags: ["field"] },
                        ],
                        clusters: [
                          {
                            id: "field-editorial",
                            name: "Field Editorial",
                            summary: "Authentic agricultural scenes in morning daylight.",
                            goldenReferenceIds: [],
                            signaturePalette: ["#8DB924", "#F4F2EE"],
                            mediumAndOptics: "50mm documentary daylight, honest grain",
                            antiSlopDonts: ["no studio flash", "no CGI storm"],
                            lighting: "Natural morning sun",
                            color: "Seed green #8DB924 and earth tones",
                            composition: "Wide field horizon",
                            people: "Real farmers",
                            settings: "Grain fields",
                            mood: "Grounded",
                            avoid: ["no studio flash"],
                            nanoBananaPrompt: "Documentary field photograph with #8DB924 accents, natural daylight.",
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const mockFetch = (async (url: string) => {
      if (url === "https://brand.example/gallery") {
        return new Response(
          `<html><head><meta property="og:image" content="https://brand.example/media/field-hero.jpg"/></head><body></body></html>`,
          { status: 200, headers: { "Content-Type": "text/html" } }
        );
      }
      if (url === "https://brand.example/media/field-hero.jpg") {
        return new Response(largeJpg, { status: 200, headers: { "Content-Type": "image/jpeg" } });
      }
      if (url === "https://blocked.example/private") {
        return new Response("Forbidden", { status: 403 });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    const deps = {
      store,
      rag,
      gemini,
      assetStore,
      fetchImpl: mockFetch,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    const form = new FormData();
    form.append("urls", "https://brand.example/gallery\nhttps://blocked.example/private");
    form.append(
      "files",
      new File(["# Photo Rules\n\nAlways seed green #8DB924. Never use studio flash."], "visual-rules.md", {
        type: "text/markdown",
      })
    );

    const res = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/finn/sources", { method: "POST", body: form }),
      new URL("https://qontext.example/api/brands/finn/sources"),
      deps
    );
    expect(res?.status).toBe(201);
    const body = (await res!.json()) as {
      addedImages: number;
      failed: number;
      sources: { kind: string; name: string; status: string; error?: string; extractedImageCount?: number }[];
      profile: BrandSystemProfile;
    };

    expect(body.addedImages).toBe(1);
    expect(body.failed).toBe(1);
    const okUrl = body.sources.find((s) => s.kind === "url" && s.status === "ready");
    const badUrl = body.sources.find((s) => s.kind === "url" && s.status === "failed");
    expect(okUrl?.extractedImageCount).toBe(1);
    expect(badUrl?.error).toContain("403");
    expect(body.profile.visualGuidelines?.some((g) => g.includes("#8DB924"))).toBe(true);
    expect(visionPrompts[0]).toContain("#8DB924");
    expect(body.profile.photoClusters?.[0].signaturePalette).toEqual(["#8DB924", "#F4F2EE"]);
    expect(body.profile.photoClusters?.[0].mediumAndOptics).toContain("50mm");

    const ragHits = await rag.retrieve({ companyId: "finn", query: "seed green #8DB924 studio flash", category: "imagery" });
    expect(ragHits.results.some((r) => r.asset.tags.includes("guideline"))).toBe(true);
  });

  test("photoContext fetches public HTTPS URLs when dataUri is absent and blocks private SSRF hosts", async () => {
    expect(isSafePublicImageUrl("https://cdn.example.com/hero.jpg")).toBe(true);
    expect(isSafePublicImageUrl("http://127.0.0.1/secret.jpg")).toBe(false);
    expect(isSafePublicImageUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafePublicImageUrl("http://localhost:8080/a.png")).toBe(false);

    const store = new BrandStore({ projectId: "", accessToken: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.images = [
      { id: "remote-1", url: "https://cdn.example.com/meiller-hero.jpg", kind: "hero", alt: "" },
      { id: "ssrf-1", url: "http://127.0.0.1/internal.jpg", kind: "hero", alt: "" },
    ];

    const fetchedUrls: string[] = [];
    const mockFetch = (async (url: string) => {
      fetchedUrls.push(url);
      return new Response(SAMPLE_JPG, { status: 200, headers: { "Content-Type": "image/jpeg" } });
    }) as typeof fetch;

    const gemini = new GeminiClient({
      apiKey: "test-key",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        photos: [{ index: 0, role: "product", subject: "Tipper truck on site", description: "Bright daylight", tags: ["truck"] }],
                        style: { summary: "Industrial daylight.", lighting: "Daylight", color: "Steel", composition: "Wide", people: "", settings: "Site", mood: "Solid", avoid: [], generationPrompt: "Industrial truck in daylight." },
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch,
    });

    const out = await analyzeBrandPhotos(profile, gemini, undefined, { fetchImpl: mockFetch });
    expect(fetchedUrls).toEqual(["https://cdn.example.com/meiller-hero.jpg"]);
    expect(out.images?.[0].role).toBe("product");
    expect(out.images?.[1].role).toBeUndefined();
  });

  test("POST /api/brands/:id/sources classifies uploaded SVGs into onLight+onDark and merges Tokens JSON & CSS", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "" });

    // Start from a clean minimal brand profile so we verify token/logo population directly
    const base = (await store.getBrand("finn")) as BrandSystemProfile;
    const minimal: BrandSystemProfile = {
      ...structuredClone(base),
      id: "acme-multi",
      master: {
        ...structuredClone(base.master),
        brandName: "Acme Multi",
        colors: [],
        typography: [],
      },
      logos: {},
      images: [],
    };
    await store.saveBrand("acme-multi", minimal);

    const deps = {
      store,
      rag,
      assetStore,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    const form = new FormData();
    form.append(
      "files",
      new File(
        ['<svg viewBox="0 0 120 32"><path fill="#1A1A1A" d="M0 0h120v32H0z"/></svg>'],
        "acme-logo.svg",
        { type: "image/svg+xml" }
      )
    );
    form.append(
      "files",
      new File(
        [
          JSON.stringify({
            brand: {
              primary: { $type: "color", $value: "#FF5500" },
              background: { $type: "color", $value: "#FFFFFF" },
            },
          }),
        ],
        "tokens.json",
        { type: "application/json" }
      )
    );
    form.append(
      "files",
      new File(
        [
          `@font-face { font-family: 'Acme Sans'; src: url('/acme.woff2'); }\n:root { --accent-teal: #00A88F; }`,
        ],
        "brand.css",
        { type: "text/css" }
      )
    );

    const res = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/acme-multi/sources", { method: "POST", body: form }),
      new URL("https://qontext.example/api/brands/acme-multi/sources"),
      deps
    );
    expect(res?.status).toBe(201);
    const body = (await res!.json()) as { ingested: number; profile: BrandSystemProfile };
    expect(body.ingested).toBe(3);
    expect(body.profile.logos?.onLight?.svgMarkup).toContain("xmlns=");
    expect(body.profile.logos?.onDark?.svgMarkup).toContain("#FFFFFF");
    expect(body.profile.master.colors.some((c) => c.hex === "#FF5500")).toBe(true);
    expect(body.profile.master.colors.some((c) => c.hex === "#00A88F")).toBe(true);
    expect(body.profile.master.typography.some((t) => t.family === "Acme Sans")).toBe(true);
  });

  test("hardens forwarded origin headers, malformed route segments, non-image logo dataUris, and trailing-dotdot ZIP entries", async () => {
    const baseUrl = new URL("http://internal.run.local/api/agent-kit/install.sh");
    const goodReq = new Request(baseUrl, {
      headers: { "x-forwarded-proto": "https", "x-forwarded-host": "qontext.example" },
    });
    expect(resolvePublicOrigin(goodReq, baseUrl)).toBe("https://qontext.example");

    const evilReq = new Request(baseUrl, {
      headers: { "x-forwarded-proto": "javascript", "x-forwarded-host": 'evil.com"$(whoami)' },
    });
    expect(resolvePublicOrigin(evilReq, baseUrl)).toBe("http://internal.run.local");

    const store = new BrandStore();
    const rag = new BrandRagService();
    const baseProfile = structuredClone((await store.getBrand("finn"))!);
    await store.saveBrand("xss-brand", {
      ...baseProfile,
      id: "xss-brand",
      slug: "xss-brand",
      logos: {
        onLight: {
          id: "bad-data",
          kind: "img",
          surface: "light",
          placement: "header",
          sourceUrl: "https://xss.example/logo.png",
          dataUri: `data:text/html;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`,
        },
        onDark: {
          id: "raw-svg",
          kind: "svg",
          surface: "dark",
          placement: "header",
          sourceUrl: "https://xss.example/logo.svg",
          svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
        },
      },
    });

    const deps = {
      store,
      rag,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: { "X-Content-Type-Options": "nosniff" },
    };

    const badEncode = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/xss-brand/logos/%E0%A4%A"),
      new URL("https://qontext.example/api/brands/xss-brand/logos/%E0%A4%A"),
      deps
    );
    expect(badEncode?.status).toBe(400);

    const htmlDataUriRes = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/xss-brand/logos/light"),
      new URL("https://qontext.example/api/brands/xss-brand/logos/light"),
      deps
    );
    expect(htmlDataUriRes?.status).toBe(404);

    const svgRes = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/xss-brand/logos/dark"),
      new URL("https://qontext.example/api/brands/xss-brand/logos/dark"),
      deps
    );
    expect(svgRes?.status).toBe(200);
    expect(svgRes?.headers.get("content-security-policy")).toBe("sandbox");

    const badZip = buildTestZip([
      { name: "sub/..", data: SAMPLE_PNG },
      { name: "..", data: SAMPLE_PNG },
      { name: "ok/logo.png", data: SAMPLE_PNG },
    ]);
    const extracted = extractZipEntries(badZip);
    expect(extracted.map((e) => e.name)).toEqual(["ok/logo.png"]);
  });

  test("POST /api/brands/from-extract returns immediately without blocking on slow Gemini Vision photo analysis", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const slowGemini = new GeminiClient({
      apiKey: "test-key",
      fetchImpl: (async () => {
        await new Promise((r) => setTimeout(r, 1500));
        return new Response(JSON.stringify({ candidates: [] }), { status: 200 });
      }) as typeof fetch,
    });
    const t0 = Date.now();
    const res = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/from-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extracted: {
            url: "https://sixt.de",
            domain: "sixt.de",
            brandName: "SIXT",
            tagline: "Mobility",
            extractedAt: new Date().toISOString(),
            durationMs: 4200,
            pagesCrawled: [],
            logos: { all: [] },
            colors: [{ hex: "#FF5000", role: "primary", occurrences: 10, areaWeight: 200, sampleUsage: "cta" }],
            typography: [{ role: "heading", family: "HelveticaNow", weight: "700", size: "36px", lineHeight: "1.1", letterSpacing: "0", sample: "SIXT" }],
            buttons: [],
            spacing: { baseUnitPx: 8, borderRadii: ["8px"] },
            images: [{ id: "img-1", url: "https://sixt.de/car.jpg", dataUri: `data:image/png;base64,${Buffer.from(SAMPLE_PNG).toString("base64")}`, width: 800, height: 600, alt: "Car" }],
            confidence: 95,
            questions: [],
            extractorEngine: "playwright",
          },
        }),
      }),
      new URL("https://qontext.example/api/brands/from-extract"),
      {
        store,
        rag,
        gemini: slowGemini,
        jsonHeaders: () => ({ "Content-Type": "application/json" }),
        securityHeaders: {},
      }
    );
    expect(res?.status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(500);
  });
});
