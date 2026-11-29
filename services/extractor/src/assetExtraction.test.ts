import { describe, expect, test } from "bun:test";
import { aggregateExtractions } from "./aggregate";
import type { RawPageExtraction } from "./domExtract";
import { parseHtmlFallback } from "./httpFallback";
import { extractedToBrandProfile } from "../../../infra/brands/bridge";

function makePage(overrides: Partial<RawPageExtraction> = {}): RawPageExtraction {
  return {
    url: "https://example.com/",
    title: "Acme Brand",
    description: "Design system showcase",
    links: [],
    colors: [
      { cssColor: "rgb(255, 255, 255)", usage: "background", area: 800000 },
      { cssColor: "rgb(20, 20, 21)", usage: "text", area: 120000 },
      { cssColor: "rgb(255, 80, 0)", usage: "button-bg", area: 24000 },
    ],
    logos: [],
    typography: [],
    buttons: [],
    radii: ["8px"],
    images: [],
    ...overrides,
  };
}

describe("deep website asset extraction", () => {
  test("aggregates up to 48 deduplicated images, 12 favicons, and 32 UI icons and maps them into BrandSystemProfile", () => {
    const rawImages = Array.from({ length: 22 }, (_, i) => ({
      url: `https://cdn.example.com/photos/car-${i + 1}-1600w.webp`,
      kind: (i < 3 ? "hero" : i < 14 ? "product" : "editorial") as "hero" | "product" | "editorial",
      alt: `Brand visual ${i + 1}`,
      width: 1600,
      height: 1000,
      area: 1600 * 1000 - i * 100,
      aboveFold: i < 2,
    }));
    // Add responsive smaller duplicate that should collapse onto car-1-1600w.webp
    rawImages.push({
      url: "https://cdn.example.com/photos/car-1-640w.webp",
      kind: "product",
      alt: "Small duplicate",
      width: 640,
      height: 400,
      area: 640 * 400,
      aboveFold: false,
    });

    const rawIcons = Array.from({ length: 18 }, (_, i) => ({
      name: `ui-icon-${i + 1}`,
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M${i + 1} 2h12v12H${i + 1}z"/></svg>`,
      style: "outlined" as const,
      colorCss: "rgb(20, 20, 21)",
      width: 24,
      height: 24,
    }));

    const rawFavicons = [
      { url: "https://example.com/favicon.svg", rel: "icon", mimeType: "image/svg+xml" },
      { url: "https://example.com/apple-touch-icon.png", rel: "apple-touch-icon", sizes: "180x180" },
      { url: "https://example.com/favicon-32x32.png", rel: "icon", sizes: "32x32" },
    ];

    const extracted = aggregateExtractions(
      new URL("https://example.com/"),
      [makePage({ images: rawImages, icons: rawIcons, favicons: rawFavicons })],
      [],
      150
    );

    expect(extracted.images.length).toBe(22);
    expect(extracted.images.some((i) => i.url.includes("640w"))).toBe(false);
    expect(extracted.favicons?.length).toBe(3);
    expect(extracted.icons?.length).toBe(18);

    const profile = extractedToBrandProfile(extracted);
    expect(profile.images?.length).toBe(22);
    expect(profile.favicons?.length).toBe(3);
    expect(profile.icons?.length).toBe(18);
    expect(profile.iconStyle?.style).toBe("outlined");
  });

  test("HTTP fallback parses all favicon links and more than 6 images including srcset", () => {
    const imgs = Array.from({ length: 12 }, (_, i) =>
      `<img src="https://cdn.example.com/photo-${i + 1}.jpg" srcset="https://cdn.example.com/photo-${i + 1}-800.jpg 800w, https://cdn.example.com/photo-${i + 1}-1600.jpg 1600w" width="1200" height="800" alt="Photo ${i + 1}" />`
    ).join("\n");

    const html = `<!doctype html><html><head>
      <title>Acme Cars</title>
      <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
      <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
      <link rel="icon" sizes="32x32" href="/favicon-32x32.png" />
      <meta property="og:image" content="https://cdn.example.com/og-hero.jpg" />
    </head><body>${imgs}</body></html>`;

    const parsed = parseHtmlFallback(html, new URL("https://example.com/"));
    expect(parsed.favicons?.length).toBe(3);
    expect(parsed.images.length).toBe(13);
    expect(parsed.images.some((i) => i.url.includes("1600.jpg"))).toBe(true);
  });

  test("detects reusable icon library from stylesheets, DOM hints, and SVG classes", () => {
    const googleExtracted = aggregateExtractions(
      new URL("https://happyops.example/"),
      [
        makePage({
          fontStylesheetUrls: ["https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined"],
          iconLibraryHints: ["google-material-symbols"],
        }),
      ],
      [],
      50
    );
    expect(googleExtracted.iconStyle?.library).toBe("Google Material Symbols");
    expect(googleExtracted.iconStyle?.libraryPackage).toBe("material-symbols");
    expect(googleExtracted.iconStyle?.recyclable).toBe(true);

    const lucideExtracted = aggregateExtractions(
      new URL("https://acme.example/"),
      [
        makePage({
          icons: [
            {
              name: "search",
              svgMarkup: '<svg class="lucide lucide-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/></svg>',
              style: "outlined",
              colorCss: "rgb(20, 20, 21)",
              width: 20,
              height: 20,
              className: "lucide lucide-search",
            },
          ],
        }),
      ],
      [],
      50
    );
    expect(lucideExtracted.iconStyle?.library).toBe("Lucide");
    expect(lucideExtracted.iconStyle?.libraryPackage).toBe("lucide-react");
    expect(lucideExtracted.iconStyle?.recyclable).toBe(true);
    const profile = extractedToBrandProfile(lucideExtracted);
    expect(profile.iconStyle?.library).toBe("Lucide");
  });
});
