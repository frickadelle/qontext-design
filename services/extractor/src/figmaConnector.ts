import type {
  ExtractedBrandData,
  ExtractedButton,
  ExtractedColor,
  ExtractedIconSample,
  ExtractedLogo,
  ExtractedTypography,
  FigmaExtractRequest,
} from "@qontext/schema";

interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

interface FigmaPaint {
  type?: string;
  visible?: boolean;
  color?: FigmaColor;
}

interface FigmaTypeStyle {
  fontFamily?: string;
  fontWeight?: number;
  fontSize?: number;
  lineHeightPx?: number;
  letterSpacing?: number;
}

interface FigmaNode {
  id: string;
  name?: string;
  type?: string;
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  cornerRadius?: number;
  paddingTop?: number;
  paddingLeft?: number;
  itemSpacing?: number;
  style?: FigmaTypeStyle;
  characters?: string;
  absoluteBoundingBox?: { width: number; height: number };
  children?: FigmaNode[];
}

export interface FigmaFileResponse {
  name?: string;
  document?: FigmaNode;
}

export interface FigmaVariablesResponse {
  meta?: {
    variables?: Record<
      string,
      {
        name?: string;
        resolvedType?: string;
        valuesByMode?: Record<string, unknown>;
      }
    >;
  };
}

export function parseFigmaFileKey(fileUrlOrKey: string): string {
  const raw = fileUrlOrKey.trim();
  if (!raw) throw new Error("Field 'fileUrlOrKey' is required.");
  const urlMatch = raw.match(/figma\.com\/(?:file|design|proto)\/([a-zA-Z0-9_-]{8,128})/i);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{8,128}$/.test(raw)) return raw;
  throw new Error("Invalid Figma URL or file key.");
}

function figmaColorToHex(c: FigmaColor): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, "0").toUpperCase();
  return `#${f(c.r)}${f(c.g)}${f(c.b)}`;
}

function colorSaturation(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function colorLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function firstSolidHex(paints?: FigmaPaint[]): string | undefined {
  const p = paints?.find((x) => x.type === "SOLID" && x.visible !== false && x.color && (x.color.a ?? 1) >= 0.2);
  return p?.color ? figmaColorToHex(p.color) : undefined;
}

/**
 * Pure deterministic parser converting Figma REST file + optional variables + optional SVG map
 * into Qontext's unified ExtractedBrandData.
 */
export function parseFigmaDocumentToBrandData(
  fileKey: string,
  file: FigmaFileResponse,
  opts: {
    brandName?: string;
    variables?: FigmaVariablesResponse | null;
    svgByNodeId?: Record<string, string>;
    durationMs?: number;
  } = {}
): ExtractedBrandData {
  const brandName = (opts.brandName?.trim() || file.name?.trim() || "Figma Brand").replace(/\s+design\s+system$/i, "");
  const colorCounts = new Map<string, { occurrences: number; usage: string; roleHint?: ExtractedColor["role"] }>();
  const typoByRole = new Map<ExtractedTypography["role"], ExtractedTypography>();
  const buttons: ExtractedButton[] = [];
  const radiiCount = new Map<number, number>();
  const heights: number[] = [];
  const logoNodes: Array<{ id: string; name: string; width: number; height: number; bgHex?: string }> = [];
  const iconNodes: Array<{ id: string; name: string; width: number; height: number; colorHex?: string }> = [];

  const recordColor = (hex: string | undefined, usage: string, roleHint?: ExtractedColor["role"]) => {
    if (!hex) return;
    const prev = colorCounts.get(hex);
    if (prev) {
      prev.occurrences += 1;
      if (!prev.roleHint && roleHint) prev.roleHint = roleHint;
    } else {
      colorCounts.set(hex, { occurrences: 1, usage, roleHint });
    }
  };

  // 1. Ingest Figma Local Variables first (highest determinism, resolving VARIABLE_ALIAS chains)
  const allVars = opts.variables?.meta?.variables ?? {};
  const resolveVariableValue = (val: unknown, depth = 0): unknown => {
    if (depth > 8 || !val || typeof val !== "object") return val;
    const rec = val as Record<string, unknown>;
    if (rec.type === "VARIABLE_ALIAS" && typeof rec.id === "string") {
      const target = allVars[rec.id];
      const nextVal = target ? Object.values(target.valuesByMode ?? {})[0] : undefined;
      return resolveVariableValue(nextVal, depth + 1);
    }
    return val;
  };

  for (const v of Object.values(allVars)) {
    const vName = (v.name || "").toLowerCase();
    const rawVal = Object.values(v.valuesByMode ?? {})[0];
    const firstVal = resolveVariableValue(rawVal);
    if (v.resolvedType === "COLOR" && firstVal && typeof firstVal === "object" && "r" in firstVal) {
      const hex = figmaColorToHex(firstVal as FigmaColor);
      const roleHint: ExtractedColor["role"] | undefined =
        /bg|background|canvas/.test(vName) ? "background"
        : /surface|card/.test(vName) ? "surface"
        : /text|fg|foreground|ink/.test(vName) ? "foreground"
        : /primary|brand/.test(vName) ? "primary"
        : /accent|highlight/.test(vName) ? "accent"
        : /border|stroke|divider/.test(vName) ? "border"
        : undefined;
      recordColor(hex, `Figma variable ${v.name}`, roleHint);
    } else if (v.resolvedType === "FLOAT" && typeof firstVal === "number" && /radius/.test(vName) && firstVal > 0 && firstVal <= 9999) {
      const r = Math.round(firstVal);
      radiiCount.set(r, (radiiCount.get(r) ?? 0) + 3);
    }
  }

  // 2. Traverse Figma document tree
  function walk(node: FigmaNode | undefined, parentBg?: string) {
    if (!node) return;
    const name = node.name || "";
    const lower = name.toLowerCase();
    const fillHex = firstSolidHex(node.fills);
    const strokeHex = firstSolidHex(node.strokes);
    const box = node.absoluteBoundingBox;
    const nextBg = fillHex || parentBg;

    if (fillHex && node.type !== "TEXT") {
      const isCanvas = node.type === "CANVAS" || node.type === "FRAME";
      recordColor(fillHex, `Figma ${node.type?.toLowerCase() ?? "node"} "${name.slice(0, 32)}"`, isCanvas && colorLuminance(fillHex) >= 0.85 ? "background" : undefined);
    }
    if (strokeHex) recordColor(strokeHex, `Figma border "${name.slice(0, 28)}"`, "border");

    if (typeof node.cornerRadius === "number" && node.cornerRadius > 0 && node.cornerRadius <= 9999) {
      const r = Math.round(node.cornerRadius);
      radiiCount.set(r, (radiiCount.get(r) ?? 0) + 1);
    }

    if (node.type === "TEXT" && node.style?.fontFamily) {
      const size = Math.round(node.style.fontSize ?? 16);
      const role: ExtractedTypography["role"] =
        size >= 36 ? "display"
        : size >= 22 ? "heading"
        : /mono|code/i.test(node.style.fontFamily) ? "mono"
        : /btn|button/i.test(lower) ? "button"
        : "body";
      if (!typoByRole.has(role)) {
        typoByRole.set(role, {
          role,
          family: node.style.fontFamily,
          weight: String(node.style.fontWeight ?? 400),
          size: `${size}px`,
          lineHeight: node.style.lineHeightPx ? `${Math.round(node.style.lineHeightPx)}px` : "1.4",
          letterSpacing: node.style.letterSpacing ? `${node.style.letterSpacing}px` : "0",
          sample: (node.characters || name || brandName).trim().slice(0, 60),
        });
      }
      if (fillHex) recordColor(fillHex, `Figma text (${role})`, "foreground");
    }

    if ((node.type === "COMPONENT" || node.type === "INSTANCE" || node.type === "FRAME") && /\b(button|btn|cta)\b/i.test(lower) && fillHex) {
      const textChild = node.children?.find((c) => c.type === "TEXT");
      const textHex = firstSolidHex(textChild?.fills) ?? (colorLuminance(fillHex) < 0.4 ? "#FFFFFF" : "#111111");
      const h = box?.height ? Math.round(box.height) : undefined;
      if (h && h >= 20 && h <= 80) heights.push(h);
      const radius = typeof node.cornerRadius === "number" ? `${Math.round(node.cornerRadius)}px` : "8px";
      buttons.push({
        variant: colorSaturation(fillHex) >= 0.25 ? "primary" : "secondary",
        label: (textChild?.characters || name || "Action").trim().slice(0, 32),
        backgroundHex: fillHex,
        textHex,
        borderHex: strokeHex,
        borderRadius: radius,
        padding: `${Math.round(node.paddingTop ?? 10)}px ${Math.round(node.paddingLeft ?? 18)}px`,
        fontSize: `${Math.round(textChild?.style?.fontSize ?? 14)}px`,
        fontWeight: String(textChild?.style?.fontWeight ?? 600),
        count: 1,
      });
      recordColor(fillHex, `Figma button "${name.slice(0, 28)}"`, colorSaturation(fillHex) >= 0.25 ? "primary" : "secondary");
    }

    if (/\b(logo|wordmark|brandmark)\b/i.test(lower) && box && box.width >= 20 && box.width <= 480) {
      logoNodes.push({ id: node.id, name, width: Math.round(box.width), height: Math.round(box.height), bgHex: parentBg });
    } else if (/^icon[\/_\-\s]|\/icon/i.test(lower) && box && box.width >= 14 && box.width <= 56) {
      iconNodes.push({ id: node.id, name, width: Math.round(box.width), height: Math.round(box.height), colorHex: fillHex ?? strokeHex });
    }

    for (const child of node.children ?? []) {
      walk(child, nextBg);
    }
  }

  walk(file.document);

  // 3. Elect ordered palette
  const colors: ExtractedColor[] = [...colorCounts.entries()]
    .sort((a, b) => b[1].occurrences - a[1].occurrences)
    .slice(0, 8)
    .map(([hex, meta]) => {
      const sat = colorSaturation(hex);
      const lum = colorLuminance(hex);
      const role: ExtractedColor["role"] =
        meta.roleHint ??
        (lum >= 0.9 ? "background" : lum <= 0.18 && sat < 0.2 ? "foreground" : sat >= 0.28 ? "primary" : "surface");
      return {
        hex,
        role,
        occurrences: meta.occurrences,
        areaWeight: meta.occurrences * 1000,
        sampleUsage: meta.usage,
      };
    });

  const sortedRadii = [...radiiCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([r]) => `${r}px`);
  const numericRadii = [...radiiCount.keys()].filter((r) => r <= 32);

  const svgMap = opts.svgByNodeId ?? {};
  const logos: ExtractedLogo[] = logoNodes.slice(0, 4).map((ln, idx) => {
    const surface = ln.bgHex ? (colorLuminance(ln.bgHex) < 0.35 ? "dark" : "light") : "light";
    return {
      id: `figma-logo-${idx + 1}`,
      kind: "svg",
      surface,
      placement: "header",
      sourceUrl: `https://www.figma.com/file/${fileKey}?node-id=${encodeURIComponent(ln.id)}`,
      pageUrl: `https://www.figma.com/file/${fileKey}`,
      svgMarkup: svgMap[ln.id],
      width: ln.width,
      height: ln.height,
      alt: ln.name,
      backgroundHex: ln.bgHex,
    };
  });

  const icons: ExtractedIconSample[] = iconNodes
    .filter((n) => Boolean(svgMap[n.id]))
    .slice(0, 6)
    .map((n, idx) => ({
      id: `figma-icon-${idx + 1}`,
      name: n.name,
      svgMarkup: svgMap[n.id],
      style: "mixed",
      colorHex: n.colorHex,
      width: n.width,
      height: n.height,
    }));

  const figmaUrl = `https://www.figma.com/file/${fileKey}`;
  return {
    url: figmaUrl,
    domain: `figma.com/file/${fileKey}`,
    brandName,
    tagline: `Design system extracted deterministically from Figma file "${file.name || fileKey}"`,
    extractedAt: new Date().toISOString(),
    durationMs: opts.durationMs ?? 0,
    pagesCrawled: [
      {
        url: figmaUrl,
        archetype: "docs",
        title: file.name || fileKey,
        status: "ok",
        durationMs: opts.durationMs ?? 0,
        colorCount: colors.length,
        logoCount: logos.length,
        imageCount: 0,
      },
    ],
    logos: {
      onDark: logos.find((l) => l.surface === "dark"),
      onLight: logos.find((l) => l.surface === "light") ?? logos[0],
      all: logos,
    },
    colors,
    typography: [...typoByRole.values()],
    buttons: buttons.slice(0, 6),
    spacing: {
      baseUnitPx: 8,
      borderRadii: sortedRadii.length ? sortedRadii : ["8px"],
    },
    images: [],
    icons: icons.length ? icons : undefined,
    iconStyle: icons.length
      ? { style: "mixed", dominantColorHex: icons[0].colorHex, count: icons.length }
      : undefined,
    constraints:
      heights.length || numericRadii.length
        ? {
            ...(heights.length ? { controlHeight: { min: Math.min(...heights), max: Math.max(...heights) } } : {}),
            ...(numericRadii.length ? { controlRadius: { min: Math.min(...numericRadii), max: Math.max(...numericRadii) } } : {}),
          }
        : undefined,
    confidence: 0.94,
    questions: [],
    extractorEngine: "figma",
  };
}

/**
 * Fetches a Figma file via Figma REST API v1 (+ optional local variables & SVG exports)
 * using the caller's ephemeral token (never persisted or logged).
 */
export async function runFigmaExtraction(
  req: FigmaExtractRequest,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<ExtractedBrandData> {
  const startedAt = Date.now();
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error("Figma access token is required (pass x-figma-token header).");
  const fileKey = parseFigmaFileKey(req.fileUrlOrKey);

  const headers: Record<string, string> = cleanToken.startsWith("Bearer ")
    ? { Authorization: cleanToken }
    : { "X-Figma-Token": cleanToken };

  const fileRes = await fetchImpl(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=4`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!fileRes.ok) {
    throw new Error(`Figma API error (${fileRes.status}): check file URL and token permissions.`);
  }
  const fileJson = (await fileRes.json()) as FigmaFileResponse;

  // Optional local variables (enterprise/org plans; gracefully ignore 403 on starter plans)
  let variables: FigmaVariablesResponse | null = null;
  try {
    const varRes = await fetchImpl(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/variables/local`, {
      headers,
      signal: AbortSignal.timeout(8_000),
    });
    if (varRes.ok) variables = (await varRes.json()) as FigmaVariablesResponse;
  } catch {
    variables = null;
  }

  return parseFigmaDocumentToBrandData(fileKey, fileJson, {
    brandName: req.brandName,
    variables,
    durationMs: Date.now() - startedAt,
  });
}
