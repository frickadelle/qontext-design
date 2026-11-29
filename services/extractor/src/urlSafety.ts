import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
  if (lower.startsWith("fe80")) return true; // Link-local
  if (lower.startsWith("::ffff:")) {
    return isPrivateIpv4(lower.slice(7));
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

export function normalizeAndValidateUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("URL is required.");
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const withScheme = hasScheme ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`Invalid URL: ${raw}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    (!isIP(host) && !host.includes(".")) ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".invalid")
  ) {
    throw new Error(`Blocked host: ${host}`);
  }
  if (isIP(host) && isBlockedIp(host)) {
    throw new Error(`Blocked private IP: ${host}`);
  }
  return parsed;
}

export async function assertPublicHost(url: URL): Promise<void> {
  const host = url.hostname.toLowerCase();
  if (isIP(host)) {
    if (isBlockedIp(host)) throw new Error(`Blocked private IP: ${host}`);
    return;
  }
  let records: { address: string }[];
  try {
    records = await lookup(host, { all: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code ?? "";
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/ENOTFOUND|EAI_NONAME|EAI_AGAIN/i.test(`${code} ${rawMsg}`)) {
      throw new Error(`Could not resolve host "${host}" — check the URL and try again.`);
    }
    throw err;
  }
  if (!records.length) {
    throw new Error(`Could not resolve host "${host}" — check the URL and try again.`);
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error(`Host resolves to blocked IP: ${rec.address}`);
    }
  }
}

export function buildWwwFallbackUrl(url: URL): URL | null {
  const host = url.hostname.toLowerCase();
  if (!host || isIP(host) || host.startsWith("www.")) return null;
  if (host.split(".").length !== 2) return null;
  const fallback = new URL(url.toString());
  fallback.hostname = `www.${host}`;
  return fallback;
}

/**
 * Validates `url` against SSRF rules and, for bare apex domains (e.g. `frosta.com`)
 * whose TLS/DNS handshake fails, safely falls back to `www.<host>` if reachable.
 */
export async function resolveReachableRootUrl(
  url: URL,
  probeFetch: typeof fetch = fetch,
  hostCheck: (u: URL) => Promise<void> = assertPublicHost
): Promise<URL> {
  const wwwUrl = buildWwwFallbackUrl(url);
  let apexChecked = false;
  try {
    await hostCheck(url);
    apexChecked = true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!wwwUrl || /blocked/i.test(msg)) throw err;
  }

  if (!wwwUrl) return url;

  const probe = async (target: URL): Promise<boolean> => {
    try {
      await probeFetch(target.toString(), {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(3500),
        headers: { "User-Agent": "QontextBrandExtractor/1.0" },
      });
      return true;
    } catch {
      return false;
    }
  };

  if (apexChecked && (await probe(url))) {
    return url;
  }

  try {
    await hostCheck(wwwUrl);
    if (await probe(wwwUrl)) {
      return wwwUrl;
    }
  } catch {
    // Fall back to original URL error handling if www fallback is also unreachable or blocked.
  }

  if (!apexChecked) {
    await hostCheck(url);
  }
  return url;
}
