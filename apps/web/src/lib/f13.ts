import { ensureStandaloneSvg } from './logoAsset';

const STORAGE_KEY = 'qontext_espresso_api_key';

export interface F13StatusResponse {
  configured: boolean;
  source: 'server-env' | 'request-header' | 'none';
  model: string;
  verified?: boolean;
  models?: string[];
  error?: string | null;
}

export const F13_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const F13_ACCEPTED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export interface F13DrawPayload {
  prompt?: string;
  referenceImage?: string;
  labels?: boolean;
  language?: string;
  photo?: boolean;
  workspaceId?: string;
}

export interface F13ReferenceImage {
  dataUrl: string;
  name: string;
  bytes: number;
}

export function readReferenceImageFile(file: File): Promise<F13ReferenceImage> {
  if (!F13_ACCEPTED_IMAGE_TYPES.has(file.type)) {
    return Promise.reject(new Error('Only PNG, JPEG, and WebP images are supported by F13 Espresso.'));
  }
  if (file.size > F13_MAX_IMAGE_BYTES) {
    return Promise.reject(new Error('Image exceeds the 5 MB F13 Espresso limit.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read image file.'));
        return;
      }
      resolve({
        dataUrl: reader.result,
        name: file.name || 'reference-image.png',
        bytes: file.size,
      });
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export interface F13DrawResponse {
  model: string;
  prompt: string;
  svg: string;
  photoDataUrl?: string;
  durationMs: number;
  bytes: number;
}

export const F13_LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'de', label: 'DE' },
  { code: 'fr', label: 'FR' },
  { code: 'es', label: 'ES' },
  { code: 'it', label: 'IT' },
  { code: 'nl', label: 'NL' },
  { code: 'pt-BR', label: 'PT' },
  { code: 'pl', label: 'PL' },
  { code: 'ja', label: 'JA' },
  { code: 'ko', label: 'KO' },
  { code: 'zh-Hans', label: 'ZH' },
];

export const F13_EXAMPLE_PROMPTS: { label: string; prompt: string }[] = [
  {
    label: 'PR merge flowchart',
    prompt: 'flowchart of how a pull request gets merged',
  },
  {
    label: 'Germany cities map',
    prompt: 'map of Germany with Berlin, Hamburg and Munich marked',
  },
  {
    label: 'Adoption bar chart',
    prompt: 'bar chart of agent hook decisions: Injected 412, Allowed 288, Blocked 37',
  },
  {
    label: 'Berlin U-Bahn drawing',
    prompt: 'a yellow Berlin U-Bahn train',
  },
];

export function getStoredEspressoApiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setStoredEspressoApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function buildAuthHeaders(overrideKey?: string): Record<string, string> {
  const key = (overrideKey ?? getStoredEspressoApiKey()).trim();
  return key ? { 'x-espresso-api-key': key } : {};
}

export async function fetchF13Status(
  options: { verify?: boolean; overrideKey?: string } = {}
): Promise<F13StatusResponse> {
  const query = options.verify ? '?verify=1' : '';
  const res = await fetch(`/api/f13/status${query}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...buildAuthHeaders(options.overrideKey),
    },
  });
  const data = (await res.json().catch(() => null)) as F13StatusResponse | null;
  if (!data) {
    return {
      configured: false,
      source: 'none',
      model: 'espresso',
      verified: false,
      error: `Status check failed (HTTP ${res.status})`,
    };
  }
  return data;
}

export async function drawWithF13(payload: F13DrawPayload): Promise<F13DrawResponse> {
  const res = await fetch('/api/f13/draw', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...buildAuthHeaders(),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(300_000),
  });

  const data = (await res.json().catch(() => null)) as
    | (F13DrawResponse & { error?: undefined })
    | { error?: { code?: string; message?: string; retryAfter?: number } }
    | null;

  if (!res.ok) {
    const code = data && 'error' in data ? data.error?.code : undefined;
    const message = data && 'error' in data ? data.error?.message : undefined;
    if (code === 'missing_api_key' || res.status === 401) {
      throw new Error(
        message ||
          'F13 Espresso API key is missing or expired (48h TTL). Add it via the key icon above or Secret Manager.'
      );
    }
    if (code === 'unsupported_request' || res.status === 422) {
      throw new Error(
        message ||
          'F13 Espresso could not draw this prompt. Describe a concrete object, diagram, chart with data, or map.'
      );
    }
    throw new Error(message || `F13 Espresso request failed (HTTP ${res.status}).`);
  }

  if (!data || !('svg' in data) || typeof data.svg !== 'string') {
    throw new Error('F13 Espresso returned an unexpected response.');
  }

  return data;
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ensureStandaloneSvg(svg))}`;
}

export function downloadSvgFile(svg: string, title: string): void {
  const safeName =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'f13-espresso';
  const blob = new Blob([ensureStandaloneSvg(svg)], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.svg`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
