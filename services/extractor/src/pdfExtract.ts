import { deflateSync } from "node:zlib";
import type {
  ExtractedBrandData,
  ExtractedColor,
  ExtractedImage,
  ExtractedLogo,
  ExtractedTypography,
} from "@qontext/schema";
import { extractImages, extractText, getDocumentProxy, getMeta } from "unpdf";
import {
  areColorsPerceptuallyClose,
  colorSaturation,
  parseCssColorToRgb,
  relativeLuminance,
  rgbToHex,
} from "./aggregate";

export interface PdfExtractedImage {
  id: string;
  page: number;
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  mimeType: "image/png";
  dataUri: string;
  byteLength: number;
}

export interface PdfBrandExtraction {
  brandName: string;
  totalPages: number;
  text: string;
  colors: string[];
  fonts?: string[];
  images: PdfExtractedImage[];
  durationMs: number;
}

export interface PdfExtractOptions {
  brandName?: string;
  maxPages?: number;
  maxImages?: number;
  minImageDimension?: number;
}

const PNG_SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

/**
 * Encodes raw 8-bit grayscale (1ch), RGB (3ch), or RGBA (4ch) pixel buffers into a
 * valid PNG Uint8Array using built-in zlib so embedded PDF images become reusable
 * reference assets (for F13 Espresso, Gemini Vision, or Brand RAG) with zero native deps.
 */
export function encodeRawPixelsToPng(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  channels: 1 | 3 | 4
): Uint8Array {
  if (width <= 0 || height <= 0) {
    throw new Error("Invalid image dimensions");
  }
  const colorType = channels === 1 ? 0 : channels === 3 ? 2 : 6;
  const rowBytes = width * channels;
  if (pixels.length < rowBytes * height) {
    throw new Error("Pixel buffer smaller than expected width * height * channels");
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const scanlines = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const destOffset = y * (rowBytes + 1);
    scanlines[destOffset] = 0; // filter type None
    scanlines.set(pixels.subarray(y * rowBytes, (y + 1) * rowBytes), destOffset + 1);
  }

  const compressed = new Uint8Array(deflateSync(scanlines, { level: 6 }));
  const ihdrChunk = makePngChunk("IHDR", ihdr);
  const idatChunk = makePngChunk("IDAT", compressed);
  const iendChunk = makePngChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(
    PNG_SIGNATURE.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let offset = 0;
  out.set(PNG_SIGNATURE, offset);
  offset += PNG_SIGNATURE.length;
  out.set(ihdrChunk, offset);
  offset += ihdrChunk.length;
  out.set(idatChunk, offset);
  offset += idatChunk.length;
  out.set(iendChunk, offset);
  return out;
}

const GENERIC_PDF_FONT_RE =
  /^(?:sans-serif|serif|monospace|cursive|fantasy|helvetica|arial|times|times new roman|courier|symbol|zapfdingbats|wingdings|g_d\d+_f\d+|f\d+)$/i;

function cleanPdfFontFamily(raw: string): string | null {
  let name = raw
    .replace(/^[A-Z]{6}\+/, "") // Strip embedded PDF font subset prefix (e.g. ABCDEF+PorscheNext-Bold)
    .replace(/["']/g, "")
    .trim();
  if (!name || name.length < 2 || name.length > 60) return null;
  // Strip common weight/style suffixes and PostScript MT/PS markers
  for (let i = 0; i < 3; i++) {
    const next = name.replace(
      /[-_,\s]*(?:regular|bold|semibold|demibold|extrabold|ultrabold|medium|light|extralight|ultralight|thin|black|heavy|italic|oblique|roman|book|condensed|extended|mt|ps|std|pro|lt|w\d{2})$/i,
      ""
    );
    if (next === name) break;
    name = next;
  }
  name = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 48 || GENERIC_PDF_FONT_RE.test(name)) return null;
  return name;
}

export function extractHexColorsFromText(text: string, maxColors = 12): string[] {
  const counts = new Map<string, number>();
  const bump = (hex: string, weight = 1) => {
    const up = hex.toUpperCase();
    counts.set(up, (counts.get(up) ?? 0) + weight);
  };

  // 1. Explicit #RRGGBB hex tokens
  for (const m of text.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
    bump(`#${m[1]!}`, 2);
  }

  // 2. Explicit RGB specs: rgb(0, 81, 134), R: 0 G: 81 B: 134, R 0 / G 81 / B 134
  for (const m of text.matchAll(
    /(?:rgba?\s*\(\s*(\d{1,3})\s*[,/\s]\s*(\d{1,3})\s*[,/\s]\s*(\d{1,3})|\bR\s*[:=]?\s*(\d{1,3})\s*[,/\s]+\s*G\s*[:=]?\s*(\d{1,3})\s*[,/\s]+\s*B\s*[:=]?\s*(\d{1,3})\b)/gi
  )) {
    const r = Number(m[1] ?? m[4]);
    const g = Number(m[2] ?? m[5]);
    const b = Number(m[3] ?? m[6]);
    if (r <= 255 && g <= 255 && b <= 255) {
      bump(rgbToHex([r, g, b]), 2);
    }
  }

  // 3. Explicit CMYK specs: CMYK(100, 60, 0, 10) or C: 100 M: 60 Y: 0 K: 10 or C100 M60 Y0 K10
  for (const m of text.matchAll(
    /(?:cmyk\s*\(\s*(\d{1,3})\s*[,/\s]\s*(\d{1,3})\s*[,/\s]\s*(\d{1,3})\s*[,/\s]\s*(\d{1,3})|\bC\s*[:=]?\s*(\d{1,3})%?\s*[,/\s]+\s*M\s*[:=]?\s*(\d{1,3})%?\s*[,/\s]+\s*Y\s*[:=]?\s*(\d{1,3})%?\s*[,/\s]+\s*K\s*[:=]?\s*(\d{1,3})%?\b)/gi
  )) {
    const c = Number(m[1] ?? m[5]);
    const mag = Number(m[2] ?? m[6]);
    const y = Number(m[3] ?? m[7]);
    const k = Number(m[4] ?? m[8]);
    if (c <= 100 && mag <= 100 && y <= 100 && k <= 100) {
      const r = Math.round(255 * (1 - c / 100) * (1 - k / 100));
      const g = Math.round(255 * (1 - mag / 100) * (1 - k / 100));
      const b = Math.round(255 * (1 - y / 100) * (1 - k / 100));
      bump(rgbToHex([r, g, b]), 1);
    }
  }

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const deduped: string[] = [];
  for (const [hex] of ranked) {
    if (deduped.some((existing) => areColorsPerceptuallyClose(existing, hex))) continue;
    deduped.push(hex);
    if (deduped.length >= maxColors) break;
  }
  return deduped;
}

export function extractFontsFromPdfText(text: string, maxFonts = 6): string[] {
  const fonts: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string | undefined) => {
    if (!raw) return;
    const cleaned = cleanPdfFontFamily(raw);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    fonts.push(cleaned);
  };

  for (const m of text.matchAll(
    /(?:primary\s+font|brand\s+font|heading\s+font|body\s+font|display\s+font|typeface|font\s*family|typography|schriftart|hausschrift)\s*[:–—-]\s*([A-Za-z][A-Za-z0-9 \t-]{1,36})/gi
  )) {
    const candidate = (m[1] || "").split(/[.,;|\n(]/)[0]?.trim();
    if (candidate && candidate.split(/\s+/).length <= 4) {
      add(candidate);
    }
    if (fonts.length >= maxFonts) break;
  }
  return fonts;
}

export async function extractBrandFromPdf(
  pdfBytes: Uint8Array,
  opts: PdfExtractOptions = {}
): Promise<PdfBrandExtraction> {
  const startedAt = Date.now();
  const maxPages = Math.max(1, Math.min(30, opts.maxPages ?? 12));
  const maxImages = Math.max(1, Math.min(20, opts.maxImages ?? 10));
  const minDim = Math.max(16, opts.minImageDimension ?? 64);

  const pdf = await getDocumentProxy(new Uint8Array(pdfBytes));
  try {
    const totalPages = pdf.numPages;
    const pagesToScan = Math.min(totalPages, maxPages);
    const [meta, textResult] = await Promise.all([
      getMeta(pdf).catch(() => ({ info: {} as Record<string, unknown> })),
      extractText(pdf, { mergePages: true }),
    ]);

    const rawText = typeof textResult.text === "string" ? textResult.text.trim() : "";
    const metaTitle =
      meta?.info && typeof (meta.info as Record<string, unknown>).Title === "string"
        ? String((meta.info as Record<string, unknown>).Title).trim()
        : "";
    const brandName = opts.brandName?.trim() || metaTitle || "Uploaded Brand PDF";

    const images: PdfExtractedImage[] = [];
    const embeddedFonts = new Set<string>();
    for (let page = 1; page <= pagesToScan; page++) {
      // Harvest embedded PDF font family names from page text styles
      if (embeddedFonts.size < 6) {
        try {
          const pdfPage = await pdf.getPage(page);
          const content = await pdfPage.getTextContent();
          const styles = (content as { styles?: Record<string, { fontFamily?: string }> }).styles ?? {};
          for (const st of Object.values(styles)) {
            const fam = st?.fontFamily ? cleanPdfFontFamily(st.fontFamily) : null;
            if (fam) embeddedFonts.add(fam);
          }
        } catch {
          // Non-fatal: keep text-extracted fonts
        }
      }
      if (images.length >= maxImages) continue;
      const pageImages = await extractImages(pdf, page).catch(() => []);
      for (const img of pageImages) {
        if (images.length >= maxImages) break;
        if (!img?.data || img.width < minDim || img.height < minDim) continue;
        if (img.width * img.height > 4_000_000) continue; // guard against huge uncompressed bitmaps
        const channels: 1 | 3 | 4 =
          img.channels === 1 || img.channels === 3 || img.channels === 4 ? img.channels : 4;
        try {
          const png = encodeRawPixelsToPng(img.data, img.width, img.height, channels);
          if (png.byteLength > 2 * 1024 * 1024) continue;
          const base64 = Buffer.from(png).toString("base64");
          images.push({
            id: `pdf-p${page}-img-${images.length + 1}`,
            page,
            width: img.width,
            height: img.height,
            channels,
            mimeType: "image/png",
            dataUri: `data:image/png;base64,${base64}`,
            byteLength: png.byteLength,
          });
        } catch {
          // Skip malformed embedded streams cleanly
        }
      }
    }

    const fonts = Array.from(new Set([...extractFontsFromPdfText(rawText), ...embeddedFonts])).slice(0, 6);

    return {
      brandName,
      totalPages,
      text: rawText.slice(0, 60_000),
      colors: extractHexColorsFromText(rawText),
      fonts,
      images,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    const closable = pdf as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
    if (typeof closable.destroy === "function") {
      await closable.destroy().catch(() => undefined);
    } else if (typeof closable.cleanup === "function") {
      await closable.cleanup().catch(() => undefined);
    }
  }
}

export function pdfExtractionToBrandData(
  extracted: PdfBrandExtraction,
  opts: { sourceName?: string } = {}
): ExtractedBrandData {
  const sourceName = opts.sourceName?.trim() || "brandbook.pdf";
  const slug = extracted.brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "pdf-brand";

  const colors: ExtractedColor[] = extracted.colors.slice(0, 8).map((hex, idx) => {
    const rgb = parseCssColorToRgb(hex) ?? [128, 128, 128];
    const lum = relativeLuminance(rgb);
    const sat = colorSaturation(rgb);
    const role: ExtractedColor["role"] =
      lum >= 0.88
        ? "background"
        : lum <= 0.12 && sat < 0.2
          ? "foreground"
          : sat >= 0.28 && idx === 0
            ? "primary"
            : sat >= 0.25
              ? "accent"
              : idx === 0
                ? "primary"
                : "secondary";
    return {
      hex,
      role,
      occurrences: Math.max(1, 10 - idx),
      areaWeight: role === "background" ? 400_000 : role === "primary" ? 200_000 : 50_000,
      sampleUsage: `Extracted from ${sourceName}`,
    };
  });

  // Detect compact transparent / wide cover logo candidates from early PDF pages
  const logoCandidate = extracted.images.find(
    (img) =>
      img.page <= 2 &&
      img.width <= 800 &&
      img.height <= 360 &&
      (img.channels === 4 || img.width / Math.max(1, img.height) >= 1.6)
  );
  const pdfLogo: ExtractedLogo | undefined = logoCandidate
    ? {
        id: `pdf-logo-${logoCandidate.id}`,
        kind: "image",
        surface: "light",
        placement: "header",
        sourceUrl: `pdf://${slug}/${logoCandidate.id}.png`,
        pageUrl: `pdf://${sourceName}`,
        dataUri: logoCandidate.dataUri,
        width: logoCandidate.width,
        height: logoCandidate.height,
        alt: `${extracted.brandName} logo`,
      }
    : undefined;

  const fontFamilies = Array.from(
    new Set([...(extracted.fonts ?? []), ...extractFontsFromPdfText(extracted.text)])
  ).slice(0, 4);
  const typography: ExtractedTypography[] = [];
  if (fontFamilies[0]) {
    typography.push({
      role: "heading",
      family: fontFamilies[0],
      weight: "700",
      size: "36px",
      lineHeight: "42px",
      letterSpacing: "normal",
      sample: extracted.brandName,
    });
    const bodyFam = fontFamilies[1] ?? fontFamilies[0];
    typography.push({
      role: "body",
      family: bodyFam,
      weight: "400",
      size: "16px",
      lineHeight: "24px",
      letterSpacing: "normal",
      sample: bodyFam,
    });
  }

  const images: ExtractedImage[] = extracted.images
    .filter((img) => img !== logoCandidate)
    .slice(0, 8)
    .map((img, idx) => ({
      id: img.id,
      url: `pdf://${slug}/${img.id}.png`,
      dataUri: img.dataUri,
      kind: idx === 0 ? "hero" : "editorial",
      alt: `${extracted.brandName} brandbook page ${img.page} visual`,
      width: img.width,
      height: img.height,
      area: img.width * img.height,
      aboveFold: img.page === 1,
    }));

  const firstLine = extracted.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length >= 12 && l.length <= 160);
  const tagline =
    firstLine ||
    `Brand guidelines extracted from ${sourceName} (${extracted.totalPages} pages, ${images.length} embedded visuals)`;

  const excerpt = extracted.text.trim().slice(0, 2000);
  const designMd = [
    `# ${extracted.brandName} — Brand PDF Context`,
    ``,
    `- **Source:** \`${sourceName}\` (${extracted.totalPages} pages)`,
    `- **Extracted Colors:** ${colors.map((c) => `\`${c.hex}\` (${c.role})`).join(", ") || "None detected"}`,
    ...(typography.length ? [`- **Typography:** ${typography.map((t) => `${t.role}: ${t.family}`).join(" · ")}`] : []),
    `- **Reference Images:** ${images.length} embedded PNG visuals extracted`,
    ...(excerpt ? ["", "## Brandbook Excerpt", "", excerpt] : []),
  ].join("\n");

  return {
    url: `pdf://${sourceName}`,
    domain: sourceName,
    brandName: extracted.brandName,
    tagline,
    extractedAt: new Date().toISOString(),
    durationMs: extracted.durationMs,
    pagesCrawled: [
      {
        url: `pdf://${sourceName}`,
        archetype: "docs",
        title: `${extracted.brandName} (${extracted.totalPages}p PDF)`,
        status: "ok",
        durationMs: extracted.durationMs,
        colorCount: colors.length,
        logoCount: pdfLogo ? 1 : 0,
        imageCount: images.length,
      },
    ],
    colors,
    logos: {
      onLight: pdfLogo,
      all: pdfLogo ? [pdfLogo] : [],
    },
    typography,
    buttons: [],
    spacing: { baseUnitPx: 8, borderRadii: ["8px"] },
    images,
    questions: [],
    designMd,
  };
}
