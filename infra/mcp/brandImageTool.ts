/**
 * MCP `get_brand_image`: reuse a fitting Asset Library photo for the caller's
 * context (e.g. "Black Friday offer, Instagram 4:5"). When none fits, generate
 * one with Nano Banana from the existing references and add it to the Asset
 * Library so the next call with the same context reuses it.
 */
import type { BrandImageAsset, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { GeminiClient } from "../ai/gemini";
import { indexBrandProfileInRag } from "../brands/ragIndexer";
import { handleGenerateBrandImage, type MediaToolDeps } from "./mediaTools";
import { fetchBrandPhotos } from "./photoFetcher";

type Candidate = { id: string; subject?: string; description?: string; tags: string[]; useFor?: string[] };

const JUDGE_INSTRUCTION = [
  "You pick brand photos for a marketing brief.",
  "Given the brief and candidate photos from the brand's Asset Library, decide if one candidate already fits the brief as-is.",
  "A candidate fits only if its subject and occasion match the brief (e.g. a Black Friday brief needs a Black Friday / sale visual, not a generic product shot).",
  'Return ONLY JSON: {"matchId":"<candidate id>"|null,"reason":"<one short sentence>"}',
].join("\n");

export async function judgeAssetFit(
  brief: string,
  candidates: Candidate[],
  deps: Pick<MediaToolDeps, "geminiApiKey" | "fetchImpl">
): Promise<{ matchId: string | null; reason: string }> {
  if (candidates.length === 0) return { matchId: null, reason: "Asset Library has no candidate photos." };
  try {
    const client = new GeminiClient({ apiKey: deps.geminiApiKey, fetchImpl: deps.fetchImpl });
    const { data } = await client.generateStructuredJson({
      systemInstruction: JUDGE_INSTRUCTION,
      userParts: [{ text: JSON.stringify({ brief, candidates }) }],
      temperature: 0,
      maxOutputTokens: 512,
    });
    const matchId = typeof data.matchId === "string" && candidates.some((c) => c.id === data.matchId) ? data.matchId : null;
    return { matchId, reason: typeof data.reason === "string" ? data.reason : "" };
  } catch (err) {
    // A failed judge must not block the caller; fall back to the best RAG-ranked library photo.
    return { matchId: candidates[0].id, reason: `Fit check failed (${err instanceof Error ? err.message : "unknown"}); returned best search match.` };
  }
}

export async function handleGetBrandImage(
  profile: BrandSystemProfile,
  args: Record<string, unknown>,
  deps: MediaToolDeps
) {
  const context = typeof args.context === "string" ? args.context.trim() : "";
  const subject = typeof args.subject === "string" ? args.subject.trim() : "";
  const brief = [context, subject].filter(Boolean).join(" — ");
  if (!brief) {
    return { content: [{ type: "text", text: "Argument 'context' is required for get_brand_image." }], isError: true };
  }

  const kit = await fetchBrandPhotos(
    profile,
    { ...args, subject: brief, query: brief, mediaType: "image", limit: 6 },
    { rag: deps.rag, origin: deps.origin, normalizeChannel: deps.normalizeChannel }
  );
  const verdict = await judgeAssetFit(
    brief,
    kit.photos.map((p) => ({ id: p.id, subject: p.subject, description: p.description, tags: p.tags, useFor: p.useFor })),
    deps
  );

  const match = verdict.matchId ? kit.photos.find((p) => p.id === verdict.matchId) : undefined;
  if (match) {
    const payload = {
      decision: "reused",
      reason: verdict.reason,
      brandId: profile.id,
      asset: match,
      imageUrl: match.url,
      promptUsed: kit.composedNanoBananaPrompt ?? null,
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], isError: false };
  }

  const generated = await handleGenerateBrandImage(
    profile,
    { ...args, subject: `${brief}. Pure photograph: no text, captions, logos or watermarks in the image` },
    deps
  );
  if (generated.isError) return generated;
  // handleGenerateBrandImage returns its metadata as JSON in the first text block.
  const meta = JSON.parse(String(generated.content[0].text)) as Record<string, unknown> & {
    assetId: string;
    imageUrl: string;
    gcsUri: string;
    clusterId: string | null;
  };

  const image: BrandImageAsset = {
    id: meta.assetId,
    url: meta.imageUrl,
    gcsUri: meta.gcsUri,
    kind: "editorial",
    alt: brief.slice(0, 120),
    subject: subject || context,
    description: brief,
    customTags: ["Generated", ...(context ? [context.slice(0, 40)] : [])],
    ...(meta.clusterId ? { clusterId: meta.clusterId } : {}),
  };
  const latest = (await deps.store.getBrand(profile.id)) ?? profile;
  const saved = await deps.store.saveBrand(profile.id, { ...latest, images: [...(latest.images ?? []), image] });
  await indexBrandProfileInRag(deps.rag, saved.profile);

  const payload = { decision: "generated", reason: verdict.reason, ...meta, addedToAssetLibrary: true };
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }, ...generated.content.slice(1)],
    isError: false,
  };
}
