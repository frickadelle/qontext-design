import { describe, expect, test } from "bun:test";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { BrandRagService } from "../rag/service";
import { GcsAssetStore } from "../storage/gcs";
import { handleBrandRoute } from "./routes";
import { BrandStore } from "./store";
import {
  extractPublicFontStylesheets,
  inferFontMetaFromFilename,
  isAllowedFontStylesheetUrl,
  renderBrandTokensCss,
} from "./tokensCss";

const FAKE_WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x20]);

describe("Reusable Brand Fonts & tokens.css", () => {
  test("allowlists public HTTPS webfont stylesheets and blocks untrusted/injection URLs", () => {
    expect(isAllowedFontStylesheetUrl("https://fonts.googleapis.com/css2?family=Fraunces:wght@600&display=swap")).toBe(true);
    expect(isAllowedFontStylesheetUrl("https://fonts.bunny.net/css?family=inter:400,600")).toBe(true);
    expect(isAllowedFontStylesheetUrl("http://fonts.googleapis.com/css2?family=Inter")).toBe(false);
    expect(isAllowedFontStylesheetUrl("https://evil.example/evil.css")).toBe(false);
    expect(isAllowedFontStylesheetUrl('https://fonts.googleapis.com/css2?family=Inter");body{display:none}')).toBe(false);

    const html = `
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&amp;display=swap" />
        <link rel="stylesheet" href="https://evil.example/tracker.css" />
      </head>
    `;
    expect(extractPublicFontStylesheets(html, "https://brand.example/")).toEqual([
      "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&display=swap",
    ]);
  });

  test("infers family, weight, and style from uploaded font filenames", () => {
    expect(inferFontMetaFromFilename("BrandSans-BoldItalic.woff2")).toEqual({
      family: "BrandSans",
      weight: "700",
      style: "italic",
    });
    expect(inferFontMetaFromFilename("fonts/Nordic_Display-SemiBold.otf")).toEqual({
      family: "Nordic Display",
      weight: "600",
      style: "normal",
    });
  });

  test("uploads .woff2 into GCS, serves /media with CORS headers, and emits @font-face + @import + :root on GET /tokens.css", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const assetStore = new GcsAssetStore({ projectId: "", bucket: "" });

    const mockFetch = (async (url: string) => {
      if (url === "https://brand.example/") {
        return new Response(
          `<html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&display=swap"/></head><body></body></html>`,
          { status: 200, headers: { "Content-Type": "text/html" } }
        );
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const deps = {
      store,
      rag,
      assetStore,
      fetchImpl: mockFetch,
      jsonHeaders: () => ({ "Content-Type": "application/json" }),
      securityHeaders: {},
    };

    const form = new FormData();
    form.append("files", new File([FAKE_WOFF2], "FinnHeadline-Bold.woff2", { type: "font/woff2" }));
    form.append("urls", "https://brand.example/");

    const uploadRes = await handleBrandRoute(
      new Request("https://qontext.example/api/brands/finn/sources", { method: "POST", body: form }),
      new URL("https://qontext.example/api/brands/finn/sources"),
      deps
    );
    expect(uploadRes?.status).toBe(201);
    const body = (await uploadRes!.json()) as { profile: BrandSystemProfile };
    expect(body.profile.fontAssets).toHaveLength(1);
    expect(body.profile.fontAssets?.[0].family).toBe("FinnHeadline");
    expect(body.profile.fontAssets?.[0].weight).toBe("700");
    expect(body.profile.fontStylesheetUrls).toEqual([
      "https://fonts.googleapis.com/css2?family=Fraunces:wght@600&display=swap",
    ]);

    // GET /media/:assetId serves font/woff2 with CORS headers required by @font-face
    const fontUrl = new URL(body.profile.fontAssets![0].mediaUrl);
    const mediaRes = await handleBrandRoute(new Request(fontUrl.toString()), fontUrl, deps);
    expect(mediaRes?.status).toBe(200);
    expect(mediaRes?.headers.get("Content-Type")).toBe("font/woff2");
    expect(mediaRes?.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(mediaRes?.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");

    // GET /api/brands/finn/tokens.css emits @import, @font-face, and :root tokens with https origin
    const cssRes = await handleBrandRoute(
      new Request("http://internal/api/brands/finn/tokens.css", {
        headers: { "x-forwarded-proto": "https", "x-forwarded-host": "qontext.example" },
      }),
      new URL("http://internal/api/brands/finn/tokens.css"),
      deps
    );
    expect(cssRes?.status).toBe(200);
    expect(cssRes?.headers.get("Content-Type")).toContain("text/css");
    expect(cssRes?.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const css = await cssRes!.text();
    expect(css).toContain('@import url("https://fonts.googleapis.com/css2?family=Fraunces:wght@600&display=swap");');
    expect(css).toContain('font-family: "FinnHeadline";');
    expect(css).toContain('src: url("https://qontext.example/api/brands/finn/media/');
    expect(css).toContain('format("woff2")');
    expect(css).toContain("--brand-primary:");
    expect(css).toContain('--brand-font-heading: "FinnHeadline"');

    // Also verify sanitization directly on malicious family names
    const sanitized = renderBrandTokensCss({
      ...body.profile,
      fontAssets: [{ ...body.profile.fontAssets![0], family: 'Evil"}; body{display:none}' }],
    });
    expect(sanitized).not.toContain('Evil"};');

    // Auto-maps self-hosted OSS fonts (e.g. InterVariable, Adamina, Inter Tight) to Google Fonts CSS2
    const ossCss = renderBrandTokensCss({
      ...body.profile,
      fontAssets: [],
      fontStylesheetUrls: [],
      master: {
        ...body.profile.master,
        typography: [
          { role: "Heading", family: "WorkSans BoldItalic", weight: "700", size: "40px", lineHeight: "1.1", sample: "Hi" },
          { role: "Body", family: "inter latin variable wghtOnly", weight: "400", size: "16px", lineHeight: "1.5", sample: "Body" },
        ],
      },
    });
    expect(ossCss).toContain(
      '@import url("https://fonts.googleapis.com/css2?family=Work+Sans:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap");'
    );
  });
});
