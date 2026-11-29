import type { ExtractedPageSummary } from "@qontext/schema";

export type PageArchetype = ExtractedPageSummary["archetype"];

export interface CandidateLink {
  href: string;
  text: string;
}

export interface SelectedPage {
  url: string;
  archetype: PageArchetype;
}

const ARCHETYPE_RULES: { archetype: PageArchetype; pattern: RegExp }[] = [
  {
    archetype: "catalog",
    pattern: /\b(cars|autos|vehicles|fleet|products|catalog|shop|models|fahrzeuge|mieten|rent|features|app|dashboard|platform|solutions|templates|showcase)\b/i,
  },
  { archetype: "pricing", pattern: /\b(pricing|plans|abo|subscription|tarif|rates|preise|enterprise)\b/i },
  { archetype: "auth", pattern: /\b(login|signin|sign-in|signup|register|checkout|book|booking|account)\b/i },
  {
    archetype: "docs",
    pattern: /\b(docs|documentation|blog|news|guide|guides|developers|help|faq|support|changelog|design-system|styleguide|tokens)\b/i,
  },
  { archetype: "company", pattern: /\b(about|company|careers|brand|press|mission|ueber-uns|kontakt|contact|guidelines)\b/i },
];

const ALLOWED_BRAND_SUBDOMAINS = new Set([
  "app",
  "docs",
  "brand",
  "design",
  "styleguide",
  "support",
  "shop",
  "store",
  "blog",
  "developers",
]);

const SKIP_PATTERN =
  /\.(pdf|zip|dmg|exe|png|jpe?g|webp|svg|gif|mp4|webm|xml|json)(\?|$)|\/(logout|signout|privacy|impressum|imprint|terms|cookies|legal|datenschutz|agb)\b/i;

function isAllowedBrandHost(candidateHost: string, baseHost: string): boolean {
  const normCandidate = candidateHost.toLowerCase().replace(/^www\./, "");
  const normBase = baseHost.toLowerCase().replace(/^www\./, "");
  if (normCandidate === normBase) return true;
  if (!normCandidate.endsWith(`.${normBase}`)) return false;
  const sub = normCandidate.slice(0, -(normBase.length + 1));
  return ALLOWED_BRAND_SUBDOMAINS.has(sub);
}

function normalizeSameOriginUrl(rawHref: string, base: URL): URL | null {
  try {
    const resolved = new URL(rawHref, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    if (!isAllowedBrandHost(resolved.hostname, base.hostname)) {
      return null;
    }
    resolved.hash = "";
    // Strip tracking params so we don't crawl duplicates
    for (const key of [...resolved.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref|source)/i.test(key)) {
        resolved.searchParams.delete(key);
      }
    }
    if (SKIP_PATTERN.test(resolved.pathname + resolved.search)) return null;
    return resolved;
  } catch {
    return null;
  }
}

export function classifyArchetype(url: URL, linkText: string): PageArchetype {
  const hostPrefix = url.hostname.toLowerCase().replace(/^www\./, "").split(".")[0] ?? "";
  const haystack = `${hostPrefix} ${url.pathname} ${linkText}`.toLowerCase();
  for (const rule of ARCHETYPE_RULES) {
    if (rule.pattern.test(haystack)) return rule.archetype;
  }
  return "other";
}

/**
 * Extracts up to `limit` same-brand candidate links from a sitemap.xml body.
 */
export function parseSitemapUrls(xml: string, baseUrl: URL, limit = 120): CandidateLink[] {
  const out: CandidateLink[] = [];
  const locRegex = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(xml)) !== null && out.length < limit) {
    const raw = match[1]?.replace(/&amp;/g, "&").trim();
    if (!raw || /\.xml(\?|$)/i.test(raw)) continue;
    const parsed = normalizeSameOriginUrl(raw, baseUrl);
    if (!parsed) continue;
    out.push({ href: parsed.toString(), text: parsed.pathname });
  }
  return out;
}

export function normalizeDedupeKey(url: URL): string {
  const normHost = url.hostname.toLowerCase().replace(/^www\./, "");
  const normPath = url.pathname.replace(/\/+$/, "") || "/";
  return `${normHost}${normPath}`;
}

/**
 * Smart Multi-Layer Triage:
 * Picks at most `maxSubpages` representative same-origin (or brand-subdomain) pages,
 * prioritizing 1 distinct page per UI archetype (catalog, pricing, docs, company, auth)
 * before filling remaining slots with additional pages up to `maxPathDepth` (default 5).
 */
export function selectRepresentativeSubpages(
  baseUrl: URL,
  links: CandidateLink[],
  maxSubpages = 7,
  opts: { maxPathDepth?: number; excludeKeys?: ReadonlySet<string> } = {}
): SelectedPage[] {
  if (maxSubpages <= 0) return [];

  const maxPathDepth = opts.maxPathDepth ?? 5;
  const seenKeys = new Set<string>([normalizeDedupeKey(baseUrl), ...(opts.excludeKeys ?? [])]);
  const buckets = new Map<PageArchetype, SelectedPage[]>();

  for (const item of links) {
    const parsed = normalizeSameOriginUrl(item.href, baseUrl);
    if (!parsed) continue;
    const normPath = parsed.pathname.replace(/\/+$/, "") || "/";
    const dedupeKey = normalizeDedupeKey(parsed);
    if (seenKeys.has(dedupeKey)) continue;

    // Cap URL path depth (default <= 5) so multi-layer crawls can reach deeper asset/content pages
    const depth = normPath.split("/").filter(Boolean).length;
    if (depth > maxPathDepth) continue;

    seenKeys.add(dedupeKey);
    const archetype = classifyArchetype(parsed, item.text);
    const list = buckets.get(archetype) ?? [];
    list.push({ url: parsed.toString(), archetype });
    buckets.set(archetype, list);
  }

  const selected: SelectedPage[] = [];
  const priorityOrder: PageArchetype[] = ["catalog", "pricing", "docs", "company", "auth", "other"];

  // Pass 1: 1 representative page per archetype
  for (const archetype of priorityOrder) {
    if (selected.length >= maxSubpages) break;
    const candidates = buckets.get(archetype);
    if (candidates && candidates.length > 0) {
      selected.push(candidates.shift()!);
    }
  }

  // Pass 2: fill any remaining slots from priority order
  for (const archetype of priorityOrder) {
    const candidates = buckets.get(archetype) ?? [];
    while (selected.length < maxSubpages && candidates.length > 0) {
      selected.push(candidates.shift()!);
    }
  }

  return selected;
}
