/**
 * Lightweight, zero-dependency Tavily Search client for asynchronous brand &
 * social-channel Tone of Voice research.
 *
 * Returns empty results when TAVILY_API_KEY is unset so local dev and CI tests
 * stay 100% offline and deterministic.
 */

const TAVILY_SEARCH_URL = "https://api.tavily.com/search";
const DEFAULT_TIMEOUT_MS = 6_000;
const MAX_DIGEST_CHARS = 1_800;

export interface TavilySearchResult {
  title?: string;
  url?: string;
  content?: string;
  score?: number;
}

interface TavilySearchResponse {
  answer?: string;
  results?: TavilySearchResult[];
}

export interface TavilyResearchOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function resolveApiKey(explicit?: string): string {
  return (explicit ?? process.env.TAVILY_API_KEY ?? "").trim();
}

function inferChannelTag(rawUrl?: string): string {
  if (!rawUrl) return "web";
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    if (host.includes("linkedin.com")) return "linkedin";
    if (host.includes("instagram.com")) return "instagram";
    if (host === "x.com" || host.includes("twitter.com")) return "social";
    if (host.includes("youtube.com") || host.includes("vimeo.com")) return "tv";
    return "web";
  } catch {
    return "web";
  }
}

function extractDomain(sourceUrl?: string): string {
  if (!sourceUrl) return "";
  try {
    const normalized = /^https?:\/\//i.test(sourceUrl) ? sourceUrl : `https://${sourceUrl}`;
    return new URL(normalized).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

async function runTavilyQuery(
  query: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<TavilySearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(TAVILY_SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        max_results: 4,
        include_answer: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as TavilySearchResponse;
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Researches a brand's public web and social presence (LinkedIn, Instagram, X)
 * via Tavily to gather real copy snippets for channel-specific Tone of Voice.
 */
export async function researchBrandVoiceWithTavily(
  brandName: string,
  sourceUrl?: string,
  opts?: TavilyResearchOptions
): Promise<string> {
  const apiKey = resolveApiKey(opts?.apiKey);
  const cleanName = brandName.trim();
  if (!apiKey || !cleanName) return "";

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const domain = extractDomain(sourceUrl);

  const webQuery = domain
    ? `"${cleanName}" site:${domain} about OR mission OR product`
    : `"${cleanName}" official brand voice tagline`;
  const socialQuery = `"${cleanName}" (site:linkedin.com OR site:instagram.com OR site:x.com)`;

  const [webRes, socialRes] = await Promise.all([
    runTavilyQuery(webQuery, apiKey, fetchImpl, timeoutMs),
    runTavilyQuery(socialQuery, apiKey, fetchImpl, timeoutMs),
  ]);

  const seenUrls = new Set<string>();
  const lines: string[] = [];
  for (const item of [...socialRes, ...webRes]) {
    const url = (item.url || "").trim();
    if (url && seenUrls.has(url)) continue;
    if (url) seenUrls.add(url);
    const snippet = (item.content || "").replace(/\s+/g, " ").trim().slice(0, 260);
    if (!snippet) continue;
    const tag = inferChannelTag(url);
    const title = (item.title || "").replace(/\s+/g, " ").trim().slice(0, 80);
    lines.push(`- [${tag}] ${title ? `${title}: ` : ""}${snippet}`);
    if (lines.length >= 6) break;
  }

  if (lines.length === 0) return "";
  return `External web & social copy samples:\n${lines.join("\n")}`.slice(0, MAX_DIGEST_CHARS);
}
