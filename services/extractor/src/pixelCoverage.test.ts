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
});
