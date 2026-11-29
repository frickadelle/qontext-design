/**
 * Zero-dependency extractors for local HTML files (`.html` / `.htm`) and
 * Office Open XML brand decks/documents (`.pptx` / `.docx`).
 */
import { colorSaturation, hexToRgb, srgbLuminance } from "../../services/extractor/src/aggregate";
import { extractZipEntries } from "../storage/zip";
import { extractPublicFontStylesheets } from "./tokensCss";

export interface ExtractedLocalAsset {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface LocalDocumentExtraction {
  colors: { name: string; role: string; hex: string; usage: string }[];
  typography: { role: string; family: string; weight: string; size: string; lineHeight: string; sample: string }[];
  fontStylesheetUrls: string[];
  svgLogo?: string;
  images: ExtractedLocalAsset[];
  guidelines: string[];
}

const GENERIC_FONT_RE =
  /^(?:sans-serif|serif|monospace|cursive|fantasy|system-ui|-apple-system|blinkmacsystemfont|inherit|initial|unset|arial|helvetica|times new roman|calibri|cambria|aptos|segoe ui)$/i;

function normalizeHex(raw: string): string | null {
  const s = raw.trim();
  const short = s.match(/^#?([0-9a-f]{3})$/i);
  if (short?.[1]) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const full = s.match(/^#?([0-9a-f]{6})$/i);
  return full?.[1] ? `#${full[1].toUpperCase()}` : null;
}

function classifyColorRole(hex: string, hint = ""): string {
  const lower = hint.toLowerCase();
  if (/bg|background|canvas|lt1/.test(lower)) return "background";
  if (/surface|card|lt2/.test(lower)) return "surface";
  if (/text|fg|foreground|ink|dk1/.test(lower)) return "foreground";
  if (/primary|brand|accent1/.test(lower)) return "primary";
  if (/accent|cta|highlight/.test(lower)) return "accent";
  if (/border|divider/.test(lower)) return "border";
  const rgb = hexToRgb(hex);
  const sat = colorSaturation(rgb);
  const lum = srgbLuminance(rgb);
  if (lum >= 0.9) return "background";
  if (lum <= 0.18 && sat < 0.2) return "foreground";
  return sat >= 0.25 ? "primary" : "secondary";
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts CSS tokens, font links, inline SVG logo candidate, embedded `data:image/*`
 * assets, and visible text guidelines from a local `.html` / `.htm` file.
 */
export function extractBrandFromHtmlFile(htmlText: string, sourceName = "page.html"): LocalDocumentExtraction {
  const colors: LocalDocumentExtraction["colors"] = [];
  const seenHex = new Set<string>();
  const typography: LocalDocumentExtraction["typography"] = [];
  const seenFam = new Set<string>();

  const addColor = (rawHex: string, name: string, hint: string, usage: string) => {
    const hex = normalizeHex(rawHex);
    if (!hex || seenHex.has(hex) || colors.length >= 8) return;
    seenHex.add(hex);
    colors.push({ name, role: classifyColorRole(hex, hint), hex, usage });
  };

  const addFont = (rawFamily: string) => {
    const first = rawFamily.split(",")[0]?.replace(/["']/g, "").trim();
    if (!first || first.length < 2 || first.length > 48 || GENERIC_FONT_RE.test(first)) return;
    const key = first.toLowerCase();
    if (seenFam.has(key) || typography.length >= 4) return;
    seenFam.add(key);
    const isFirst = typography.length === 0;
    typography.push({
      role: isFirst ? "Heading" : "Body",
      family: first,
      weight: isFirst ? "700" : "400",
      size: isFirst ? "32px" : "16px",
      lineHeight: "1.4",
      sample: first,
    });
  };

  // 1. Public font stylesheets (Google Fonts, Fontshare, Typekit, etc.)
  const fontStylesheetUrls = extractPublicFontStylesheets(htmlText, "https://local.qontext.invalid/");

  // 2. Parse <style> blocks for CSS custom properties, @font-face, font-family & hex colors
  const styleBlocks = [...htmlText.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1] || "").join("\n");
  for (const m of styleBlocks.matchAll(/--([a-z0-9_-]{2,48})\s*:\s*(#[0-9a-f]{3,6})\b/gi)) {
    addColor(m[2]!, m[1]!, m[1]!, `HTML CSS --${m[1]} (${sourceName})`);
  }
  for (const face of styleBlocks.matchAll(/@font-face\s*\{([^}]+)\}/gi)) {
    const fam = face[1]?.match(/font-family\s*:\s*["']?([^;"'\n,}]+)/i)?.[1];
    if (fam) addFont(fam);
  }
  for (const m of styleBlocks.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
    addFont(m[1]!);
  }
  if (colors.length < 4) {
    const hexCounts = new Map<string, number>();
    for (const m of styleBlocks.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      const hex = normalizeHex(m[0]);
      if (hex) hexCounts.set(hex, (hexCounts.get(hex) ?? 0) + 1);
    }
    for (const [hex] of [...hexCounts.entries()].sort((a, b) => b[1] - a[1])) {
      addColor(hex, hex, "", `HTML style (${sourceName})`);
    }
  }

  // 3. Inline <svg> logo candidate (prefer header/logo-tagged SVG, <= 60 KB)
  let svgLogo: string | undefined;
  const svgs = [...htmlText.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi)]
    .map((m) => m[0])
    .filter((s) => s.length >= 60 && s.length <= 60_000);
  svgLogo = svgs.find((s) => /logo|brand|wordmark/i.test(s.slice(0, 260))) ?? svgs.find((s) => /viewBox=/i.test(s.slice(0, 200)));

  // 4. Embedded base64 data:image/* assets (up to 10)
  const images: ExtractedLocalAsset[] = [];
  const baseStem = sourceName.replace(/\.html?$/i, "").replace(/[^a-zA-Z0-9_-]+/g, "-") || "html";
  for (const m of htmlText.matchAll(/data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=]{128,})/gi)) {
    if (images.length >= 10) break;
    const mime = m[1]!.toLowerCase();
    const bytes = new Uint8Array(Buffer.from(m[2]!, "base64"));
    if (bytes.byteLength < 1024 || bytes.byteLength > 10 * 1024 * 1024) continue;
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    images.push({ name: `${baseStem}-img-${images.length + 1}.${ext}`, mimeType: mime, bytes });
  }

  // 5. Concise visible text guidelines (title + headings + meta description)
  const guidelines: string[] = [];
  const title = htmlText.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const metaDesc = htmlText.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)?.[1];
  if (title) guidelines.push(`HTML page (${sourceName}): ${decodeXmlEntities(title).slice(0, 160)}`);
  if (metaDesc) guidelines.push(decodeXmlEntities(metaDesc).slice(0, 240));
  const stripped = htmlText
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  for (const h of stripped.matchAll(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi)) {
    const clean = decodeXmlEntities(h[1]!.replace(/<[^>]+>/g, " "));
    if (clean.length >= 4 && guidelines.length < 6) guidelines.push(clean.slice(0, 200));
  }

  return {
    colors,
    typography,
    fontStylesheetUrls,
    ...(svgLogo ? { svgLogo } : {}),
    images,
    guidelines: Array.from(new Set(guidelines)).slice(0, 6),
  };
}

const OFFICE_IMAGE_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/**
 * Extracts theme colors, theme fonts, embedded images (`media/*`), and slide/document
 * text guidelines from `.pptx` (PowerPoint) and `.docx` (Word) Open XML archives.
 */
export function extractBrandFromOfficeZip(
  zipBytes: Uint8Array,
  kind: "pptx" | "docx",
  sourceName = `brand.${kind}`,
  opts: { minImageBytes?: number } = {}
): LocalDocumentExtraction {
  const entries = extractZipEntries(zipBytes, { maxEntries: 200 });
  const decoder = new TextDecoder("utf-8");
  const minImgBytes = opts.minImageBytes ?? 2 * 1024;
  const baseStem = sourceName.replace(/\.(?:pptx|docx)$/i, "").replace(/[^a-zA-Z0-9_-]+/g, "-") || kind;

  const colors: LocalDocumentExtraction["colors"] = [];
  const seenHex = new Set<string>();
  const typography: LocalDocumentExtraction["typography"] = [];
  const seenFam = new Set<string>();
  const images: ExtractedLocalAsset[] = [];
  let svgLogo: string | undefined;
  const textChunks: string[] = [];

  const addColor = (rawHex: string, name: string, hint: string, usage: string) => {
    const hex = normalizeHex(rawHex);
    if (!hex || seenHex.has(hex) || colors.length >= 8) return;
    seenHex.add(hex);
    colors.push({ name, role: classifyColorRole(hex, hint), hex, usage });
  };

  const addFont = (rawFamily: string, role: string) => {
    const clean = rawFamily.trim();
    if (!clean || clean.length < 2 || clean.length > 48 || clean.startsWith("+") || GENERIC_FONT_RE.test(clean)) return;
    const key = clean.toLowerCase();
    if (seenFam.has(key) || typography.length >= 4) return;
    seenFam.add(key);
    typography.push({
      role,
      family: clean,
      weight: role === "Heading" ? "700" : "400",
      size: role === "Heading" ? "32px" : "16px",
      lineHeight: "1.4",
      sample: clean,
    });
  };

  const themePrefix = kind === "pptx" ? "ppt/theme/" : "word/theme/";
  const mediaPrefix = kind === "pptx" ? "ppt/media/" : "word/media/";

  for (const entry of entries) {
    const lower = entry.name.toLowerCase();

    // 1. Official Office Theme XML (exact brand palette + major/minor font scheme)
    if (lower.startsWith(themePrefix) && lower.endsWith(".xml")) {
      const xml = decoder.decode(entry.data);
      const schemeMatch = xml.match(/<a:clrScheme\b[^>]*>([\s\S]*?)<\/a:clrScheme>/i);
      if (schemeMatch?.[1]) {
        for (const slot of ["accent1", "accent2", "accent3", "dk1", "lt1", "dk2", "lt2", "accent4"]) {
          const slotMatch = schemeMatch[1].match(new RegExp(`<a:${slot}\\b[^>]*>([\\s\\S]*?)<\\/a:${slot}>`, "i"));
          const hex =
            slotMatch?.[1]?.match(/<a:srgbClr\b[^>]*val=["']([0-9A-Fa-f]{6})["']/i)?.[1] ??
            slotMatch?.[1]?.match(/<a:sysClr\b[^>]*lastClr=["']([0-9A-Fa-f]{6})["']/i)?.[1];
          if (hex) {
            addColor(`#${hex}`, slot.toUpperCase(), slot, `${kind.toUpperCase()} theme ${slot} (${sourceName})`);
          }
        }
      }
      const majorFont = xml.match(/<a:majorFont\b[^>]*>[\s\S]*?<a:latin\b[^>]*typeface=["']([^"']+)["']/i)?.[1];
      const minorFont = xml.match(/<a:minorFont\b[^>]*>[\s\S]*?<a:latin\b[^>]*typeface=["']([^"']+)["']/i)?.[1];
      if (majorFont) addFont(majorFont, "Heading");
      if (minorFont) addFont(minorFont, "Body");
    }

    // 2. Embedded media images & SVGs
    if (lower.startsWith(mediaPrefix)) {
      const ext = lower.split(".").pop() || "";
      if (ext === "svg" && !svgLogo && entry.data.byteLength <= 60_000) {
        const svg = decoder.decode(entry.data);
        if (svg.includes("<svg")) svgLogo = svg;
      } else if (OFFICE_IMAGE_EXT[ext] && images.length < 16) {
        if (entry.data.byteLength >= minImgBytes && entry.data.byteLength <= 10 * 1024 * 1024) {
          const fileName = entry.name.split("/").pop() || `media-${images.length + 1}.${ext}`;
          images.push({ name: `${baseStem}-${fileName}`, mimeType: OFFICE_IMAGE_EXT[ext]!, bytes: entry.data });
        }
      }
    }

    // 3. Slide / Document text runs for guidelines & explicit HEX mentions
    const isSlide = kind === "pptx" && /^ppt\/slides\/slide\d+\.xml$/i.test(lower);
    const isDoc = kind === "docx" && lower === "word/document.xml";
    if ((isSlide || isDoc) && textChunks.length < 24) {
      const xml = decoder.decode(entry.data);
      const tag = kind === "pptx" ? "a:t" : "w:t";
      const runs = [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi"))]
        .map((m) => decodeXmlEntities(m[1] || ""))
        .filter(Boolean);
      const joined = runs.join(" ").trim();
      if (joined.length >= 10) {
        textChunks.push(joined.slice(0, 320));
        for (const m of joined.matchAll(/#([0-9a-f]{6})\b/gi)) {
          addColor(m[0], m[0], "", `${kind.toUpperCase()} text (${sourceName})`);
        }
      }
    }
  }

  return {
    colors,
    typography,
    fontStylesheetUrls: [],
    ...(svgLogo ? { svgLogo } : {}),
    images,
    guidelines: Array.from(new Set(textChunks)).slice(0, 6),
  };
}
