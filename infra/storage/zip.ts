/**
 * Zero-dependency, zip-bomb-guarded ZIP archive extractor built on `node:zlib`.
 * Supports standard STORE (0) and DEFLATE (8) entries produced by macOS Finder,
 * Windows Explorer, and Google Drive folder exports.
 */
import { inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

export interface ZipExtractLimits {
  maxEntries?: number;
  maxFileBytes?: number;
  maxTotalBytes?: number;
}

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

function isSafeEntryPath(name: string): boolean {
  if (!name || name.endsWith("/")) return false;
  const normalized = name.replace(/\\/g, "/");
  if (
    normalized.startsWith("/") ||
    normalized.split("/").includes("..") ||
    normalized.includes("\0")
  ) {
    return false;
  }
  if (normalized.startsWith("__MACOSX/") || normalized.split("/").some((p) => p.startsWith("._"))) {
    return false;
  }
  return true;
}

function findEocdOffset(view: DataView, length: number): number {
  const minOffset = Math.max(0, length - 65_557);
  for (let offset = length - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === EOCD_SIG) return offset;
  }
  return -1;
}

export function extractZipEntries(
  bytes: Uint8Array,
  limits: ZipExtractLimits = {}
): ZipEntry[] {
  const maxEntries = limits.maxEntries ?? 120;
  const maxFileBytes = limits.maxFileBytes ?? 15 * 1024 * 1024;
  const maxTotalBytes = limits.maxTotalBytes ?? 80 * 1024 * 1024;

  if (bytes.byteLength < 22) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(view, bytes.byteLength);
  if (eocdOffset < 0) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > bytes.byteLength) return [];

  const decoder = new TextDecoder("utf-8");
  const out: ZipEntry[] = [];
  let cursor = cdOffset;
  let extractedBytes = 0;

  for (let i = 0; i < totalEntries && out.length < maxEntries; i++) {
    if (cursor + 46 > bytes.byteLength) break;
    if (view.getUint32(cursor, true) !== CD_SIG) break;

    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const rawName = decoder.decode(nameBytes);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!isSafeEntryPath(rawName)) continue;
    if (uncompressedSize > maxFileBytes || extractedBytes + uncompressedSize > maxTotalBytes) {
      continue;
    }
    if (localHeaderOffset + 30 > bytes.byteLength) continue;
    if (view.getUint32(localHeaderOffset, true) !== LFH_SIG) continue;

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) continue;

    const slice = bytes.subarray(dataStart, dataEnd);
    let data: Uint8Array;
    if (method === 0) {
      data = new Uint8Array(slice);
    } else if (method === 8) {
      try {
        const inflated = inflateRawSync(slice, { maxOutputLength: maxFileBytes });
        data = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
      } catch {
        continue;
      }
    } else {
      continue;
    }

    if (data.byteLength > maxFileBytes || extractedBytes + data.byteLength > maxTotalBytes) {
      continue;
    }
    extractedBytes += data.byteLength;
    out.push({ name: rawName.replace(/\\/g, "/"), data });
  }

  return out;
}
