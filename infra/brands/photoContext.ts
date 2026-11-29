/**
 * Incremental Map-Reduce Photo Context pipeline:
 * 1) Map pass (batches of 10 unlabeled raster photos): Gemini Vision labels each
 *    photo (role, referenceScore, goldenCandidate, anchorObjects, lighting,
 *    colorMood, composition, peopleAndPose, setting, useFor, caution).
 * 2) Reduce pass (inline for <= 10 first-time photos; separate synthesis call for
 *    multi-batch / incremental dumps): separates distinct visual worlds into
 *    `photoClusters` (each with 2-4 Golden References, art-direction DNA,
 *    Nano Banana prompt, and video directives) while preserving manual overrides.
 */
import type {
  BrandImageAsset,
  BrandPhotoCluster,
  BrandPhotoRole,
  BrandPhotoStyle,
  BrandSystemProfile,
  BrandVideoDirectives,
} from "../../apps/web/src/types/brandSystem";
import type { GeminiClient } from "../ai/gemini";
import type { GcsAssetStore } from "../storage/gcs";

const ROLES: BrandPhotoRole[] = ["product", "lifestyle", "people", "environment", "texture", "ui", "other"];
const AUDIENCES = ["global", "external", "internal", "content"] as const;
const VISION_MIME = /^data:(image\/(?:png|jpe?g|webp|heic|heif));base64,(.+)$/i;
const RASTER_CONTENT_TYPE = /^image\/(png|jpe?g|webp|heic|heif)/i;
const BATCH_SIZE = 5;
const MAX_BATCHES = 12;
const MAX_FETCH_BYTES = 6 * 1024 * 1024;

export interface AnalyzeBrandPhotosOptions {
  assetStore?: GcsAssetStore;
  fetchImpl?: typeof fetch;
  batchSize?: number;
}

const MAP_SYSTEM_INSTRUCTION = [
  "You are a senior brand art director. You get numbered brand photos from one company.",
  'Return ONLY valid JSON: {"photos":[{"index":0,"role":"product|lifestyle|people|environment|texture|ui|other","referenceScore":8,"goldenCandidate":true,"duplicateOrSimilarTo":null,"subject":"...","description":"...","anchorObjects":["..."],"lighting":"...","colorMood":"...","composition":"...","peopleAndPose":"...","setting":"...","useFor":["..."],"caution":"","tags":["..."]}],',
  '"clusters":[{"id":"editorial-lifestyle","name":"Editorial Lifestyle","summary":"...","audience":"external|content|internal|global","channels":["web","instagram","slides"],"goldenReferenceIds":["img-1"],"productReferenceIds":["img-1"],"styleReferenceIds":["img-2"],"lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"nanoBananaPrompt":"...","videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}],',
  '"style":{"summary":"...","lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"generationPrompt":"...","recurringSimilarities":[{"pattern":"...","evidence":"..."}],"anchorSubjects":["..."],"videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}}',
  "- Separate distinct visual worlds into distinct clusters (e.g. editorial lifestyle vs. studio product cutouts vs. B2B) so studio cutouts, UI screenshots, and low-res UGC selfies NEVER pollute lifestyle generation prompts.",
  "- Separate productReferenceIds (exact physical product/vehicle/hardware anchors — generators use max 1 to avoid blended Frankenstein geometry) from styleReferenceIds (2-3 lighting, framing, color-grading, and environment references).",
  "- Anti-AI-slop rule for nanoBananaPrompt: NEVER use buzzwords like 'epic', 'cinematic', 'dramatic storm', 'lens flare', 'ultra-detailed', 'hyperrealistic', or 'HDR'. Use grounded documentary photography terms (honest natural daylight, focal length, concrete materials, real framing).",
  "- referenceScore: 1-10 suitability as a style reference; goldenCandidate: true only for top 2-4 photos per cluster.",
  "- Use the photo id provided in the prompt for goldenReferenceIds, productReferenceIds, styleReferenceIds, and duplicateOrSimilarTo.",
].join("\n");

const REDUCE_SYSTEM_INSTRUCTION = [
  "You are a senior brand art director synthesizing visual clusters across a brand's full labeled photo library.",
  'Return ONLY valid JSON: {"clusters":[{"id":"...","name":"...","summary":"...","audience":"external|content|internal|global","channels":["web","instagram"],"goldenReferenceIds":["id-1","id-2"],"productReferenceIds":["id-1"],"styleReferenceIds":["id-2"],"lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"nanoBananaPrompt":"...","videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}],',
  '"assignments":[{"id":"img-1","clusterId":"editorial-lifestyle","goldenCandidate":true,"excluded":false}],',
  '"style":{"summary":"...","lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"generationPrompt":"...","recurringSimilarities":[{"pattern":"...","evidence":"..."}],"anchorSubjects":["..."],"videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}}',
  "- Separate productReferenceIds (exact product/object geometry anchors) from styleReferenceIds (lighting/mood/environment refs). Pick only 2-4 diverse Golden Reference IDs per cluster.",
  "- Anti-AI-slop rule: NEVER use 'epic', 'cinematic', 'dramatic storm', 'lens flare', 'HDR', or 'hyperrealistic' in nanoBananaPrompt. Enforce grounded natural daylight and concrete photographic specs.",
  "- Mark UI screenshots, low-res UGC selfies, and near-duplicates as excluded=true or goldenCandidate=false.",
].join("\n");

export function isSafePublicImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^\[?(fe80|fc|fd)/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isSvgImage(img: BrandImageAsset): boolean {
  return Boolean(img.dataUri?.toLowerCase().startsWith("data:image/svg")) || /\.svg(?:\?.*)?$/i.test(img.url || "");
}

async function resolveImageInlineData(
  img: BrandImageAsset,
  opts: AnalyzeBrandPhotosOptions
): Promise<{ mimeType: string; data: string } | null> {
  const inline = img.dataUri?.match(VISION_MIME);
  if (inline) return { mimeType: inline[1].toLowerCase(), data: inline[2] };

  if (img.gcsUri && opts.assetStore) {
    const stored = await opts.assetStore.getObject(img.gcsUri);
    if (stored && RASTER_CONTENT_TYPE.test(stored.contentType) && stored.data.byteLength <= MAX_FETCH_BYTES) {
      return {
        mimeType: stored.contentType.split(";")[0].trim().toLowerCase(),
        data: Buffer.from(stored.data).toString("base64"),
      };
    }
  }

  if (img.url && isSafePublicImageUrl(img.url)) {
    const fetchFn = opts.fetchImpl ?? fetch;
    try {
      const res = await fetchFn(img.url, {
        headers: { Accept: "image/webp,image/jpeg,image/png,image/*;q=0.8" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const contentType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (!RASTER_CONTENT_TYPE.test(contentType)) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_FETCH_BYTES) return null;
      return { mimeType: contentType, data: Buffer.from(buf).toString("base64") };
    } catch {
      return null;
    }
  }

  return null;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function str(value: unknown, max = 400): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function strList(value: unknown, maxItems = 8, maxLen = 80): string[] {
  return Array.isArray(value) ? value.map((v) => str(v, maxLen)).filter(Boolean).slice(0, maxItems) : [];
}

function slugId(raw: string, fallback: string): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  return s || fallback;
}

function parseVideoDirectives(raw: unknown): BrandVideoDirectives | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const vd: BrandVideoDirectives = {
    cameraMotion: str(r.cameraMotion, 240),
    pacing: str(r.pacing, 200),
    transitions: str(r.transitions, 200),
    avoid: str(r.avoid, 240),
  };
  return vd.cameraMotion || vd.pacing ? vd : undefined;
}

function parseStyle(raw: unknown): BrandPhotoStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const sims = Array.isArray(r.recurringSimilarities)
    ? r.recurringSimilarities
        .map((s) => {
          const row = s as Record<string, unknown>;
          const pattern = str(row?.pattern, 120);
          const evidence = str(row?.evidence, 240);
          return pattern ? { pattern, evidence } : null;
        })
        .filter((x): x is { pattern: string; evidence: string } => Boolean(x))
        .slice(0, 8)
    : undefined;
  const style: BrandPhotoStyle = {
    summary: str(r.summary),
    lighting: str(r.lighting),
    color: str(r.color),
    composition: str(r.composition),
    people: str(r.people),
    settings: str(r.settings),
    mood: str(r.mood),
    avoid: strList(r.avoid, 8, 120),
    generationPrompt: str(r.generationPrompt, 1200),
    ...(sims?.length ? { recurringSimilarities: sims } : {}),
    ...(Array.isArray(r.anchorSubjects) && r.anchorSubjects.length ? { anchorSubjects: strList(r.anchorSubjects, 8, 80) } : {}),
    ...(parseVideoDirectives(r.videoDirectives) ? { videoDirectives: parseVideoDirectives(r.videoDirectives) } : {}),
  };
  return style.summary || style.generationPrompt ? style : undefined;
}

function parseClusters(raw: unknown, validIds: Set<string>, excludedIds: Set<string>): BrandPhotoCluster[] {
  if (!Array.isArray(raw)) return [];
  const out: BrandPhotoCluster[] = [];
  for (let idx = 0; idx < raw.length && out.length < 6; idx++) {
    const r = raw[idx] as Record<string, unknown>;
    if (!r || typeof r !== "object") continue;
    const name = str(r.name, 80);
    const id = slugId(str(r.id, 60) || name, `cluster-${idx + 1}`);
    const golden = strList(r.goldenReferenceIds, 6, 80).filter(
      (gid) => (!validIds.size || validIds.has(gid)) && !excludedIds.has(gid)
    );
    const productRefs = strList(r.productReferenceIds, 4, 80).filter(
      (gid) => (!validIds.size || validIds.has(gid)) && !excludedIds.has(gid)
    );
    const styleRefs = strList(r.styleReferenceIds, 4, 80).filter(
      (gid) => (!validIds.size || validIds.has(gid)) && !excludedIds.has(gid)
    );
    const cluster: BrandPhotoCluster = {
      id,
      name: name || id,
      summary: str(r.summary),
      audience: pick(r.audience, AUDIENCES, "content"),
      channels: strList(r.channels, 6, 30),
      goldenReferenceIds: golden,
      ...(productRefs.length ? { productReferenceIds: productRefs } : {}),
      ...(styleRefs.length ? { styleReferenceIds: styleRefs } : {}),
      lighting: str(r.lighting),
      color: str(r.color),
      composition: str(r.composition),
      people: str(r.people),
      settings: str(r.settings),
      mood: str(r.mood),
      avoid: strList(r.avoid, 8, 120),
      nanoBananaPrompt: str(r.nanoBananaPrompt || r.generationPrompt, 1200),
      ...(parseVideoDirectives(r.videoDirectives) ? { videoDirectives: parseVideoDirectives(r.videoDirectives) } : {}),
    };
    if (cluster.summary || cluster.nanoBananaPrompt) out.push(cluster);
  }
  return out;
}

function applyPhotoRow(base: BrandImageAsset, row: Record<string, unknown>): BrandImageAsset {
  const scoreRaw = Number(row.referenceScore);
  const referenceScore = Number.isFinite(scoreRaw) ? Math.min(10, Math.max(1, Math.round(scoreRaw))) : base.referenceScore;
  const anchorObjects = strList(row.anchorObjects, 8, 60);
  const useFor = strList(row.useFor, 6, 60);
  const dup = str(row.duplicateOrSimilarTo, 80);
  return {
    ...base,
    role: pick(row.role, ROLES, "other"),
    subject: str(row.subject, 160),
    description: str(row.description),
    tags: strList(row.tags, 8, 40),
    ...(referenceScore !== undefined ? { referenceScore } : {}),
    ...(typeof row.goldenCandidate === "boolean" ? { goldenCandidate: row.goldenCandidate } : {}),
    ...(dup ? { duplicateOrSimilarTo: dup } : {}),
    ...(anchorObjects.length ? { anchorObjects } : {}),
    ...(str(row.lighting, 200) ? { lighting: str(row.lighting, 200) } : {}),
    ...(str(row.colorMood, 200) ? { colorMood: str(row.colorMood, 200) } : {}),
    ...(str(row.composition, 200) ? { composition: str(row.composition, 200) } : {}),
    ...(str(row.peopleAndPose, 200) ? { peopleAndPose: str(row.peopleAndPose, 200) } : {}),
    ...(str(row.setting, 200) ? { setting: str(row.setting, 200) } : {}),
    ...(useFor.length ? { useFor } : {}),
    ...(str(row.caution, 200) ? { caution: str(row.caution, 200) } : {}),
  };
}

/**
 * Incrementally labels unlabeled raster photos in batches and synthesizes separated
 * visual style clusters + photoStyle. Never throws; routine PUT saves cost zero calls.
 */
export async function analyzeBrandPhotos(
  profile: BrandSystemProfile,
  gemini: GeminiClient | undefined,
  overrideKey?: string,
  opts: AnalyzeBrandPhotosOptions = {}
): Promise<BrandSystemProfile> {
  if (!gemini || (!gemini.isConfigured() && !overrideKey?.trim())) return profile;
  const images = profile.images ?? [];
  const batchSize = Math.max(1, Math.min(12, opts.batchSize ?? BATCH_SIZE));

  const unlabeledIndices = images
    .map((img, i) => ({ img, i }))
    .filter(({ img }) => !img.excluded && !isSvgImage(img) && !img.role);

  if (unlabeledIndices.length === 0) return profile;

  const alreadyLabeledCount = images.filter((img) => !img.excluded && !isSvgImage(img) && Boolean(img.role)).length;
  const resolved: { i: number; id: string; inline: { mimeType: string; data: string } }[] = [];
  const maxNew = batchSize * MAX_BATCHES;
  for (const { img, i } of unlabeledIndices) {
    if (resolved.length >= maxNew) break;
    const inline = await resolveImageInlineData(img, opts);
    if (inline) resolved.push({ i, id: img.id, inline });
  }
  if (resolved.length === 0) return profile;

  const nextImages = [...images];
  const batches: typeof resolved[] = [];
  for (let start = 0; start < resolved.length; start += batchSize) {
    batches.push(resolved.slice(start, start + batchSize));
  }

  let latestStyle = profile.photoStyle;
  let latestClusters = profile.photoClusters ?? [];
  let anyMapSucceeded = false;

  // Run up to 3 Map vision batches in parallel to cut multi-batch latency ~3x without spiking quota.
  const MAP_CONCURRENCY = 3;
  for (let start = 0; start < batches.length; start += MAP_CONCURRENCY) {
    const chunk = batches.slice(start, start + MAP_CONCURRENCY);
    await Promise.all(
      chunk.map(async (batch) => {
        const manifest = batch.map((slot, idx) => `index ${idx} = id "${slot.id}"`).join(", ");
        const userParts: Record<string, unknown>[] = [
          { text: `Brand: ${profile.master.brandName}. ${batch.length} photos follow in order (${manifest}).` },
          ...batch.map(({ inline }) => ({ inlineData: inline })),
        ];
        try {
          const { data } = await gemini.generateStructuredJson(
            { systemInstruction: MAP_SYSTEM_INSTRUCTION, userParts, temperature: 0.2, maxOutputTokens: 4096 },
            overrideKey
          );
          anyMapSucceeded = true;
          for (const p of Array.isArray(data.photos) ? data.photos : []) {
            const row = p as Record<string, unknown>;
            const slot = batch[Number(row.index)];
            if (!slot) continue;
            nextImages[slot.i] = applyPhotoRow(nextImages[slot.i], row);
          }
          if (batches.length === 1 && alreadyLabeledCount === 0) {
            latestStyle = parseStyle(data.style) ?? latestStyle;
            const validIds = new Set(nextImages.map((img) => img.id));
            const excludedIds = new Set(nextImages.filter((img) => img.excluded).map((img) => img.id));
            const parsedClusters = parseClusters(data.clusters, validIds, excludedIds);
            if (parsedClusters.length > 0) {
              latestClusters = parsedClusters;
              for (const cluster of parsedClusters) {
                for (const gid of cluster.goldenReferenceIds) {
                  const found = nextImages.find((img) => img.id === gid);
                  if (found && !found.excluded) {
                    found.clusterId = cluster.id;
                    found.goldenCandidate = true;
                  }
                }
              }
            }
          }
        } catch {
          // Continue with remaining batches; non-fatal.
        }
      })
    );
  }

  if (!anyMapSucceeded) return profile;

  // Multi-batch or incremental update: synthesize cohesive clusters across ALL labeled photos in 1 text Reduce call.
  const needsReduce = batches.length > 1 || alreadyLabeledCount > 0;
  if (needsReduce) {
    const labeled = nextImages.filter((img) => !img.excluded && !isSvgImage(img) && Boolean(img.role));
    const digest = labeled.map((img) => ({
      id: img.id,
      role: img.role,
      score: img.referenceScore,
      subject: img.subject,
      description: img.description,
      anchorObjects: img.anchorObjects,
      lighting: img.lighting,
      colorMood: img.colorMood,
      composition: img.composition,
      peopleAndPose: img.peopleAndPose,
      setting: img.setting,
      caution: img.caution,
      duplicateOrSimilarTo: img.duplicateOrSimilarTo,
    }));
    try {
      const { data } = await gemini.generateStructuredJson(
        {
          systemInstruction: REDUCE_SYSTEM_INSTRUCTION,
          userParts: [{ text: `Brand: ${profile.master.brandName}. Labeled photos (${digest.length}):\n${JSON.stringify(digest)}` }],
          temperature: 0.2,
          maxOutputTokens: 4096,
        },
        overrideKey
      );
      const validIds = new Set(nextImages.map((img) => img.id));
      const manuallyExcluded = new Set(images.filter((img) => img.excluded).map((img) => img.id));
      const parsedClusters = parseClusters(data.clusters, validIds, manuallyExcluded);
      if (parsedClusters.length > 0) latestClusters = parsedClusters;
      latestStyle = parseStyle(data.style) ?? latestStyle;

      for (const a of Array.isArray(data.assignments) ? data.assignments : []) {
        const row = a as Record<string, unknown>;
        const target = nextImages.find((img) => img.id === str(row.id, 80));
        if (!target || manuallyExcluded.has(target.id)) continue;
        const cid = str(row.clusterId, 60);
        if (cid) target.clusterId = cid;
        if (typeof row.goldenCandidate === "boolean") target.goldenCandidate = row.goldenCandidate;
        if (row.excluded === true) {
          target.excluded = true;
          target.goldenCandidate = false;
        }
      }
    } catch {
      // Keep mapped labels even if Reduce synthesis fails.
    }
  }

  return {
    ...profile,
    images: nextImages,
    photoStyle: latestStyle,
    ...(latestClusters.length ? { photoClusters: latestClusters } : {}),
  };
}
