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

function rgbHsv([r, g, b]: [number, number, number]): { h: number; s: number; v: number; chroma: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const chroma = max - min;
  const s = max === 0 ? 0 : chroma / max;
  let h = 0;
  if (chroma > 0) {
    if (max === rn) h = ((gn - bn) / chroma) % 6;
    else if (max === gn) h = (bn - rn) / chroma + 2;
    else h = (rn - gn) / chroma + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s, v: max, chroma };
}

function hueDistanceDeg(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/** True when a screenshot cluster is vivid enough to represent an intentional brand fill rather than a dark/muddy photo shadow. */
function isVividBrandCluster(rgb: [number, number, number]): boolean {
  const { s, v, chroma } = rgbHsv(rgb);
  return chroma >= 0.32 && s >= 0.48 && v >= 0.40;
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
  // Guard against photo-shadow artifacts (e.g. darkened hero overlays like #8C8138 over #FEE54B):
  // 1) Never snap a saturated cluster onto a neutral/achromatic CSS color (e.g. charcoal #23282A).
  // 2) Prefer hue-snapping onto a brighter, more saturated CSS/DOM color in the same hue family.
  // 3) Only invent a brand-new screenshot-only color when the cluster is genuinely vivid (not muddy photo olive/brown).
  const domCluster = report.clusters.find((cl) => isSaturatedRgb(cl.rgb) && cl.coveragePct >= 4);
  if (domCluster) {
    const domHsv = rgbHsv(domCluster.rgb);
    const saturatedCandidates = colors.filter((c) => isSaturatedRgb(hexToRgb(c.hex)));

    let domColor = saturatedCandidates.find((c) => rgbDistance(hexToRgb(c.hex), domCluster.rgb) <= 48);

    // Hue-snap: if a hero photo overlay darkened a real brand hue (same hue <= 28deg, higher chroma),
    // credit the coverage to the pure CSS/DOM brand color instead of inventing a muddy shadow hex.
    // Prefer recurring brand/CTA tokens over 1-2 occurrence neon outliers (e.g. Siemens #00CCCC vs #00FFB9).
    if (!domColor) {
      domColor = saturatedCandidates
        .map((c) => ({ c, hsv: rgbHsv(hexToRgb(c.hex)) }))
        .filter(({ hsv }) => hueDistanceDeg(hsv.h, domHsv.h) <= 28 && hsv.chroma >= domHsv.chroma)
        .sort((a, b) => {
          const aScore = (a.c.occurrences >= 4 ? 10 : 0) + (a.c.role === "primary" ? 3 : 0) + a.hsv.chroma * 4;
          const bScore = (b.c.occurrences >= 4 ? 10 : 0) + (b.c.role === "primary" ? 3 : 0) + b.hsv.chroma * 4;
          return bScore - aScore;
        })[0]?.c;
    }

    if (!domColor && isVividBrandCluster(domCluster.rgb)) {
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

    if (domColor) {
      for (const prevPrimary of colors) {
        if (prevPrimary.role === "primary" && prevPrimary !== domColor) {
          prevPrimary.role = isSaturatedRgb(hexToRgb(prevPrimary.hex)) ? "accent" : "secondary";
          prevPrimary.sampleUsage = `CTA highlight (~${Math.max(1, Math.round(prevPrimary.coveragePct ?? 1))}% viewport — use sparingly)`;
        }
      }
      domColor.role = "primary";
      domColor.coveragePct = Math.max(domColor.coveragePct ?? 0, domCluster.coveragePct);
      domColor.sampleUsage = `Dominant brand color (~${Math.round(domColor.coveragePct)}% viewport)`;
    }
  }

  // Correct inverted background polarity when DOM areaWeight picked a low-coverage container
  // that contradicts the actual rendered viewport (e.g. Cal.com 94% light with 1.9% #242424 bg,
  // Tailscale 87% light with #2E2D2D bg, Viessmann 0% dark bg, or MEILLER 65% dark with 0% white bg).
  const currentBg = colors.find((c) => c.role === "background");
  if (currentBg) {
    const bgLum = rgbLuminance(hexToRgb(currentBg.hex));
    const bgCov = currentBg.coveragePct ?? 0;
    const isLightMismatch =
      bgLum < 0.25 &&
      ((bgCov < 1 && report.darkPct <= 10 && report.lightPct >= 25) ||
        (bgCov < 15 && report.lightPct >= 50 && report.lightPct > report.darkPct * 2));
    const isDarkMismatch =
      bgLum > 0.80 &&
      ((bgCov < 1 && report.darkPct >= 60 && report.lightPct <= 10) ||
        (bgCov < 15 && report.darkPct >= 55 && report.darkPct > report.lightPct * 2));

    if (isLightMismatch) {
      const realLightBg = colors
        .filter((c) => c !== currentBg && rgbLuminance(hexToRgb(c.hex)) >= 0.80 && (c.coveragePct ?? 0) >= 15)
        .sort((a, b) => (b.coveragePct ?? 0) - (a.coveragePct ?? 0))[0];
      if (realLightBg) {
        const wasForeground = realLightBg.role === "foreground";
        currentBg.role = wasForeground ? "foreground" : "surface";
        realLightBg.role = "background";
        realLightBg.sampleUsage = `Primary page background (~${Math.round(realLightBg.coveragePct ?? 0)}% viewport)`;
      } else {
        const lightCluster = report.clusters
          .filter((cl) => rgbLuminance(cl.rgb) >= 0.85 && cl.coveragePct >= 25)
          .sort((a, b) => b.coveragePct - a.coveragePct)[0];
        if (lightCluster) {
          currentBg.role = colors.some((c) => c.role === "foreground") ? "surface" : "foreground";
          colors.unshift({
            hex: lightCluster.hex,
            role: "background",
            occurrences: 1,
            areaWeight: Math.round(lightCluster.coveragePct * 10_000),
            sampleUsage: `Primary page background (~${Math.round(lightCluster.coveragePct)}% viewport)`,
            coveragePct: lightCluster.coveragePct,
          });
        }
      }
    } else if (isDarkMismatch) {
      const realDarkBg = colors
        .filter((c) => c !== currentBg && rgbLuminance(hexToRgb(c.hex)) <= 0.25 && (c.coveragePct ?? 0) >= 30)
        .sort((a, b) => (b.coveragePct ?? 0) - (a.coveragePct ?? 0))[0];
      if (realDarkBg) {
        const wasForeground = realDarkBg.role === "foreground";
        currentBg.role = wasForeground ? "foreground" : "surface";
        realDarkBg.role = "background";
        realDarkBg.sampleUsage = `Primary dark canvas (~${Math.round(realDarkBg.coveragePct ?? 0)}% viewport)`;
      } else {
        const darkCluster = report.clusters
          .filter((cl) => rgbLuminance(cl.rgb) <= 0.22 && cl.coveragePct >= 35)
          .sort((a, b) => b.coveragePct - a.coveragePct)[0];
        if (darkCluster) {
          currentBg.role = colors.some((c) => c.role === "foreground") ? "surface" : "foreground";
          colors.unshift({
            hex: darkCluster.hex,
            role: "background",
            occurrences: 1,
            areaWeight: Math.round(darkCluster.coveragePct * 10_000),
            sampleUsage: `Primary dark canvas (~${Math.round(darkCluster.coveragePct)}% viewport)`,
            coveragePct: darkCluster.coveragePct,
          });
        }
      }
    }
  }

  // Ensure a verified `background` always exists (e.g. if a saturated hero wrapper was promoted to primary,
  // leaving BMW with 83.4% white viewport marked as accent/surface and background missing).
  if (!colors.some((c) => c.role === "background")) {
    const neutralByCov = colors
      .filter((c) => !isSaturatedRgb(hexToRgb(c.hex)) && (c.coveragePct ?? 0) >= 15)
      .sort((a, b) => (b.coveragePct ?? 0) - (a.coveragePct ?? 0))[0];
    if (neutralByCov) {
      neutralByCov.role = "background";
      neutralByCov.sampleUsage = `Primary page background (~${Math.round(neutralByCov.coveragePct ?? 0)}% viewport)`;
    } else {
      const topNeutralCluster = report.clusters
        .filter((cl) => !isSaturatedRgb(cl.rgb) && cl.coveragePct >= 20)
        .sort((a, b) => b.coveragePct - a.coveragePct)[0];
      if (topNeutralCluster) {
        colors.unshift({
          hex: topNeutralCluster.hex,
          role: "background",
          occurrences: 1,
          areaWeight: Math.round(topNeutralCluster.coveragePct * 10_000),
          sampleUsage: `Primary page background (~${Math.round(topNeutralCluster.coveragePct)}% viewport)`,
          coveragePct: topNeutralCluster.coveragePct,
        });
      }
    }
  }

  // Ensure foreground contrasts with the resolved background (fixes Cal.com white-on-white after polarity flip)
  const resolvedBg = colors.find((c) => c.role === "background");
  if (resolvedBg) {
    const bgLum = rgbLuminance(hexToRgb(resolvedBg.hex));
    const fg = colors.find((c) => c.role === "foreground");
    if (fg && Math.abs(rgbLuminance(hexToRgb(fg.hex)) - bgLum) < 0.25) {
      const contrasting = colors.find(
        (c) =>
          c !== resolvedBg &&
          c !== fg &&
          !isSaturatedRgb(hexToRgb(c.hex)) &&
          Math.abs(rgbLuminance(hexToRgb(c.hex)) - bgLum) >= 0.45
      );
      if (contrasting) {
        fg.role = "surface";
        contrasting.role = "foreground";
      }
    }
  }

  // Demote invisible 0%-coverage focus-ring / hover-only / single-badge chromatic outliers
  // (e.g. Porsche #9E9EFF occ=6 with ghost buttons, Linear #E4F222 occ=1 with outlined buttons)
  // that have 0% rendered viewport pixels and do not appear on any filled CTA button or logo SVG.
  const logoSvgBlob = [data.logos.onLight?.svgMarkup ?? "", data.logos.onDark?.svgMarkup ?? ""].join(" ").toUpperCase();
  const filledBtnHexes = new Set(
    data.buttons
      .filter((b) => b.backgroundHex && b.backgroundHex !== "transparent")
      .map((b) => b.backgroundHex.toUpperCase())
  );
  const currentPrimary = colors.find((c) => c.role === "primary");
  const isWeakUnrenderedOutlier =
    currentPrimary !== undefined &&
    (currentPrimary.occurrences <= 2 ||
      (currentPrimary.occurrences <= 8 && (data.buttons.length > 0 || currentPrimary.areaWeight < 25_000)));
  if (
    currentPrimary &&
    isWeakUnrenderedOutlier &&
    (currentPrimary.coveragePct ?? 0) === 0 &&
    isSaturatedRgb(hexToRgb(currentPrimary.hex)) &&
    !filledBtnHexes.has(currentPrimary.hex.toUpperCase()) &&
    !logoSvgBlob.includes(currentPrimary.hex.toUpperCase()) &&
    !domCluster
  ) {
    currentPrimary.role = "accent";
    currentPrimary.sampleUsage = "Secondary focus / highlight accent (0% viewport)";
  }

  // Guarantee a high-contrast `primary` exists after polarity flips or focus-ring demotions
  // (fixes Cal.com missing_primary & Anthropic low-contrast beige #E8E6DC on #FAF9F5)
  const activeBg = colors.find((c) => c.role === "background");
  const activePrimary = colors.find((c) => c.role === "primary");
  const primaryTooCloseToBg =
    Boolean(activeBg && activePrimary) &&
    !isSaturatedRgb(hexToRgb(activePrimary!.hex)) &&
    Math.abs(rgbLuminance(hexToRgb(activePrimary!.hex)) - rgbLuminance(hexToRgb(activeBg!.hex))) < 0.18;

  if (!activePrimary || primaryTooCloseToBg) {
    if (activePrimary && primaryTooCloseToBg) {
      activePrimary.role = "surface";
    }
    const bgLum = activeBg ? rgbLuminance(hexToRgb(activeBg.hex)) : 0.9;
    const fgHex = colors.find(
      (c) => c.role === "foreground" && Math.abs(rgbLuminance(hexToRgb(c.hex)) - bgLum) >= 0.35
    )?.hex;
    const fallbackHex = fgHex ?? (bgLum >= 0.5 ? "#141413" : "#FFFFFF");
    colors.push({
      hex: fallbackHex,
      role: "primary",
      occurrences: 1,
      areaWeight: 50_000,
      sampleUsage: "Primary monochrome brand & CTA tone",
      coveragePct: 0,
    });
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
