import type {
  BrandImageAsset,
  BrandPhotoCluster,
  BrandSourceRecord,
  BrandSystemProfile,
} from '../types/brandSystem';

export type PhotoRefState = 'style' | 'product' | 'exclude';

/** Resolves a photo's effective curation state (`style`, `product`, or `exclude`). */
export function resolvePhotoRefState(
  img: BrandImageAsset,
  clusters: BrandPhotoCluster[] = []
): PhotoRefState {
  if (img.excluded) return 'exclude';
  if (img.refRole === 'product' || img.refRole === 'style') return img.refRole;
  if (clusters.some((c) => c.productReferenceIds?.includes(img.id))) return 'product';
  if (clusters.some((c) => c.styleReferenceIds?.includes(img.id))) return 'style';
  return img.role === 'product' ? 'product' : 'style';
}

/**
 * Applies a 1-click curation change (`style` | `product` | `exclude`) to a photo
 * and keeps `photoClusters` (`goldenReferenceIds`, `productReferenceIds`, `styleReferenceIds`)
 * synchronized so MCP `get_brand_photos` and Brand RAG reflect the change immediately.
 */
export function applyPhotoRefState(
  profile: BrandSystemProfile,
  imageId: string,
  nextState: PhotoRefState
): BrandSystemProfile {
  const images = (profile.images ?? []).map((img) => {
    if (img.id !== imageId) return img;
    if (nextState === 'exclude') {
      return { ...img, excluded: true, goldenCandidate: false, refRole: undefined };
    }
    if (nextState === 'product') {
      return {
        ...img,
        excluded: false,
        refRole: 'product' as const,
        role: 'product' as const,
        goldenCandidate: true,
      };
    }
    return {
      ...img,
      excluded: false,
      refRole: 'style' as const,
      role: img.role === 'product' ? ('lifestyle' as const) : img.role ?? ('lifestyle' as const),
      goldenCandidate: true,
    };
  });

  const target = images.find((i) => i.id === imageId);
  const clusters = (profile.photoClusters ?? []).map((cluster) => {
    const belongs =
      target?.clusterId === cluster.id ||
      cluster.goldenReferenceIds.includes(imageId) ||
      Boolean(cluster.productReferenceIds?.includes(imageId)) ||
      Boolean(cluster.styleReferenceIds?.includes(imageId));
    if (!belongs) return cluster;

    const strip = (arr?: string[]) => (arr ?? []).filter((id) => id !== imageId);
    const addUnique = (arr: string[] | undefined, id: string) =>
      arr?.includes(id) ? arr : [...(arr ?? []), id];

    if (nextState === 'exclude') {
      return {
        ...cluster,
        goldenReferenceIds: strip(cluster.goldenReferenceIds),
        productReferenceIds: strip(cluster.productReferenceIds),
        styleReferenceIds: strip(cluster.styleReferenceIds),
      };
    }
    if (nextState === 'product') {
      return {
        ...cluster,
        goldenReferenceIds: addUnique(cluster.goldenReferenceIds, imageId),
        productReferenceIds: addUnique(strip(cluster.productReferenceIds), imageId),
        styleReferenceIds: strip(cluster.styleReferenceIds),
      };
    }
    return {
      ...cluster,
      goldenReferenceIds: addUnique(cluster.goldenReferenceIds, imageId),
      styleReferenceIds: addUnique(strip(cluster.styleReferenceIds), imageId),
      productReferenceIds: strip(cluster.productReferenceIds),
    };
  });

  return {
    ...profile,
    images,
    ...(profile.photoClusters ? { photoClusters: clusters } : {}),
  };
}

/** Formats concise per-source status text for source pills in the dropzone. */
export function formatSourceStatusLabel(source: BrandSourceRecord): {
  text: string;
  tone: 'ok' | 'muted' | 'error';
} {
  if (source.status === 'failed' || source.status === 'error') {
    return { text: source.error || 'failed', tone: 'error' };
  }
  if (source.status === 'deduped') {
    return { text: 'deduped', tone: 'muted' };
  }
  if (source.kind === 'url' && typeof source.extractedImageCount === 'number') {
    if (source.extractedImageCount > 0) {
      const noun = source.extractedImageCount === 1 ? 'photo' : 'photos';
      return { text: `→ ${source.extractedImageCount} ${noun} harvested`, tone: 'ok' };
    }
    return { text: '0 photos found', tone: 'muted' };
  }
  if (
    (source.kind === 'zip' ||
      source.kind === 'pdf' ||
      source.kind === 'figma' ||
      source.kind === 'html' ||
      source.kind === 'office') &&
    (source.extractedImageCount ?? 0) > 0
  ) {
    return { text: `→ ${source.extractedImageCount} extracted`, tone: 'ok' };
  }
  return { text: source.status, tone: 'ok' };
}
