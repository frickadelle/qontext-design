import { describe, expect, it } from "bun:test";
import { aggregateExtractions, classifySurfaceFromBg, parseCssColorToRgb, rgbToHex } from "./aggregate";
import { selectRepresentativeSubpages } from "./archetypes";
import type { RawPageExtraction } from "./domExtract";
import { isBlockedIp, normalizeAndValidateUrl } from "./urlSafety";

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
    expect(() => normalizeAndValidateUrl("file:///etc/passwd")).toThrow();
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("8.8.8.8")).toBe(false);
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
