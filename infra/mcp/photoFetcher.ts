/**
 * MCP photo & Nano Banana / Veo prompt kit fetcher.
 * Selects the best visual style cluster, ranks reference photos via BrandRagService,
 * splits productRefs (max 1-2) vs. styleRefs (2-3), and composes a scene-specific
 * Nano Banana prompt when `subject` is provided.
 */
import type { BrandPhotoCluster, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { indexBrandProfileInRag } from "../brands/ragIndexer";
import type { BrandRagService } from "../rag/service";
import type { RagChannel } from "../rag/taxonomy";
import { buildLogoUrls } from "./fetchers";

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
  const role = typeof args.role === "string" ? args.role : undefined;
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

  let pool = (profile.images ?? []).filter((img) => !img.excluded);
  if (role) pool = pool.filter((img) => img.role === role);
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
    tags: img.tags,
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
  const composedNanoBananaPrompt = composeNanoBananaPrompt(profile, activeCluster, subject, aspectRatio);

  return {
    brandId: profile.id,
    clusters,
    activeCluster,
    style: profile.photoStyle ?? null,
    guidelines: profile.visualGuidelines ?? [],
    nanoBananaPrompt,
    ...(composedNanoBananaPrompt ? { composedNanoBananaPrompt } : {}),
    videoDirectives: activeCluster?.videoDirectives || profile.photoStyle?.videoDirectives || null,
    generationGuidance:
      "Attach at most 1 productRef (exact geometry) + 2-3 styleRefs (lighting/mood/framing) to avoid blended product geometry.",
    productRefs,
    styleRefs,
    logoUrls: buildLogoUrls(profile, deps.origin),
    photos,
  };
}
