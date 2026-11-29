/**
 * Offline `.fig` (Figma local file export) extractor.
 *
 * A `.fig` file is a ZIP archive containing `canvas.fig` (Figma's self-describing
 * Kiwi binary scenegraph), `meta.json`, `thumbnail.png`, and `images/*` (raw raster
 * assets stored by hash without extension). Supports both ZIP-wrapped `.fig` files
 * and raw `fig-kiwi` / `fig-jam.` / `fig-deck` binary payloads.
 *
 * OSS deps (MIT): `kiwi-schema` (evanw/kiwi) + `fzstd` (101arrowz/fzstd).
 */
import { inflateRawSync, inflateSync } from "node:zlib";
import { decompress as zstdDecompress } from "fzstd";
import { compileSchema, decodeBinarySchema } from "kiwi-schema";
import { colorSaturation, hexToRgb, rgbToHex, srgbLuminance } from "./aggregate";

export interface FigExtractedImage {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface FigBrandExtraction {
  brandName?: string;
  colors: { name: string; role: string; hex: string; usage: string }[];
  typography: { role: string; family: string; weight: string; size: string; lineHeight: string; sample: string }[];
  radii: string[];
  componentNames: string[];
  guidelines: string[];
  images: FigExtractedImage[];
}

interface FigColor {
  r?: number;
  g?: number;
  b?: number;
  a?: number;
}

interface FigPaint {
  type?: string;
  visible?: boolean;
  opacity?: number;
  color?: FigColor;
}

interface FigNodeChange {
  type?: string;
  name?: string;
  visible?: boolean;
  fillPaints?: FigPaint[];
  strokePaints?: FigPaint[];
  fontName?: { family?: string; style?: string };
  fontSize?: number;
  cornerRadius?: number;
  textData?: { characters?: string };
}

const FIGMA_CHROME_HEXES = new Set(["#9747FF", "#7B61FF", "#B517FF", "#E84CFC"]);
const STICKY_NOTE_FONT_RE =
  /^(?:covered by your grace|comic sans|caveat|marker felt|architects daughter|indie flower|permanent marker|reenie beanie|patrick hand|kalam)$/i;
const ANNOTATION_RE =
  /^(?:---|read\s*me|notice|disclaimer|about\b|cover\b|notes?\b|instructions?\b|spacers?\b|redline|annotation)/i;

const MAX_DECOMPRESSED_CHUNK_BYTES = 64 * 1024 * 1024;
const MAX_FIG_IMAGES = 12;
const MIN_FIG_IMAGE_BYTES = 2 * 1024;
const MAX_FIG_IMAGE_BYTES = 10 * 1024 * 1024;

/** Detects raster image MIME type by file magic bytes (Figma `images/*` entries have no extension). */
export function detectImageMimeFromBytes(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.byteLength < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: "image/png", ext: "png" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

function isZipArchive(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function isFigKiwiBinary(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 16) return false;
  const magic = new TextDecoder("ascii").decode(bytes.subarray(0, 8));
  return magic === "fig-kiwi" || magic === "fig-jam." || magic === "fig-deck";
}

function unpackMinimalZip(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  if (bytes.byteLength < 22) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let off = bytes.byteLength - 22; off >= Math.max(0, bytes.byteLength - 65_557); off--) {
    if (view.getUint32(off, true) === 0x06054b50) {
      eocd = off;
      break;
    }
  }
  if (eocd < 0) return [];
  const total = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  let cursor = view.getUint32(eocd + 16, true);
  if (cursor + cdSize > bytes.byteLength) return [];

  const decoder = new TextDecoder("utf-8");
  const out: { name: string; data: Uint8Array }[] = [];
  let totalBytes = 0;

  for (let i = 0; i < total && out.length < 200; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const compSize = view.getUint32(cursor + 20, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const lfhOff = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen)).replace(/\\/g, "/");
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!name || name.endsWith("/") || name.includes("..") || name.startsWith("/")) continue;
    if (uncompSize > MAX_DECOMPRESSED_CHUNK_BYTES || totalBytes + uncompSize > 96 * 1024 * 1024) continue;
    if (lfhOff + 30 > bytes.byteLength || view.getUint32(lfhOff, true) !== 0x04034b50) continue;
    const dataStart = lfhOff + 30 + view.getUint16(lfhOff + 26, true) + view.getUint16(lfhOff + 28, true);
    if (dataStart + compSize > bytes.byteLength) continue;

    const slice = bytes.subarray(dataStart, dataStart + compSize);
    try {
      const data =
        method === 0
          ? new Uint8Array(slice)
          : method === 8
            ? new Uint8Array(inflateRawSync(slice, { maxOutputLength: MAX_DECOMPRESSED_CHUNK_BYTES }))
            : null;
      if (!data) continue;
      totalBytes += data.byteLength;
      out.push({ name, data });
    } catch {
      continue;
    }
  }
  return out;
}

function decompressKiwiChunk(chunk: Uint8Array): Uint8Array {
  // Zstandard frame magic: 28 B5 2F FD
  if (chunk.byteLength >= 4 && chunk[0] === 0x28 && chunk[1] === 0xb5 && chunk[2] === 0x2f && chunk[3] === 0xfd) {
    const out = zstdDecompress(chunk);
    if (out.byteLength > MAX_DECOMPRESSED_CHUNK_BYTES) {
      throw new Error("Decompressed Kiwi Zstd chunk exceeds safety limit.");
    }
    return out;
  }
  try {
    return new Uint8Array(inflateRawSync(chunk, { maxOutputLength: MAX_DECOMPRESSED_CHUNK_BYTES }));
  } catch {
    return new Uint8Array(inflateSync(chunk, { maxOutputLength: MAX_DECOMPRESSED_CHUNK_BYTES }));
  }
}

/** Decodes raw `canvas.fig` (`fig-kiwi` header + schema chunk + message chunk) into node changes. */
export function decodeFigKiwiCanvas(canvasBytes: Uint8Array): FigNodeChange[] {
  if (!isFigKiwiBinary(canvasBytes)) return [];
  const view = new DataView(canvasBytes.buffer, canvasBytes.byteOffset, canvasBytes.byteLength);
  let offset = 12; // 8-byte magic + 4-byte uint32 LE version
  const chunks: Uint8Array[] = [];

  while (offset + 4 <= canvasBytes.byteLength && chunks.length < 4) {
    const len = view.getUint32(offset, true);
    offset += 4;
    if (len === 0 || offset + len > canvasBytes.byteLength) break;
    chunks.push(canvasBytes.subarray(offset, offset + len));
    offset += len;
  }
  if (chunks.length < 2) return [];

  const schemaBytes = decompressKiwiChunk(chunks[0]!);
  const dataBytes = decompressKiwiChunk(chunks[1]!);
  const schema = decodeBinarySchema(schemaBytes);
  const compiled = compileSchema(schema) as { decodeMessage?: (data: Uint8Array) => unknown };
  if (typeof compiled.decodeMessage !== "function") return [];

  const msg = compiled.decodeMessage(dataBytes) as { nodeChanges?: FigNodeChange[] } | null;
  return Array.isArray(msg?.nodeChanges) ? msg.nodeChanges : [];
}

function toHex(c?: FigColor): string | null {
  if (!c || typeof c.r !== "number" || typeof c.g !== "number" || typeof c.b !== "number") return null;
  if (typeof c.a === "number" && c.a < 0.2) return null;
  return rgbToHex([c.r * 255, c.g * 255, c.b * 255]);
}

function inferWeight(style?: string): string {
  const s = (style || "").toLowerCase();
  if (/black|heavy/.test(s)) return "900";
  if (/extrabold|ultrabold/.test(s)) return "800";
  if (/semibold|demibold/.test(s)) return "600";
  if (/bold/.test(s)) return "700";
  if (/medium/.test(s)) return "500";
  if (/light/.test(s)) return "300";
  if (/thin/.test(s)) return "200";
  return "400";
}

/**
 * Parses a local `.fig` file (ZIP or raw `fig-kiwi`) into brand colors, typography,
 * radii, component names, and embedded raster images. Never throws on partial files.
 */
export function extractBrandFromFigFile(
  figBytes: Uint8Array,
  opts: { sourceName?: string; minImageBytes?: number } = {}
): FigBrandExtraction {
  const sourceName = opts.sourceName || "design.fig";
  const minImgBytes = opts.minImageBytes ?? MIN_FIG_IMAGE_BYTES;
  const baseStem = sourceName.replace(/\.fig$/i, "").replace(/[^a-zA-Z0-9_-]+/g, "-") || "figma";

  let brandName: string | undefined;
  let canvasBytes: Uint8Array | null = null;
  const images: FigExtractedImage[] = [];
  let thumbnail: FigExtractedImage | null = null;

  if (isZipArchive(figBytes)) {
    const entries = unpackMinimalZip(figBytes);
    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      if (lower === "canvas.fig" || lower.endsWith("/canvas.fig")) {
        canvasBytes = entry.data;
      } else if (lower === "meta.json" || lower.endsWith("/meta.json")) {
        try {
          const meta = JSON.parse(new TextDecoder("utf-8").decode(entry.data)) as { file_name?: string };
          if (typeof meta.file_name === "string" && meta.file_name.trim()) {
            brandName = meta.file_name.trim();
          }
        } catch {
          // Ignore malformed meta.json
        }
      } else if (lower.startsWith("images/") && images.length < MAX_FIG_IMAGES) {
        const detected = detectImageMimeFromBytes(entry.data);
        if (detected && entry.data.byteLength >= minImgBytes && entry.data.byteLength <= MAX_FIG_IMAGE_BYTES) {
          const hashPart = entry.name.split("/").pop()?.slice(0, 12) || String(images.length + 1);
          images.push({
            name: `${baseStem}-img-${hashPart}.${detected.ext}`,
            mimeType: detected.mime,
            bytes: entry.data,
          });
        }
      } else if (lower === "thumbnail.png" && entry.data.byteLength >= minImgBytes && entry.data.byteLength <= MAX_FIG_IMAGE_BYTES) {
        const detected = detectImageMimeFromBytes(entry.data);
        if (detected) {
          thumbnail = { name: `${baseStem}-thumbnail.${detected.ext}`, mimeType: detected.mime, bytes: entry.data };
        }
      }
    }
  } else if (isFigKiwiBinary(figBytes)) {
    canvasBytes = figBytes;
  }

  if (images.length === 0 && thumbnail) {
    images.push(thumbnail);
  }

  const colorCounts = new Map<string, { count: number; usage: string; roleHint?: string }>();
  const fontCounts = new Map<string, number>();
  const textSamples: { role: string; family: string; weight: string; size: number; sample: string }[] = [];
  const radiiCounts = new Map<number, number>();
  const componentSet = new Set<string>();

  const bumpColor = (hex: string | null, usage: string, roleHint?: string) => {
    if (!hex || FIGMA_CHROME_HEXES.has(hex)) return;
    const prev = colorCounts.get(hex);
    if (prev) {
      prev.count += 1;
      if (!prev.roleHint && roleHint) prev.roleHint = roleHint;
    } else {
      colorCounts.set(hex, { count: 1, usage, roleHint });
    }
  };

  if (canvasBytes) {
    try {
      const nodes = decodeFigKiwiCanvas(canvasBytes);
      for (const node of nodes) {
        if (node.visible === false) continue;
        const name = (node.name || "").trim();
        if (name && ANNOTATION_RE.test(name)) continue;
        const nodeType = String(node.type || "").toUpperCase();

        if ((nodeType === "COMPONENT" || nodeType === "SYMBOL" || nodeType === "COMPONENT_SET") && name && componentSet.size < 24) {
          componentSet.add(name);
        }

        const isChrome = nodeType === "COMPONENT_SET" || nodeType === "SECTION";
        if (!isChrome && Array.isArray(node.fillPaints)) {
          for (const paint of node.fillPaints) {
            if (paint.visible === false || (paint.opacity !== undefined && paint.opacity < 0.2)) continue;
            if (paint.type && String(paint.type).toUpperCase() !== "SOLID") continue;
            const hex = toHex(paint.color);
            if (!hex) continue;
            const roleHint =
              nodeType === "TEXT"
                ? "foreground"
                : (nodeType === "FRAME" || nodeType === "CANVAS") && srgbLuminance(hexToRgb(hex)) >= 0.85
                  ? "background"
                  : undefined;
            bumpColor(hex, `Figma ${nodeType.toLowerCase() || "node"} "${name.slice(0, 28)}" (${sourceName})`, roleHint);
          }
        }

        if (!isChrome && Array.isArray(node.strokePaints)) {
          for (const paint of node.strokePaints) {
            if (paint.visible === false) continue;
            if (paint.type && String(paint.type).toUpperCase() !== "SOLID") continue;
            bumpColor(toHex(paint.color), `Figma border (${sourceName})`, "border");
          }
        }

        if (!isChrome && typeof node.cornerRadius === "number" && node.cornerRadius > 0 && node.cornerRadius <= 64) {
          const r = Math.round(node.cornerRadius);
          radiiCounts.set(r, (radiiCounts.get(r) ?? 0) + 1);
        }

        const fam = node.fontName?.family?.trim();
        if (fam && !STICKY_NOTE_FONT_RE.test(fam)) {
          fontCounts.set(fam, (fontCounts.get(fam) ?? 0) + 1);
          const size = Math.round(node.fontSize ?? 16);
          const role = size >= 34 ? "Display" : size >= 22 ? "Heading" : /mono|code/i.test(fam) ? "Mono" : "Body";
          textSamples.push({
            role,
            family: fam,
            weight: inferWeight(node.fontName?.style),
            size,
            sample: (node.textData?.characters || name || fam).trim().slice(0, 48),
          });
        }
      }
    } catch {
      // Keep embedded images & meta.json even if Kiwi decoding fails on an unrecognized schema.
    }
  }

  const colors = [...colorCounts.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([hex, meta]) => {
      const rgb = hexToRgb(hex);
      const sat = colorSaturation(rgb);
      const lum = srgbLuminance(rgb);
      const role =
        meta.roleHint ??
        (lum >= 0.9 ? "background" : lum <= 0.18 && sat < 0.2 ? "foreground" : sat >= 0.28 ? "primary" : "surface");
      return {
        name: role.charAt(0).toUpperCase() + role.slice(1),
        role,
        hex,
        usage: meta.usage,
      };
    });

  const dominantFont = [...fontCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const orderedSamples = [
    ...textSamples.filter((t) => !dominantFont || t.family === dominantFont),
    ...textSamples.filter((t) => dominantFont && t.family !== dominantFont),
  ];
  const typography: FigBrandExtraction["typography"] = [];
  const seenRoles = new Set<string>();
  for (const t of orderedSamples) {
    if (seenRoles.has(t.role)) continue;
    seenRoles.add(t.role);
    typography.push({
      role: t.role,
      family: t.family,
      weight: t.weight,
      size: `${t.size}px`,
      lineHeight: "1.4",
      sample: t.sample || t.family,
    });
    if (typography.length >= 4) break;
  }

  const radii = [...radiiCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([r]) => `${r}px`);

  const componentNames = [...componentSet].slice(0, 16);
  const guidelines: string[] = [];
  if (componentNames.length > 0) {
    guidelines.push(`Figma components (${sourceName}): ${componentNames.slice(0, 10).join(", ")}`);
  }
  if (radii.length > 0) {
    guidelines.push(`Figma border radii (${sourceName}): ${radii.join(", ")}`);
  }

  return { brandName, colors, typography, radii, componentNames, guidelines, images };
}
