import { describe, expect, test } from "bun:test";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { renderBrief } from "../../packages/agent-kit/src/brief.mjs";
import { GeminiClient } from "../ai/gemini";
import { handleMcpRequest } from "../mcp/handler";
import { BrandRagService } from "../rag/service";
import { serializeProfileToDesignMd } from "./bridge";
import { analyzeBrandPhotos } from "./photoContext";
import { indexBrandProfileInRag } from "./ragIndexer";
import { BrandStore } from "./store";

const JPEG = "data:image/jpeg;base64,/9j/AAAA";


function geminiReturning(json: unknown, calls: { body?: Record<string, unknown> }[]) {
  return new GeminiClient({
    apiKey: "test-key",
    fetchImpl: (async (_url: string, init?: RequestInit) => {
      calls.push({ body: JSON.parse(String(init?.body)) });
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch,
  });
}

const REPLY = {
  photos: [
    { index: 0, role: "lifestyle", subject: "Family loading an SUV at a lake", description: "Warm dusk scene", tags: ["car", "family"] },
    { index: 1, role: "bogus-role", subject: "Car on white", description: "", tags: [] },
  ],
  style: {
    summary: "Warm, natural daylight photos of cars in nature.",
    lighting: "Golden hour, soft side light",
    color: "Warm, low contrast",
    composition: "Car at a third, lots of sky",
    people: "Smiling, candid, 25-45",
    settings: "Forest roads, lakes",
    mood: "Calm freedom",
    avoid: ["studio flash", "night city"],
    generationPrompt: "Natural golden-hour photo, candid people next to the car.",
  },
};

describe("photo context", () => {
  test("labels raster photos, skips SVGs, stores style, and feeds DESIGN.md + MCP", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.images = [
      { id: "img-1", url: "https://x.example/a.jpg", dataUri: JPEG, kind: "hero", alt: "" },
      { id: "img-2", url: "https://x.example/logo.svg", dataUri: "data:image/svg+xml;utf8,<svg/>", kind: "product", alt: "" },
      { id: "img-3", url: "https://x.example/b.jpg", dataUri: JPEG, kind: "product", alt: "" },
    ];
    const calls: { body?: Record<string, unknown> }[] = [];
    const out = await analyzeBrandPhotos(profile, geminiReturning(REPLY, calls));

    expect(calls).toHaveLength(1);
    const parts = (calls[0].body?.contents as { parts: unknown[] }[])[0].parts;
    expect(parts).toHaveLength(3); // 1 text + 2 raster photos, SVG skipped
    expect(out.images?.[0].role).toBe("lifestyle");
    expect(out.images?.[1].role).toBeUndefined();
    expect(out.images?.[2].role).toBe("other");
    expect(out.photoStyle?.generationPrompt).toContain("golden-hour");

    // Already labeled: no second Gemini call.
    await analyzeBrandPhotos(out, geminiReturning(REPLY, calls));
    expect(calls).toHaveLength(1);

    expect(serializeProfileToDesignMd(out)).toContain("**Lighting:** Golden hour");

    await store.saveBrand("finn", out);
    const res = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_brand_photos", arguments: { brandId: "finn", role: "lifestyle" } } },
      { store, rag: new BrandRagService({ projectId: "", geminiApiKey: "" }) }
    )) as { result: { content: { text: string }[] } };
    const payload = JSON.parse(res.result.content[0].text);
    expect(payload.photos).toHaveLength(1);
    expect(payload.photos[0].url).toBe("https://x.example/a.jpg");
    expect(payload.photos[0].dataUri).toBeUndefined();
    expect(payload.style.mood).toBe("Calm freedom");
  });

  test("returns the profile unchanged without a Gemini key or on Gemini failure", async () => {
    const profile = (await new BrandStore({ projectId: "", accessToken: "" }).getBrand("finn")) as BrandSystemProfile;
    profile.images = [{ id: "img-1", url: "https://x.example/a.jpg", dataUri: JPEG, kind: "hero", alt: "" }];
    expect(await analyzeBrandPhotos(profile, new GeminiClient({ apiKey: "" }))).toBe(profile);
    const failing = new GeminiClient({ apiKey: "k", fetchImpl: (async () => new Response("{}", { status: 500 })) as typeof fetch });
    expect(await analyzeBrandPhotos(profile, failing)).toBe(profile);
  });

  test("runs multi-batch Map-Reduce into separated photoClusters, indexes into Brand RAG, and serves semantic MCP + CLI brief", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.images = [
      { id: "p1", url: "https://x.example/p1.jpg", gcsUri: "gs://b/p1.jpg", dataUri: JPEG, kind: "hero", alt: "Lake SUV" },
      { id: "p2", url: "https://x.example/p2.jpg", gcsUri: "gs://b/p2.jpg", dataUri: JPEG, kind: "editorial", alt: "B2B fleet" },
      { id: "p3", url: "https://x.example/p3.jpg", gcsUri: "gs://b/p3.jpg", dataUri: JPEG, kind: "product", alt: "Studio cutout" },
      { id: "p4", url: "https://x.example/p4.jpg", gcsUri: "gs://b/p4.jpg", dataUri: JPEG, kind: "editorial", alt: "Excluded selfie", excluded: true },
    ];

    let step = 0;
    const gemini = new GeminiClient({
      apiKey: "test-key",
      fetchImpl: (async () => {
        step += 1;
        const payload =
          step === 1
            ? {
                photos: [
                  { index: 0, role: "lifestyle", referenceScore: 9, goldenCandidate: true, subject: "Couple loading electric SUV by lake", description: "Warm golden hour", anchorObjects: ["BMW iX"], lighting: "Golden hour", tags: ["suv", "lake"] },
                  { index: 1, role: "lifestyle", referenceScore: 8, goldenCandidate: true, subject: "Fleet manager with suitcase next to sedan", description: "Bright B2B daylight", anchorObjects: ["Electric sedan", "Suitcase"], lighting: "Bright daylight", tags: ["b2b", "fleet"] },
                ],
              }
            : step === 2
              ? {
                  photos: [
                    { index: 0, role: "product", referenceScore: 4, goldenCandidate: false, subject: "Isolated car cutout on white studio", description: "Catalog shot", anchorObjects: ["Sedan cutout"], lighting: "Flat studio", tags: ["cutout"] },
                  ],
                }
              : {
                  clusters: [
                    {
                      id: "editorial-lifestyle",
                      name: "Editorial Lifestyle",
                      summary: "Warm outdoor scenes with real people and electric cars.",
                      audience: "content",
                      channels: ["instagram", "web"],
                      goldenReferenceIds: ["p1", "p4"], // p4 is manually excluded -> must be filtered out!
                      lighting: "Golden hour",
                      color: "Warm earth tones",
                      composition: "Open sky",
                      people: "Smart casual",
                      settings: "Lakeside",
                      mood: "Effortless",
                      avoid: ["studio cutouts", "UGC selfies"],
                      nanoBananaPrompt: "Editorial golden-hour photo of FINN car by lake.",
                      videoDirectives: { cameraMotion: "Smooth gimbal track", pacing: "Calm 2.5s cuts", transitions: "Clean cuts", avoid: "FPV flips" },
                    },
                    {
                      id: "b2b-fleet",
                      name: "B2B Fleet Mobility",
                      summary: "Smart-casual professionals next to company cars.",
                      audience: "external",
                      channels: ["linkedin", "slides"],
                      goldenReferenceIds: ["p2"],
                      lighting: "Crisp daylight",
                      color: "Neutral concrete and beige",
                      composition: "Medium shot",
                      people: "Business casual",
                      settings: "Modern office",
                      mood: "Confident",
                      avoid: ["dark garages"],
                      nanoBananaPrompt: "Bright daylight B2B fleet manager next to electric sedan.",
                    },
                  ],
                  assignments: [
                    { id: "p1", clusterId: "editorial-lifestyle", goldenCandidate: true, excluded: false },
                    { id: "p2", clusterId: "b2b-fleet", goldenCandidate: true, excluded: false },
                    { id: "p3", clusterId: "catalog", goldenCandidate: false, excluded: false },
                  ],
                  style: {
                    summary: "Natural daylight automotive lifestyle & business photography.",
                    lighting: "Natural daylight",
                    color: "Warm neutrals",
                    composition: "Clean editorial",
                    people: "Approachable professionals",
                    settings: "Nature & modern offices",
                    mood: "Effortless",
                    avoid: ["harsh studio flash"],
                    generationPrompt: "Natural daylight FINN editorial photo.",
                  },
                };
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch,
    });

    const out = await analyzeBrandPhotos(profile, gemini, undefined, { batchSize: 2 });
    expect(step).toBe(3); // 2 Map batches (p1+p2, p3; p4 excluded) + 1 Reduce call
    expect(out.photoClusters).toHaveLength(2);
    expect(out.photoClusters?.[0].goldenReferenceIds).toEqual(["p1"]); // manually excluded p4 stripped
    expect(out.images?.find((i) => i.id === "p2")?.clusterId).toBe("b2b-fleet");

    await store.saveBrand("finn", out);
    await indexBrandProfileInRag(rag, out);

    // Semantic MCP get_brand_photos query hits the B2B cluster + p2 first
    const mcpRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "get_brand_photos", arguments: { brandId: "finn", query: "B2B fleet manager suitcase", goldenOnly: true } },
      },
      { store, rag, origin: "https://qontext.example" }
    )) as { result: { content: { text: string }[] } };
    const mcpData = JSON.parse(mcpRes.result.content[0].text);
    expect(mcpData.clusters).toHaveLength(2);
    expect(mcpData.photos.map((p: { id: string }) => p.id)).toContain("p2");
    expect(mcpData.photos.some((p: { id: string }) => p.id === "p4")).toBe(false);
    expect(mcpData.nanoBananaPrompt).toBeTruthy();

    // DESIGN.md and CLI brief both surface Visual Style Clusters
    expect(serializeProfileToDesignMd(out)).toContain("### Visual Style Clusters");
    const brief = renderBrief(out, "/");
    expect(brief).toContain("Editorial Lifestyle");
    expect(brief).toContain("qontext retrieve");
  });

  test("falls back to deterministic separated style clusters when the Reduce call fails", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.images = [
      { id: "a1", url: "https://x.example/a1.jpg", dataUri: JPEG, kind: "hero", alt: "" },
      { id: "a2", url: "https://x.example/a2.jpg", dataUri: JPEG, kind: "product", alt: "" },
      { id: "a3", url: "https://x.example/a3.jpg", dataUri: JPEG, kind: "editorial", alt: "" },
    ];
    let step = 0;
    const gemini = new GeminiClient({
      apiKey: "test-key",
      fetchImpl: (async () => {
        step += 1;
        if (step === 1) {
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify({ photos: [
                { index: 0, role: "lifestyle", referenceScore: 9, subject: "SUV on mountain road", lighting: "Golden hour" },
                { index: 1, role: "product", referenceScore: 8, subject: "Studio convertible side view", lighting: "Neutral studio" },
              ] }) }] } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (step === 2) {
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify({ photos: [
                { index: 0, role: "ui", referenceScore: 5, subject: "Dashboard screenshot" },
              ] }) }] } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        // Reduce call fails -> fallback clusters must still separate lifestyle vs product and exclude ui!
        return new Response("{}", { status: 500 });
      }) as typeof fetch,
    });

    const out = await analyzeBrandPhotos(profile, gemini, undefined, { batchSize: 2 });
    expect(out.photoClusters?.map((c) => c.id)).toEqual(["editorial-lifestyle", "product-catalog"]);
    expect(out.photoClusters?.[0].styleReferenceIds).toEqual(["a1"]);
    expect(out.photoClusters?.[0].productReferenceIds).toEqual(["a2"]);
    expect(out.photoStyle?.generationPrompt).toContain("FINN");
  });

  test("honors explicit refRole overrides and returns guidelines in MCP get_brand_photos", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.visualGuidelines = ["Always use natural daylight, never studio flash."];
    profile.images = [
      { id: "r1", url: "https://x.example/r1.jpg", kind: "editorial", alt: "Product shot", role: "lifestyle", refRole: "product", goldenCandidate: true },
      { id: "r2", url: "https://x.example/r2.jpg", kind: "editorial", alt: "Style shot", role: "product", refRole: "style", goldenCandidate: true },
    ];
    await store.saveBrand("finn", profile);
    await indexBrandProfileInRag(rag, profile);

    const mcpRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "get_brand_photos", arguments: { brandId: "finn" } } },
      { store, rag }
    )) as { result: { content: { text: string }[] } };
    const payload = JSON.parse(mcpRes.result.content[0].text);
    expect(payload.productRefs.map((p: { id: string }) => p.id)).toEqual(["r1"]);
    expect(payload.styleRefs.map((p: { id: string }) => p.id)).toEqual(["r2"]);
    expect(payload.guidelines).toEqual(["Always use natural daylight, never studio flash."]);
  });

  test("enforces canonical design-system tags, quarantines off-brand uploads, and supports skipReduce fast path", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.images = [
      { id: "existing-1", url: "https://x.example/old.jpg", kind: "hero", alt: "Existing hero", role: "lifestyle", tags: ["Hero"] },
      { id: "new-party", url: "https://x.example/party.jpg", dataUri: JPEG, kind: "editorial", alt: "night-out.jpg" },
      { id: "new-hero", url: "https://x.example/hero.jpg", dataUri: JPEG, kind: "hero", alt: "landing-banner.jpg" },
    ];
    const calls: { body?: Record<string, unknown> }[] = [];
    const gemini = geminiReturning(
      {
        photos: [
          {
            index: 0,
            role: "other",
            offBrand: true,
            referenceScore: 1,
            goldenCandidate: false,
            subject: "Friends at a nightclub",
            description: "Personal night-out photo",
            caution: "Personal party snapshot, not a brand design asset",
            tags: ["Candid", "Team", "Celebration", "Flashy Photography", "Film Grain", "Night"],
          },
          {
            index: 1,
            role: "lifestyle",
            offBrand: false,
            referenceScore: 9,
            goldenCandidate: true,
            subject: "Electric SUV wide hero banner",
            description: "Clean website hero",
            tags: ["Hero", "Candid", "Film Grain"],
          },
        ],
      },
      calls
    );

    const out = await analyzeBrandPhotos(profile, gemini, undefined, { skipReduce: true });
    // skipReduce prevents the slow second Reduce call when uploading to an already-labeled brand!
    expect(calls).toHaveLength(1);
    const party = out.images?.find((i) => i.id === "new-party");
    const hero = out.images?.find((i) => i.id === "new-hero");
    expect(party?.tags).toEqual(["Off-brand"]);
    expect(party?.excluded).toBe(true);
    expect(party?.goldenCandidate).toBe(false);
    expect(hero?.tags).toEqual(["Hero"]);
    expect(hero?.excluded).toBeUndefined();
  });

  test("extracts Higgsfield-style reverse-engineered referencePrompt + cameraAndOptics and surfaces brandMediaContext in MCP & DESIGN.md", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const profile = (await store.getBrand("finn")) as BrandSystemProfile;
    profile.master.brandName = "MEILLER Kipper";
    profile.images = [
      { id: "mk-1", url: "https://www.meiller.com/hero-tipper.jpg", dataUri: JPEG, kind: "hero", alt: "Three-way tipper" },
    ];
    const calls: { body?: Record<string, unknown> }[] = [];
    const gemini = geminiReturning(
      {
        photos: [
          {
            index: 0,
            role: "product",
            referenceScore: 9,
            goldenCandidate: true,
            subject: "Yellow three-way tipper truck on gravel quarry",
            description: "Commercial heavy-duty tipper in working quarry.",
            referencePrompt:
              "Low-angle 35mm commercial photograph of a heavy-duty yellow steel three-way tipper truck parked on wet gravel in an active quarry, crisp overcast daylight highlighting matte galvanized steel and hydraulic cylinders, industrial neutral-grey and signal-yellow color grading.",
            cameraAndOptics: "Low-angle 35mm commercial DSLR, f/5.6 deep focus",
            anchorObjects: ["MEILLER yellow tipper body", "hydraulic cylinder"],
            lighting: "Crisp overcast industrial daylight",
            colorMood: "Neutral slate grey with signal-yellow steel accents",
            composition: "Three-quarter front-left low angle with open quarry sky",
            setting: "Active gravel quarry and construction site",
            tags: ["Product", "Hero"],
          },
        ],
        style: {
          summary: "Grounded industrial commercial photography of tipper trucks in real construction environments.",
          lighting: "Crisp overcast daylight",
          color: "Slate grey gravel with industrial yellow and steel accents",
          composition: "Low-angle three-quarter hero framing",
          people: "Occasional site operators in safety gear",
          settings: "Quarries and roadworks",
          mood: "Engineered, rugged, dependable",
          avoid: ["CGI studio glow", "neon reflections"],
          generationPrompt: "Industrial commercial photograph of MEILLER tipper equipment on an active construction site.",
        },
      },
      calls
    );

    const out = await analyzeBrandPhotos(profile, gemini);
    expect(out.images?.[0].referencePrompt).toContain("Low-angle 35mm commercial photograph");
    expect(out.images?.[0].cameraAndOptics).toContain("35mm");

    const md = serializeProfileToDesignMd(out);
    expect(md).toContain("Reference prompt: Low-angle 35mm commercial photograph");

    await store.saveBrand("meiller", out);
    await indexBrandProfileInRag(rag, { ...out, id: "meiller" });

    const mcpRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 42,
        method: "tools/call",
        params: {
          name: "get_brand_photos",
          arguments: { brandId: "meiller", subject: "Hooklift truck loading a steel container at dusk" },
        },
      },
      { store, rag }
    )) as { result: { content: { text: string }[] } };
    const payload = JSON.parse(mcpRes.result.content[0].text);
    expect(payload.brandMediaContext).toContain("Visual media identity for MEILLER Kipper:");
    expect(payload.brandMediaContext).toContain("Low-angle 35mm commercial photograph");
    expect(payload.referencePrompts).toHaveLength(1);
    expect(payload.referencePrompts[0].referencePrompt).toContain("signal-yellow color grading");
    expect(payload.composedNanoBananaPrompt).toContain("Hooklift truck loading a steel container at dusk");
    expect(payload.composedNanoBananaPrompt).toContain("Visual style reference DNA:");
  });
});
