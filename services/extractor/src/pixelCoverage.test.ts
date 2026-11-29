import { describe, expect, it } from "bun:test";
import { aggregateExtractions } from "./aggregate";
import { analyzeRgbaPixels, applyVisualCoverage } from "./pixelCoverage";

describe("pixelCoverage (rendered viewport % election)", () => {
  it("promotes dominant rendered brand orange (~38%) over 1% lime CTA and drops tiny black surface artifacts", () => {
    const rgba: number[] = [];
    const push = (r: number, g: number, b: number, n: number) => {
      for (let i = 0; i < n; i++) rgba.push(r, g, b, 255);
    };
    push(255, 255, 255, 52);
    push(255, 102, 30, 38);
    push(56, 66, 74, 9);
    push(227, 237, 85, 1);

    const report = analyzeRgbaPixels(rgba);
    expect(report.lightPct).toBe(53);
    expect(report.dominantBrandHex).toBe("#FF661E");
    expect(report.dominantBrandPct).toBe(38);

    const base = aggregateExtractions(new URL("https://www.tegut.com/"), [], [], 500);
    base.colors = [
      { hex: "#FFFFFF", role: "background", occurrences: 100, areaWeight: 1_000_000, sampleUsage: "body" },
      { hex: "#38424A", role: "foreground", occurrences: 80, areaWeight: 300_000, sampleUsage: "text" },
      { hex: "#000000", role: "surface", occurrences: 5, areaWeight: 20_000, sampleUsage: "Dembrandt palette" },
      { hex: "#E3ED55", role: "primary", occurrences: 10, areaWeight: 15_000, sampleUsage: "button-bg" },
      { hex: "#FF661E", role: "accent", occurrences: 4, areaWeight: 10_000, sampleUsage: "brand orange" },
    ];

    const applied = applyVisualCoverage(base, report);
    expect(applied.colors.find((c) => c.role === "primary")?.hex).toBe("#FF661E");
    expect(applied.colors.find((c) => c.hex === "#E3ED55")?.role).toBe("accent");
    expect(applied.colors.some((c) => c.hex === "#000000")).toBe(false);
    expect(applied.visualCoverage?.lightPct).toBe(53);
    expect(applied.visualCoverage?.dominantBrandHex).toBe("#FF661E");
  });

  it("promotes a 7% dominant brand green (FlixBus-like) over a 0% link blue", () => {
    const rgba: number[] = [];
    const push = (r: number, g: number, b: number, n: number) => {
      for (let i = 0; i < n; i++) rgba.push(r, g, b, 255);
    };
    push(248, 249, 248, 86);
    push(151, 215, 0, 7); // #97D700 FlixBus green (7% viewport)
    push(53, 53, 53, 7);

    const report = analyzeRgbaPixels(rgba);
    const base = aggregateExtractions(new URL("https://www.flixbus.de/"), [], [], 400);
    base.colors = [
      { hex: "#FFFFFF", role: "background", occurrences: 100, areaWeight: 1_000_000, sampleUsage: "body" },
      { hex: "#0047DE", role: "primary", occurrences: 12, areaWeight: 10_000, sampleUsage: "link blue" },
      { hex: "#97D700", role: "accent", occurrences: 15, areaWeight: 80_000, sampleUsage: "brand green" },
    ];

    const applied = applyVisualCoverage(base, report);
    expect(applied.colors.find((c) => c.role === "primary")?.hex).toBe("#97D700");
    expect(applied.colors.find((c) => c.hex === "#0047DE")?.role).toBe("accent");
  });

  it("assigns each visual pixel cluster 1-to-1 so total assigned coverage never exceeds 100%", () => {
    const rgba: number[] = [];
    for (let i = 0; i < 60; i++) rgba.push(239, 236, 228, 255); // #EFECE4
    for (let i = 0; i < 40; i++) rgba.push(47, 93, 58, 255); // #2F5D3A
    const report = analyzeRgbaPixels(rgba);
    const base = aggregateExtractions(new URL("https://example.com/"), [], [], 300);
    base.colors = [
      { hex: "#EFECE4", role: "background", occurrences: 10, areaWeight: 500, sampleUsage: "bg" },
      { hex: "#F6F2E9", role: "surface", occurrences: 8, areaWeight: 300, sampleUsage: "surface" },
      { hex: "#DDD6C5", role: "border", occurrences: 5, areaWeight: 100, sampleUsage: "border" },
      { hex: "#2F5D3A", role: "primary", occurrences: 6, areaWeight: 200, sampleUsage: "brand" },
    ];
    const applied = applyVisualCoverage(base, report);
    const totalPct = applied.colors.reduce((sum, c) => sum + (c.coveragePct ?? 0), 0);
    expect(totalPct).toBeLessThanOrEqual(100);
    expect(applied.colors.find((c) => c.hex === "#EFECE4")?.coveragePct).toBe(60);
    expect(applied.colors.find((c) => c.hex === "#F6F2E9")?.coveragePct).toBe(0);
  });

  it("aggregates extracted UI icons and detects dominant filled style and color", () => {
    const result = aggregateExtractions(
      new URL("https://www.tegut.com/"),
      [
        {
          url: "https://www.tegut.com/",
          title: "tegut...",
          description: "Gute Lebensmittel",
          links: [],
          colors: [],
          logos: [],
          typography: [],
          buttons: [],
          radii: [],
          images: [],
          icons: [
            { name: "Marktsuche", svgMarkup: "<svg viewBox='0 0 24 24'><path fill='#FF661E' d='M1 1'/></svg>", style: "filled", colorCss: "rgb(255, 102, 30)", width: 24, height: 24 },
            { name: "tebonus", svgMarkup: "<svg viewBox='0 0 24 24'><circle fill='#FF661E' cx='12' cy='12' r='8'/></svg>", style: "filled", colorCss: "rgb(255, 102, 30)", width: 24, height: 24 },
          ],
        },
      ],
      [],
      400
    );

    expect(result.icons?.length).toBe(2);
    expect(result.iconStyle).toEqual({
      style: "filled",
      dominantColorHex: "#FF661E",
      count: 2,
    });
  });

  it("hue-snaps darkened hero photo olive (#8C8138) onto pure CSS yellow (#FEE54B) and flips 0%-coverage white bg on dark sites (MEILLER)", () => {
    const report = {
      clusters: [
        { hex: "#343338", rgb: [52, 51, 56] as [number, number, number], coveragePct: 79 },
        { hex: "#8C8138", rgb: [140, 129, 56] as [number, number, number], coveragePct: 4.3 },
      ],
      lightPct: 1,
      darkPct: 65,
      dominantBrandHex: "#8C8138",
      dominantBrandPct: 4.3,
    };
    const base = aggregateExtractions(new URL("https://www.meiller.com/"), [], [], 400);
    base.colors = [
      { hex: "#FFFFFF", role: "background", occurrences: 49, areaWeight: 500_000, sampleUsage: "Primary page background" },
      { hex: "#000000", role: "foreground", occurrences: 23, areaWeight: 100_000, sampleUsage: "Primary body text" },
      { hex: "#FEE54B", role: "primary", occurrences: 3, areaWeight: 12_000, sampleUsage: "Primary brand & CTA accent" },
      { hex: "#343338", role: "surface", occurrences: 20, areaWeight: 400_000, sampleUsage: "Card / section surface" },
    ];

    const applied = applyVisualCoverage(base, report);
    expect(applied.colors.find((c) => c.role === "primary")?.hex).toBe("#FEE54B");
    expect(applied.colors.some((c) => c.hex === "#8C8138")).toBe(false);
    expect(applied.colors.find((c) => c.role === "background")?.hex).toBe("#343338");
  });

  it("never snaps a saturated green cluster (#0D4C22) onto neutral charcoal (#23282A) — elects Vorwerk green #00AC46", () => {
    const report = {
      clusters: [{ hex: "#0D4C22", rgb: [13, 76, 34] as [number, number, number], coveragePct: 6.3 }],
      lightPct: 1,
      darkPct: 84,
      dominantBrandHex: "#0D4C22",
      dominantBrandPct: 6.3,
    };
    const base = aggregateExtractions(new URL("https://www.vorwerk.com/"), [], [], 400);
    base.colors = [
      { hex: "#F3F5F3", role: "background", occurrences: 10, areaWeight: 500_000, sampleUsage: "bg" },
      { hex: "#23282A", role: "primary", occurrences: 37, areaWeight: 200_000, sampleUsage: "dark button" },
      { hex: "#00AC46", role: "accent", occurrences: 11, areaWeight: 30_000, sampleUsage: "Vorwerk green" },
    ];

    const applied = applyVisualCoverage(base, report);
    expect(applied.colors.find((c) => c.role === "primary")?.hex).toBe("#00AC46");
  });

  it("rejects muddy low-chroma photo clusters (#676A3D Ritter Sport) and flips 0%-coverage dark bg on light sites (Viessmann)", () => {
    const ritterReport = {
      clusters: [{ hex: "#676A3D", rgb: [103, 106, 61] as [number, number, number], coveragePct: 18.1 }],
      lightPct: 19,
      darkPct: 16,
      dominantBrandHex: "#676A3D",
      dominantBrandPct: 18.1,
    };
    const ritter = aggregateExtractions(new URL("https://www.ritter-sport.com/"), [], [], 400);
    ritter.colors = [
      { hex: "#EEEEEE", role: "background", occurrences: 5, areaWeight: 200_000, sampleUsage: "bg" },
      { hex: "#150D98", role: "primary", occurrences: 117, areaWeight: 90_000, sampleUsage: "brand blue" },
    ];
    const ritterApplied = applyVisualCoverage(ritter, ritterReport);
    expect(ritterApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#150D98");
    expect(ritterApplied.colors.some((c) => c.hex === "#676A3D")).toBe(false);

    const viessmannReport = {
      clusters: [{ hex: "#FFFFFF", rgb: [255, 255, 255] as [number, number, number], coveragePct: 27.5 }],
      lightPct: 35,
      darkPct: 0,
    };
    const viessmann = aggregateExtractions(new URL("https://www.viessmann.de/"), [], [], 400);
    viessmann.colors = [
      { hex: "#191E21", role: "background", occurrences: 522, areaWeight: 800_000, sampleUsage: "hidden dark div" },
      { hex: "#CC2C08", role: "primary", occurrences: 106, areaWeight: 40_000, sampleUsage: "Viessmann red" },
      { hex: "#FFFFFF", role: "accent", occurrences: 53, areaWeight: 200_000, sampleUsage: "white surface" },
    ];
    const viessmannApplied = applyVisualCoverage(viessmann, viessmannReport);
    expect(viessmannApplied.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(viessmannApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#CC2C08");
  });

  it("flips inverted dark background with 1.9% coverage on a 94% light site (Cal.com) and preserves dark foreground", () => {
    const report = {
      clusters: [
        { hex: "#FFFFFF", rgb: [255, 255, 255] as [number, number, number], coveragePct: 89.8 },
        { hex: "#242424", rgb: [36, 36, 36] as [number, number, number], coveragePct: 1.9 },
      ],
      lightPct: 94,
      darkPct: 2,
    };
    const base = aggregateExtractions(new URL("https://cal.com/"), [], [], 300);
    base.colors = [
      { hex: "#242424", role: "background", occurrences: 160, areaWeight: 900_000, sampleUsage: "Primary page background" },
      { hex: "#FFFFFF", role: "foreground", occurrences: 82, areaWeight: 100_000, sampleUsage: "Primary body text" },
      { hex: "#374151", role: "primary", occurrences: 6, areaWeight: 20_000, sampleUsage: "Primary brand & CTA accent" },
    ];
    const applied = applyVisualCoverage(base, report);
    expect(applied.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(applied.colors.find((c) => c.role === "foreground")?.hex).toBe("#242424");
  });

  it("promotes rich brand forest green (#057C46) and prefers recurring CTA hue (#00CCCC) over 2-occ neon (#00FFB9)", () => {
    const hfReport = {
      clusters: [
        { hex: "#FAF8F3", rgb: [250, 248, 243] as [number, number, number], coveragePct: 72 },
        { hex: "#057C46", rgb: [5, 124, 70] as [number, number, number], coveragePct: 11.5 },
      ],
      lightPct: 78,
      darkPct: 4,
      dominantBrandHex: "#057C46",
      dominantBrandPct: 11.5,
    };
    const hf = aggregateExtractions(new URL("https://www.hellofresh.de/"), [], [], 300);
    hf.colors = [
      { hex: "#FAF8F3", role: "background", occurrences: 20, areaWeight: 500_000, sampleUsage: "bg" },
      { hex: "#242424", role: "foreground", occurrences: 50, areaWeight: 100_000, sampleUsage: "fg" },
    ];
    const hfApplied = applyVisualCoverage(hf, hfReport);
    expect(hfApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#057C46");

    const siemensReport = {
      clusters: [{ hex: "#01AD8C", rgb: [1, 173, 140] as [number, number, number], coveragePct: 4.8 }],
      lightPct: 16,
      darkPct: 63,
      dominantBrandHex: "#01AD8C",
      dominantBrandPct: 4.8,
    };
    const siemens = aggregateExtractions(new URL("https://www.siemens.com/"), [], [], 300);
    siemens.colors = [
      { hex: "#FFFFFF", role: "background", occurrences: 59, areaWeight: 500_000, sampleUsage: "bg" },
      { hex: "#00CCCC", role: "primary", occurrences: 8, areaWeight: 50_000, sampleUsage: "CTA" },
      { hex: "#00FFB9", role: "accent", occurrences: 2, areaWeight: 10_000, sampleUsage: "highlight" },
    ];
    const siemensApplied = applyVisualCoverage(siemens, siemensReport);
    expect(siemensApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#00CCCC");
  });

  it("recovers missing background (BMW), demotes 0%-coverage focus-ring primary (Porsche), and replaces low-contrast beige primary (Anthropic)", () => {
    // 1. BMW: missing background while white has 83.4% viewport coverage
    const bmw = aggregateExtractions(new URL("https://www.bmw.de/"), [], [], 300);
    bmw.colors = [
      { hex: "#262626", role: "foreground", occurrences: 313, areaWeight: 100_000, sampleUsage: "fg" },
      { hex: "#1C69D4", role: "primary", occurrences: 5, areaWeight: 50_000, sampleUsage: "primary" },
      { hex: "#FFFFFF", role: "accent", occurrences: 46, areaWeight: 400_000, sampleUsage: "white" },
    ];
    const bmwApplied = applyVisualCoverage(bmw, {
      clusters: [{ hex: "#FFFFFF", rgb: [255, 255, 255], coveragePct: 83.4 }],
      lightPct: 86,
      darkPct: 12,
    });
    expect(bmwApplied.colors.find((c) => c.role === "background")?.hex).toBe("#FFFFFF");
    expect(bmwApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#1C69D4");

    // 2. Porsche: 0%-coverage focus ring #9E9EFF (occ=6, large wrapper areaWeight, ghost buttons only) -> #000000 primary
    const porsche = aggregateExtractions(new URL("https://www.porsche.com/"), [], [], 300);
    porsche.colors = [
      { hex: "#F6F6F6", role: "background", occurrences: 17, areaWeight: 500_000, sampleUsage: "bg" },
      { hex: "#000000", role: "foreground", occurrences: 78, areaWeight: 100_000, sampleUsage: "fg" },
      { hex: "#9E9EFF", role: "primary", occurrences: 6, areaWeight: 90_000, sampleUsage: "focus ring" },
    ];
    porsche.buttons = [
      { variant: "ghost", role: "ghost", backgroundHex: "transparent", textHex: "#000000", borderRadius: "6px", padding: "8px 16px", fontWeight: "400", fontSize: "16px", sampleLabel: "718", count: 2 },
    ];
    const porscheApplied = applyVisualCoverage(porsche, {
      clusters: [{ hex: "#2B2D30", rgb: [43, 45, 48], coveragePct: 29 }],
      lightPct: 3,
      darkPct: 29,
    });
    expect(porscheApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#000000");
    expect(porscheApplied.colors.find((c) => c.hex === "#9E9EFF")?.role).toBe("accent");

    // 2b. Linear: 0%-coverage 1-occurrence lime badge #E4F222 on dark canvas -> #F7F8F8 crisp action primary
    const linear = aggregateExtractions(new URL("https://linear.app/"), [], [], 300);
    linear.colors = [
      { hex: "#08090A", role: "background", occurrences: 6, areaWeight: 500_000, sampleUsage: "bg" },
      { hex: "#F7F8F8", role: "foreground", occurrences: 54, areaWeight: 100_000, sampleUsage: "fg" },
      { hex: "#E4F222", role: "primary", occurrences: 1, areaWeight: 120_000, sampleUsage: "badge" },
    ];
    const linearApplied = applyVisualCoverage(linear, {
      clusters: [{ hex: "#08090A", rgb: [8, 9, 10], coveragePct: 99.6 }],
      lightPct: 0,
      darkPct: 100,
    });
    expect(linearApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#F7F8F8");
    expect(linearApplied.colors.find((c) => c.hex === "#E4F222")?.role).toBe("accent");

    // 3. Anthropic: low-contrast beige #E8E6DC on #FAF9F5 demoted to surface -> #141413 primary
    const anthropic = aggregateExtractions(new URL("https://www.anthropic.com/"), [], [], 300);
    anthropic.colors = [
      { hex: "#FAF9F5", role: "background", occurrences: 44, areaWeight: 500_000, sampleUsage: "bg" },
      { hex: "#141413", role: "foreground", occurrences: 178, areaWeight: 100_000, sampleUsage: "fg" },
      { hex: "#E8E6DC", role: "primary", occurrences: 33, areaWeight: 50_000, sampleUsage: "button" },
    ];
    const anthropicApplied = applyVisualCoverage(anthropic, {
      clusters: [{ hex: "#FAF9F5", rgb: [250, 249, 245], coveragePct: 37 }],
      lightPct: 37,
      darkPct: 0,
    });
    expect(anthropicApplied.colors.find((c) => c.role === "primary")?.hex).toBe("#141413");
  });
});
