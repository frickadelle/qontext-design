import { useState } from 'react';
import { Copy, ImageOff, Star } from 'lucide-react';
import {
  buildAssetProxyUrl,
  getImageCategoryMeta,
  resolveAssetImageSrc,
  resolveImageCategory,
} from '../../lib/assetLibrary';
import { resolvePhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandPhotoCluster } from '../../types/brandSystem';

interface AssetImageCardProps {
  brandId?: string;
  image: BrandImageAsset;
  clusters: BrandPhotoCluster[];
  onInspect: (image: BrandImageAsset) => void;
  onCopy: (value: string, label: string) => void;
}

export function AssetImageCard({
  brandId,
  image,
  clusters,
  onInspect,
  onCopy,
}: AssetImageCardProps) {
  const [useProxy, setUseProxy] = useState(false);
  const [imgError, setImgError] = useState(false);
  const thumb = resolveAssetImageSrc(image);
  const proxyThumb = buildAssetProxyUrl(brandId, thumb);
  const activeSrc = useProxy && proxyThumb ? proxyThumb : thumb;
  const imgError = loadState === 'failed';
  const category = getImageCategoryMeta(resolveImageCategory(image));
  const refState = resolvePhotoRefState(image, clusters);
  const excluded = refState === 'exclude';
  const title = image.subject || image.alt || image.id;
  const dimensions =
    image.width && image.height ? `${image.width}×${image.height}` : null;
  const secondaryMeta = [
    category.label,
    image.referenceScore !== undefined ? `${image.referenceScore}/10` : dimensions,
    refState === 'product' ? 'Product ref' : excluded ? 'Excluded' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      className={`group rounded-[10px] border border-[var(--border)] bg-[var(--card)] hover:border-[var(--input)] overflow-hidden flex flex-col transition-colors duration-150 ${
        excluded ? 'opacity-55' : ''
      }`}
    >
      <div className="relative aspect-[16/10] w-full bg-[var(--surface-subtle)] overflow-hidden">
        <button
          type="button"
          onClick={() => onInspect(image)}
          aria-label={`Inspect ${title}`}
          className="block size-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
        >
          {!imgError ? (
            <img
              src={activeSrc}
              alt={title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => {
                if (!useProxy && proxyThumb) {
                  setUseProxy(true);
                } else {
                  setImgError(true);
                }
              }}
              className="size-full object-cover"
            />
          ) : (
            <div className="size-full flex flex-col items-center justify-center gap-1.5 text-[var(--muted-foreground)] px-4 text-center">
              <ImageOff className="size-5" strokeWidth={1.5} />
              <span className="text-[11px] font-mono-code truncate max-w-full">
                Preview unavailable
              </span>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCopy(image.url || thumb, 'image URL');
          }}
          aria-label={`Copy URL for ${title}`}
          title="Copy image URL"
          className="absolute top-2 right-2 size-7 rounded-[7px] bg-[var(--background)]/90 border border-[var(--border)] flex items-center justify-center text-[var(--foreground)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <Copy className="size-3.5" strokeWidth={1.5} />
        </button>
      </div>

      <button
        type="button"
        onClick={() => onInspect(image)}
        className="px-3 py-2.5 text-left flex flex-col gap-0.5 min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-[13px] font-medium text-[var(--foreground)] truncate">
            {title}
          </span>
          {image.goldenCandidate && !excluded && (
            <Star
              className="size-3.5 text-[var(--foreground)] shrink-0"
              strokeWidth={1.75}
              aria-label="Golden reference"
            />
          )}
        </div>
        <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums truncate">
          {secondaryMeta}
        </span>
      </button>
    </article>
  );
}
