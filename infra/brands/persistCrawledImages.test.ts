import { describe, expect, test } from "bun:test";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { persistCrawledImages } from "./persistCrawledImages";

const PNG_B64 = Buffer.from([137, 80, 78, 71, 1, 2, 3]).toString("base64");

function makeStore() {
  const puts: { path: string; mime: string; size: number }[] = [];
  return {
    puts,
    store: {
      async putObject(path: string, data: Uint8Array, mime: string) {
        puts.push({ path, mime, size: data.byteLength });
        return { gcsUri: `gs://test/${path}`, objectPath: path, mode: "local" as const, sizeBytes: data.byteLength };
      },
    },
  };
}

const profile = (images: unknown[]) => ({ id: "acme", images }) as unknown as BrandSystemProfile;

describe("persistCrawledImages", () => {
  test("stores inline and fetched images, rewrites URLs, keeps provenance", async () => {
    const { puts, store } = makeStore();
    const fetchImpl = (async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "Content-Type": "image/webp" } })) as unknown as typeof fetch;
    const out = await persistCrawledImages(
      profile([
        { id: "a", url: "https://cdn.acme.com/a.png", dataUri: `data:image/png;base64,${PNG_B64}`, kind: "hero", alt: "" },
        { id: "b", url: "https://cdn.acme.com/b.webp", kind: "product", alt: "" },
      ]),
      { assetStore: store, origin: "https://q.example/", fetchImpl }
    );
    expect(puts.map((p) => p.mime)).toEqual(["image/png", "image/webp"]);
    expect(puts[0].path).toMatch(/^brands\/acme\/crawl\/[0-9a-f]{64}\.png$/);
    const [a, b] = out.images!;
    expect(a.url).toBe("https://q.example/api/brands/acme/media/a");
    expect(a.dataUri).toBeUndefined();
    expect(a.sourceUrl).toBe("https://cdn.acme.com/a.png");
    expect(b.gcsUri).toStartWith("gs://test/brands/acme/crawl/");
  });

  test("skips private hosts, non-images, failures and already-stored images", async () => {
    const { puts, store } = makeStore();
    let calls = 0;
    const fetchImpl = (async (u: string) => {
      calls++;
      if (u.includes("html")) return new Response("<html>", { headers: { "Content-Type": "text/html" } });
      throw new Error("network");
    }) as unknown as typeof fetch;
    const input = [
      { id: "p", url: "http://169.254.169.254/latest", kind: "hero", alt: "" },
      { id: "h", url: "https://acme.com/html", kind: "hero", alt: "" },
      { id: "e", url: "https://acme.com/err.png", kind: "hero", alt: "" },
      { id: "s", url: "https://x/api/brands/acme/media/s", gcsUri: "gs://test/s.png", kind: "hero", alt: "" },
    ];
    const out = await persistCrawledImages(profile(input), { assetStore: store, origin: "https://q", fetchImpl });
    expect(puts).toHaveLength(0);
    expect(calls).toBe(2);
    expect(out.images).toEqual(input as never);
  });
});
