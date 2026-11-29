/**
 * MCP photo & Nano Banana / Veo prompt kit fetcher.
 * Selects the best visual style cluster, ranks reference photos via BrandRagService,
 * splits productRefs (max 1-2) vs. styleRefs (2-3), and composes a scene-specific
 * Nano Banana prompt when `subject` is provided.
 */
import type {
  BrandImageAsset,
  BrandPhotoCluster,
  BrandSystemProfile,
} from "../../apps/web/src/types/brandSystem";
import { deriveCanonicalTagsFromAsset, resolveAssetDisplayTags } from "../../apps/web/src/lib/assetTaxonomy";
import { indexBrandProfileInRag } from "../brands/ragIndexer";
import type { BrandRagService } from "../rag/service";
import type { RagChannel } from "../rag/taxonomy";
import { buildLogoUrls } from "./fetchers";

/** Matches Asset Library UI tag derivation (canonical design-system tags + explicit user customTags). */
export function resolvePhotoTags(img: BrandImageAsset, clusters: BrandPhotoCluster[]): string[] {
  const canonical = deriveCanonicalTagsFromAsset(img, clusters);
  const custom = (img.customTags ?? [])
    .map((t) => t.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  return Array.from(new Set([...canonical, ...custom]));
}

function composeNanoBananaPrompt(
  profile: BrandSystemProfile,
  cluster: BrandPhotoCluster | null,
  subject: string,
  aspectRatio?: string,
  refCues: { referencePrompt?: string; cameraAndOptics?: string }[] = []
): string | null {
  const basePrompt = cluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || "";
  const leadRefPrompt = refCues.map((r) => r.referencePrompt).find(Boolean);
  const leadOptics = cluster?.mediumAndOptics || refCues.map((r) => r.cameraAndOptics).find(Boolean);
  if (!subject) return basePrompt || leadRefPrompt || null;

  const lighting = cluster?.lighting || profile.photoStyle?.lighting;
  const parts: string[] = [
    subject.trim().replace(/\.$/, ""),
    ...(basePrompt ? [basePrompt.trim().replace(/\.$/, "")] : []),
    ...(leadRefPrompt ? [`Visual style reference DNA: ${leadRefPrompt.trim().replace(/\.$/, "")}`] : []),
    ...(lighting ? [`Lighting: ${lighting}`] : []),
    ...(leadOptics ? [`Optics & medium: ${leadOptics}`] : []),
    ...(cluster?.signaturePalette?.length
      ? [`Color grading palette: ${cluster.signaturePalette.join(", ")}`]
      : []),
    ...(aspectRatio ? [`Framing aspect ratio: ${aspectRatio}`] : []),
  ];
  const donts = cluster?.antiSlopDonts?.length
    ? cluster.antiSlopDonts
    : cluster?.avoid?.length
      ? cluster.avoid
      : profile.photoStyle?.avoid ?? [];
  if (donts.length) {
    parts.push(`Avoid: ${donts.join(", ")}`);
  }
  return parts.join(". ") + ".";
}

function composeVeoPrompt(
  profile: BrandSystemProfile,
  cluster: BrandPhotoCluster | null,
  subject: string,
  opts: { aspectRatio?: string; durationSeconds?: number },
  refCues: { referencePrompt?: string; cameraAndOptics?: string }[] = []
): string | null {
  const directives = cluster?.videoDirectives || profile.photoStyle?.videoDirectives;
  const baseStyle = cluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || "";
  const leadRefPrompt = refCues.map((r) => r.referencePrompt).find(Boolean);
  const leadOptics = cluster?.mediumAndOptics || refCues.map((r) => r.cameraAndOptics).find(Boolean);
  if (!subject && !directives && !leadRefPrompt) return null;

  const lighting = cluster?.lighting || profile.photoStyle?.lighting;
  const parts: string[] = [
    ...(subject ? [subject.trim().replace(/\.$/, "")] : []),
    ...(baseStyle ? [baseStyle.trim().replace(/\.$/, "")] : []),
    ...(leadRefPrompt ? [`Visual style reference DNA: ${leadRefPrompt.trim().replace(/\.$/, "")}`] : []),
    ...(directives?.cameraMotion ? [`Camera motion: ${directives.cameraMotion}`] : []),
    ...(directives?.pacing ? [`Pacing: ${directives.pacing}`] : []),
    ...(directives?.transitions ? [`Transitions: ${directives.transitions}`] : []),
    ...(lighting ? [`Lighting: ${lighting}`] : []),
    ...(leadOptics ? [`Optics & medium: ${leadOptics}`] : []),
    ...(cluster?.signaturePalette?.length
      ? [`Color grading palette: ${cluster.signaturePalette.join(", ")}`]
      : []),
    ...(opts.durationSeconds ? [`Target duration: ${opts.durationSeconds}s`] : []),
    ...(opts.aspectRatio ? [`Aspect ratio: ${opts.aspectRatio}`] : []),
  ];

  const avoidList = [
    ...(directives?.avoid ? [directives.avoid] : []),
    ...(cluster?.antiSlopDonts?.length
      ? cluster.antiSlopDonts
      : cluster?.avoid?.length
        ? cluster.avoid
        : profile.photoStyle?.avoid ?? []),
  ];
  if (avoidList.length) {
    parts.push(`Avoid: ${avoidList.join(", ")}`);
  }
  return parts.length ? parts.join(". ") + "." : null;
}

function buildBrandMediaContext(
  profile: BrandSystemProfile,
  activeCluster: BrandPhotoCluster | null,
  photos: {
    id: string;
    role: string;
    subject?: string;
    referencePrompt?: string;
    cameraAndOptics?: string;
    anchorObjects?: string[];
  }[]
): string {
  const brandName = profile.master.brandName || profile.id;
  const lines: string[] = [`Visual media identity for ${brandName}:`];
  const summary = activeCluster?.summary || profile.photoStyle?.summary;
  if (summary) lines.push(`- Overview: ${summary}`);
  const optics = activeCluster?.mediumAndOptics || photos.map((p) => p.cameraAndOptics).find(Boolean);
  if (optics) lines.push(`- Camera & optics: ${optics}`);
  const lighting = activeCluster?.lighting || profile.photoStyle?.lighting;
  if (lighting) lines.push(`- Lighting: ${lighting}`);
  const color = activeCluster?.color || profile.photoStyle?.color;
  if (color) lines.push(`- Color & grade: ${color}`);
  if (activeCluster?.signaturePalette?.length) {
    lines.push(`- Signature palette: ${activeCluster.signaturePalette.join(", ")}`);
  }
  const settings = activeCluster?.settings || profile.photoStyle?.settings;
  if (settings) lines.push(`- Settings: ${settings}`);
  const anchors = Array.from(new Set(photos.flatMap((p) => p.anchorObjects ?? []))).slice(0, 6);
  if (anchors.length) lines.push(`- Recurring subjects/objects: ${anchors.join(", ")}`);
  const donts = activeCluster?.antiSlopDonts?.length
    ? activeCluster.antiSlopDonts
    : activeCluster?.avoid?.length
      ? activeCluster.avoid
      : profile.photoStyle?.avoid ?? [];
  if (donts.length) lines.push(`- Avoid: ${donts.join(", ")}`);
  const promptSamples = photos.filter((p) => p.referencePrompt).slice(0, 3);
  if (promptSamples.length) {
    lines.push(`- Reverse-engineered asset reference prompts:`);
    for (const sample of promptSamples) {
      lines.push(`  • [${sample.role}${sample.subject ? ` — ${sample.subject}` : ""}]: ${sample.referencePrompt}`);
    }
  }
  return lines.join("\n");
}

export async function fetchBrandPhotos(
  profile: BrandSystemProfile,
  args: Record<string, unknown>,
  deps: { rag: BrandRagService; origin?: string; normalizeChannel: (raw: unknown) => RagChannel | undefined }
) {
  const subject = typeof args.subject === "string" ? args.subject.trim() : "";
  const query = (typeof args.query === "string" ? args.query.trim() : "") || subject;
  const clusterFilter = typeof args.cluster === "string" ? args.cluster.trim().toLowerCase() : "";
  const channel = deps.normalizeChannel(args.channel);
  const aspectRatio = typeof args.aspectRatio === "string" ? args.aspectRatio.trim() : undefined;
  const durationSeconds =
    typeof args.durationSeconds === "number" && Number.isFinite(args.durationSeconds)
      ? Math.min(60, Math.max(2, Math.round(args.durationSeconds)))
      : undefined;
  const mediaType =
    args.mediaType === "image" || args.mediaType === "video" || args.mediaType === "both"
      ? args.mediaType
      : "both";
  const role = typeof args.role === "string" ? args.role : undefined;
  const requestedTags = [
    ...(typeof args.tag === "string" ? [args.tag] : []),
    ...(Array.isArray(args.tags) ? args.tags.filter((t): t is string => typeof t === "string") : []),
  ]
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const goldenOnly = args.goldenOnly === true;
  const limit = typeof args.limit === "number" ? Math.min(20, Math.max(1, args.limit)) : 6;

  const clusters = profile.photoClusters ?? [];
  let activeCluster: BrandPhotoCluster | null = clusterFilter
    ? clusters.find(
        (c) => c.id.toLowerCase() === clusterFilter || c.name.toLowerCase().includes(clusterFilter)
      ) ?? null
    : null;

  if (!activeCluster && channel && channel !== "all") {
    activeCluster =
      clusters.find((c) => (c.channels ?? []).some((ch) => ch.toLowerCase() === channel)) ?? null;
  }

  let rankedIds: string[] | null = null;
  if (query) {
    if (!deps.rag.hasIndexedCompany(profile.id)) {
      await indexBrandProfileInRag(deps.rag, profile);
    }
    const ragRes = await deps.rag.retrieve({
      companyId: profile.id,
      query,
      category: "imagery",
      channel,
      limit: Math.max(limit * 2, 10),
    });
    rankedIds = [];
    for (const hit of ragRes.results) {
      if (hit.asset.id.startsWith("photo-cluster-") && !activeCluster) {
        const cid = hit.asset.id.slice("photo-cluster-".length);
        activeCluster = clusters.find((c) => c.id === cid) ?? activeCluster;
      } else if (hit.asset.id.startsWith("photo-")) {
        rankedIds.push(hit.asset.id.slice("photo-".length));
      }
    }
  }

  if (!activeCluster && clusters.length > 0) activeCluster = clusters[0];

  const activeImages = (profile.images ?? []).filter(
    (img) => !img.excluded && !resolveAssetDisplayTags(img, profile).includes("Off-brand")
  );
  const tagCounts = new Map<string, number>();
  const resolvedTagsById = new Map<string, string[]>();
  for (const img of activeImages) {
    const resolved = resolveAssetDisplayTags(img, profile);
    resolvedTagsById.set(img.id, resolved);
    for (const t of resolved) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
  }
  const availableTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  let pool = activeImages;
  if (role) pool = pool.filter((img) => img.role === role);
  if (requestedTags.length > 0) {
    pool = pool.filter((img) => {
      const photoTags = (resolvedTagsById.get(img.id) ?? []).map((t) => t.toLowerCase());
      return requestedTags.some((wanted) => photoTags.some((pt) => pt === wanted || pt.includes(wanted)));
    });
  } else {
    // By default, keep get_brand_photos focused on real photography & visual artwork (not favicons/icons/buttons).
    pool = pool.filter((img) => {
      const photoTags = (resolvedTagsById.get(img.id) ?? []).map((t) => t.toLowerCase());
      return !photoTags.every((t) => t === "favicon" || t === "icon" || t === "button");
    });
  }
  if (clusterFilter && activeCluster) {
    pool = pool.filter(
      (img) => img.clusterId === activeCluster!.id || activeCluster!.goldenReferenceIds.includes(img.id)
    );
  }
  if (goldenOnly) {
    const goldenSet = new Set(clusters.flatMap((c) => c.goldenReferenceIds));
    pool = pool.filter((img) => img.goldenCandidate || goldenSet.has(img.id));
  }
  if (rankedIds && rankedIds.length > 0) {
    const rankMap = new Map(rankedIds.map((pid, idx) => [pid, idx]));
    pool = [...pool].sort((a, b) => {
      const ra = rankMap.get(a.id) ?? 999;
      const rb = rankMap.get(b.id) ?? 999;
      if (ra !== rb) return ra - rb;
      return (b.referenceScore ?? 0) - (a.referenceScore ?? 0);
    });
  }

  const photos = pool.slice(0, limit).map((img) => ({
    id: img.id,
    url: img.url,
    ...(img.gcsUri ? { gcsUri: img.gcsUri } : {}),
    role: img.role ?? img.kind,
    ...(img.refRole ? { refRole: img.refRole } : {}),
    ...(img.clusterId ? { clusterId: img.clusterId } : {}),
    ...(img.referenceScore !== undefined ? { referenceScore: img.referenceScore } : {}),
    ...(img.goldenCandidate !== undefined ? { goldenCandidate: img.goldenCandidate } : {}),
    subject: img.subject,
    description: img.description,
    ...(img.referencePrompt ? { referencePrompt: img.referencePrompt } : {}),
    ...(img.cameraAndOptics ? { cameraAndOptics: img.cameraAndOptics } : {}),
    ...(img.anchorObjects?.length ? { anchorObjects: img.anchorObjects } : {}),
    ...(img.lighting ? { lighting: img.lighting } : {}),
    ...(img.colorMood ? { colorMood: img.colorMood } : {}),
    ...(img.composition ? { composition: img.composition } : {}),
    ...(img.peopleAndPose ? { peopleAndPose: img.peopleAndPose } : {}),
    ...(img.setting ? { setting: img.setting } : {}),
    ...(img.useFor?.length ? { useFor: img.useFor } : {}),
    tags: resolvedTagsById.get(img.id) ?? [],
    width: img.width,
    height: img.height,
  }));

  const productIdSet = new Set(activeCluster?.productReferenceIds ?? []);
  const styleIdSet = new Set(activeCluster?.styleReferenceIds ?? []);
  const productRefs = photos
    .filter((p) =>
      p.refRole ? p.refRole === "product" : productIdSet.size ? productIdSet.has(p.id) : p.role === "product"
    )
    .slice(0, 2);
  const styleRefs = photos
    .filter((p) =>
      p.refRole
        ? p.refRole === "style"
        : styleIdSet.size
          ? styleIdSet.has(p.id)
          : p.role !== "product" && !productRefs.some((pr) => pr.id === p.id)
    )
    .slice(0, 3);

  const selectedRefCues = [...styleRefs, ...productRefs, ...photos];
  const referencePrompts = photos
    .filter((p) => Boolean(p.referencePrompt))
    .map((p) => ({
      id: p.id,
      role: p.role,
      subject: p.subject,
      referencePrompt: p.referencePrompt!,
      ...(p.cameraAndOptics ? { cameraAndOptics: p.cameraAndOptics } : {}),
      url: p.url,
    }));
  const brandMediaContext = buildBrandMediaContext(profile, activeCluster, photos);

  const nanoBananaPrompt = activeCluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || null;
  const composedNanoBananaPrompt =
    mediaType === "video"
      ? null
      : composeNanoBananaPrompt(profile, activeCluster, subject, aspectRatio, selectedRefCues);
  const videoDirectives = activeCluster?.videoDirectives || profile.photoStyle?.videoDirectives || null;
  const composedVeoPrompt =
    mediaType === "image"
      ? null
      : composeVeoPrompt(profile, activeCluster, subject, { aspectRatio, durationSeconds }, selectedRefCues);
  const motionAssets = (profile.assets ?? []).filter((a) => a.category === "motion");

  return {
    brandId: profile.id,
    brandMediaContext,
    referencePrompts,
    clusters,
    activeCluster,
    style: profile.photoStyle ?? null,
    guidelines: profile.visualGuidelines ?? [],
    ...(mediaType !== "video" ? { nanoBananaPrompt } : {}),
    ...(composedNanoBananaPrompt ? { composedNanoBananaPrompt } : {}),
    ...(mediaType !== "image" ? { videoDirectives } : {}),
    ...(composedVeoPrompt ? { composedVeoPrompt } : {}),
    ...(mediaType !== "image" && motionAssets.length ? { motionAssets } : {}),
    generationGuidance:
      "Image (Nano Banana / Flux / Midjourney / Higgsfield): reuse brandMediaContext + referencePrompts to preserve the brand's exact scraped photography look; attach at most 1 productRef (exact geometry) + 2-3 styleRefs (lighting/mood/framing). Video (Veo): use composedVeoPrompt with 1 productRef or styleRef as the start-frame / ingredient reference and follow videoDirectives.",
    productRefs,
    styleRefs,
    logoUrls: buildLogoUrls(profile, deps.origin),
    availableTags,
    photos,
  };
}
