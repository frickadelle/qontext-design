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
  { archetype: "catalog", pattern: /\b(cars|autos|vehicles|fleet|products|catalog|shop|models|fahrzeuge|mieten|rent)\b/i },
  { archetype: "pricing", pattern: /\b(pricing|plans|abo|subscription|tarif|rates|preise)\b/i },
  { archetype: "auth", pattern: /\b(login|signin|sign-in|signup|register|checkout|book|booking|account)\b/i },
  { archetype: "docs", pattern: /\b(docs|documentation|blog|news|guide|guides|developers|help|faq)\b/i },
  { archetype: "company", pattern: /\b(about|company|careers|brand|press|mission|ueber-uns|kontakt|contact)\b/i },
];

const SKIP_PATTERN =
  /\.(pdf|zip|dmg|exe|png|jpe?g|webp|svg|gif|mp4|webm|xml|json)(\?|$)|\/(logout|signout|privacy|impressum|imprint|terms|cookies|legal|datenschutz|agb)\b/i;

function normalizeSameOriginUrl(rawHref: string, base: URL): URL | null {
  try {
    const resolved = new URL(rawHref, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    if (resolved.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) {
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
  const haystack = `${url.pathname} ${linkText}`.toLowerCase();
  for (const rule of ARCHETYPE_RULES) {
    if (rule.pattern.test(haystack)) return rule.archetype;
  }
  return "other";
}

/**
 * Smart 2-Layer Triage:
 * Picks at most `maxSubpages` representative same-origin pages, prioritizing
 * 1 distinct page per UI archetype (pricing, catalog, auth, docs, company)
 * before filling remaining slots with shallow top-level pages.
 */
export function selectRepresentativeSubpages(
  baseUrl: URL,
  links: CandidateLink[],
  maxSubpages = 5
): SelectedPage[] {
  if (maxSubpages <= 0) return [];

  const seenPaths = new Set<string>([baseUrl.pathname.replace(/\/+$/, "") || "/"]);
  const buckets = new Map<PageArchetype, SelectedPage[]>();

  for (const item of links) {
    const parsed = normalizeSameOriginUrl(item.href, baseUrl);
    if (!parsed) continue;
    const normPath = parsed.pathname.replace(/\/+$/, "") || "/";
    if (seenPaths.has(normPath)) continue;

    // Prefer shallow Layer-2 paths (depth <= 3)
    const depth = normPath.split("/").filter(Boolean).length;
    if (depth > 3) continue;

    seenPaths.add(normPath);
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
