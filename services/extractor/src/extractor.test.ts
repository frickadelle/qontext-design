import { describe, expect, it } from "bun:test";
import type { BrandingResult } from "dembrandt/types";
import { aggregateExtractions, areColorsPerceptuallyClose, classifySurfaceFromBg, deriveBrandName, parseCssColorToRgb, rgbToHex } from "./aggregate";
import { parseSitemapUrls, selectRepresentativeSubpages } from "./archetypes";
import {
  computeDembrandtHardCapMs,
  DEFAULT_DEMBRANDT_NAV_TIMEOUT_MS,
  deriveControlConstraints,
  enrichBrandDataWithDembrandt,
  MAX_DEMBRANDT_HARD_CAP_MS,
  runDembrandtOnBrowser,
  withHardTimeout,
} from "./dembrandtBridge";
import type { RawPageExtraction } from "./domExtract";
import {
  buildRegionalComFallbackUrl,
  detectBotProtectionInfo,
  detectCloudflareChallenge,
  isBlockedOrInterstitialPage,
  isInterstitialTitle,
  parseHtmlFallback,
} from "./httpFallback";
import {
  canonicalizeExtractedLogos,
  extractJsonLdLogoCandidates,
  extractSiteStems,
  isNonBrandLogoAsset,
} from "./logoFilter";
import { deriveRecoloredMonochromeSvg, ensureStandaloneSvg, inferSurfaceFromSvg } from "./logoSvg";
import { encodeRawPixelsToPng, extractHexColorsFromText, pdfExtractionToBrandData } from "./pdfExtract";
import { buildWwwFallbackUrl, isBlockedIp, normalizeAndValidateUrl, resolveReachableRootUrl } from "./urlSafety";

describe("urlSafety (SSRF protection)", () => {
  it("normalizes bare domains to https", () => {
    const url = normalizeAndValidateUrl("finn.com");
    expect(url.toString()).toBe("https://finn.com/");
  });

  it("blocks localhost, metadata server, and private RFC1918 IPs", () => {
    expect(() => normalizeAndValidateUrl("http://localhost:8080")).toThrow();
    expect(() => normalizeAndValidateUrl("http://169.254.169.254/latest/meta-data")).toThrow();
    expect(() => normalizeAndValidateUrl("http://metadata.google.internal")).toThrow();
    expect(() => normalizeAndValidateUrl("http://10.0.0.5")).toThrow();
    expect(() => normalizeAndValidateUrl("http://192.168.1.1")).toThrow();
    expect(() => normalizeAndValidateUrl("https://not-a-valid-domain-xyz123456.invalid")).toThrow(/blocked host/i);
    expect(() => normalizeAndValidateUrl("file:///etc/passwd")).toThrow();
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("8.8.8.8")).toBe(false);
  });

  it("falls back from bare apex domain to www.<host> on TLS/network failure while enforcing SSRF checks", async () => {
    expect(buildWwwFallbackUrl(new URL("https://frosta.com/"))?.toString()).toBe("https://www.frosta.com/");
    expect(buildWwwFallbackUrl(new URL("https://www.frosta.com/"))).toBeNull();
    expect(buildWwwFallbackUrl(new URL("https://shop.frosta.com/"))).toBeNull();

    const checkedHosts: string[] = [];
    const mockHostCheck = async (u: URL) => {
      checkedHosts.push(u.hostname);
    };
    const mockFetch = (async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target.startsWith("https://frosta.com/")) {
        throw new Error("ERR_SSL_UNRECOGNIZED_NAME_ALERT");
      }
      return new Response(null, { status: 200 });
    }) as typeof fetch;

    const resolved = await resolveReachableRootUrl(new URL("https://frosta.com/"), mockFetch, mockHostCheck);
    expect(resolved.toString()).toBe("https://www.frosta.com/");
    expect(checkedHosts).toEqual(["frosta.com", "www.frosta.com"]);

    // Never bypass blocked host errors via www fallback
    await expect(
      resolveReachableRootUrl(
        new URL("https://internal.test/"),
        mockFetch,
        async () => {
          throw new Error("Host resolves to blocked IP: 10.0.0.5");
        }
      )
    ).rejects.toThrow(/blocked IP/i);
  });
});

describe("archetypes (Smart 2-Layer link triage)", () => {
  it("picks 1 representative page per archetype and skips legal/media/external links", () => {
    const base = new URL("https://www.finn.com/");
    const selected = selectRepresentativeSubpages(
      base,
      [
        { href: "https://www.finn.com/", text: "Home" },
        { href: "https://www.finn.com/de-DE/cars", text: "Auto Abo Modelle" },
        { href: "https://www.finn.com/de-DE/pricing", text: "Preise" },
        { href: "https://www.finn.com/de-DE/about", text: "About FINN" },
        { href: "https://www.finn.com/de-DE/login", text: "Login" },
        { href: "https://www.finn.com/de-DE/blog", text: "Blog" },
        { href: "https://www.finn.com/de-DE/impressum", text: "Impressum" },
        { href: "https://www.finn.com/brochure.pdf", text: "PDF" },
        { href: "https://other-site.com/pricing", text: "External" },
      ],
      5
    );
    expect(selected.length).toBe(5);
    expect(selected.map((s) => s.archetype)).toEqual(["catalog", "pricing", "docs", "company", "auth"]);
  });

  it("allows up to 5 path levels by default and skips excludeKeys from earlier BFS layers", () => {
    const base = new URL("https://example.com/");
    const selected = selectRepresentativeSubpages(
      base,
      [
        { href: "https://example.com/a/b/c/d/e", text: "Products Deep 5" },
        { href: "https://example.com/a/b/c/d/e/f", text: "Too Deep 6" },
        { href: "https://example.com/about", text: "About" },
      ],
      5,
      { excludeKeys: new Set(["example.com/about"]) }
    );
    expect(selected.map((s) => s.url)).toEqual(["https://example.com/a/b/c/d/e"]);
  });

  it("includes allowed brand subdomains and parses sitemap.xml candidates", () => {
    const base = new URL("https://linear.app/");
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://linear.app/features</loc></url>
        <url><loc>https://linear.app/pricing</loc></url>
        <url><loc>https://docs.linear.app/getting-started</loc></url>
        <url><loc>https://brand.linear.app/</loc></url>
        <url><loc>https://evil.linear.app/phish</loc></url>
        <url><loc>https://linear.app/privacy</loc></url>
      </urlset>`;
    const parsed = parseSitemapUrls(sitemap, base);
    expect(parsed.map((p) => p.href)).toEqual([
      "https://linear.app/features",
      "https://linear.app/pricing",
      "https://docs.linear.app/getting-started",
      "https://brand.linear.app/",
    ]);

    const selected = selectRepresentativeSubpages(base, parsed, 7);
    expect(selected.map((s) => s.url)).toEqual([
      "https://linear.app/features",
      "https://linear.app/pricing",
      "https://docs.linear.app/getting-started",
      "https://brand.linear.app/",
    ]);
  });
});

describe("aggregateExtractions", () => {
  it("merges multi-page tokens, pairs dark/light logos, and asks only relevant questions", () => {
    expect(rgbToHex(parseCssColorToRgb("rgb(65, 43, 207)")!)).toBe("#412BCF");
    expect(classifySurfaceFromBg("rgb(17, 17, 20)").surface).toBe("dark");
    expect(classifySurfaceFromBg("rgb(255, 255, 255)").surface).toBe("light");

    const mockPage: RawPageExtraction = {
      url: "https://finn.com/",
      title: "FINN — Auto Abo",
      description: "Flexible car subscriptions.",
      links: [],
      colors: [
        { cssColor: "rgb(255, 255, 255)", usage: "background", area: 1_200_000 },
        { cssColor: "rgb(17, 17, 20)", usage: "text", area: 400_000 },
        { cssColor: "rgb(65, 43, 207)", usage: "button-bg", area: 12_000 },
      ],
      logos: [
        {
          kind: "svg",
          placement: "header",
          svgMarkup: "<svg viewBox='0 0 100 30'><text>FINN</text></svg>",
          width: 100,
          height: 30,
          bgCss: "rgb(255, 255, 255)",
          score: 85,
        },
      ],
      typography: [
        {
          role: "display",
          family: '"Geist", sans-serif',
          weight: "600",
          size: "48px",
          lineHeight: "52px",
          letterSpacing: "-0.02em",
          sample: "Auto Abo",
        },
      ],
      buttons: [
        {
          label: "Find your car",
          bgCss: "rgb(65, 43, 207)",
          textCss: "rgb(255, 255, 255)",
          borderCss: "",
          borderRadius: "8px",
          padding: "12px 20px",
          fontSize: "14px",
          fontWeight: "500",
        },
      ],
      radii: ["8px", "8px", "12px"],
      images: [
        {
          url: "https://cdn.finn.com/hero.jpg",
          kind: "hero",
          alt: "FINN electric SUV",
          width: 1200,
          height: 700,
          area: 600_000,
          aboveFold: true,
        },
      ],
    };

    const result = aggregateExtractions(
      new URL("https://finn.com/"),
      [mockPage],
      [
        {
          url: "https://finn.com/",
          archetype: "landing",
          title: "FINN — Auto Abo",
          status: "ok",
          durationMs: 1200,
          colorCount: 3,
          logoCount: 1,
          imageCount: 1,
        },
      ],
      1400
    );

    expect(result.brandName).toBe("FINN");
    expect(result.logos.onLight?.kind).toBe("svg");
    expect(result.logos.onDark).toBeUndefined();
    expect(result.colors.some((c) => c.hex === "#412BCF" && c.role === "primary")).toBe(true);
    expect(result.images.length).toBe(1);
    // Should ask about missing dark logo and internal tooling theme (since public site is light)
    expect(result.questions.map((q) => q.field)).toContain("dark_logo");
    expect(result.questions.map((q) => q.field)).toContain("internal_tooling_theme");
  });
});

describe("dembrandtBridge (OSS dembrandt + DESIGN.md + DTCG + agent-kit constraints)", () => {
  it("enriches brand data with semantic colors, DESIGN.md, DTCG tokens, WCAG, and control constraints", () => {
    const base = aggregateExtractions(new URL("https://finn.com/"), [], [], 800);
    const mockDembrandt = {
      url: "https://finn.com/",
      extractedAt: "2026-11-28T16:00:00.000Z",
      siteName: "FINN",
      colors: {
        semantic: {
          primary: "#412bcf",
          background: "#ffffff",
          text: "#111114",
        },
        palette: [
          {
            color: "#412bcf",
            normalized: "#412bcf",
            count: 24,
            score: 0.92,
            confidence: "high",
            role: "accent",
            tokens: ["--brand-primary"],
          },
          {
            color: "#f5f5f7",
            normalized: "#f5f5f7",
            count: 14,
            score: 0.7,
            confidence: "high",
            role: "surface",
          },
        ],
      },
      typography: {
        styles: [
          { context: "heading-1", family: '"Porsche Next", sans-serif', size: "48px", weight: 600 },
          { context: "body", family: '"Inter", sans-serif', size: "16px", weight: 400 },
        ],
        sources: { googleFonts: ["Inter"] },
      },
      spacing: { scaleType: "base-4", commonValues: [{ px: 8, display: "8px", count: 12 }] },
      borderRadius: { values: [{ value: "6px", count: 10, confidence: "high" }] },
      borders: {},
      shadows: [],
      components: {
        buttons: [
          {
            states: { default: { backgroundColor: "#412bcf", color: "#ffffff", borderRadius: "6px" } },
            box: { height: 32, boxSizing: "border-box", lineHeight: "20px", minHeight: "0px", derivedHeight: 32 },
          },
          {
            states: { default: { backgroundColor: "#111114", color: "#ffffff", borderRadius: "8px" } },
            box: { height: 40, boxSizing: "border-box", lineHeight: "20px", minHeight: "0px", derivedHeight: 40 },
          },
        ],
        inputs: [
          {
            borderRadius: "6px",
            box: { height: 36, boxSizing: "border-box", lineHeight: "20px", minHeight: "0px", derivedHeight: 36 },
          },
        ],
        links: [],
        badges: [],
      },
      breakpoints: [],
      iconSystem: [],
      frameworks: [{ name: "Next.js", version: "15", confidence: "high" }],
      wcag: [
        { fg: "#111114", bg: "#ffffff", ratio: 18.8, aa: true, aaLarge: true, aaa: true, passAA: true },
        { fg: "#999999", bg: "#ffffff", ratio: 2.8, aa: false, aaLarge: false, aaa: false, passAA: false },
      ],
    } as unknown as BrandingResult;

    const enriched = enrichBrandDataWithDembrandt(base, mockDembrandt, {
      includeDesignMd: true,
      includeDtcg: true,
    });

    expect(enriched.extractorEngine).toBe("dembrandt+playwright");
    expect(enriched.brandName).toBe("FINN");
    expect(enriched.spacing.baseUnitPx).toBe(4);
    expect(enriched.colors.some((c) => c.hex === "#412BCF" && c.role === "primary")).toBe(true);
    expect(enriched.constraints).toEqual({
      controlHeight: { min: 32, max: 40 },
      controlRadius: { min: 6, max: 8 },
    });
    expect(enriched.frameworks).toEqual(["Next.js 15"]);
    expect(enriched.typography.map((t) => `${t.role}:${t.family}`)).toEqual(["heading:Porsche Next", "body:Inter"]);
    expect(enriched.wcag).toEqual({ totalPairs: 2, passingAA: 1, failingAA: 1 });
    expect(typeof enriched.designMd).toBe("string");
    expect(enriched.designMd!.length).toBeGreaterThan(80);
    expect(enriched.dtcgTokens).toBeDefined();
    expect(typeof enriched.dtcgTokens).toBe("object");
  });

  it("derives fallback controlRadius constraints when dembrandt result is absent", () => {
    const fallback = deriveControlConstraints(null, [], ["4px", "8px"]);
    expect(fallback).toEqual({ controlRadius: { min: 4, max: 8 } });
  });

  it("preserves Playwright background, promotes saturated CTA over slate gray primary, and drops asymmetric shorthand radii", () => {
    const base = aggregateExtractions(
      new URL("https://www.tegut.com/"),
      [
        {
          url: "https://www.tegut.com/",
          title: "tegut... gute Lebensmittel",
          description: "Gute Lebensmittel!",
          links: [],
          colors: [
            { cssColor: "rgb(255, 255, 255)", usage: "background", area: 1_200_000 },
            { cssColor: "rgb(56, 66, 74)", usage: "text", area: 400_000 },
            { cssColor: "rgb(227, 237, 85)", usage: "button-bg", area: 24_000 },
            { cssColor: "rgb(255, 102, 30)", usage: "background", area: 18_000 },
          ],
          logos: [],
          typography: [],
          buttons: [
            {
              label: "Jetzt entdecken!",
              bgCss: "rgb(227, 237, 85)",
              textCss: "rgb(56, 66, 74)",
              borderCss: "",
              borderRadius: "25px",
              padding: "12px 24px",
              fontSize: "15px",
              fontWeight: "700",
            },
          ],
          radii: ["25px", "0px 25px 25px 0px"],
          images: [],
        },
      ],
      [],
      900
    );

    const mockDembrandt = {
      url: "https://www.tegut.com/",
      extractedAt: "2026-11-28T18:00:00.000Z",
      siteName: "tegut",
      colors: {
        semantic: { primary: "#38424a", text: "#38424a" },
        palette: [
          { color: "#38424a", normalized: "#38424a", count: 50, score: 0.9, role: "text" },
          { color: "#e3ed55", normalized: "#e3ed55", count: 11, score: 0.8, role: "accent" },
          { color: "#ff661e", normalized: "#ff661e", count: 8, score: 0.7, role: "accent" },
        ],
      },
      borderRadius: {
        values: [
          { value: "0px 25px 25px 0px", count: 14 },
          { value: "25px", count: 11 },
        ],
      },
    } as unknown as BrandingResult;

    const enriched = enrichBrandDataWithDembrandt(base, mockDembrandt, { includeDesignMd: false, includeDtcg: false });
    expect(enriched.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(enriched.colors.find((c) => c.role === "primary")?.hex).toBe("#E3ED55");
    expect(enriched.spacing.borderRadii).toEqual(["25px"]);
  });

  it("ensures standalone SVG xmlns, infers surface on transparent backgrounds, and merges dembrandt logos", () => {
    const rawSvg = '<svg viewBox="0 0 115 100"><path fill="#111111" d="M57.5 0 115 100H0z"/></svg>';
    const standalone = ensureStandaloneSvg(rawSvg);
    expect(standalone).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(inferSurfaceFromSvg(standalone)).toBe("light");

    const whiteVariant = deriveRecoloredMonochromeSvg(standalone, "dark");
    expect(whiteVariant).toContain("#FFFFFF");

    const base = aggregateExtractions(new URL("https://sixt.de/"), [], [], 400);
    const enriched = enrichBrandDataWithDembrandt(base, {
      url: "https://sixt.de/",
      extractedAt: "2026-11-28T16:00:00.000Z",
      siteName: "SIXT",
      logo: {
        source: "svg",
        url: "https://sixt.de/",
        width: 65,
        height: 26,
        background: "#ffffff",
        markup: '<svg viewBox="0 0 100 40"><path fill="#FF5F00" d="M0 0h100v40H0z"/></svg>',
      },
      favicons: [{ type: "icon", url: "https://sixt.de/favicon.svg", sizes: null, dataUri: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }],
      colors: { semantic: {}, palette: [], cssVariables: {} },
      typography: { styles: [], sources: {} },
      spacing: {},
      borderRadius: {},
      borders: {},
      shadows: [],
      components: { buttons: [], inputs: [], links: [], badges: [] },
      breakpoints: [],
      iconSystem: [],
      frameworks: [],
    } as unknown as BrandingResult);

    expect(enriched.logos.onLight?.kind).toBe("svg");
    expect(enriched.logos.onLight?.svgMarkup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(enriched.logos.mark?.dataUri).toContain("data:image/svg+xml");
  });

  it("parses modern CSS colors via culori, strips XSS via SVGO, and encodes raw PDF images to PNG", () => {
    // culori: modern oklch / hsl + perceptual Delta-E dedupe
    expect(parseCssColorToRgb("hsl(248 65% 49%)")).not.toBeNull();
    expect(parseCssColorToRgb("oklch(0.55 0.2 260)")).not.toBeNull();
    expect(parseCssColorToRgb("rgba(65, 43, 207, 0.05)")).toBeNull();
    expect(areColorsPerceptuallyClose("#412BCF", "#422CD0")).toBe(true);
    expect(areColorsPerceptuallyClose("#412BCF", "#FF5F00")).toBe(false);

    // svgo: strips scripts & event handlers while preserving viewBox & xmlns
    const dirtySvg =
      '<svg viewBox="0 0 24 24" onload="alert(1)"><script>evil()</script><path fill="#FF5F00" d="M0 0h24v24H0z"/></svg>';
    const cleanSvg = ensureStandaloneSvg(dirtySvg);
    expect(cleanSvg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(cleanSvg).toContain('viewBox="0 0 24 24"');
    expect(cleanSvg).not.toContain("<script");
    expect(cleanSvg).not.toContain("onload");

    // pdfExtract: raw RGB pixel buffer -> valid PNG signature & hex color dedupe
    const rgbPixels = Uint8Array.from([255, 95, 0, 17, 17, 20, 255, 255, 255, 65, 43, 207]);
    const png = encodeRawPixelsToPng(rgbPixels, 2, 2, 3);
    expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const pdfColors = extractHexColorsFromText("Primary #412BCF, hover #422CD0, accent #FF5F00");
    expect(pdfColors).toEqual(["#412BCF", "#FF5F00"]);

    const brandData = pdfExtractionToBrandData(
      {
        brandName: "FINN",
        totalPages: 4,
        text: "FINN Brand Guidelines\nPrimary #412BCF and dark surface #111114",
        colors: ["#412BCF", "#111114", "#FFFFFF"],
        images: [
          {
            id: "pdf-p1-img-1",
            page: 1,
            width: 800,
            height: 600,
            channels: 3,
            mimeType: "image/png",
            dataUri: "data:image/png;base64,iVBORw0KGgo=",
            byteLength: 1024,
          },
        ],
        durationMs: 42,
      },
      { sourceName: "finn-brandbook.pdf" }
    );
    expect(brandData.brandName).toBe("FINN");
    expect(brandData.colors.map((c) => c.role)).toEqual(["primary", "foreground", "background"]);
    expect(brandData.images[0]?.dataUri).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(brandData.designMd).toContain("finn-brandbook.pdf");
  });

  it("refuses to recolor multi-color, gradient, or two-tone crests and supports Shadow DOM logo traversal", async () => {
    const porscheCrest =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 80"><path fill="#D5A021" d="M0 0h64v80H0z"/><path fill="#D5001C" d="M8 8h24v24H8z"/></svg>';
    expect(deriveRecoloredMonochromeSvg(porscheCrest, "dark")).toBeNull();

    const twoToneCrest =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect fill="#111111" width="64" height="64"/><path fill="#FFFFFF" d="M16 16h32v32H16z"/></svg>';
    expect(deriveRecoloredMonochromeSvg(twoToneCrest, "dark")).toBeNull();

    const gradientLogo =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g"><stop offset="0%" stop-color="#D5A021"/></linearGradient></defs><rect fill="url(#g)" width="64" height="64"/></svg>';
    expect(deriveRecoloredMonochromeSvg(gradientLogo, "dark")).toBeNull();

    const { evaluatePageDom } = await import("./domExtract");
    const fnSrc = evaluatePageDom.toString();
    expect(fnSrc).toContain("shadowRoot");
    expect(fnSrc).toContain("queryAllDeep");
    expect(fnSrc).toContain("getComposedParent");
    expect(fnSrc).toContain("application/ld+json");
    expect(fnSrc).toContain("isNonBrandLogoBlob");
  });
});

describe("canonical logo pipeline (filtering, JSON-LD, dembrandt hygiene, surface pairing)", () => {
  it("rejects footer certification/partner PNGs and never pollutes onLight or onDark (meiller.com scenario)", () => {
    const stems = extractSiteStems("https://www.meiller.com/de/");
    expect(stems).toEqual(["meiller"]);

    // Direct blocklist verification
    expect(isNonBrandLogoAsset("/media/Fahrzeugbau/General/logos/tuev-iso-vda-logo-transparent.png", stems)).toBe(true);
    expect(isNonBrandLogoAsset("/media/Fahrzeugbau/General/logos/vak-logo-transparent.png", stems)).toBe(true);
    expect(isNonBrandLogoAsset("/media/Fahrzeugbau/General/logos/vda-logo-transparent.png", stems)).toBe(true);
    expect(isNonBrandLogoAsset("/media/Fahrzeugbau/General/logos/emas-zertifikat.png", stems)).toBe(true);
    expect(isNonBrandLogoAsset("/assets/images/icons/social-icon-facebook-white.svg", stems)).toBe(true);
    expect(isNonBrandLogoAsset("/assets/images/logo/logo-meiller.svg MEILLER Fahrzeugbau", stems)).toBe(false);
    // Own-brand exception: paypal.com should not self-block paypal-logo.svg, but still blocks facebook
    expect(isNonBrandLogoAsset("/assets/paypal-logo.svg", extractSiteStems("https://www.paypal.com/"))).toBe(false);
    expect(isNonBrandLogoAsset("/assets/facebook-icon.svg", extractSiteStems("https://www.paypal.com/"))).toBe(true);

    const meillerPage: RawPageExtraction = {
      url: "https://www.meiller.com/de/",
      title: "MEILLER Fahrzeugbau",
      description: "Kipper & Hydraulik",
      links: [],
      colors: [
        { cssColor: "rgb(255, 255, 255)", usage: "background", area: 1_000_000 },
        { cssColor: "rgb(52, 51, 56)", usage: "background", area: 120_000 },
        { cssColor: "rgb(227, 6, 19)", usage: "button-bg", area: 12_000 },
      ],
      logos: [
        // Simulate footer certification badges on light #EFEFEF surface
        {
          kind: "image",
          placement: "footer",
          imageUrl: "https://www.meiller.com/media/Fahrzeugbau/General/logos/tuev-iso-vda-logo-transparent.png",
          alt: "",
          width: 110,
          height: 55,
          bgCss: "rgb(239, 239, 239)",
          score: 50,
        },
        {
          kind: "image",
          placement: "footer",
          imageUrl: "https://www.meiller.com/media/Fahrzeugbau/General/logos/vak-logo-transparent.png",
          alt: "",
          width: 90,
          height: 45,
          bgCss: "rgb(239, 239, 239)",
          score: 50,
        },
        {
          kind: "image",
          placement: "footer",
          imageUrl: "https://www.meiller.com/media/Fahrzeugbau/General/logos/vda-logo-transparent.png",
          alt: "",
          width: 90,
          height: 45,
          bgCss: "rgb(239, 239, 239)",
          score: 50,
        },
        // Even an unblocked generic footer PNG without brand stem must never hijack onLight
        {
          kind: "image",
          placement: "footer",
          imageUrl: "https://www.meiller.com/media/general/industry-member-badge.png",
          alt: "",
          width: 100,
          height: 48,
          bgCss: "rgb(239, 239, 239)",
          score: 52,
        },
        // Real canonical header brand logo on dark #343338 header
        {
          kind: "image",
          placement: "header",
          imageUrl: "https://www.meiller.com/assets/images/logo/logo-meiller.svg",
          alt: "MEILLER Fahrzeugbau",
          width: 170,
          height: 42,
          bgCss: "rgb(52, 51, 56)",
          score: 150,
        },
      ],
      typography: [],
      buttons: [],
      radii: [],
      images: [],
    };

    const aggregated = aggregateExtractions(new URL("https://www.meiller.com/de/"), [meillerPage], [], 600);
    expect(aggregated.logos.onDark?.imageUrl).toBe("https://www.meiller.com/assets/images/logo/logo-meiller.svg");
    expect(aggregated.logos.onLight).toBeUndefined();
    expect(aggregated.logos.all.map((l) => l.imageUrl)).toEqual([
      "https://www.meiller.com/assets/images/logo/logo-meiller.svg",
    ]);

    // Enrich with dembrandt containing 24x24 social icons + unverified light raster badge
    const mockDembrandt = {
      url: "https://www.meiller.com/de/",
      extractedAt: "2026-11-28T20:00:00.000Z",
      siteName: "MEILLER",
      logoInstances: [
        {
          source: "img",
          url: "https://www.meiller.com/assets/images/icons/social-icon-facebook-white.svg",
          width: 24,
          height: 24,
          background: "#343338",
        },
        {
          source: "img",
          url: "https://www.meiller.com/assets/images/icons/social-icon-instagram-white.svg",
          width: 24,
          height: 24,
          background: "#343338",
        },
        {
          source: "img",
          url: "https://www.meiller.com/assets/images/icons/social-icon-linkedin-white.svg",
          width: 32,
          height: 32,
          background: "#343338",
        },
        {
          source: "img",
          url: "https://www.meiller.com/assets/images/icons/social-icon-youtube-white.svg",
          width: 32,
          height: 32,
          background: "#343338",
        },
        {
          source: "img",
          url: "https://www.meiller.com/media/Fahrzeugbau/General/logos/tuev-iso-vda-logo-transparent.png",
          width: 110,
          height: 55,
          background: "#efefef",
        },
        {
          source: "img",
          url: "https://www.meiller.com/media/misc/unverified-footer-graphic.png",
          width: 120,
          height: 44,
          background: "#ffffff",
        },
      ],
      colors: { semantic: {}, palette: [], cssVariables: {} },
      typography: { styles: [], sources: {} },
      spacing: {},
      borderRadius: {},
      borders: {},
      shadows: [],
      components: { buttons: [], inputs: [], links: [], badges: [] },
      breakpoints: [],
      iconSystem: [],
      frameworks: [],
    } as unknown as BrandingResult;

    const enriched = enrichBrandDataWithDembrandt(aggregated, mockDembrandt, {
      includeDesignMd: false,
      includeDtcg: false,
    });
    expect(enriched.logos.onDark?.imageUrl).toBe("https://www.meiller.com/assets/images/logo/logo-meiller.svg");
    expect(enriched.logos.onLight).toBeUndefined();
    const allUrls = enriched.logos.all.map((l) => l.imageUrl ?? l.sourceUrl);
    expect(allUrls.some((u) => /facebook|instagram|linkedin|youtube|tuev|vda|vak/i.test(u))).toBe(false);

    // Simulate crawler fetchSafeAsset inlining logo-meiller.svg (multi-color red + white)
    enriched.logos.onDark!.svgMarkup =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 42"><rect fill="#E30613" width="40" height="42"/><path fill="#FFFFFF" d="M50 8h120v26H50z"/></svg>';
    enriched.logos.onDark!.kind = "svg";
    const canonicalMulti = canonicalizeExtractedLogos(enriched);
    expect(canonicalMulti.logos.onDark?.kind).toBe("svg");
    expect(canonicalMulti.logos.onDark?.svgMarkup).toMatch(/#e30613/i);
    // Multi-color SVG must NOT be washed out into a monochrome recolor on light
    expect(canonicalMulti.logos.onLight).toBeUndefined();

    // Monochrome SVG on dark DOES auto-derive a clean dark-ink onLight variant
    const monoBrand = structuredClone(enriched);
    monoBrand.logos.onDark!.svgMarkup =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 42"><path fill="#FFFFFF" d="M0 0h180v42H0z"/></svg>';
    const canonicalMono = canonicalizeExtractedLogos(monoBrand);
    expect(canonicalMono.logos.onDark?.kind).toBe("svg");
    expect(canonicalMono.logos.onLight?.kind).toBe("svg");
    expect(canonicalMono.logos.onLight?.svgMarkup).toContain("#1A1A1A");
  });

  it("extracts structured JSON-LD Organization.logo and Publisher.logo across strings, ImageObject, and @graph", () => {
    const stems = extractSiteStems("https://www.meiller.com/de/");
    const blocks = [
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            name: "MEILLER Fahrzeugbau",
            logo: {
              "@type": "ImageObject",
              url: "/assets/images/logo/logo-meiller.svg",
              width: 170,
              height: 42,
            },
          },
          {
            "@type": "WebSite",
            publisher: {
              "@type": "Organization",
              name: "MEILLER",
              logo: "https://www.meiller.com/assets/images/logo/logo-meiller-alt.png",
            },
          },
          {
            "@type": "Organization",
            name: "MEILLER",
            logo: "https://www.meiller.com/assets/social-icon-facebook-white.svg",
          },
        ],
      }),
      "{ invalid json",
    ];

    const candidates = extractJsonLdLogoCandidates(blocks, "https://www.meiller.com/de/", stems);
    expect(candidates.length).toBe(2);
    expect(candidates[0]?.imageUrl).toBe("https://www.meiller.com/assets/images/logo/logo-meiller.svg");
    expect(candidates[0]?.width).toBe(170);
    expect(candidates[0]?.score).toBe(125); // 95 + 15 (.svg) + 15 (same origin / stem)
    expect(candidates[1]?.imageUrl).toBe("https://www.meiller.com/assets/images/logo/logo-meiller-alt.png");
    expect(candidates.some((c) => c.imageUrl.includes("facebook"))).toBe(false);
  });
});

describe("fast HTTP HTML fallback & bounded dembrandt timeouts (e-commerce resilience)", () => {
  it("parses OBI-style SSR HTML to extract obi-logo-orange.svg, ObiSans font, theme color, favicon, and zero badges", () => {
    const obiHtml = `<!doctype html>
<html lang="de">
<head>
  <title>OBI Baumarkt &amp; Online-Shop — Alles für Heim &amp; Garten</title>
  <meta name="description" content="Alles für Heim, Haus, Garten und Bau im OBI Online-Shop.">
  <meta name="theme-color" content="#ff6600">
  <link rel="preload" as="font" href="/assets/fonts/ObiSans-Regular.woff2" type="font/woff2" crossorigin>
  <link rel="preload" as="font" href="/assets/fonts/ObiSans-Bold.woff2" type="font/woff2" crossorigin>
  <link rel="apple-touch-icon" sizes="120x120" href="/assets/icons/apple-touch-icon-120.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/apple-touch-icon-180.png">
  <link rel="icon" sizes="32x32" href="/assets/icons/favicon-32.png">
  <style>
    :root { --brand-primary: #ff6600; --surface-bg: #ffffff; --ink-text: #1c1c1c; }
    body { background: #ffffff; color: #1c1c1c; }
  </style>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "HardwareStore",
    "name": "OBI",
    "logo": {
      "@type": "ImageObject",
      "contentUrl": "/assets/icons/logos/obi-logo-orange.svg",
      "url": "/assets/icons/logos/obi-logo-orange.svg"
    }
  }
  </script>
</head>
<body>
  <header class="site-header">
    <a href="/"><img src="/assets/icons/logos/obi-logo-orange.svg" alt="OBI Logo"></a>
    <img src="/assets/icons/trusted-shops-badge.svg" alt="Trusted Shops Logo">
    <img src="/assets/icons/social-facebook.svg" alt="Facebook">
    <img src="/assets/icons/tuev-zertifikat.png" alt="TÜV Zertifikat">
  </header>
  <footer>
    <img src="/assets/icons/paypal-badge.svg" alt="PayPal Logo">
  </footer>
</body>
</html>`;

    const rootUrl = new URL("https://www.obi.de/");
    const parsed = parseHtmlFallback(obiHtml, rootUrl);

    expect(parsed.title).toBe("OBI Baumarkt & Online-Shop — Alles für Heim & Garten");
    expect(parsed.description).toContain("OBI Online-Shop");

    const brandLogos = parsed.logos.filter((l) => l.kind !== "favicon");
    expect(brandLogos.length).toBe(1);
    expect(brandLogos[0]?.imageUrl).toBe("https://www.obi.de/assets/icons/logos/obi-logo-orange.svg");
    expect(brandLogos[0]?.score).toBeGreaterThanOrEqual(120);
    expect(brandLogos[0]?.alt).toBe("OBI Logo");

    // Zero third-party trust badges or social icons
    const allLogoUrls = parsed.logos.map((l) => l.imageUrl ?? "");
    expect(allLogoUrls.some((u) => /trusted-shops|facebook|tuev|paypal/i.test(u))).toBe(false);

    // Picks largest apple-touch-icon as favicon mark
    const favicon = parsed.logos.find((l) => l.kind === "favicon");
    expect(favicon?.imageUrl).toBe("https://www.obi.de/assets/icons/apple-touch-icon-180.png");
    expect(favicon?.width).toBe(180);

    // Extracts preloaded ObiSans webfont and brand orange color
    expect(parsed.typography.map((t) => t.family)).toContain("ObiSans");
    expect(parsed.colors.some((c) => c.cssColor === "#FF6600")).toBe(true);

    // End-to-end aggregation when Playwright returned 0 pages
    const aggregated = aggregateExtractions(rootUrl, [parsed], [], 950);
    expect(aggregated.logos.onLight?.imageUrl).toBe("https://www.obi.de/assets/icons/logos/obi-logo-orange.svg");
    expect(aggregated.logos.mark?.imageUrl).toBe("https://www.obi.de/assets/icons/apple-touch-icon-180.png");
    expect(aggregated.colors.some((c) => c.hex === "#FF6600" && c.role === "primary")).toBe(true);
    expect(aggregated.typography.some((t) => t.family === "ObiSans")).toBe(true);
  });

  it("caps runDembrandtOnBrowser hard timeout at <= 14s (never 55s) and cleans up timeout timers", async () => {
    expect(DEFAULT_DEMBRANDT_NAV_TIMEOUT_MS).toBe(10_000);
    expect(MAX_DEMBRANDT_HARD_CAP_MS).toBe(14_000);
    expect(computeDembrandtHardCapMs()).toBe(12_000);
    expect(computeDembrandtHardCapMs(10_000)).toBe(12_000);
    expect(computeDembrandtHardCapMs(20_000)).toBe(14_000);
    expect(computeDembrandtHardCapMs(60_000)).toBe(14_000);
    expect(computeDembrandtHardCapMs(3_000)).toBe(8_000);
    expect(computeDembrandtHardCapMs()).toBeLessThanOrEqual(14_000);

    // Ensure runDembrandtOnBrowser never regresses back to a 55s stall
    const fnSrc = runDembrandtOnBrowser.toString();
    expect(fnSrc).not.toContain("55_000");
    expect(fnSrc).not.toContain("55000");
    expect(fnSrc).toContain("computeDembrandtHardCapMs");

    // Verify withHardTimeout rejects on stall and resolves cleanly on fast promises
    await expect(withHardTimeout(Promise.resolve("ok"), 500)).resolves.toBe("ok");
    const started = Date.now();
    await expect(withHardTimeout(new Promise<string>(() => {}), 40)).rejects.toThrow("dembrandt timeout (40ms)");
    expect(Date.now() - started).toBeLessThan(400);
  });

  it("elects true chromatic CTA/logo primary over near-black navy/slate, prevents saturated bg inversion, and guarantees monochrome primary", () => {
    // 1. Stripe-like: #0D1738 near-black navy has high HSV sat (0.77) but low chroma; #533AFD is CTA + logo SVG
    const stripe = aggregateExtractions(
      new URL("https://stripe.com/"),
      [
        {
          url: "https://stripe.com/",
          title: "Stripe",
          description: "",
          links: [],
          colors: [
            { cssColor: "#FFFFFF", usage: "background", area: 900_000 },
            { cssColor: "#0D1738", usage: "background", area: 300_000 },
            { cssColor: "#50617A", usage: "text", area: 50_000 },
            { cssColor: "#533AFD", usage: "background", area: 20_000 },
          ],
          logos: [
            {
              kind: "svg",
              placement: "header",
              svgMarkup: '<svg viewBox="0 0 80 24"><path fill="#533AFD" d="M0 0h80v24H0z"/></svg>',
              alt: "Stripe",
              width: 80,
              height: 24,
              bgCss: "rgb(255,255,255)",
              score: 120,
            },
          ],
          typography: [],
          buttons: [
            {
              label: "Start now",
              bgCss: "#533AFD",
              textCss: "#FFFFFF",
              borderCss: "",
              borderRadius: "4px",
              padding: "8px 16px",
              fontSize: "15px",
              fontWeight: "600",
              placement: "hero",
              heightPx: 40,
            },
          ],
          radii: ["4px", "8px 20px 20px 8px"],
          images: [],
        },
      ],
      [],
      400
    );
    expect(stripe.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(stripe.colors.find((c) => c.role === "primary")?.hex).toBe("#533AFD");
    expect(stripe.spacing.borderRadii).toEqual(["4px"]);

    // 2. BMW-like: saturated #1C69D4 hero wrapper must not steal background from neutral #FFFFFF
    const bmw = aggregateExtractions(
      new URL("https://www.bmw.de/"),
      [
        {
          url: "https://www.bmw.de/",
          title: "BMW",
          description: "",
          links: [],
          colors: [
            { cssColor: "#1C69D4", usage: "background", area: 1_200_000 },
            { cssColor: "#FFFFFF", usage: "background", area: 800_000 },
            { cssColor: "#262626", usage: "text", area: 100_000 },
          ],
          logos: [],
          typography: [],
          buttons: [
            {
              label: "Jetzt konfigurieren",
              bgCss: "#1C69D4",
              textCss: "#FFFFFF",
              borderCss: "",
              borderRadius: "3px",
              padding: "10px 20px",
              fontSize: "15px",
              fontWeight: "600",
              placement: "hero",
            },
          ],
          radii: ["3px"],
          images: [],
        },
      ],
      [],
      400
    );
    expect(bmw.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(bmw.colors.find((c) => c.role === "primary")?.hex).toBe("#1C69D4");

    // 3. Polestar-like monochrome brand + 1-occ chromatic outlier: never returns null primary
    const mono = aggregateExtractions(
      new URL("https://www.polestar.com/"),
      [
        {
          url: "https://www.polestar.com/",
          title: "Polestar",
          description: "",
          links: [],
          colors: [
            { cssColor: "#FFFFFF", usage: "background", area: 900_000 },
            { cssColor: "#111111", usage: "text", area: 100_000 },
            { cssColor: "#E4F222", usage: "border", area: 500 },
          ],
          logos: [],
          typography: [],
          buttons: [],
          radii: ["0px"],
          images: [],
        },
      ],
      [],
      400
    );
    expect(mono.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(mono.colors.find((c) => c.role === "primary")?.hex).toBe("#111111");
  });

  it("blocks flags, app-store badges, partner logos, favicons, empty SVGs, and assigns white SVGs to onDark", () => {
    const raw = aggregateExtractions(
      new URL("https://www.examplebrand.com/"),
      [
        {
          url: "https://www.examplebrand.com/",
          title: "ExampleBrand",
          description: "",
          links: [],
          colors: [{ cssColor: "#FFFFFF", usage: "background", area: 900_000 }],
          logos: [
            {
              kind: "image",
              placement: "header",
              imageUrl: "https://cdn.examplebrand.com/flags/de.b575e11.svg",
              width: 32,
              height: 24,
              bgCss: "rgb(255,255,255)",
              score: 100,
            },
            {
              kind: "image",
              placement: "header",
              imageUrl: "https://www.examplebrand.com/shared/store-badges/app_store_black_en.svg",
              width: 120,
              height: 40,
              bgCss: "rgb(0,0,0)",
              score: 100,
            },
            {
              kind: "image",
              placement: "footer",
              imageUrl: "https://www.examplebrand.com/images/PAYBACK_Logo_RGB.svg",
              alt: "PAYBACK",
              width: 120,
              height: 36,
              bgCss: "rgb(0,0,0)",
              score: 90,
            },
            {
              kind: "image",
              placement: "footer",
              imageUrl: "https://www.examplebrand.com/files/logo_Chrisbox.svg",
              alt: "ExampleBrand",
              width: 120,
              height: 36,
              bgCss: "rgb(0,0,0)",
              score: 90,
            },
            {
              kind: "image",
              placement: "header",
              imageUrl: "https://www.examplebrand.com/favicon.png",
              width: 48,
              height: 48,
              bgCss: "rgb(0,0,0)",
              score: 90,
            },
            {
              kind: "svg",
              placement: "header",
              svgMarkup: '<svg viewBox="0 0 120 32"></svg>',
              width: 120,
              height: 32,
              bgCss: "rgb(255,255,255)",
              score: 120,
            },
            {
              kind: "svg",
              placement: "header",
              svgMarkup: '<svg viewBox="0 0 120 32"><path fill="#FFFFFF" d="M0 0h120v32H0z"/></svg>',
              alt: "ExampleBrand",
              width: 120,
              height: 32,
              bgCss: "rgb(255,255,255)", // transparent header inherited white body bg!
              score: 110,
            },
          ],
          typography: [],
          buttons: [],
          radii: [],
          images: [],
        },
      ],
      [],
      300
    );
    const canon = canonicalizeExtractedLogos(raw);
    expect(canon.logos.onDark?.svgMarkup).toMatch(/#fff(?:fff)?/i);
    expect(canon.logos.onLight?.svgMarkup).toContain("#1A1A1A");
    const allUrls = canon.logos.all.map((l) => l.imageUrl ?? "").join(" ");
    expect(allUrls).not.toContain("flags/de");
    expect(allUrls).not.toContain("app_store");
    expect(allUrls).not.toContain("PAYBACK");
    expect(allUrls).not.toContain("Chrisbox");
    expect(allUrls).not.toContain("favicon.png");
  });

  it("derives clean brand names across localized titles, og:site_name, subdomains, and WAF interstitials", () => {
    expect(deriveBrandName("stripe.com", "Online-Bezahldienst und Zahlungsdienstleister | Stripe")).toBe("Stripe");
    expect(deriveBrandName("www.anthropic.com", "Home \\ Anthropic")).toBe("Anthropic");
    expect(deriveBrandName("www.viessmann.de", "Klimalösungen für Ihr Zuhause | Viessmann")).toBe("Viessmann");
    expect(deriveBrandName("www.bmw.de", "Offizielle BMW DE Website: Premium Fahrzeuge")).toBe("BMW");
    expect(deriveBrandName("www.siemens.com", "Startseite Siemens | Siemens")).toBe("Siemens");
    expect(deriveBrandName("eu.patagonia.com", "Hang Tight! Routing to checkout...")).toBe("Patagonia");
    expect(deriveBrandName("lovable.dev", "Just a moment...")).toBe("Lovable");
    expect(deriveBrandName("www.festo.com", "Access Denied")).toBe("Festo");
    expect(deriveBrandName("vercel.com", "Agentic Infrastructure", "Vercel")).toBe("Vercel");
  });

  it("detects WAF/interstitial pages, strips icon & Next.js hashed fonts, and harvests og:image in HTTP fallback", () => {
    expect(isInterstitialTitle("Just a moment...")).toBe(true);
    expect(isInterstitialTitle("Vercel Security Checkpoint")).toBe(true);
    expect(isInterstitialTitle("Access Denied")).toBe(true);
    expect(isInterstitialTitle("Da ist etwas schiefgelaufen")).toBe(true);
    expect(isInterstitialTitle("Stripe | Financial Infrastructure")).toBe(false);

    const blockedPage = parseHtmlFallback(
      `<html><head><title>Just a moment...</title></head><body>Checking your browser...</body></html>`,
      new URL("https://lovable.dev/")
    );
    expect(isBlockedOrInterstitialPage(blockedPage)).toBe(true);

    const nextJsHtml = `<!doctype html><html><head>
      <title>Acme Cloud | Developer Platform</title>
      <meta property="og:site_name" content="Acme Cloud">
      <meta property="og:image" content="https://acme.dev/hero-banner.jpg">
      <link rel="preload" as="font" href="/_next/static/media/07a39a8a4660cc7c.p.1v5bejj26fx9h.woff2">
      <link rel="preload" as="font" href="/_next/static/media/CalSansVF-s.p.01gtw8uoq3u.woff2">
      <link rel="preload" as="font" href="/assets/Icons.mw1qydi3.woff2">
    </head><body>
      <header><a href="/"><img src="/assets/acme-logo.svg" alt="Acme Cloud"></a></header>
    </body></html>`;
    const parsed = parseHtmlFallback(nextJsHtml, new URL("https://acme.dev/"));
    expect(isBlockedOrInterstitialPage(parsed)).toBe(false);
    expect(parsed.siteName).toBe("Acme Cloud");
    expect(parsed.typography.map((t) => t.family)).toContain("CalSansVF");
    expect(parsed.typography.some((t) => /07a39a8a|icons/i.test(t.family))).toBe(false);
    expect(parsed.images.some((i) => i.url === "https://acme.dev/hero-banner.jpg")).toBe(true);

    const agg = aggregateExtractions(new URL("https://acme.dev/"), [parsed], [], 300);
    expect(agg.brandName).toBe("Acme Cloud");
    expect(agg.images.length).toBeGreaterThan(0);
  });

  it("promotes post-fetch chromatic SVG logo brand color (Leica #E20612) and blocks compliance badges (Railway)", () => {
    expect(isNonBrandLogoAsset("railway compliance", ["railway"])).toBe(true);
    expect(isNonBrandLogoAsset("soc2-badge.svg", ["railway"])).toBe(true);

    const leica = aggregateExtractions(
      new URL("https://leica-camera.com/"),
      [
        {
          url: "https://leica-camera.com/",
          title: "Leica Camera",
          description: "",
          links: [],
          colors: [
            { cssColor: "#F5F5F5", usage: "background", area: 800_000 },
            { cssColor: "#222222", usage: "text", area: 120_000 },
          ],
          logos: [
            {
              kind: "image",
              placement: "header",
              imageUrl: "https://leica-camera.com/themes/leica-logo.svg",
              alt: "Leica",
              width: 64,
              height: 64,
              bgCss: "rgb(245,245,245)",
              score: 120,
            },
          ],
          typography: [],
          buttons: [],
          radii: ["24px"],
          images: [],
        },
      ],
      [],
      300
    );
    // Simulate post-fetch SVG inlining (as runBrandExtraction does via fetchSafeAsset)
    if (leica.logos.onLight) {
      leica.logos.onLight.svgMarkup = '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#E20612"/><path fill="#FFFFFF" d="M10 32h44"/></svg>';
    }
    const canon = canonicalizeExtractedLogos(leica);
    expect(canon.colors.find((c) => c.role === "primary")?.hex).toBe("#E20612");
  });

  it("strips XML/Illustrator preambles in SVGs, catches 3-sample WAF stubs, and derives .com fallback for blocked regional TLDs (Mercedes-Benz regression)", () => {
    const mbIllustratorSvg =
      '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator 25.4.3 -->\n<svg viewBox="0 0 29.35 28.35"><path fill="#FFFFFF" d="M14.7 0L29 28H0z"/></svg>';
    const standalone = ensureStandaloneSvg(mbIllustratorSvg);
    expect(standalone.startsWith("<svg")).toBe(true);
    expect(standalone).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(inferSurfaceFromSvg(standalone)).toBe("dark");
    expect(deriveRecoloredMonochromeSvg(standalone, "light")).toContain("#1A1A1A");

    // Akamai/WAF stub with 3 raw color samples (body bg #fff, body text #000, h1 #000) -> 2 distinct colors
    const wafStub: RawPageExtraction = {
      url: "https://www.mercedes-benz.de/",
      title: "",
      description: "",
      links: [],
      colors: [
        { cssColor: "rgb(255, 255, 255)", usage: "background", area: 989_000 },
        { cssColor: "rgb(0, 0, 0)", usage: "text", area: 500_000 },
        { cssColor: "rgb(0, 0, 0)", usage: "text", area: 38_000 },
      ],
      logos: [],
      typography: [
        {
          role: "display",
          family: "Times New Roman",
          weight: "700",
          size: "32px",
          lineHeight: "normal",
          letterSpacing: "normal",
          sample: "Hello",
        },
      ],
      buttons: [],
      radii: [],
      images: [],
    };
    expect(isBlockedOrInterstitialPage(wafStub)).toBe(true);

    expect(buildRegionalComFallbackUrl(new URL("https://www.mercedes-benz.de/"))?.toString()).toBe(
      "https://www.mercedes-benz.com/"
    );
    expect(buildRegionalComFallbackUrl(new URL("https://mercedes-benz.de/"))?.toString()).toBe(
      "https://www.mercedes-benz.com/"
    );
    expect(buildRegionalComFallbackUrl(new URL("https://www.mercedes-benz.com/"))).toBeNull();
  });

  it("classifies Cloudflare and Akamai bot-protection pages and skips preconnect links in fontStylesheetUrls", () => {
    const cfPage: RawPageExtraction = {
      url: "https://www.meiller-umwelttechnik.de/",
      title: "Just a moment...",
      description: "",
      links: [],
      colors: [],
      logos: [],
      typography: [],
      buttons: [],
      radii: [],
      images: [],
    };
    const cfInfo = detectBotProtectionInfo([cfPage], "https://www.meiller-umwelttechnik.de/");
    expect(cfInfo).not.toBeNull();
    expect(cfInfo?.detected).toBe(true);
    expect(cfInfo?.provider).toBe("cloudflare");
    expect(cfInfo?.title).toBe("Just a moment...");

    const germanCfPage: RawPageExtraction = {
      ...cfPage,
      title: "Nur einen Moment…",
    };
    expect(isInterstitialTitle("Nur einen Moment…")).toBe(true);
    expect(detectBotProtectionInfo([germanCfPage], "https://www.meiller-umwelttechnik.de/")?.provider).toBe(
      "cloudflare"
    );

    const akamaiPage: RawPageExtraction = {
      ...cfPage,
      url: "https://www.audi.de/",
      title: "Access Denied",
    };
    expect(detectBotProtectionInfo([akamaiPage], "https://www.audi.de/")?.provider).toBe("akamai");

    const parsed = parseHtmlFallback(
      `<!doctype html><html><head>
        <link rel="preconnect" href="https://fonts.googleapis.com/">
        <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Roboto%3A400%2C700&#038;ver=2.1">
      </head><body><h1>MEILLER</h1></body></html>`,
      new URL("https://www.meiller-umwelttechnik.de/")
    );
    expect(parsed.fontStylesheetUrls).toEqual([
      "https://fonts.googleapis.com/css?family=Roboto%3A400%2C700&ver=2.1",
    ]);
  });
});

describe("detectCloudflareChallenge", () => {
  const url = "https://meiller-umwelttechnik.de/";
  it("flags the cf-mitigated header and the __cf_chl_ redirect token", () => {
    expect(detectCloudflareChallenge({ "cf-mitigated": "challenge" }, url, url)?.provider).toBe("cloudflare");
    expect(detectCloudflareChallenge({}, `${url}?__cf_chl_rt_tk=abc`, url)?.detected).toBe(true);
  });
  it("ignores normal Cloudflare-served pages", () => {
    expect(detectCloudflareChallenge({ server: "cloudflare", "cf-cache-status": "DYNAMIC" }, url, url)).toBeNull();
    expect(detectCloudflareChallenge(undefined, url, url)).toBeNull();
  });
});
