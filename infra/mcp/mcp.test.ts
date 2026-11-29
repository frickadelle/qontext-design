import { describe, expect, test } from "bun:test";
import { BrandStore } from "../brands/store";
import { BrandRagService } from "../rag/service";
import { GcsAssetStore } from "../storage/gcs";
import { handleMcpRequest, parseMcpRoute } from "./handler";

describe("Stateless MCP endpoint (POST /mcp)", () => {
  test("supports initialize, tools/list, get_brand_brief, retrieve_brand_assets, check_brand_compliance and propose_brand_update", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    const initRes = (await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, deps)) as {
      result: { serverInfo: { name: string } };
    };
    expect(initRes.result.serverInfo.name).toBe("qontext-design");

    const listRes = (await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, deps)) as {
      result: { tools: { name: string; description: string }[] };
    };
    expect(listRes.result.tools.map((t) => t.name)).toEqual([
      "get_brand_brief",
      "get_brand_tokens",
      "get_brand_components",
      "get_brand_voice",
      "get_brand_assets",
      "get_brand_photos",
      "get_brand_image",
      "generate_brand_image",
      "generate_brand_video",
      "get_brand_deliverable",
      "retrieve_brand_assets",
      "check_brand_compliance",
      "propose_brand_update",
    ]);
    for (const tool of listRes.result.tools) {
      expect(tool.description.length).toBeGreaterThan(40);
    }

    const briefRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_brand_brief", arguments: { brandId: "finn", treePath: "/internal-tooling" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(briefRes.result.content[0].text).toContain("FINN");
    expect(briefRes.result.content[0].text).toContain("/internal-tooling");
    expect(briefRes.result.content[0].text).toContain("Unslop");
    expect(briefRes.result.content[0].text).toContain("Zero internal metadata leakage");

    const ragRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "retrieve_brand_assets", arguments: { brandId: "finn", query: "compact button", treePath: "/internal-tooling" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(ragRes.result.content[0].text).toContain("asset-ops-pill");

    const checkRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "check_brand_compliance",
          arguments: { brandId: "finn", content: '<button style="color:#ff00aa">Launch 🚀</button>' },
        },
      },
      deps
    )) as { result: { isError: boolean; content: { text: string }[] } };
    expect(checkRes.result.isError).toBe(true);
    expect(checkRes.result.content[0].text).toContain("#FF00AA");
    expect(checkRes.result.content[0].text).toContain("voice");

    const propRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "propose_brand_update",
          arguments: { brandId: "finn", kind: "escalation", title: "Low contrast hero", summary: "Needs designer sign-off" },
        },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(propRes.result.content[0].text).toContain("Low contrast hero");
    expect(store.listReviews("finn").length).toBe(1);

    // Honors defaultBrandId (from X-Qontext-Brand header) when brandId argument is omitted
    const headerDefaultRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_brand_brief", arguments: { treePath: "/" } } },
      { ...deps, defaultBrandId: "finn", origin: "https://qontext.example" }
    )) as { result: { content: { text: string }[] } };
    expect(headerDefaultRes.result.content[0].text).toContain("https://qontext.example/api/brands/finn/logos/dark.svg");
  });

  test("auto-indexes non-finn brands per companyId even after finn is indexed and supports channel aliases", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    // Index FINN first so global memoryIndexedCount > 0
    await handleMcpRequest(
      { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "retrieve_brand_assets", arguments: { brandId: "finn", query: "button" } } },
      deps
    );
    expect(rag.getStatus().memoryIndexedCount).toBeGreaterThan(0);

    // Add a second brand (acme) without pre-indexing RAG
    const finn = (await store.getBrand("finn"))!;
    await store.saveBrand("acme", {
      ...structuredClone(finn),
      id: "acme",
      master: { ...structuredClone(finn.master), brandName: "Acme Solar" },
      assets: [
        {
          id: "acme-social-card",
          title: "Acme Instagram Carousel Card",
          category: "component",
          treePath: "/social",
          contextLabel: "Social & Instagram",
          tags: ["instagram", "carousel", "solar"],
          description: "4:5 solar campaign card in warm amber.",
        },
      ],
    });

    // Legacy "social" channel alias must resolve to "instagram" and lazily index acme
    const acmeRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "retrieve_brand_assets",
          arguments: { brandId: "acme", query: "solar carousel card", treePath: "/social", channel: "social" },
        },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(rag.hasIndexedCompany("acme")).toBe(true);
    expect(acmeRes.result.content[0].text).toContain("acme-social-card");
  });

  test("parseMcpRoute extracts optional brandId from /mcp/:brandId", () => {
    expect(parseMcpRoute("/mcp")).toEqual({ matched: true });
    expect(parseMcpRoute("/mcp/")).toEqual({ matched: true });
    expect(parseMcpRoute("/mcp/finn")).toEqual({ matched: true, brandId: "finn" });
    expect(parseMcpRoute("/mcp/acme-solar/")).toEqual({ matched: true, brandId: "acme-solar" });
    expect(parseMcpRoute("/mcp/my%20brand")).toEqual({ matched: true, brandId: "my brand" });
    expect(parseMcpRoute("/mcp/a/b")).toEqual({ matched: false });
    expect(parseMcpRoute("/api/brands/finn")).toEqual({ matched: false });
  });

  test("initialize negotiates supported protocol versions and scopes instructions when defaultBrandId is bound", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    const boundInit = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 20,
        method: "initialize",
        params: { protocolVersion: "2025-06-18" },
      },
      { ...deps, defaultBrandId: "acme" }
    )) as { result: { protocolVersion: string; instructions: string } };
    expect(boundInit.result.protocolVersion).toBe("2025-06-18");
    expect(boundInit.result.instructions).toContain('brand "acme"');
    expect(boundInit.result.instructions).toContain("no arguments required");

    const fallbackInit = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 21,
        method: "initialize",
        params: { protocolVersion: "1999-01-01" },
      },
      deps
    )) as { result: { protocolVersion: string; instructions: string } };
    expect(fallbackInit.result.protocolVersion).toBe("2025-03-26");
    expect(fallbackInit.result.instructions).toContain("with a brandId");
  });

  test("tools/list makes brandId optional when defaultBrandId is bound and required otherwise", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    const unboundList = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 30, method: "tools/list" },
      deps
    )) as { result: { tools: { name: string; inputSchema: { required: string[] } }[] } };
    const unboundBrief = unboundList.result.tools.find((t) => t.name === "get_brand_brief")!;
    expect(unboundBrief.inputSchema.required).toContain("brandId");

    const boundList = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 31, method: "tools/list" },
      { ...deps, defaultBrandId: "acme" }
    )) as {
      result: {
        tools: {
          name: string;
          inputSchema: { required: string[]; properties: { brandId: { description?: string } } };
        }[];
      };
    };
    for (const tool of boundList.result.tools) {
      expect(tool.inputSchema.required).not.toContain("brandId");
      expect(tool.inputSchema.properties.brandId.description).toContain("defaults to 'acme'");
    }
  });

  test("returns null for JSON-RPC notifications (HTTP 202 empty body) and empty arrays for resources/list and prompts/list", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag, defaultBrandId: "finn" };

    // Streamable HTTP spec: notifications/initialized & notifications/cancelled have no id -> return null (HTTP 202)
    expect(await handleMcpRequest({ jsonrpc: "2.0", method: "notifications/initialized" }, deps)).toBeNull();
    expect(await handleMcpRequest({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } }, deps)).toBeNull();

    // Protocol version 2025-11-25 negotiation
    const init2511 = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 40, method: "initialize", params: { protocolVersion: "2025-11-25" } },
      deps
    )) as { result: { protocolVersion: string } };
    expect(init2511.result.protocolVersion).toBe("2025-11-25");

    // Exposes brand DESIGN.md, tokens.css, tokens.dtcg.json, and 7 channel kits as MCP Resources
    const resList = (await handleMcpRequest({ jsonrpc: "2.0", id: 41, method: "resources/list" }, deps)) as {
      result: { resources: { uri: string; mimeType: string }[] };
    };
    const uris = resList.result.resources.map((r) => r.uri);
    expect(uris).toContain("qontext://brand/finn/design.md");
    expect(uris).toContain("qontext://brand/finn/tokens.css");
    expect(uris).toContain("qontext://brand/finn/tokens.dtcg.json");
    expect(uris).toContain("qontext://brand/finn/channel/web");
    expect(uris).toContain("qontext://brand/finn/channel/slides");

    const tmplList = (await handleMcpRequest({ jsonrpc: "2.0", id: 411, method: "resources/templates/list" }, deps)) as {
      result: { resourceTemplates: { uriTemplate: string }[] };
    };
    expect(tmplList.result.resourceTemplates.length).toBeGreaterThanOrEqual(3);

    const cssResource = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 412, method: "resources/read", params: { uri: "qontext://brand/finn/tokens.css" } },
      deps
    )) as { result: { contents: { mimeType: string; text: string }[] } };
    expect(cssResource.result.contents[0].mimeType).toBe("text/css");
    expect(cssResource.result.contents[0].text).toContain(":root");

    const promptList = (await handleMcpRequest({ jsonrpc: "2.0", id: 42, method: "prompts/list" }, deps)) as {
      result: { prompts: { name: string }[] };
    };
    expect(promptList.result.prompts.map((p) => p.name)).toContain("landing-page");
    expect(promptList.result.prompts.map((p) => p.name)).toContain("pitch-deck");
  });

  test("focused fetch tools expose tokens, components, voice, assets, and composed Nano Banana prompts", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag, defaultBrandId: "finn", origin: "https://qontext.example" };

    // 1. get_brand_tokens (css+json)
    const tokensRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 50, method: "tools/call", params: { name: "get_brand_tokens", arguments: { treePath: "/internal-tooling" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    const tokens = JSON.parse(tokensRes.result.content[0].text);
    expect(tokens.brandId).toBe("finn");
    expect(tokens.colors.length).toBeGreaterThan(0);
    expect(tokens.tokensCss).toContain(":root");
    expect(tokens.tokensCssUrl).toBe("https://qontext.example/api/brands/finn/tokens.css");
    expect(tokens.activeScope?.treePath).toBe("/internal-tooling");

    // 2. get_brand_components
    const compRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 51, method: "tools/call", params: { name: "get_brand_components", arguments: { kind: "all", treePath: "/internal-tooling" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    const comps = JSON.parse(compRes.result.content[0].text);
    expect(comps.buttons.length + comps.patterns.length).toBeGreaterThan(0);

    // 3. get_brand_voice
    const voiceRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 52, method: "tools/call", params: { name: "get_brand_voice", arguments: { channel: "web" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    const voice = JSON.parse(voiceRes.result.content[0].text);
    expect(voice.toneKeywords.length).toBeGreaterThan(0);
    expect(voice.voiceRules.length).toBeGreaterThan(0);
    expect(voice.channel).toBe("web");

    // 4. get_brand_assets
    const assetsRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 53, method: "tools/call", params: { name: "get_brand_assets", arguments: { types: ["logos", "fonts"] } } },
      deps
    )) as { result: { content: { text: string }[] } };
    const assets = JSON.parse(assetsRes.result.content[0].text);
    expect(assets.logos.onDark.url).toBe("https://qontext.example/api/brands/finn/logos/dark.svg");
    expect(assets.logos.onDark.placementRule).toContain("dark");
    expect(assets.fonts.tokensCssUrl).toBe("https://qontext.example/api/brands/finn/tokens.css");

    // 5. get_brand_photos with subject + aspectRatio composes tailored Nano Banana prompt
    const finn = (await store.getBrand("finn"))!;
    await store.saveBrand("finn", {
      ...structuredClone(finn),
      photoClusters: [
        {
          id: "editorial-lifestyle",
          name: "Editorial Lifestyle",
          summary: "Natural daylight mobility photography",
          channels: ["instagram", "web"],
          goldenReferenceIds: ["img-1"],
          signaturePalette: ["#111111", "#FFFFFF", "#FF5A36"],
          mediumAndOptics: "50mm lens, natural grain",
          antiSlopDonts: ["neon glows", "stock-photo grins"],
          lighting: "Soft overcast daylight",
          color: "Clean neutral with coral accent",
          composition: "Candid off-center framing",
          people: "Authentic everyday drivers",
          settings: "Munich urban streets",
          mood: "Calm, confident",
          avoid: ["CGI plastic skin"],
          nanoBananaPrompt: "Editorial lifestyle photography in Munich with authentic daylight",
          videoDirectives: {
            cameraMotion: "Slow handheld push-in",
            pacing: "Calm 2.5s cuts",
            transitions: "Clean hard cuts",
            avoid: "FPV drone flips",
          },
        },
      ],
    });

    const photoRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 54,
        method: "tools/call",
        params: {
          name: "get_brand_photos",
          arguments: {
            subject: "Woman picking up an electric SUV in Munich",
            aspectRatio: "4:5",
            durationSeconds: 8,
            channel: "instagram",
          },
        },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    const photos = JSON.parse(photoRes.result.content[0].text);
    expect(photos.activeCluster.id).toBe("editorial-lifestyle");
    expect(photos.composedNanoBananaPrompt).toContain("Woman picking up an electric SUV in Munich");
    expect(photos.composedNanoBananaPrompt).toContain("4:5");
    expect(photos.composedNanoBananaPrompt).toContain("#FF5A36");
    expect(photos.composedNanoBananaPrompt).toContain("neon glows");
    expect(photos.composedVeoPrompt).toContain("Woman picking up an electric SUV in Munich");
    expect(photos.composedVeoPrompt).toContain("Slow handheld push-in");
    expect(photos.composedVeoPrompt).toContain("Target duration: 8s");
    expect(photos.composedVeoPrompt).toContain("FPV drone flips");

    // Video-only mode omits image-only prompt fields
    const veoOnlyRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 55,
        method: "tools/call",
        params: {
          name: "get_brand_photos",
          arguments: {
            subject: "Electric SUV cruising along Isar river",
            mediaType: "video",
            durationSeconds: 6,
            aspectRatio: "9:16",
          },
        },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    const veoOnly = JSON.parse(veoOnlyRes.result.content[0].text);
    expect(veoOnly.composedNanoBananaPrompt).toBeUndefined();
    expect(veoOnly.composedVeoPrompt).toContain("Electric SUV cruising along Isar river");
    expect(veoOnly.composedVeoPrompt).toContain("Target duration: 6s");
    expect(veoOnly.composedVeoPrompt).toContain("9:16");
  });

  test("generate_brand_image and generate_brand_video return persisted media URLs (offline mocked)", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "", accessToken: "" });
    const fakePngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");
    const fakeMp4Base64 = Buffer.from("ftypisom-mock-mp4").toString("base64");
    let pollCalls = 0;

    const mediaFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes(":generateContent")) {
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  { text: "Generated editorial shot." },
                  { inlineData: { mimeType: "image/png", data: fakePngBase64 } },
                ],
              },
            },
          ],
        });
      }
      if (url.includes(":predictLongRunning")) {
        return Response.json({ name: "models/veo-2.0-generate-001/operations/op-123" });
      }
      if (url.includes("operations/op-123")) {
        pollCalls += 1;
        if (pollCalls === 1) {
          return Response.json({ done: false });
        }
        return Response.json({
          done: true,
          response: {
            generateVideoResponse: {
              generatedSamples: [{ video: { bytesBase64Encoded: fakeMp4Base64, mimeType: "video/mp4" } }],
            },
          },
        });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    const deps = {
      store,
      rag,
      assetStore,
      defaultBrandId: "finn",
      origin: "https://qontext.example",
      geminiApiKey: "test-key",
      mediaFetch,
    };

    // 1. generate_brand_image returns HTTPS URL + inline MCP image block + persists in assetStore
    const imgRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 60,
        method: "tools/call",
        params: {
          name: "generate_brand_image",
          arguments: { subject: "Electric SUV in Munich", aspectRatio: "4:5" },
        },
      },
      deps
    )) as { result: { isError: boolean; content: { type: string; text?: string; data?: string; mimeType?: string }[] } };
    expect(imgRes.result.isError).toBe(false);
    const imgMeta = JSON.parse(imgRes.result.content[0].text!);
    expect(imgMeta.imageUrl).toContain("https://qontext.example/api/brands/finn/media/gen-image-");
    expect(imgMeta.mimeType).toBe("image/png");
    expect(imgRes.result.content[1]).toEqual({ type: "image", data: fakePngBase64, mimeType: "image/png" });
    expect(await assetStore.getObject(imgMeta.gcsUri)).not.toBeNull();

    // 2. generate_brand_video starts job -> returns pending + operationName
    const vidStartRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 61,
        method: "tools/call",
        params: {
          name: "generate_brand_video",
          arguments: { subject: "Electric SUV cruising in Munich", durationSeconds: 6, aspectRatio: "16:9" },
        },
      },
      deps
    )) as { result: { isError: boolean; content: { text: string }[] } };
    expect(vidStartRes.result.isError).toBe(false);
    const vidStart = JSON.parse(vidStartRes.result.content[0].text);
    expect(vidStart.status).toBe("pending");
    expect(vidStart.operationName).toBe("models/veo-2.0-generate-001/operations/op-123");

    // 3. First poll -> still pending
    const vidPoll1Res = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 62,
        method: "tools/call",
        params: { name: "generate_brand_video", arguments: { operationName: vidStart.operationName } },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(JSON.parse(vidPoll1Res.result.content[0].text).status).toBe("pending");

    // 4. Second poll -> ready with persisted MP4 URL
    const vidPoll2Res = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 63,
        method: "tools/call",
        params: { name: "generate_brand_video", arguments: { operationName: vidStart.operationName } },
      },
      deps
    )) as { result: { isError: boolean; content: { text: string }[] } };
    expect(vidPoll2Res.result.isError).toBe(false);
    const vidReady = JSON.parse(vidPoll2Res.result.content[0].text);
    expect(vidReady.status).toBe("ready");
    expect(vidReady.videoUrl).toContain("https://qontext.example/api/brands/finn/media/gen-video-");
    expect(vidReady.mimeType).toBe("video/mp4");
    expect(await assetStore.getObject(vidReady.gcsUri)).not.toBeNull();
  });

  test("get_brand_image reuses a fitting library photo, else generates and adds it to the Asset Library", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "", accessToken: "" });
    const finn = (await store.getBrand("finn"))!;
    await store.saveBrand("finn", {
      ...structuredClone(finn),
      images: [{ id: "img-bf", url: "https://cdn.example/bf.jpg", kind: "hero", alt: "Black Friday sale hero", subject: "Black Friday sale hero" }],
    });
    const fakePngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
    let judgeMatch: string | null = "img-bf";
    let judgeFails = false;
    const mediaFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("image") && url.includes(":generateContent")) {
        return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: fakePngBase64 } }] } }] });
      }
      if (url.includes(":generateContent")) {
        if (judgeFails) return Response.json({ error: { message: "quota" } }, { status: 429 });
        const text = JSON.stringify({ matchId: judgeMatch, reason: judgeMatch ? "Same occasion." : "No Easter visual." });
        return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;
    const deps = { store, rag, assetStore, defaultBrandId: "finn", origin: "https://qontext.example", geminiApiKey: "test-key", mediaFetch };
    const call = async (context: string) =>
      (await handleMcpRequest(
        { jsonrpc: "2.0", id: 70, method: "tools/call", params: { name: "get_brand_image", arguments: { context, channel: "instagram" } } },
        deps
      )) as { result: { isError: boolean; content: { type: string; text?: string }[] } };

    const reused = await call("Black Friday offer, Instagram 4:5");
    expect(reused.result.isError).toBe(false);
    const reusedMeta = JSON.parse(reused.result.content[0].text!);
    expect(reusedMeta.decision).toBe("reused");
    expect(reusedMeta.imageUrl).toBe("https://cdn.example/bf.jpg");

    judgeMatch = null;
    const generated = await call("Easter campaign, Instagram 4:5");
    expect(generated.result.isError).toBe(false);
    const genMeta = JSON.parse(generated.result.content[0].text!);
    expect(genMeta.decision).toBe("generated");
    expect(genMeta.addedToAssetLibrary).toBe(true);
    expect(generated.result.content[1].type).toBe("image");
    const images = (await store.getBrand("finn"))!.images ?? [];
    const added = images.find((img) => img.id === genMeta.assetId);
    expect(added?.customTags).toEqual(["Generated", "Easter campaign, Instagram 4:5"]);

    // A failed fit check still returns an existing library photo instead of generating.
    judgeFails = true;
    const fallback = JSON.parse((await call("Summer campaign, Instagram 4:5")).result.content[0].text!);
    expect(fallback.decision).toBe("reused");
    expect(fallback.reason).toContain("Fit check failed");
  });

  test("get_brand_photos exposes Asset Library tags, availableTags counts, and filters by tag/tags", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const finn = (await store.getBrand("finn"))!;
    await store.saveBrand("finn", {
      ...structuredClone(finn),
      images: [
        {
          id: "img-hero-1",
          url: "https://cdn.example/hero.jpg",
          kind: "hero",
          alt: "Munich hero SUV",
          tags: ["Hero", "Munich"],
        },
        {
          id: "img-prod-1",
          url: "https://cdn.example/prod.jpg",
          kind: "product",
          alt: "BMW iX studio",
          // No explicit tags -> auto-derives "Product" matching Asset Library UI
        },
        {
          id: "img-hidden",
          url: "https://cdn.example/hidden.jpg",
          kind: "editorial",
          alt: "Hidden",
          tags: ["HiddenTag"],
          excluded: true,
        },
      ],
    });

    const deps = { store, rag, defaultBrandId: "finn" };
    const allRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 70, method: "tools/call", params: { name: "get_brand_photos", arguments: {} } },
      deps
    )) as { result: { content: { text: string }[] } };
    const all = JSON.parse(allRes.result.content[0].text);
    expect(all.availableTags).toEqual([
      { tag: "Hero", count: 1 },
      { tag: "Munich", count: 1 },
      { tag: "Product", count: 1 },
    ]);
    expect(all.photos.find((p: { id: string }) => p.id === "img-prod-1").tags).toEqual(["Product"]);

    const filteredRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 71, method: "tools/call", params: { name: "get_brand_photos", arguments: { tag: "munich" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    const filtered = JSON.parse(filteredRes.result.content[0].text);
    expect(filtered.photos.map((p: { id: string }) => p.id)).toEqual(["img-hero-1"]);
  });

  test("generate_brand_image retries without invalid refs/config, falls back to gemini-3.1-flash-image, and resolves legacy brand aliases", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "", accessToken: "" });
    const fakePngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");
    const requestedModels: string[] = [];

    const mediaFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const m = /\/models\/([^:]+):generateContent/.exec(url);
      if (m) {
        requestedModels.push(decodeURIComponent(m[1]));
        if (m[1] === "gemini-2.5-flash-image") {
          return Response.json({ error: { message: "Temporary 503" } }, { status: 503 });
        }
        return Response.json({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: "image/png", data: fakePngBase64 } }],
              },
            },
          ],
        });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    const deps = {
      store,
      rag,
      assetStore,
      defaultBrandId: "finn",
      origin: "https://qontext.example",
      geminiApiKey: "test-key",
      mediaFetch,
    };

    const imgRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 80,
        method: "tools/call",
        params: {
          name: "generate_brand_image",
          arguments: { brandId: "finn-brand-book-2025", subject: "Hero banner", aspectRatio: "unsupported-ratio" },
        },
      },
      deps
    )) as { result: { isError: boolean; content: { text?: string }[] } };
    expect(imgRes.result.isError).toBe(false);
    expect(requestedModels).toEqual(["gemini-2.5-flash-image", "gemini-3.1-flash-image"]);
    const imgMeta = JSON.parse(imgRes.result.content[0].text!);
    expect(imgMeta.brandId).toBe("finn");
    expect(imgMeta.model).toBe("gemini-3.1-flash-image");

    const missingRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 81,
        method: "tools/call",
        params: { name: "get_brand_brief", arguments: { brandId: "does-not-exist" } },
      },
      deps
    )) as { result: { isError: boolean; content: { text?: string }[] } };
    expect(missingRes.result.isError).toBe(true);
    expect(missingRes.result.content[0].text).toContain('Brand "does-not-exist" not found.');
    expect(missingRes.result.content[0].text).toContain("Available brands: finn");
  });
});
