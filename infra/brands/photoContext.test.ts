import { describe, expect, test } from "bun:test";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { GeminiClient } from "../ai/gemini";
import { handleMcpRequest } from "../mcp/handler";
import { serializeProfileToDesignMd } from "./bridge";
import { analyzeBrandPhotos } from "./photoContext";
import { BrandStore } from "./store";
import { BrandRagService } from "../rag/service";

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
});
