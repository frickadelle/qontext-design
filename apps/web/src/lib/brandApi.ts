import type { BrandReviewItem, BrandSourceRecord, BrandSystemProfile } from '../types/brandSystem';
import { getGeminiApiKey } from './gemini';

function authHeaders(): Record<string, string> {
  const key = getGeminiApiKey();
  return key ? { 'x-gemini-api-key': key } : {};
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
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('qontext:brand-updated', { detail: { workspaceId: saved.profile.id } }));
    }
    return saved;
  } catch {
    return null;
  }
}

export function isFigmaUrl(raw: string): boolean {
  return /figma\.com\/(?:file|design|proto)\/[a-zA-Z0-9_-]{8,128}/i.test(raw.trim());
}

export async function extractBrandFromFigma(
  fileUrlOrKey: string,
  figmaToken: string
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (figmaToken.trim()) headers['x-figma-token'] = figmaToken.trim();
  const res = await fetch('/api/extract/figma', {
    method: 'POST',
    headers,
    body: JSON.stringify({ fileUrlOrKey: fileUrlOrKey.trim() }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & Record<string, unknown>;
  if (!res.ok) {
    throw new Error(body.error?.message || `Figma extraction failed (${res.status}).`);
  }
  return body;
}

export async function extractBrandFromTokensJson(
  tokens: Record<string, unknown>,
  opts: { brandName?: string; sourceName?: string } = {}
): Promise<Record<string, unknown>> {
  const res = await fetch('/api/extract/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokens, brandName: opts.brandName, sourceName: opts.sourceName }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & Record<string, unknown>;
  if (!res.ok) {
    throw new Error(body.error?.message || `Tokens JSON extraction failed (${res.status}).`);
  }
  return body;
}

export async function extractBrandFromPdf(input: {
  pdfBase64?: string;
  file?: File;
  brandName?: string;
  sourceName?: string;
  signal?: AbortSignal;
}): Promise<Record<string, unknown>> {
  let res: Response;
  if (input.file) {
    const params = new URLSearchParams();
    if (input.brandName) params.set('brandName', input.brandName);
    if (input.sourceName) params.set('sourceName', input.sourceName);
    const qs = params.toString();
    res = await fetch(`/api/extract/pdf${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: input.file,
      signal: combineSignals(EXTRACT_TIMEOUT_MS, input.signal),
    });
  } else {
    res = await fetch('/api/extract/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pdfBase64: input.pdfBase64,
        brandName: input.brandName,
        sourceName: input.sourceName,
      }),
      signal: combineSignals(EXTRACT_TIMEOUT_MS, input.signal),
    });
  }
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & Record<string, unknown>;
  if (!res.ok) {
    throw new Error(body.error?.message || `PDF extraction failed (${res.status}).`);
  }
  return body;
}

const EXTRACT_TIMEOUT_MS = 45_000;
const CONVERT_TIMEOUT_MS = 30_000;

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
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        url,
        maxPages: 2,
        includeDesignMd: true,
        includeDtcg: true,
        includeImageDataUris: true,
      }),
      signal: combineSignals(opts.timeoutMs ?? EXTRACT_TIMEOUT_MS, opts.signal),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function convertExtractedToProfile(
  extracted: Record<string, unknown>,
  opts: { brandId?: string; brandName?: string; signal?: AbortSignal } = {}
): Promise<BrandSystemProfile | null> {
  try {
    const res = await fetch('/api/brands/from-extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ extracted, brandId: opts.brandId, brandName: opts.brandName }),
      signal: combineSignals(CONVERT_TIMEOUT_MS, opts.signal),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { profile?: BrandSystemProfile };
    return body.profile ?? null;
  } catch {
    return null;
  }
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
    throw new Error(errText || `Upload failed (${res.status})`);
  }
  return (await res.json()) as BrandSourcesUploadResult;
}
