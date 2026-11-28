import type { BrandReviewItem, BrandSystemProfile } from '../types/brandSystem';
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
    return (await res.json()) as { profile: BrandSystemProfile; mode: 'firestore' | 'memory' };
  } catch {
    return null;
  }
}

export async function extractBrandFromUrl(url: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        maxPages: 4,
        includeDesignMd: true,
        includeDtcg: true,
        includeImageDataUris: true,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function convertExtractedToProfile(
  extracted: Record<string, unknown>,
  opts: { brandId?: string; brandName?: string } = {}
): Promise<BrandSystemProfile | null> {
  try {
    const res = await fetch('/api/brands/from-extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ extracted, brandId: opts.brandId, brandName: opts.brandName }),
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
