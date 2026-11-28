import type { ExtractedBrandData, ExtractedColor, ExtractedTypography } from "@qontext/schema";

interface FlatToken {
  path: string;
  type: string;
  rawValue: unknown;
  description?: string;
}

function normalizeHex(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  const short = s.match(/^#([0-9a-f]{3})$/i);
  if (short?.[1]) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const full = s.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  return full?.[1] ? `#${full[1].toUpperCase()}` : null;
}

function colorSaturation(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function colorLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function flattenTokens(obj: Record<string, unknown>, prefix = "", inheritedType = "", out: FlatToken[] = []): FlatToken[] {
  const groupType = typeof obj.$type === "string" ? obj.$type : inheritedType;
  for (const [key, val] of Object.entries(obj)) {
    if (key.startsWith("$") || val === null || typeof val !== "object" || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    const path = prefix ? `${prefix}.${key}` : key;
    if ("$value" in rec || "value" in rec) {
      out.push({
        path,
        type: String(rec.$type ?? rec.type ?? groupType ?? "").toLowerCase(),
        rawValue: "$value" in rec ? rec.$value : rec.value,
        description: typeof (rec.$description ?? rec.description) === "string" ? String(rec.$description ?? rec.description) : undefined,
      });
    } else {
      flattenTokens(rec, path, groupType, out);
    }
  }
  return out;
}

function resolveAlias(raw: unknown, byPath: Map<string, FlatToken>, depth = 0): unknown {
  if (depth > 8 || typeof raw !== "string") return raw;
  const m = raw.trim().match(/^\{([^{}]+)\}$/);
  if (!m?.[1]) return raw;
  const ref = m[1].trim();
  const hit =
    byPath.get(ref) ??
    [...byPath.values()].find((t) => t.path === ref || t.path.endsWith(`.${ref}`));
  return hit ? resolveAlias(hit.rawValue, byPath, depth + 1) : raw;
}

/**
 * Deterministic parser for Tokens Studio (Figma plugin) & W3C DTCG (2025.10) JSON files.
 * Works on free Figma plans without Enterprise `/variables/local` access or API tokens.
 */
export function parseTokensJsonToBrandData(
  tokensJson: Record<string, unknown>,
  opts: { brandName?: string; sourceName?: string } = {}
): ExtractedBrandData {
  if (!tokensJson || typeof tokensJson !== "object" || Array.isArray(tokensJson)) {
    throw new Error("Expected a valid Tokens Studio or W3C DTCG JSON object.");
  }

  const brandName = (opts.brandName?.trim() || "Token Brand").trim();
  const flat = flattenTokens(tokensJson);
  const byPath = new Map(flat.map((t) => [t.path, t]));

  const colors: ExtractedColor[] = [];
  const seenHex = new Set<string>();
  const typography: ExtractedTypography[] = [];
  const seenTypoRole = new Set<string>();
  const radii: string[] = [];
  let baseUnitPx = 8;

  for (const tok of flat) {
    const resolved = resolveAlias(tok.rawValue, byPath);
    const lowerPath = tok.path.toLowerCase();

    // 1. Colors
    const hex = normalizeHex(resolved);
    if ((tok.type === "color" || hex) && hex && !seenHex.has(hex)) {
      seenHex.add(hex);
      const sat = colorSaturation(hex);
      const lum = colorLuminance(hex);
      const role: ExtractedColor["role"] =
        /bg|background|canvas/.test(lowerPath) ? "background"
        : /surface|card/.test(lowerPath) ? "surface"
        : /text|fg|foreground|ink/.test(lowerPath) ? "foreground"
        : /primary|brand/.test(lowerPath) ? "primary"
        : /accent|highlight|cta/.test(lowerPath) ? "accent"
        : /border|stroke|divider/.test(lowerPath) ? "border"
        : lum >= 0.9 ? "background"
        : lum <= 0.18 && sat < 0.2 ? "foreground"
        : sat >= 0.28 ? "primary"
        : "secondary";
      colors.push({
        hex,
        role,
        occurrences: 1,
        areaWeight: role === "background" ? 500_000 : role === "primary" ? 200_000 : 50_000,
        sampleUsage: tok.description || `Token ${tok.path}`,
      });
      continue;
    }

    // 2. Composite Typography (DTCG / Tokens Studio)
    if (tok.type === "typography" && resolved && typeof resolved === "object" && !Array.isArray(resolved)) {
      const t = resolved as Record<string, unknown>;
      const family = String(resolveAlias(t.fontFamily, byPath) ?? "").replace(/["']/g, "").trim();
      if (family) {
        const role: ExtractedTypography["role"] =
          /display|hero|h1/.test(lowerPath) ? "display"
          : /head|h2|h3|title/.test(lowerPath) ? "heading"
          : /mono|code/.test(lowerPath) ? "mono"
          : /btn|button/.test(lowerPath) ? "button"
          : "body";
        if (!seenTypoRole.has(role)) {
          seenTypoRole.add(role);
          const rawSize = resolveAlias(t.fontSize, byPath);
          const size = typeof rawSize === "number" ? `${rawSize}px` : String(rawSize ?? "16px");
          const rawLh = resolveAlias(t.lineHeight, byPath);
          const lineHeight = typeof rawLh === "number" ? `${rawLh}px` : String(rawLh ?? "1.4");
          typography.push({
            role,
            family: family.split(",")[0]?.trim() || family,
            weight: String(resolveAlias(t.fontWeight, byPath) ?? "400"),
            size,
            lineHeight,
            letterSpacing: String(resolveAlias(t.letterSpacing, byPath) ?? "0"),
            sample: tok.path.split(".").pop() || brandName,
          });
        }
      }
      continue;
    }

    // 3. Standalone fontFamily tokens
    if ((tok.type === "fontfamilies" || tok.type === "fontfamily" || /font[-_.]?family/.test(lowerPath)) && typeof resolved === "string") {
      const role: ExtractedTypography["role"] = /display|heading|title/.test(lowerPath) ? "heading" : /mono|code/.test(lowerPath) ? "mono" : "body";
      if (!seenTypoRole.has(role)) {
        seenTypoRole.add(role);
        typography.push({
          role,
          family: resolved.split(",")[0]?.replace(/["']/g, "").trim() || resolved,
          weight: role === "heading" ? "700" : "400",
          size: role === "heading" ? "32px" : "16px",
          lineHeight: "1.4",
          letterSpacing: "0",
          sample: brandName,
        });
      }
      continue;
    }

    // 4. Radii & Spacing
    if (tok.type === "borderradius" || /radius|radii/.test(lowerPath)) {
      const val = typeof resolved === "number" ? `${Math.round(resolved)}px` : typeof resolved === "string" ? resolved.trim() : "";
      if (/^\d+(?:\.\d+)?px$/i.test(val) && !radii.includes(val)) radii.push(val);
    } else if ((tok.type === "spacing" || /space|spacing/.test(lowerPath)) && /base|unit|sm|1$/.test(lowerPath)) {
      const n = typeof resolved === "number" ? resolved : parseFloat(String(resolved));
      if (Number.isFinite(n) && (n === 4 || n === 8)) baseUnitPx = n;
    }
  }

  const numericRadii = radii
    .map((r) => parseInt(r, 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 32);

  return {
    url: `tokens://${opts.sourceName || brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    domain: opts.sourceName || "tokens.json",
    brandName,
    tagline: `Design system imported deterministically from ${opts.sourceName || "Tokens Studio / W3C DTCG JSON"}`,
    extractedAt: new Date().toISOString(),
    durationMs: 2,
    pagesCrawled: [
      {
        url: opts.sourceName || "tokens.json",
        archetype: "docs",
        title: opts.sourceName || "tokens.json",
        status: "ok",
        durationMs: 2,
        colorCount: colors.length,
        logoCount: 0,
        imageCount: 0,
      },
    ],
    logos: { all: [] },
    colors: colors.slice(0, 8),
    typography,
    buttons: [],
    spacing: {
      baseUnitPx,
      borderRadii: radii.length ? radii.slice(0, 4) : ["8px"],
    },
    images: [],
    dtcgTokens: tokensJson,
    constraints: numericRadii.length
      ? { controlRadius: { min: Math.min(...numericRadii), max: Math.max(...numericRadii) } }
      : undefined,
    confidence: colors.length >= 3 ? 0.95 : 0.75,
    questions: [],
    extractorEngine: "tokens-json",
  };
}
