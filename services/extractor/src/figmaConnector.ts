import type {
  ExtractedBrandData,
  ExtractedButton,
  ExtractedColor,
  ExtractedIconSample,
  ExtractedLogo,
  ExtractedPatternComponent,
  ExtractedTypography,
  FigmaExtractRequest,
} from "@qontext/schema";
import { deriveRecoloredMonochromeSvg, ensureStandaloneSvg, inferSurfaceFromSvg } from "./logoSvg";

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

interface FigmaComponentMeta {
  key?: string;
  name?: string;
  description?: string;
  componentSetId?: string;
}

export interface FigmaFileResponse {
  name?: string;
  document?: FigmaNode;
  components?: Record<string, FigmaComponentMeta>;
  componentSets?: Record<string, { key?: string; name?: string; description?: string }>;
  styles?: Record<string, { key?: string; name?: string; styleType?: string }>;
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

const FIGMA_CHROME_HEXES = new Set(["#9747FF", "#7B61FF", "#B517FF", "#E84CFC"]);
const ANNOTATION_NODE_RE =
  /^(?:---|read\s*me|notice|disclaimer|about\b|cover\b|notes?\b|instructions?\b|sizes?\b|spacers?\b|redline|spec\b|annotation)/i;
const STICKY_NOTE_FONT_RE =
  /^(?:covered by your grace|comic sans|caveat|marker felt|architects daughter|indie flower|permanent marker|reenie beanie|patrick hand|kalam)$/i;
const GENERIC_FONT_RE =
  /^(?:inter|roboto|arial|helvetica|helvetica neue|system-ui|sf pro|segoe ui|open sans|lato|montserrat|poppins|source sans|noto sans|geist|ibm plex|dm sans|plus jakarta sans)$/i;

export function parseFigmaFileKey(fileUrlOrKey: string): string {
  const raw = fileUrlOrKey.trim();
  if (!raw) throw new Error("Field 'fileUrlOrKey' is required.");
  const urlMatch = raw.match(/figma\.com\/(?:file|design|proto)\/([a-zA-Z0-9_-]{8,128})/i);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{8,128}$/.test(raw)) return raw;
  throw new Error("Invalid Figma URL or file key.");
}

export function parseFigmaNodeId(fileUrlOrKey: string): string | null {
  const match = fileUrlOrKey.match(/[?&]node-id=([0-9]+[-:][0-9]+)/i);
  return match?.[1] ? match[1].replace(/-/g, ":") : null;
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

function classifyPatternCategory(name: string): ExtractedPatternComponent["category"] {
  const lower = name.toLowerCase();
  if (/header|footer|nav|menu|submenu|breadcrumb|tab/.test(lower)) return "navigation";
  if (/hero|banner|stage/.test(lower)) return "hero";
  if (/card|tile|teaser|model|vehicle|item/.test(lower)) return "card";
  if (/form|input|select|checkbox|radio|switch|search|filter|button|btn/.test(lower)) return "form";
  if (/carousel|gallery|image|video|media/.test(lower)) return "media";
  if (/notification|alert|toast|banner|modal|dialog|tooltip|badge|faq|accordion/.test(lower)) return "feedback";
  if (/grid|spacer|layout|section|wrapper|table|block|template|surface/.test(lower)) return "layout";
  return "other";
}

function extractPatternComponents(
  fileKey: string,
  file: FigmaFileResponse,
  variantsBySetFromTree?: Map<string, string[]>
): ExtractedPatternComponent[] {
  const sets = file.componentSets ?? {};
  const comps = file.components ?? {};
  const variantsBySet = new Map<string, string[]>();

  if (variantsBySetFromTree) {
    for (const [setId, list] of variantsBySetFromTree.entries()) {
      variantsBySet.set(setId, [...list]);
    }
  }

  for (const comp of Object.values(comps)) {
    if (!comp.componentSetId || !comp.name) continue;
    const list = variantsBySet.get(comp.componentSetId) ?? [];
    if (!list.includes(comp.name)) list.push(comp.name);
    variantsBySet.set(comp.componentSetId, list);
  }

  const patterns: ExtractedPatternComponent[] = [];
  for (const [nodeId, meta] of Object.entries(sets)) {
    const cleanName = (meta.name || "").trim();
    if (!cleanName || ANNOTATION_NODE_RE.test(cleanName)) continue;
    const variants = (variantsBySet.get(nodeId) ?? []).slice(0, 12);
    patterns.push({
      id: `figma-pattern-${nodeId.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
      name: cleanName,
      description: meta.description?.trim() || undefined,
      category: classifyPatternCategory(cleanName),
      variants,
      sourceUrl: `https://www.figma.com/design/${fileKey}?node-id=${encodeURIComponent(nodeId.replace(/:/g, "-"))}`,
    });
  }

  // Fallback: if no componentSets exist, collect standalone top-level components
  if (patterns.length === 0) {
    for (const [nodeId, comp] of Object.entries(comps)) {
      const cleanName = (comp.name || "").trim();
      if (!cleanName || comp.componentSetId || ANNOTATION_NODE_RE.test(cleanName)) continue;
      patterns.push({
        id: `figma-comp-${nodeId.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
        name: cleanName,
        description: comp.description?.trim() || undefined,
        category: classifyPatternCategory(cleanName),
        variants: [],
        sourceUrl: `https://www.figma.com/design/${fileKey}?node-id=${encodeURIComponent(nodeId.replace(/:/g, "-"))}`,
      });
      if (patterns.length >= 30) break;
    }
  }

  return patterns.slice(0, 40);
}

function collectCandidateAssetNodeIds(doc: FigmaNode | undefined): { logoIds: string[]; iconIds: string[] } {
  const logoIds: string[] = [];
  const iconIds: string[] = [];
  const seen = new Set<string>();

  function walk(node: FigmaNode | undefined, inAnnotation = false) {
    if (!node) return;
    const name = (node.name || "").trim();
    const lower = name.toLowerCase();
    const isAnnot = inAnnotation || ANNOTATION_NODE_RE.test(name);
    if (isAnnot) return;

    const box = node.absoluteBoundingBox;
    if (
      node.type !== "TEXT" &&
      node.type !== "CANVAS" &&
      node.type !== "DOCUMENT" &&
      /\b(logo|wordmark|brandmark|crest|logotype)\b/i.test(lower) &&
      box &&
      box.width >= 20 &&
      box.width <= 600 &&
      box.height >= 10 &&
      box.height <= 260 &&
      !seen.has(node.id)
    ) {
      seen.add(node.id);
      logoIds.push(node.id);
    } else if (
      node.type !== "TEXT" &&
      /^icon[\/_\-\s]|\/icon/i.test(lower) &&
      box &&
      box.width >= 14 &&
      box.width <= 56 &&
      !seen.has(node.id)
    ) {
      seen.add(node.id);
      iconIds.push(node.id);
    }

    for (const child of node.children ?? []) walk(child, isAnnot);
  }

  walk(doc);
  return { logoIds: logoIds.slice(0, 4), iconIds: iconIds.slice(0, 4) };
}

function pickHighSignalPageIds(doc: FigmaNode | undefined, explicitNodeId: string | null): string[] {
  const pages = (doc?.children ?? []).filter((p) => p.type === "CANVAS");
  const scored = pages
    .map((p) => {
      const name = (p.name || "").trim();
      const childCount = p.children?.length ?? 0;
      if (childCount === 0 || /^[-–—_\s]+$/.test(name)) return { id: p.id, score: -100 };
      let score = 10;
      if (/pattern|component|foundation|token|style|brand|logo|ui\s*kit|design\s*system/i.test(name)) score += 60;
      if (/example|template|page|screen|starting/i.test(name)) score += 25;
      if (/helper|icon|asset/i.test(name)) score += 15;
      if (/about|cover|readme|read\s*me|changelog|archive|deprecated/i.test(name)) score -= 40;
      return { id: p.id, score };
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score);

  const ids: string[] = [];
  if (explicitNodeId) ids.push(explicitNodeId);
  for (const p of scored) {
    if (!ids.includes(p.id)) ids.push(p.id);
    if (ids.length >= 3) break;
  }
  return ids;
}

function deriveCleanBrandName(rawFileName: string | undefined, dominantFont: string | undefined, explicit?: string): string {
  if (explicit?.trim()) return explicit.trim();
  const cleaned = (rawFileName || "")
    .replace(/\s*\(community\)\s*/gi, "")
    .replace(/\s+design\s+system$/i, "")
    .trim();
  const isGenericFileTitle = /^(?:marketing\s+templates?|design\s+system|ui\s+kit|components?|patterns?|untitled|brand\s+guidelines?)$/i.test(
    cleaned
  );
  if (isGenericFileTitle && dominantFont && !GENERIC_FONT_RE.test(dominantFont)) {
    const firstWord = dominantFont.split(/\s+/)[0];
    if (firstWord && firstWord.length >= 3) {
      return cleaned ? `${firstWord} — ${cleaned}` : firstWord;
    }
  }
  return cleaned || "Figma Brand";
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
  const colorCounts = new Map<string, { occurrences: number; usage: string; roleHint?: ExtractedColor["role"] }>();
  const fontCounts = new Map<string, number>();
  const textSamples: Array<{
    role: ExtractedTypography["role"];
    family: string;
    weight: string;
    size: number;
    lineHeight: string;
    letterSpacing: string;
    sample: string;
  }> = [];
  const buttons: ExtractedButton[] = [];
  const radiiCount = new Map<number, number>();
  const heights: number[] = [];
  const logoNodes: Array<{ id: string; name: string; width: number; height: number; bgHex?: string }> = [];
  const iconNodes: Array<{ id: string; name: string; width: number; height: number; colorHex?: string }> = [];
  const variantsBySetFromTree = new Map<string, string[]>();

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

  // 2. Traverse Figma document tree (ignoring Figma COMPONENT_SET purple chrome & cover annotations)
  function walk(node: FigmaNode | undefined, parentBg?: string, inAnnotation = false) {
    if (!node) return;
    const name = (node.name || "").trim();
    const lower = name.toLowerCase();
    const isAnnotation = inAnnotation || ANNOTATION_NODE_RE.test(name);
    const isComponentSetChrome = node.type === "COMPONENT_SET" || node.type === "SECTION";
    if (node.type === "COMPONENT_SET" && node.children?.length) {
      const variantNames = node.children
        .filter((c) => c.type === "COMPONENT" && c.name)
        .map((c) => c.name!.trim())
        .filter(Boolean);
      if (variantNames.length > 0) variantsBySetFromTree.set(node.id, variantNames);
    }
    const fillHex = firstSolidHex(node.fills);
    const strokeHex = firstSolidHex(node.strokes);
    const box = node.absoluteBoundingBox;
    const isChromeFill = Boolean(fillHex && isComponentSetChrome && FIGMA_CHROME_HEXES.has(fillHex));
    const isChromeStroke = Boolean(strokeHex && isComponentSetChrome && FIGMA_CHROME_HEXES.has(strokeHex));
    const nextBg = fillHex && !isChromeFill ? fillHex : parentBg;

    if (!isAnnotation) {
      if (fillHex && !isChromeFill && node.type !== "TEXT" && node.type !== "COMPONENT_SET") {
        const isCanvas = node.type === "CANVAS" || node.type === "FRAME";
        recordColor(
          fillHex,
          `Figma ${node.type?.toLowerCase() ?? "node"} "${name.slice(0, 32)}"`,
          isCanvas && colorLuminance(fillHex) >= 0.85 ? "background" : undefined
        );
      }
      if (strokeHex && !isChromeStroke && node.type !== "COMPONENT_SET") {
        recordColor(strokeHex, `Figma border "${name.slice(0, 28)}"`, "border");
      }

      if (typeof node.cornerRadius === "number" && node.cornerRadius > 0 && node.cornerRadius <= 9999 && !isComponentSetChrome) {
        const r = Math.round(node.cornerRadius);
        radiiCount.set(r, (radiiCount.get(r) ?? 0) + 1);
      }

      if (node.type === "TEXT" && node.style?.fontFamily && !STICKY_NOTE_FONT_RE.test(node.style.fontFamily.trim())) {
        const family = node.style.fontFamily.trim();
        const size = Math.round(node.style.fontSize ?? 16);
        fontCounts.set(family, (fontCounts.get(family) ?? 0) + 1);
        const role: ExtractedTypography["role"] =
          size >= 36 ? "display"
          : size >= 22 ? "heading"
          : /mono|code/i.test(family) ? "mono"
          : /btn|button/i.test(lower) ? "button"
          : "body";
        textSamples.push({
          role,
          family,
          weight: String(node.style.fontWeight ?? 400),
          size,
          lineHeight: node.style.lineHeightPx ? `${Math.round(node.style.lineHeightPx)}px` : "1.4",
          letterSpacing: node.style.letterSpacing ? `${node.style.letterSpacing}px` : "0",
          sample: (node.characters || name || "").trim().slice(0, 60),
        });
        if (fillHex && !FIGMA_CHROME_HEXES.has(fillHex)) recordColor(fillHex, `Figma text (${role})`, "foreground");
      }

      if ((node.type === "COMPONENT" || node.type === "INSTANCE" || node.type === "FRAME") && /\b(button|btn|cta)\b/i.test(lower)) {
        const btnFill = fillHex ?? firstSolidHex(node.children?.find((c) => c.type === "RECTANGLE" || c.type === "FRAME")?.fills);
        if (btnFill && !FIGMA_CHROME_HEXES.has(btnFill)) {
          const textChild = node.children?.find((c) => c.type === "TEXT");
          const textHex = firstSolidHex(textChild?.fills) ?? (colorLuminance(btnFill) < 0.4 ? "#FFFFFF" : "#111111");
          const h = box?.height ? Math.round(box.height) : undefined;
          if (h && h >= 20 && h <= 80) heights.push(h);
          const radius = typeof node.cornerRadius === "number" ? `${Math.round(node.cornerRadius)}px` : "4px";
          buttons.push({
            variant: colorSaturation(btnFill) >= 0.25 || colorLuminance(btnFill) < 0.2 ? "primary" : "secondary",
            label: (textChild?.characters || name || "Action").trim().slice(0, 32),
            backgroundHex: btnFill,
            textHex,
            borderHex: strokeHex,
            borderRadius: radius,
            padding: `${Math.round(node.paddingTop ?? 10)}px ${Math.round(node.paddingLeft ?? 18)}px`,
            fontSize: `${Math.round(textChild?.style?.fontSize ?? 14)}px`,
            fontWeight: String(textChild?.style?.fontWeight ?? 600),
            count: 1,
          });
          recordColor(btnFill, `Figma button "${name.slice(0, 28)}"`, colorSaturation(btnFill) >= 0.25 ? "primary" : "secondary");
        }
      }

      if (
        node.type !== "TEXT" &&
        node.type !== "CANVAS" &&
        node.type !== "DOCUMENT" &&
        /\b(logo|wordmark|brandmark|crest|logotype)\b/i.test(lower) &&
        box &&
        box.width >= 20 &&
        box.width <= 600 &&
        box.height >= 10 &&
        box.height <= 260
      ) {
        logoNodes.push({ id: node.id, name, width: Math.round(box.width), height: Math.round(box.height), bgHex: parentBg });
      } else if (node.type !== "TEXT" && /^icon[\/_\-\s]|\/icon/i.test(lower) && box && box.width >= 14 && box.width <= 56) {
        iconNodes.push({ id: node.id, name, width: Math.round(box.width), height: Math.round(box.height), colorHex: fillHex ?? strokeHex });
      }
    }

    for (const child of node.children ?? []) {
      walk(child, nextBg, isAnnotation);
    }
  }

  walk(file.document);

  // 3. Elect dominant typography (prefer the most frequent brand font family over one-off cover notes)
  const dominantFont = [...fontCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const brandName = deriveCleanBrandName(file.name, dominantFont, opts.brandName);
  const typoByRole = new Map<ExtractedTypography["role"], ExtractedTypography>();
  const orderedSamples = [
    ...textSamples.filter((t) => !dominantFont || t.family === dominantFont),
    ...textSamples.filter((t) => dominantFont && t.family !== dominantFont),
  ];
  for (const t of orderedSamples) {
    if (typoByRole.has(t.role)) continue;
    typoByRole.set(t.role, {
      role: t.role,
      family: t.family,
      weight: t.weight,
      size: `${t.size}px`,
      lineHeight: t.lineHeight,
      letterSpacing: t.letterSpacing,
      sample: t.sample || brandName,
    });
  }

  // 4. Elect ordered palette (excluding residual Figma purple chrome if real brand colors exist)
  const rawColorEntries = [...colorCounts.entries()].sort((a, b) => b[1].occurrences - a[1].occurrences);
  const nonChromeEntries = rawColorEntries.filter(([hex]) => !FIGMA_CHROME_HEXES.has(hex));
  const chosenColorEntries = (nonChromeEntries.length >= 2 ? nonChromeEntries : rawColorEntries).slice(0, 8);

  const colors: ExtractedColor[] = chosenColorEntries.map(([hex, meta]) => {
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

  // 5. Pair exported logo SVGs (infer surface + derive inverted monochrome variant when needed)
  const svgMap = opts.svgByNodeId ?? {};
  const logos: ExtractedLogo[] = logoNodes.slice(0, 4).map((ln, idx) => {
    const rawSvg = svgMap[ln.id] ? ensureStandaloneSvg(svgMap[ln.id]!) : undefined;
    const inferred = rawSvg ? inferSurfaceFromSvg(rawSvg) : "unknown";
    const surface =
      inferred !== "unknown"
        ? inferred
        : ln.bgHex
          ? colorLuminance(ln.bgHex) < 0.35
            ? "dark"
            : "light"
          : "light";
    return {
      id: `figma-logo-${idx + 1}`,
      kind: "svg",
      surface,
      placement: "header",
      sourceUrl: `https://www.figma.com/design/${fileKey}?node-id=${encodeURIComponent(ln.id.replace(/:/g, "-"))}`,
      pageUrl: `https://www.figma.com/design/${fileKey}`,
      svgMarkup: rawSvg,
      width: ln.width,
      height: ln.height,
      alt: ln.name,
      backgroundHex: ln.bgHex,
    };
  });

  let onDark = logos.find((l) => l.surface === "dark" && l.svgMarkup) ?? logos.find((l) => l.surface === "dark");
  let onLight = logos.find((l) => l.surface === "light" && l.svgMarkup) ?? logos.find((l) => l.surface === "light") ?? logos[0];
  if (onLight?.svgMarkup && !onDark) {
    const derivedDark = deriveRecoloredMonochromeSvg(onLight.svgMarkup, "dark");
    if (derivedDark) {
      onDark = { ...onLight, id: "figma-logo-dark-derived", surface: "dark", svgMarkup: derivedDark };
    }
  } else if (onDark?.svgMarkup && !onLight) {
    const derivedLight = deriveRecoloredMonochromeSvg(onDark.svgMarkup, "light");
    if (derivedLight) {
      onLight = { ...onDark, id: "figma-logo-light-derived", surface: "light", svgMarkup: derivedLight };
    }
  }

  const icons: ExtractedIconSample[] = iconNodes
    .filter((n) => Boolean(svgMap[n.id]))
    .slice(0, 6)
    .map((n, idx) => ({
      id: `figma-icon-${idx + 1}`,
      name: n.name,
      svgMarkup: ensureStandaloneSvg(svgMap[n.id]!),
      style: "mixed",
      colorHex: n.colorHex,
      width: n.width,
      height: n.height,
    }));

  const patternComponents = extractPatternComponents(fileKey, file, variantsBySetFromTree);
  const figmaUrl = `https://www.figma.com/design/${fileKey}`;

  return {
    url: figmaUrl,
    domain: `figma.com/design/${fileKey}`,
    brandName,
    tagline: `Design system extracted deterministically from Figma file "${file.name || fileKey}" (${patternComponents.length} component sets)`,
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
      onDark,
      onLight,
      all: logos,
    },
    colors,
    typography: [...typoByRole.values()],
    buttons: buttons.slice(0, 6),
    spacing: {
      baseUnitPx: 8,
      borderRadii: sortedRadii.length ? sortedRadii : ["4px"],
    },
    images: [],
    icons: icons.length ? icons : undefined,
    iconStyle: icons.length
      ? { style: "mixed", dominantColorHex: icons[0].colorHex, count: icons.length }
      : undefined,
    patternComponents: patternComponents.length ? patternComponents : undefined,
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
 * Fetches a Figma file via 2-stage Figma REST API v1 (fast depth=2 index -> targeted depth=6
 * deep fetch on Patterns/Components/target node -> SVG export via /v1/images + optional variables)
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
  const explicitNodeId = parseFigmaNodeId(req.fileUrlOrKey);

  const headers: Record<string, string> = cleanToken.startsWith("Bearer ")
    ? { Authorization: cleanToken }
    : { "X-Figma-Token": cleanToken };

  // Stage 1: Fast shallow fetch (depth=2) for pages, componentSets, components, styles
  const fileRes = await fetchImpl(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=2`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!fileRes.ok) {
    throw new Error(`Figma API error (${fileRes.status}): check file URL and token permissions.`);
  }
  const fileJson = (await fileRes.json()) as FigmaFileResponse;

  // Stage 2: Deep fetch (depth=6) on highest-signal pages (Patterns/Components/target node-id)
  const targetPageIds = pickHighSignalPageIds(fileJson.document, explicitNodeId);
  if (targetPageIds.length > 0) {
    try {
      const nodesUrl = `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/nodes?ids=${encodeURIComponent(targetPageIds.join(","))}&depth=6`;
      const nodesRes = await fetchImpl(nodesUrl, { headers, signal: AbortSignal.timeout(15_000) });
      if (nodesRes.ok) {
        const nodesJson = (await nodesRes.json()) as { nodes?: Record<string, { document?: FigmaNode }> };
        const deepDocs = Object.values(nodesJson.nodes ?? {})
          .map((entry) => entry?.document)
          .filter((doc): doc is FigmaNode => Boolean(doc));
        if (deepDocs.length > 0 && fileJson.document) {
          const deepById = new Map(deepDocs.map((d) => [d.id, d]));
          const existingChildren = fileJson.document.children ?? [];
          const mergedChildren = existingChildren.map((child) => deepById.get(child.id) ?? child);
          for (const d of deepDocs) {
            if (!existingChildren.some((c) => c.id === d.id)) mergedChildren.push(d);
          }
          fileJson.document = { ...fileJson.document, children: mergedChildren };
        }
      }
    } catch {
      // Fall back cleanly to Stage 1 document
    }
  }

  // Stage 3: Export logo & icon nodes as real SVGs via /v1/images + fetch optional variables in parallel
  const { logoIds, iconIds } = collectCandidateAssetNodeIds(fileJson.document);
  const exportIds = [...logoIds, ...iconIds];
  const svgByNodeId: Record<string, string> = {};

  const fetchVariables = async (): Promise<FigmaVariablesResponse | null> => {
    try {
      const varRes = await fetchImpl(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/variables/local`, {
        headers,
        signal: AbortSignal.timeout(6_000),
      });
      return varRes.ok ? ((await varRes.json()) as FigmaVariablesResponse) : null;
    } catch {
      return null;
    }
  };

  const fetchSvgs = async (): Promise<void> => {
    if (exportIds.length === 0 || req.includeSvgAssets === false) return;
    try {
      const imgUrl = `https://api.figma.com/v1/images/${encodeURIComponent(fileKey)}?ids=${encodeURIComponent(exportIds.join(","))}&format=svg`;
      const imgRes = await fetchImpl(imgUrl, { headers, signal: AbortSignal.timeout(12_000) });
      if (!imgRes.ok) return;
      const imgJson = (await imgRes.json()) as { images?: Record<string, string | null> };
      const entries = Object.entries(imgJson.images ?? {}).filter((e): e is [string, string] => Boolean(e[1]));
      await Promise.all(
        entries.map(async ([nodeId, signedUrl]) => {
          try {
            const svgRes = await fetchImpl(signedUrl, { signal: AbortSignal.timeout(8_000) });
            if (!svgRes.ok) return;
            const text = (await svgRes.text()).trim();
            if (text.includes("<svg") && text.length <= 60_000) {
              svgByNodeId[nodeId] = text;
            }
          } catch {
            // Skip individual failed SVG downloads
          }
        })
      );
    } catch {
      // Non-fatal if image export fails
    }
  };

  const [variables] = await Promise.all([fetchVariables(), fetchSvgs()]);

  return parseFigmaDocumentToBrandData(fileKey, fileJson, {
    brandName: req.brandName,
    variables,
    svgByNodeId,
    durationMs: Date.now() - startedAt,
  });
}
