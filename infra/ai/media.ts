/**
 * Server-side Nano Banana (Gemini Image) and Veo (Gemini Video) generation client.
 * Uses GEMINI_API_KEY via Google's Generative Language v1beta REST API with
 * injectable `fetchImpl` so all unit and CI tests stay 100% offline.
 */
import { GEMINI_DEFAULT_BASE_URL } from "./gemini";

export const DEFAULT_IMAGE_MODEL = "gemini-2.5-flash-image";
export const FALLBACK_IMAGE_MODEL = "gemini-3.1-flash-image";
export const DEFAULT_VIDEO_MODEL = "veo-2.0-generate-001";

const SUPPORTED_IMAGE_ASPECT_RATIOS = new Set([
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
]);

function normalizeAspectRatio(raw?: string): string | undefined {
  const clean = raw?.trim();
  if (!clean) return undefined;
  return SUPPORTED_IMAGE_ASPECT_RATIOS.has(clean) ? clean : undefined;
}

export interface InlineMediaInput {
  mimeType: string;
  base64: string;
}

export interface GeneratedImageResult {
  bytes: Uint8Array;
  base64: string;
  mimeType: string;
  model: string;
  caption?: string;
}

export interface VideoStartResult {
  operationName: string;
  model: string;
}

export interface VideoPollResult {
  done: boolean;
  operationName: string;
  bytes?: Uint8Array;
  mimeType?: string;
}

export interface MediaClientOptions {
  apiKey?: string;
  baseUrl?: string;
  imageModel?: string;
  videoModel?: string;
  fetchImpl?: typeof fetch;
}

function resolveApiKey(explicit?: string): string {
  return (explicit ?? process.env.GEMINI_API_KEY ?? "").trim();
}

function normalizeBaseUrl(raw?: string): string {
  return (raw?.trim() || GEMINI_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export async function generateNanoBananaImage(
  params: {
    prompt: string;
    aspectRatio?: string;
    references?: InlineMediaInput[];
  },
  opts: MediaClientOptions = {}
): Promise<GeneratedImageResult> {
  const apiKey = resolveApiKey(opts.apiKey);
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on qontext-core.");
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const primaryModel = (opts.imageModel || process.env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL).trim();
  const models = primaryModel === FALLBACK_IMAGE_MODEL ? [primaryModel] : [primaryModel, FALLBACK_IMAGE_MODEL];

  const validAspectRatio = normalizeAspectRatio(params.aspectRatio);
  const fullParts: Record<string, unknown>[] = [{ text: params.prompt }];
  for (const ref of (params.references ?? []).slice(0, 4)) {
    fullParts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
  }
  const hasExtras = fullParts.length > 1 || Boolean(validAspectRatio);

  const buildBody = (withExtras: boolean): Record<string, unknown> => ({
    contents: [{ role: "user", parts: withExtras ? fullParts : [{ text: params.prompt }] }],
    generationConfig: {
      responseModalities: ["IMAGE", "TEXT"],
      ...(withExtras && validAspectRatio ? { imageConfig: { aspectRatio: validAspectRatio } } : {}),
    },
  });

  let primaryError = "";
  let lastError = "Image generation failed.";
  for (const model of models) {
    const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const variants = hasExtras ? [true, false] : [false];

    for (const withExtras of variants) {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBody(withExtras)),
        signal: AbortSignal.timeout(60_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        candidates?: {
          content?: {
            parts?: {
              text?: string;
              inlineData?: { mimeType?: string; data?: string };
              inline_data?: { mime_type?: string; data?: string };
            }[];
          };
        }[];
        error?: { message?: string };
      };
      if (!res.ok) {
        const msg = json.error?.message || `Gemini image API error (${res.status})`;
        if (!primaryError) primaryError = msg;
        lastError = msg;
        // If references or imageConfig triggered HTTP 400, retry once on the same model without them.
        if (res.status === 400 && withExtras) continue;
        // Fall through to fallback model on model-level availability/transient errors.
        if (res.status === 404 || res.status === 429 || res.status === 500 || res.status === 503 || res.status === 400) {
          break;
        }
        throw new Error(msg);
      }

      const resParts = json.candidates?.[0]?.content?.parts ?? [];
      let caption: string | undefined;
      for (const p of resParts) {
        if (p.text && !caption) caption = p.text.trim();
        const inline =
          p.inlineData ??
          (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : undefined);
        if (inline?.data) {
          const mimeType = inline.mimeType || "image/png";
          const bytes = new Uint8Array(Buffer.from(inline.data, "base64"));
          return { bytes, base64: inline.data, mimeType, model, caption };
        }
      }
      lastError = `Model ${model} returned no image payload.`;
      break;
    }
  }

  throw new Error(primaryError || lastError);
}

export async function startVeoVideo(
  params: {
    prompt: string;
    aspectRatio?: string;
    durationSeconds?: number;
    startFrame?: InlineMediaInput;
  },
  opts: MediaClientOptions = {}
): Promise<VideoStartResult> {
  const apiKey = resolveApiKey(opts.apiKey);
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on qontext-core.");
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const model = (opts.videoModel || process.env.GEMINI_VIDEO_MODEL || DEFAULT_VIDEO_MODEL).trim();
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:predictLongRunning?key=${encodeURIComponent(apiKey)}`;

  const instance: Record<string, unknown> = { prompt: params.prompt };
  if (params.startFrame) {
    instance.image = {
      bytesBase64Encoded: params.startFrame.base64,
      mimeType: params.startFrame.mimeType,
    };
  }
  const parameters: Record<string, unknown> = {
    ...(params.aspectRatio ? { aspectRatio: params.aspectRatio } : {}),
    ...(params.durationSeconds ? { durationSeconds: params.durationSeconds } : {}),
  };

  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instances: [instance], parameters }),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as { name?: string; error?: { message?: string } };
  if (!res.ok || !json.name) {
    throw new Error(json.error?.message || `Veo video start failed (${res.status})`);
  }
  return { operationName: json.name, model };
}

export async function pollVeoVideo(
  operationName: string,
  opts: MediaClientOptions = {}
): Promise<VideoPollResult> {
  const apiKey = resolveApiKey(opts.apiKey);
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on qontext-core.");
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const cleanOp = operationName.trim().replace(/^\/+/, "");
  if (!cleanOp || cleanOp.includes("..")) {
    throw new Error("Invalid Veo operationName.");
  }
  const endpoint = `${baseUrl}/${cleanOp}?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(endpoint, { signal: AbortSignal.timeout(30_000) });
  const json = (await res.json().catch(() => ({}))) as {
    done?: boolean;
    error?: { message?: string };
    response?: {
      generateVideoResponse?: {
        generatedSamples?: { video?: { uri?: string; bytesBase64Encoded?: string; mimeType?: string } }[];
      };
      videos?: { uri?: string; bytesBase64Encoded?: string; mimeType?: string }[];
    };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `Veo operation poll failed (${res.status})`);
  }
  if (!json.done) {
    return { done: false, operationName: cleanOp };
  }
  if (json.error?.message) {
    throw new Error(`Veo generation failed: ${json.error.message}`);
  }

  const videoObj =
    json.response?.generateVideoResponse?.generatedSamples?.[0]?.video ??
    json.response?.videos?.[0];
  if (!videoObj) {
    throw new Error("Veo operation completed without a video payload.");
  }
  if (videoObj.bytesBase64Encoded) {
    return {
      done: true,
      operationName: cleanOp,
      bytes: new Uint8Array(Buffer.from(videoObj.bytesBase64Encoded, "base64")),
      mimeType: videoObj.mimeType || "video/mp4",
    };
  }
  if (videoObj.uri) {
    const dl = await fetchImpl(videoObj.uri, {
      headers: { "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(60_000),
    });
    if (!dl.ok) {
      throw new Error(`Failed to download Veo video (${dl.status}).`);
    }
    const buf = new Uint8Array(await dl.arrayBuffer());
    return {
      done: true,
      operationName: cleanOp,
      bytes: buf,
      mimeType: dl.headers.get("content-type") || "video/mp4",
    };
  }
  throw new Error("Veo video payload contained neither URI nor inline bytes.");
}
