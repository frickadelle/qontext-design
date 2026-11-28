import type { ExtractedBrandData, ExtractedColor } from "@qontext/schema";

export interface PixelColorCluster {
  hex: string;
  rgb: [number, number, number];
  coveragePct: number;
}

export interface VisualCoverageReport {
  clusters: PixelColorCluster[];
  lightPct: number;
  darkPct: number;
  dominantBrandHex?: string;
  dominantBrandPct?: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
  return `#${f(r)}${f(g)}${f(b)}`;
}

function rgbDistance(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function rgbLuminance([r, g, b]: [number, number, number]): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function isSaturatedRgb([r, g, b]: [number, number, number]): boolean {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const chroma = max - min;
  const sat = max === 0 ? 0 : chroma / max;
  return chroma >= 0.16 && sat >= 0.30;
}

/**
 * Quantizes raw RGBA pixel bytes (from a downscaled viewport screenshot) into
 * clustered color coverage percentages. Pure function — zero external deps.
 */
export function analyzeRgbaPixels(rgba: Uint8Array | number[]): VisualCoverageReport {
  const totalPixels = Math.floor(rgba.length / 4);
  if (totalPixels === 0) {
    return { clusters: [], lightPct: 0, darkPct: 0 };
  }

  // Step 1: 4-bit-per-channel quantization (16^3 buckets) for fast O(N) binning.
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  let lightCount = 0;
  let darkCount = 0;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const lum = rgbLuminance([r, g, b]);
    if (lum >= 0.72) lightCount++;
    else if (lum <= 0.22) darkCount++;

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const entry = buckets.get(key);
    if (entry) {
      entry.r += r;
      entry.g += g;
      entry.b += b;
      entry.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  // Step 2: Merge nearby buckets (distance <= 38) so photo/gradient shades of a brand hero unify.
  const sortedBuckets = [...buckets.values()].sort((a, b) => b.count - a.count);
  const merged: Array<{ rSum: number; gSum: number; bSum: number; count: number; avg: [number, number, number] }> = [];

  for (const b of sortedBuckets) {
    const avg: [number, number, number] = [b.r / b.count, b.g / b.count, b.b / b.count];
    const target = merged.find((m) => rgbDistance(m.avg, avg) <= 38);
    if (target) {
      target.rSum += b.r;
      target.gSum += b.g;
      target.bSum += b.b;
      target.count += b.count;
      target.avg = [target.rSum / target.count, target.gSum / target.count, target.bSum / target.count];
    } else {
      merged.push({ rSum: b.r, gSum: b.g, bSum: b.b, count: b.count, avg });
    }
  }

  const clusters: PixelColorCluster[] = merged
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .map((m) => ({
      hex: rgbToHex(m.avg),
      rgb: [Math.round(m.avg[0]), Math.round(m.avg[1]), Math.round(m.avg[2])],
      coveragePct: Math.round((m.count / totalPixels) * 1000) / 10,
    }))
    .filter((c) => c.coveragePct >= 0.5);

  const dominantBrand = clusters.find((c) => isSaturatedRgb(c.rgb) && c.coveragePct >= 5);

  return {
    clusters,
    lightPct: Math.round((lightCount / totalPixels) * 100),
    darkPct: Math.round((darkCount / totalPixels) * 100),
    dominantBrandHex: dominantBrand?.hex,
    dominantBrandPct: dominantBrand?.coveragePct,
  };
}

/**
 * Enriches extracted colors with true rendered viewport coverage % and corrects
 * primary/accent/surface election when hero images or SVGs carry the real brand color.
 */
export function applyVisualCoverage(
  data: ExtractedBrandData,
  report: VisualCoverageReport | null | undefined
): ExtractedBrandData {
  if (!report || report.clusters.length === 0) return data;

  // Assign each visual cluster to at most ONE nearest extracted color (1-to-1) so percentages never double-count.
  const colors: ExtractedColor[] = data.colors.map((c) => ({ ...c, coveragePct: 0 }));
  const claimedColorIdx = new Set<number>();
  for (const cl of report.clusters) {
    let bestIdx = -1;
    let bestDist = 32;
    for (let i = 0; i < colors.length; i++) {
      if (claimedColorIdx.has(i)) continue;
      const dist = rgbDistance(cl.rgb, hexToRgb(colors[i].hex));
      if (dist <= bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      claimedColorIdx.add(bestIdx);
      colors[bestIdx].coveragePct = cl.coveragePct;
    }
  }

  // If a dominant saturated brand color (>= 4% of the rendered viewport) exists,
  // ensure it is elected `primary` rather than a 0–1% link color, button, or dot.
  const domCluster = report.clusters.find((cl) => isSaturatedRgb(cl.rgb) && cl.coveragePct >= 4);
  if (domCluster) {
    let domColor = colors.find((c) => rgbDistance(hexToRgb(c.hex), domCluster.rgb) <= 48);
    if (!domColor) {
      domColor = {
        hex: domCluster.hex,
        role: "primary",
        occurrences: 1,
        areaWeight: Math.round(domCluster.coveragePct * 10_000),
        sampleUsage: `Dominant rendered brand color (~${Math.round(domCluster.coveragePct)}% viewport)`,
        coveragePct: domCluster.coveragePct,
      };
      colors.unshift(domColor);
    }

    const prevPrimary = colors.find((c) => c.role === "primary" && c !== domColor);
    if (prevPrimary && (prevPrimary.coveragePct ?? 0) < domCluster.coveragePct * 0.5) {
      prevPrimary.role = "accent";
      prevPrimary.sampleUsage = `CTA highlight (~${Math.max(1, Math.round(prevPrimary.coveragePct ?? 1))}% viewport — use sparingly)`;
    }
    domColor.role = "primary";
    domColor.coveragePct = domCluster.coveragePct;
    domColor.sampleUsage = `Dominant brand color (~${Math.round(domCluster.coveragePct)}% viewport)`;
  }

  // On predominantly light sites, prevent tiny (< 2%) black/charcoal artifacts from posing as dark surfaces.
  const filteredColors =
    report.lightPct >= 45
      ? colors.filter((c) => {
          const isDarkSurface =
            (c.role === "surface" || c.role === "secondary") &&
            rgbLuminance(hexToRgb(c.hex)) < 0.12 &&
            (c.coveragePct ?? 0) < 2;
          return !isDarkSurface;
        })
      : colors;

  return {
    ...data,
    colors: filteredColors.slice(0, 8),
    visualCoverage: {
      lightPct: report.lightPct,
      darkPct: report.darkPct,
      dominantBrandHex: domCluster?.hex ?? report.dominantBrandHex,
      dominantBrandPct: domCluster?.coveragePct ?? report.dominantBrandPct,
    },
  };
}
