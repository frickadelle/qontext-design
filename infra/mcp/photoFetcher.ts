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
import { indexBrandProfileInRag } from "../brands/ragIndexer";
import type { BrandRagService } from "../rag/service";
import type { RagChannel } from "../rag/taxonomy";
import { buildLogoUrls } from "./fetchers";

function normalizeTagLabel(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Matches Asset Library UI tag derivation so every photo exposes clean semantic tags. */
export function resolvePhotoTags(img: BrandImageAsset, clusters: BrandPhotoCluster[]): string[] {
  const explicit = (img.tags ?? []).map(normalizeTagLabel).filter(Boolean);
  if (explicit.length > 0) return Array.from(new Set(explicit));

  const productIds = new Set(clusters.flatMap((c) => c.productReferenceIds ?? []));
  const styleIds = new Set(clusters.flatMap((c) => c.styleReferenceIds ?? []));
  const derived: string[] = [];
  if (img.refRole === "product" || productIds.has(img.id) || img.kind === "product" || img.role === "product") {
    derived.push("Product");
  }
  if (img.kind === "hero") derived.push("Hero");
  if ((img.refRole === "style" || styleIds.has(img.id)) && derived.length === 0) derived.push("Style");
  if (img.kind === "editorial" || img.role === "lifestyle") derived.push("Style");
  if (derived.length === 0) derived.push("Asset");
  return Array.from(new Set(derived));
}

function composeNanoBananaPrompt(
  profile: BrandSystemProfile,
  cluster: BrandPhotoCluster | null,
  subject: string,
  aspectRatio?: string
): string | null {
  const basePrompt = cluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || "";
  if (!subject) return basePrompt || null;

  const lighting = cluster?.lighting || profile.photoStyle?.lighting;
  const parts: string[] = [
    subject.trim().replace(/\.$/, ""),
    ...(basePrompt ? [basePrompt.trim().replace(/\.$/, "")] : []),
    ...(lighting ? [`Lighting: ${lighting}`] : []),
    ...(cluster?.mediumAndOptics ? [`Optics & medium: ${cluster.mediumAndOptics}`] : []),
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
  opts: { aspectRatio?: string; durationSeconds?: number }
): string | null {
  const directives = cluster?.videoDirectives || profile.photoStyle?.videoDirectives;
  const baseStyle = cluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || "";
  if (!subject && !directives) return null;

  const lighting = cluster?.lighting || profile.photoStyle?.lighting;
  const parts: string[] = [
    ...(subject ? [subject.trim().replace(/\.$/, "")] : []),
    ...(baseStyle ? [baseStyle.trim().replace(/\.$/, "")] : []),
    ...(directives?.cameraMotion ? [`Camera motion: ${directives.cameraMotion}`] : []),
    ...(directives?.pacing ? [`Pacing: ${directives.pacing}`] : []),
    ...(directives?.transitions ? [`Transitions: ${directives.transitions}`] : []),
    ...(lighting ? [`Lighting: ${lighting}`] : []),
    ...(cluster?.mediumAndOptics ? [`Optics & medium: ${cluster.mediumAndOptics}`] : []),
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

  const activeImages = (profile.images ?? []).filter((img) => !img.excluded);
  const tagCounts = new Map<string, number>();
  const resolvedTagsById = new Map<string, string[]>();
  for (const img of activeImages) {
    const resolved = resolvePhotoTags(img, clusters);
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
    ...(img.anchorObjects?.length ? { anchorObjects: img.anchorObjects } : {}),
    ...(img.lighting ? { lighting: img.lighting } : {}),
    ...(img.colorMood ? { colorMood: img.colorMood } : {}),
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

  const nanoBananaPrompt = activeCluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || null;
  const composedNanoBananaPrompt =
    mediaType === "video" ? null : composeNanoBananaPrompt(profile, activeCluster, subject, aspectRatio);
  const videoDirectives = activeCluster?.videoDirectives || profile.photoStyle?.videoDirectives || null;
  const composedVeoPrompt =
    mediaType === "image"
      ? null
      : composeVeoPrompt(profile, activeCluster, subject, { aspectRatio, durationSeconds });
  const motionAssets = (profile.assets ?? []).filter((a) => a.category === "motion");

  return {
    brandId: profile.id,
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
      "Image (Nano Banana): attach at most 1 productRef (exact geometry) + 2-3 styleRefs (lighting/mood/framing). Video (Veo): use composedVeoPrompt with 1 productRef or styleRef as the start-frame / ingredient reference and follow videoDirectives.",
    productRefs,
    styleRefs,
    logoUrls: buildLogoUrls(profile, deps.origin),
    availableTags,
    photos,
  };
}
