import { describe, expect, test } from "bun:test";
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { mergeDeepCrawlIntoProfile } from "./deepCrawl";

function makeProfile(overrides: Partial<BrandSystemProfile> = {}): BrandSystemProfile {
  return {
    id: "happyops",
    updatedAt: "2026-11-29T12:00:00Z",
    track: "website",
    sourceSummary: "https://happyops.example",
    contextTree: [],
    master: {
      brandName: "Happy Ops (Edited)",
      tagline: "Custom tagline",
      colors: [],
      typography: [],
      spacingScale: [],
      borderRadii: [],
      intent: {
        summary: "Test",
        audience: "Teams",
        toneWords: ["Clear"],
        doList: [],
        dontList: [],
      },
    },
    subLayers: [],
    assets: [],
    images: [
      {
        id: "img-1",
        url: "https://happyops.example/hero.jpg",
        kind: "hero",
        alt: "Hero",
        width: 1200,
        height: 800,
        tags: ["hero-curated"],
      },
    ],
    icons: [
      {
        id: "icon-1",
        name: "home",
        svgMarkup: "<svg viewBox='0 0 24 24'><path d='M1 1'/></svg>",
        style: "outlined",
        width: 24,
        height: 24,
      },
    ],
    iconStyle: { style: "outlined", count: 1 },
    deepCrawlStatus: "crawling",
    ...overrides,
  };
}

describe("mergeDeepCrawlIntoProfile", () => {
  test("appends new deep-crawled assets and icon library without clobbering user edits", () => {
    const current = makeProfile();
    const deep = makeProfile({
      master: { ...current.master, brandName: "Unedited Scraped Name" },
      images: [
        {
          id: "img-dup",
          url: "https://happyops.example/hero.jpg",
          kind: "hero",
          alt: "Duplicate",
          width: 1200,
          height: 800,
        },
        {
          id: "img-2",
          url: "https://happyops.example/deep-product.jpg",
          kind: "product",
          alt: "Product",
          width: 1200,
          height: 800,
        },
      ],
      icons: [
        {
          id: "icon-2",
          name: "settings",
          svgMarkup: "<svg viewBox='0 0 24 24'><circle cx='12' cy='12' r='4'/></svg>",
          style: "outlined",
          width: 24,
          height: 24,
        },
      ],
      iconStyle: {
        style: "outlined",
        count: 6,
        library: "Google Material Symbols",
        libraryPackage: "material-symbols",
        libraryUrl: "https://fonts.google.com/icons",
        recyclable: true,
      },
    });

    const merged = mergeDeepCrawlIntoProfile(current, deep);
    expect(merged.master.brandName).toBe("Happy Ops (Edited)");
    expect(merged.images?.length).toBe(2);
    expect(merged.images?.[0].tags).toEqual(["hero-curated"]);
    expect(merged.icons?.length).toBe(2);
    expect(merged.iconStyle?.library).toBe("Google Material Symbols");
    expect(merged.deepCrawlStatus).toBe("ready");
  });
});
