/**
 * MCP action handlers for `generate_brand_image` (Nano Banana) and
 * `generate_brand_video` (Veo). Persists generated PNG/MP4 binaries to
 * GcsAssetStore + BrandStore sources so they are immediately downloadable at
 * `/api/brands/:id/media/:assetId`.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import {
  generateNanoBananaImage,
  type InlineMediaInput,
  pollVeoVideo,
  startVeoVideo,
} from "../ai/media";
import type { BrandStore } from "../brands/store";
import type { BrandRagService } from "../rag/service";
import type { RagChannel } from "../rag/taxonomy";
import { type GcsAssetStore, getGcsAssetStore } from "../storage/gcs";
import { fetchBrandPhotos } from "./photoFetcher";

const MAX_REF_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_REF_BYTES = 6 * 1024 * 1024;
const SUPPORTED_REF_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

function normalizeGeminiImageMime(raw?: string | null): string | null {
  const clean = (raw || "").split(";")[0]?.trim().toLowerCase() || "";
  if (!SUPPORTED_REF_MIMES.has(clean)) return null;
  return clean === "image/jpg" ? "image/jpeg" : clean;
}

export interface MediaToolDeps {
  store: BrandStore;
  rag: BrandRagService;
  assetStore?: GcsAssetStore;
  origin?: string;
  geminiApiKey?: string;
  fetchImpl?: typeof fetch;
  normalizeChannel: (raw: unknown) => RagChannel | undefined;
}

function extForMime(mimeType: string): string {
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("webm")) return "webm";
  return "png";
}

function isSafePublicHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function loadRefImage(
  ref: { gcsUri?: string; url?: string },
  assetStore: GcsAssetStore,
  fetchImpl: typeof fetch,
  maxBytes = MAX_REF_BYTES
): Promise<{ input: InlineMediaInput; byteLength: number } | null> {
  const limit = Math.min(MAX_REF_BYTES, maxBytes);
  if (limit <= 0) return null;
  if (ref.gcsUri) {
    const obj = await assetStore.getObject(ref.gcsUri);
    const mimeType = normalizeGeminiImageMime(obj?.contentType);
    if (obj && mimeType && obj.data.byteLength > 0 && obj.data.byteLength <= limit) {
      return {
        input: {
          mimeType,
          base64: Buffer.from(obj.data).toString("base64"),
        },
        byteLength: obj.data.byteLength,
      };
    }
  }
  if (ref.url && isSafePublicHttpsUrl(ref.url)) {
    try {
      const res = await fetchImpl(ref.url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return null;
      const mimeType = normalizeGeminiImageMime(res.headers.get("content-type"));
      if (!mimeType) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > limit) return null;
      return {
        input: {
          mimeType,
          base64: Buffer.from(buf).toString("base64"),
        },
        byteLength: buf.byteLength,
      };
    } catch {
      return null;
    }
  }
  return null;
}

async function persistGeneratedMedia(
  brandId: string,
  bytes: Uint8Array,
  mimeType: string,
  kind: "image" | "video",
  label: string,
  deps: { store: BrandStore; assetStore: GcsAssetStore; origin?: string }
): Promise<{ assetId: string; mediaUrl: string; gcsUri: string }> {
  const ext = extForMime(mimeType);
  const assetId = `gen-${kind}-${crypto.randomUUID().slice(0, 12)}`;
  const objectPath = `brands/${brandId}/generated/${assetId}.${ext}`;
  const put = await deps.assetStore.putObject(objectPath, bytes, mimeType);
  const base = (deps.origin || "").replace(/\/+$/, "");
  const mediaUrl = `${base}/api/brands/${encodeURIComponent(brandId)}/media/${encodeURIComponent(assetId)}`;

  await deps.store.addSource({
    id: assetId,
    brandId,
    name: `${label.slice(0, 48)}.${ext}`,
    kind: "image",
    mimeType,
    sizeBytes: bytes.byteLength,
    gcsUri: put.gcsUri,
    mediaUrl,
    status: "ready",
    note: `MCP generated ${kind}`,
    createdAt: new Date().toISOString(),
  });

  return { assetId, mediaUrl, gcsUri: put.gcsUri };
}

export async function handleGenerateBrandImage(
  profile: BrandSystemProfile,
  args: Record<string, unknown>,
  deps: MediaToolDeps
) {
  const subject = typeof args.subject === "string" ? args.subject.trim() : "";
  if (!subject) {
    return { content: [{ type: "text", text: "Argument 'subject' is required for generate_brand_image." }], isError: true };
  }
  const aspectRatio = typeof args.aspectRatio === "string" ? args.aspectRatio.trim() : undefined;
  const includeImageContent = args.includeImageContent !== false;
  const assetStore = deps.assetStore ?? getGcsAssetStore();
  const fetchImpl = deps.fetchImpl ?? fetch;

  const photoKit = await fetchBrandPhotos(
    profile,
    { ...args, subject, mediaType: "image" },
    { rag: deps.rag, origin: deps.origin, normalizeChannel: deps.normalizeChannel }
  );
  const prompt = photoKit.composedNanoBananaPrompt || photoKit.nanoBananaPrompt || subject;

  const selectedRefs = [
    ...photoKit.productRefs.slice(0, 1),
    ...photoKit.styleRefs.slice(0, 3),
  ];
  const references: InlineMediaInput[] = [];
  let totalRefBytes = 0;
  for (const ref of selectedRefs) {
    const remaining = MAX_TOTAL_REF_BYTES - totalRefBytes;
    if (remaining <= 0) break;
    const loaded = await loadRefImage(ref, assetStore, fetchImpl, remaining);
    if (loaded) {
      references.push(loaded.input);
      totalRefBytes += loaded.byteLength;
    }
  }

  try {
    const generated = await generateNanoBananaImage(
      { prompt, aspectRatio, references },
      { apiKey: deps.geminiApiKey, fetchImpl }
    );
    const stored = await persistGeneratedMedia(
      profile.id,
      generated.bytes,
      generated.mimeType,
      "image",
      subject,
      { store: deps.store, assetStore, origin: deps.origin }
    );

    const content: Record<string, unknown>[] = [
      {
        type: "text",
        text: JSON.stringify(
          {
            brandId: profile.id,
            assetId: stored.assetId,
            imageUrl: stored.mediaUrl,
            gcsUri: stored.gcsUri,
            mimeType: generated.mimeType,
            model: generated.model,
            clusterId: photoKit.activeCluster?.id ?? null,
            referenceIds: selectedRefs.map((r) => r.id),
            referencePromptsUsed: selectedRefs
              .filter((r) => Boolean(r.referencePrompt))
              .map((r) => ({ id: r.id, referencePrompt: r.referencePrompt })),
            brandMediaContext: photoKit.brandMediaContext,
            promptUsed: prompt,
            ...(generated.caption ? { caption: generated.caption } : {}),
          },
          null,
          2
        ),
      },
    ];
    if (includeImageContent) {
      content.push({ type: "image", data: generated.base64, mimeType: generated.mimeType });
    }
    return { content, isError: false };
  } catch (err) {
    return {
      content: [{ type: "text", text: err instanceof Error ? err.message : "Image generation failed." }],
      isError: true,
    };
  }
}

export async function handleGenerateBrandVideo(
  profile: BrandSystemProfile,
  args: Record<string, unknown>,
  deps: MediaToolDeps
) {
  const operationName = typeof args.operationName === "string" ? args.operationName.trim() : "";
  const subject = typeof args.subject === "string" ? args.subject.trim() : "";
  const assetStore = deps.assetStore ?? getGcsAssetStore();
  const fetchImpl = deps.fetchImpl ?? fetch;

  if (!operationName && !subject) {
    return {
      content: [{ type: "text", text: "Provide 'subject' to start a new Veo video or 'operationName' to check/collect a running job." }],
      isError: true,
    };
  }

  try {
    if (operationName) {
      const polled = await pollVeoVideo(operationName, { apiKey: deps.geminiApiKey, fetchImpl });
      if (!polled.done || !polled.bytes) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  status: "pending",
                  brandId: profile.id,
                  operationName: polled.operationName,
                  nextStep: "Video is still rendering. Call generate_brand_video again with this operationName in ~10 seconds.",
                },
                null,
                2
              ),
            },
          ],
          isError: false,
        };
      }
      const stored = await persistGeneratedMedia(
        profile.id,
        polled.bytes,
        polled.mimeType || "video/mp4",
        "video",
        subject || "brand-video",
        { store: deps.store, assetStore, origin: deps.origin }
      );
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "ready",
                brandId: profile.id,
                assetId: stored.assetId,
                videoUrl: stored.mediaUrl,
                gcsUri: stored.gcsUri,
                mimeType: polled.mimeType || "video/mp4",
                operationName: polled.operationName,
              },
              null,
              2
            ),
          },
        ],
        isError: false,
      };
    }

    const aspectRatio = typeof args.aspectRatio === "string" ? args.aspectRatio.trim() : undefined;
    const durationSeconds =
      typeof args.durationSeconds === "number" && Number.isFinite(args.durationSeconds)
        ? Math.min(60, Math.max(2, Math.round(args.durationSeconds)))
        : undefined;

    const photoKit = await fetchBrandPhotos(
      profile,
      { ...args, subject, mediaType: "video", durationSeconds, aspectRatio },
      { rag: deps.rag, origin: deps.origin, normalizeChannel: deps.normalizeChannel }
    );
    const prompt = photoKit.composedVeoPrompt || subject;
    const leadRef = photoKit.productRefs[0] ?? photoKit.styleRefs[0];
    const loadedStartFrame = leadRef ? await loadRefImage(leadRef, assetStore, fetchImpl) : null;
    const startFrame = loadedStartFrame?.input ?? null;

    const started = await startVeoVideo(
      { prompt, aspectRatio, durationSeconds, startFrame: startFrame ?? undefined },
      { apiKey: deps.geminiApiKey, fetchImpl }
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              status: "pending",
              brandId: profile.id,
              operationName: started.operationName,
              model: started.model,
              clusterId: photoKit.activeCluster?.id ?? null,
              startFrameRefId: leadRef?.id ?? null,
              brandMediaContext: photoKit.brandMediaContext,
              promptUsed: prompt,
              nextStep: "Veo video generation started. Call generate_brand_video with this operationName after ~15-30 seconds to collect the MP4 URL.",
            },
            null,
            2
          ),
        },
      ],
      isError: false,
    };
  } catch (err) {
    return {
      content: [{ type: "text", text: err instanceof Error ? err.message : "Video generation failed." }],
      isError: true,
    };
  }
}
