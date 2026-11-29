import { describe, expect, test } from "bun:test";
import {
  canonicalImageStem,
  extractHtmlImageCandidates,
  harvestUrlSource,
  rewriteGoogleDriveUrl,
} from "./urlHarvester";

function fakeJpeg(bytesLen: number, seed = 1): Uint8Array {
  const buf = new Uint8Array(bytesLen);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  for (let i = 4; i < bytesLen; i++) buf[i] = (i + seed) % 251;
  return buf;
}

describe("URL & Google Drive Image Harvester", () => {
  test("extractHtmlImageCandidates extracts og:image, highest-res srcset, picture, CSS bg, and skips icons/logos/SVGs", () => {
    const html = `
      <html>
        <head>
          <meta property="og:image" content="https://cdn.brand.example/editorial/hero-main.jpg" />
          <link rel="icon" href="/favicon.ico" />
        </head>
        <body>
          <img src="/assets/icons/menu-icon.png" width="24" height="24" />
          <img src="/brand/company-logo.svg" />
          <img src="https://cdn.brand.example/badges/trustpilot-badge.png" />
          <picture>
            <source srcset="https://cdn.brand.example/shots/car-lake-480w.jpg 480w, https://cdn.brand.example/shots/car-lake-1600w.jpg 1600w" />
            <img src="https://cdn.brand.example/shots/car-lake-480w.jpg" />
          </picture>
          <img src="/_next/image?url=%2Fmedia%2Fstudio-bar.jpg&w=384&q=75" />
          <img src="/_next/image?url=%2Fmedia%2Fstudio-bar.jpg&w=1920&q=75" />
          <div style="background-image: url('/photos/cocoa-harvest.webp')"></div>
          <script>window.__DATA__ = {"img":"https:\\/\\/images.ctfassets.net\\/abc\\/campaign-autumn.jpg?w=1440"};</script>
        </body>
      </html>
    `;

    const candidates = extractHtmlImageCandidates(html, "https://www.brand.example/de");
    expect(candidates).toContain("https://cdn.brand.example/editorial/hero-main.jpg");
    expect(candidates).toContain("https://cdn.brand.example/shots/car-lake-1600w.jpg");
    expect(candidates).not.toContain("https://cdn.brand.example/shots/car-lake-480w.jpg");
    expect(candidates).toContain("https://www.brand.example/_next/image?url=%2Fmedia%2Fstudio-bar.jpg&w=1920&q=75");
    expect(candidates).not.toContain("https://www.brand.example/_next/image?url=%2Fmedia%2Fstudio-bar.jpg&w=384&q=75");
    expect(candidates).toContain("https://www.brand.example/photos/cocoa-harvest.webp");
    expect(candidates).toContain("https://images.ctfassets.net/abc/campaign-autumn.jpg?w=1440");

    // Icons, logos, badges, and SVGs must be excluded
    expect(candidates.some((u) => /favicon|icon|logo|trustpilot|\.svg/i.test(u))).toBe(false);
    expect(canonicalImageStem("https://a.com/x/hero-480w.jpg")).toBe(
      canonicalImageStem("https://a.com/x/hero-1600w.webp")
    );
  });

  test("blocks private/SSRF URLs and unsafe redirect targets", async () => {
    const res1 = await harvestUrlSource("http://127.0.0.1/admin.jpg");
    expect(res1.files).toHaveLength(0);
    expect(res1.error).toContain("Blocked");

    const res2 = await harvestUrlSource("http://169.254.169.254/latest/meta-data");
    expect(res2.files).toHaveLength(0);
    expect(res2.error).toContain("Blocked");

    const redirectFetch = (async () => {
      const r = new Response("ok", { status: 200, headers: { "Content-Type": "text/html" } });
      Object.defineProperty(r, "url", { value: "http://10.0.0.5/internal" });
      return r;
    }) as typeof fetch;
    const res3 = await harvestUrlSource("https://public.example/page", { fetchImpl: redirectFetch });
    expect(res3.files).toHaveLength(0);
    expect(res3.error).toContain("unsafe redirect");
  });

  test("rewrites Google Drive share URLs, downloads public raster assets, and rejects HTML sign-in pages", async () => {
    const rewritten = rewriteGoogleDriveUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing");
    expect(rewritten?.downloadUrl).toBe(
      "https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQrStUvWxYz"
    );
    expect(rewriteGoogleDriveUrl("https://example.com/file/d/1234567890123")).toBeNull();

    const bigImg = fakeJpeg(24 * 1024, 3);
    const okDrive = await harvestUrlSource(
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing",
      {
        fetchImpl: (async (url: string) => {
          expect(url).toBe("https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQrStUvWxYz");
          return new Response(bigImg, {
            status: 200,
            headers: {
              "Content-Type": "image/jpeg",
              "Content-Disposition": 'attachment; filename="claas-field.jpg"',
            },
          });
        }) as typeof fetch,
      }
    );
    expect(okDrive.kind).toBe("drive");
    expect(okDrive.files).toHaveLength(1);
    expect(okDrive.files[0].name).toBe("claas-field.jpg");

    const htmlDrive = await harvestUrlSource(
      "https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz",
      {
        fetchImpl: (async () =>
          new Response("<html><body>Sign in to Google Drive</body></html>", {
            status: 200,
            headers: { "Content-Type": "text/html" },
          })) as typeof fetch,
      }
    );
    expect(htmlDrive.files).toHaveLength(0);
    expect(htmlDrive.error).toContain("HTML");
  });

  test("skips tiny thumbnails (< 12 KB) and falls back to extractor service on JS-heavy pages", async () => {
    const tiny = fakeJpeg(2 * 1024, 1);
    const large1 = fakeJpeg(20 * 1024, 2);
    const large2 = fakeJpeg(18 * 1024, 4);
    const extractorB64 = Buffer.from(large2).toString("base64");

    const mockFetch = (async (url: string) => {
      if (url === "https://spa.example/") {
        return new Response(
          `<html><body><img src="/tiny.jpg"/><img src="/hero-1.jpg"/></body></html>`,
          { status: 200, headers: { "Content-Type": "text/html" } }
        );
      }
      if (url === "https://spa.example/tiny.jpg") {
        return new Response(tiny, { status: 200, headers: { "Content-Type": "image/jpeg" } });
      }
      if (url === "https://spa.example/hero-1.jpg") {
        return new Response(large1, { status: 200, headers: { "Content-Type": "image/jpeg" } });
      }
      if (url === "http://extractor.local/extract") {
        return Response.json({
          images: [{ url: "https://cdn.spa.example/rendered-hero.jpg", dataUri: `data:image/jpeg;base64,${extractorB64}` }],
        });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const result = await harvestUrlSource("https://spa.example/", {
      fetchImpl: mockFetch,
      extractorUrl: "http://extractor.local",
    });

    expect(result.usedExtractorFallback).toBe(true);
    expect(result.files).toHaveLength(2);
    expect(result.files.map((f) => f.name)).toEqual(["hero-1.jpg", "rendered-hero.jpg"]);
  });

  test("normalizes bare domain inputs like finn.com to https://", async () => {
    const img = fakeJpeg(16 * 1024, 9);
    const seenUrls: string[] = [];
    const mockFetch = (async (url: string) => {
      seenUrls.push(url);
      if (url === "https://finn.com") {
        return new Response(`<html><body><img src="/hero.jpg" width="1200" height="800"/></body></html>`, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      if (url === "https://finn.com/hero.jpg") {
        return new Response(img, { status: 200, headers: { "Content-Type": "image/jpeg" } });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const result = await harvestUrlSource("finn.com", { fetchImpl: mockFetch });
    expect(seenUrls[0]).toBe("https://finn.com");
    expect(result.files).toHaveLength(1);
  });
});
