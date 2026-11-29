import type {
  BrandReviewItem,
  BrandSourceRecord,
  BrandSystemProfile,
  BrandVoiceAxis,
  BrandVoiceExample,
} from '../types/brandSystem';

export interface ToneOfVoicePatch {
  tagline?: string;
  targetAudience?: string;
  brandValues?: string[];
  toneKeywords?: string[];
  voiceRules?: string[];
  avoid?: string[];
  ctaVerbs?: string[];
  pronoun?: string;
  headingCase?: string;
  axes?: BrandVoiceAxis[];
  axisUpdate?: { id: string; value: number };
  examples?: BrandVoiceExample[];
}
import type { BrandSummary } from './brandCatalog';
import { getGeminiApiKey } from './gemini';

export type { BrandSummary } from './brandCatalog';

function authHeaders(): Record<string, string> {
  const key = getGeminiApiKey();
  return key ? { 'x-gemini-api-key': key } : {};
}

function notifyBrandUpdated(workspaceId?: string) {
  if (typeof window !== 'undefined' && workspaceId) {
    window.dispatchEvent(new CustomEvent('qontext:brand-updated', { detail: { workspaceId } }));
  }
}

export async function fetchBrandList(): Promise<BrandSummary[]> {
  try {
    const res = await fetch('/api/brands', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { brands?: BrandSummary[] };
    return Array.isArray(data.brands) ? data.brands : [];
  } catch {
    return [];
  }
}

export async function fetchBrandProfile(brandId: string): Promise<BrandSystemProfile | null> {
  try {
    const res = await fetch(`/api/brands/${encodeURIComponent(brandId)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as BrandSystemProfile;
  } catch {
    return null;
  }
}

export async function saveBrandProfile(
  profile: BrandSystemProfile
): Promise<{ profile: BrandSystemProfile; mode: 'firestore' | 'memory' } | null> {
  try {
    const res = await fetch(`/api/brands/${encodeURIComponent(profile.id || 'finn')}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(profile),
    });
    if (!res.ok) return null;
    const saved = (await res.json()) as { profile: BrandSystemProfile; mode: 'firestore' | 'memory' };
    notifyBrandUpdated(saved.profile.id);
    return saved;
  } catch {
    return null;
  }
}

export async function patchBrandProfile(
  brandId: string,
  patch: Record<string, unknown>
): Promise<{ profile: BrandSystemProfile; mode: 'firestore' | 'memory'; appliedFields: string[] } | null> {
  try {
    const res = await fetch(`/api/brands/${encodeURIComponent(brandId || 'finn')}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const saved = (await res.json()) as {
      profile: BrandSystemProfile;
      mode: 'firestore' | 'memory';
      appliedFields: string[];
    };
    notifyBrandUpdated(saved.profile.id);
    return saved;
  } catch {
    return null;
  }
}

export async function patchBrandToneOfVoice(
  brandId: string,
  patch: ToneOfVoicePatch
): Promise<{ profile: BrandSystemProfile; mode: 'firestore' | 'memory' } | null> {
  try {
    const res = await fetch(`/api/brands/${encodeURIComponent(brandId || 'finn')}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ tone: patch }),
    });
    if (!res.ok) return null;
    const saved = (await res.json()) as { profile: BrandSystemProfile; mode: 'firestore' | 'memory' };
    notifyBrandUpdated(saved.profile.id);
    return saved;
  } catch {
    return null;
  }
}

export function isFigmaUrl(raw: string): boolean {
  return /figma\.com\/(?:file|design|proto)\/[a-zA-Z0-9_-]{8,128}/i.test(raw.trim());
}

export interface BotProtectionInfo {
  detected: boolean;
  provider: 'cloudflare' | 'akamai' | 'vercel' | 'bot-protection';
  title?: string;
  url: string;
  reason: string;
}

export interface ExtractedProfileResponse {
  profile?: BrandSystemProfile;
  pagesCrawled?: Array<{ url?: string; status?: string; title?: string }>;
  colors?: unknown[];
  logos?: { all?: unknown[] };
  images?: unknown[];
  blockedByBotProtection?: BotProtectionInfo;
  error?: { message?: string };
}

const CLIENT_INTERSTITIAL_TITLE_RE =
  /^(?:just a moment|nur einen moment|einen moment bitte|un instant|un momento|access denied|access blocked|zugriff verweigert|zugriff blockiert|attention required|vercel security checkpoint|403 forbidden|robot or human|are you a robot|checking your browser|sicherheitsüberprüfung|pardon our interruption|bot protection|cloudflare|bitte warten)/i;

export function detectBotProtectionFromResponse(
  body: ExtractedProfileResponse | null | undefined,
  fallbackUrl: string
): BotProtectionInfo | null {
  if (!body) return null;
  if (body.blockedByBotProtection?.detected) {
    return body.blockedByBotProtection;
  }

  const blockedPage = (body.pagesCrawled ?? []).find(
    (p) => typeof p.title === 'string' && CLIENT_INTERSTITIAL_TITLE_RE.test(p.title.trim())
  );
  const profileBrandName = (body.profile?.master.brandName || '').trim();
  const blockedByBrandName = CLIENT_INTERSTITIAL_TITLE_RE.test(profileBrandName);

  const hasLogos =
    Boolean(body.profile?.logos?.onLight || body.profile?.logos?.onDark || body.profile?.logos?.mark) ||
    (body.logos?.all?.length ?? 0) > 0;
  const hasImages = (body.profile?.images?.length ?? 0) > 0 || (body.images?.length ?? 0) > 0;
  const hasColors = (body.profile?.master.colors.length ?? 0) > 0 || (body.colors?.length ?? 0) > 0;

  // When a challenge title leaked as the brandName itself (e.g. "Nur einen Moment…" with only #313131 gray),
  // treat it as bot protection even if gray text colors were sampled.
  if (!blockedByBrandName && (hasColors || hasLogos || hasImages)) return null;
  if (!blockedPage && !blockedByBrandName) return null;

  const title = blockedPage?.title?.trim() || profileBrandName;
  const lower = title.toLowerCase();
  const provider: BotProtectionInfo['provider'] =
    /just a moment|nur einen moment|einen moment|un instant|un momento|cloudflare|attention required|checking your browser|sicherheitsüberprüfung/.test(
      lower
    )
      ? 'cloudflare'
      : /vercel security checkpoint/.test(lower)
        ? 'vercel'
        : /access denied|access blocked|zugriff verweigert|zugriff blockiert|pardon our interruption/.test(lower)
          ? 'akamai'
          : 'bot-protection';
  const label =
    provider === 'cloudflare'
      ? 'Cloudflare'
      : provider === 'vercel'
        ? 'Vercel Security'
        : provider === 'akamai'
          ? 'Akamai / WAF'
          : 'Bot protection';
  return {
    detected: true,
    provider,
    ...(title ? { title } : {}),
    url: blockedPage?.url || fallbackUrl,
    reason: `${label} served a challenge page ("${title}") to our cloud crawler.`,
  };
}

export async function extractBrandFromFigma(
  fileUrlOrKey: string,
  figmaToken: string,
  opts: { signal?: AbortSignal } = {}
): Promise<BrandSystemProfile | null> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders() };
  if (figmaToken.trim()) headers['x-figma-token'] = figmaToken.trim();
  const res = await fetch('/api/extract/figma', {
    method: 'POST',
    headers,
    body: JSON.stringify({ fileUrlOrKey: fileUrlOrKey.trim(), save: true }),
    signal: combineSignals(EXTRACT_TIMEOUT_MS, opts.signal),
  });
  const body = (await res.json().catch(() => ({}))) as ExtractedProfileResponse;
  if (!res.ok) {
    throw new Error(body.error?.message || `Figma extraction failed (${res.status}).`);
  }
  notifyBrandUpdated(body.profile?.id);
  return body.profile ?? null;
}

export async function extractBrandFromTokensJson(
  tokens: Record<string, unknown>,
  opts: { brandName?: string; sourceName?: string; signal?: AbortSignal } = {}
): Promise<BrandSystemProfile | null> {
  const res = await fetch('/api/extract/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ tokens, brandName: opts.brandName, sourceName: opts.sourceName, save: true }),
    signal: combineSignals(EXTRACT_TIMEOUT_MS, opts.signal),
  });
  const body = (await res.json().catch(() => ({}))) as ExtractedProfileResponse;
  if (!res.ok) {
    throw new Error(body.error?.message || `Tokens JSON extraction failed (${res.status}).`);
  }
  notifyBrandUpdated(body.profile?.id);
  return body.profile ?? null;
}

export async function extractBrandFromPdf(input: {
  pdfBase64?: string;
  file?: File;
  brandName?: string;
  sourceName?: string;
  signal?: AbortSignal;
}): Promise<BrandSystemProfile | null> {
  let res: Response;
  if (input.file) {
    const params = new URLSearchParams({ save: '1' });
    if (input.brandName) params.set('brandName', input.brandName);
    if (input.sourceName) params.set('sourceName', input.sourceName);
    res = await fetch(`/api/extract/pdf?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', ...authHeaders() },
      body: input.file,
      signal: combineSignals(EXTRACT_TIMEOUT_MS, input.signal),
    });
  } else {
    res = await fetch('/api/extract/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        pdfBase64: input.pdfBase64,
        brandName: input.brandName,
        sourceName: input.sourceName,
        save: true,
      }),
      signal: combineSignals(EXTRACT_TIMEOUT_MS, input.signal),
    });
  }
  const body = (await res.json().catch(() => ({}))) as ExtractedProfileResponse;
  if (!res.ok) {
    throw new Error(body.error?.message || `PDF extraction failed (${res.status}).`);
  }
  notifyBrandUpdated(body.profile?.id);
  return body.profile ?? null;
}

const EXTRACT_TIMEOUT_MS = 90_000;

function combineSignals(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal]);
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (externalSignal.aborted) {
    controller.abort(externalSignal.reason);
  } else {
    externalSignal.addEventListener('abort', abort, { once: true });
    timeoutSignal.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}

export async function extractBrandFromUrl(
  url: string,
  opts: { brandName?: string; maxPages?: number; maxDepth?: number; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<ExtractedProfileResponse | null> {
  const res = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({
      url,
      maxPages: opts.maxPages ?? 3,
      maxDepth: opts.maxDepth ?? 2,
      includeDesignMd: true,
      includeDtcg: true,
      includeImageDataUris: true,
      save: true,
      ...(opts.brandName ? { brandName: opts.brandName } : {}),
    }),
    signal: combineSignals(opts.timeoutMs ?? EXTRACT_TIMEOUT_MS, opts.signal),
  });
  const body = (await res.json().catch(() => ({}))) as ExtractedProfileResponse;
  if (!res.ok) {
    throw new Error(body.error?.message || `Website extraction failed (${res.status}).`);
  }
  const botProtection = detectBotProtectionFromResponse(body, url);
  if (botProtection) {
    return { ...body, profile: undefined, blockedByBotProtection: botProtection };
  }
  notifyBrandUpdated(body.profile?.id);
  return body;
}

export async function fetchBrandReviews(brandId: string): Promise<BrandReviewItem[]> {
  try {
    const res = await fetch(`/api/brands/${encodeURIComponent(brandId)}/reviews`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { reviews?: BrandReviewItem[] };
    return Array.isArray(data.reviews) ? data.reviews : [];
  } catch {
    return [];
  }
}

export async function decideBrandReview(
  brandId: string,
  reviewId: string,
  status: 'approved' | 'rejected'
): Promise<BrandReviewItem | null> {
  try {
    const res = await fetch(
      `/api/brands/${encodeURIComponent(brandId)}/reviews/${encodeURIComponent(reviewId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      }
    );
    if (!res.ok) return null;
    return (await res.json()) as BrandReviewItem;
  } catch {
    return null;
  }
}

export interface BrandSourcesUploadResult {
  brandId: string;
  ingested: number;
  deduped: number;
  failed?: number;
  addedImages: number;
  sources: BrandSourceRecord[];
  profile: BrandSystemProfile;
}

export async function fetchBrandSources(brandId: string): Promise<BrandSourceRecord[]> {
  try {
    const res = await fetch(`/api/brands/${encodeURIComponent(brandId)}/sources`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { sources?: BrandSourceRecord[] };
    return Array.isArray(data.sources) ? data.sources : [];
  } catch {
    return [];
  }
}

export async function uploadBrandSources(
  brandId: string,
  input: { files?: File[]; urls?: string[]; notes?: string }
): Promise<BrandSourcesUploadResult> {
  const form = new FormData();
  for (const file of input.files ?? []) {
    form.append('files', file, file.name);
  }
  if (input.urls?.length) {
    form.append('urls', input.urls.join('\n'));
  }
  if (input.notes?.trim()) {
    form.append('notes', input.notes.trim());
  }
  const res = await fetch(`/api/brands/${encodeURIComponent(brandId)}/sources`, {
    method: 'POST',
    headers: { ...authHeaders() },
    body: form,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let message = `Upload failed (${res.status})`;
    if (errText) {
      try {
        const parsed = JSON.parse(errText) as { error?: { message?: string }; message?: string };
        message = parsed?.error?.message || parsed?.message || errText;
      } catch {
        message = errText;
      }
    }
    throw new Error(message);
  }
  return (await res.json()) as BrandSourcesUploadResult;
}
