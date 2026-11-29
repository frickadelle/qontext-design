import { useState } from 'react';
import { Box, ImageOff, Star } from 'lucide-react';
import {
  getImageCategoryMeta,
  resolveAssetImageSrc,
  resolveImageCategory,
} from '../../lib/assetLibrary';
import { resolvePhotoRefState, type PhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandPhotoCluster } from '../../types/brandSystem';

interface AssetImageCardProps {
  image: BrandImageAsset;
  clusters: BrandPhotoCluster[];
  onInspect: (image: BrandImageAsset) => void;
  onSetRefState: (imageId: string, state: PhotoRefState) => void;
}

const REF_OPTIONS: { value: PhotoRefState; label: string }[] = [
  { value: 'style', label: 'Style' },
  { value: 'product', label: 'Product' },
  { value: 'exclude', label: 'Exclude' },
];

export function AssetImageCard({
  image,
  clusters,
  onInspect,
  onSetRefState,
}: AssetImageCardProps) {
  const [imgError, setImgError] = useState(false);
  const thumb = resolveAssetImageSrc(image);
  const category = getImageCategoryMeta(resolveImageCategory(image));
  const refState = resolvePhotoRefState(image, clusters);
  const excluded = refState === 'exclude';
  const isProduct = refState === 'product';
  const cluster = image.clusterId ? clusters.find((c) => c.id === image.clusterId) : undefined;
  const title = image.subject || image.alt || image.id;
  const dimensions =
    image.width && image.height ? `${image.width}×${image.height}` : null;

  return (
    <article
      className={`group rounded-[12px] border overflow-hidden bg-[var(--card)] flex flex-col transition-all ${
        excluded
          ? 'border-[var(--border)] opacity-60'
          : isProduct
            ? 'border-[var(--warning)]/35 hover:border-[var(--warning)]/60'
            : 'border-[var(--border)] hover:border-[var(--input)]'
      }`}
    >
      <button
        type="button"
        onClick={() => onInspect(image)}
        className="relative h-[160px] w-full bg-[var(--surface-subtle)] overflow-hidden text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        {!imgError ? (
          <img
            src={thumb}
            alt={title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[var(--muted-foreground)] px-3 text-center">
            <ImageOff className="w-5 h-5" strokeWidth={1.5} />
            <span className="text-[11px] font-mono-code truncate max-w-full">Preview unavailable</span>
          </div>
        )}

        <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
          <span className="px-2 py-0.5 rounded-[5px] bg-black/75 text-white font-mono-code text-[11px] backdrop-blur-xs">
            {category.label}
          </span>
          {excluded ? (
            <span className="px-2 py-0.5 rounded-[5px] bg-black/80 text-[#f28b8d] font-mono-code text-[11px]">
              Excluded
            </span>
          ) : image.goldenCandidate ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-black/80 text-[#4cc38a] font-mono-code text-[11px]">
              <Star className="w-3 h-3" strokeWidth={1.75} />
              <span>Golden</span>
            </span>
          ) : isProduct ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-black/80 text-[#e5a93c] font-mono-code text-[11px]">
              <Box className="w-3 h-3" strokeWidth={1.75} />
              <span>Product ref</span>
            </span>
          ) : null}
        </div>

        <div className="absolute top-2 right-2 flex items-center gap-1">
          {image.referenceScore !== undefined ? (
            <span className="px-2 py-0.5 rounded-[5px] bg-black/75 text-white/95 font-mono-code text-[11px] tabular-nums">
              {image.referenceScore}/10
            </span>
          ) : dimensions ? (
            <span className="px-2 py-0.5 rounded-[5px] bg-black/70 text-white/90 font-mono-code text-[11px] tabular-nums">
              {dimensions}
            </span>
          ) : null}
        </div>
      </button>

      <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5 min-w-0">
          <button
            type="button"
            onClick={() => onInspect(image)}
            className="text-left text-[13px] font-medium text-[var(--foreground)] hover:text-[var(--primary-text)] line-clamp-2 transition-colors cursor-pointer"
          >
            {title}
          </button>

          <div className="flex flex-wrap items-center gap-1">
            {cluster && (
              <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--secondary)] text-[var(--ink-secondary)] font-mono-code text-[10px] truncate max-w-[160px]">
                {cluster.name}
              </span>
            )}
            {(image.tags ?? []).slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0.5 rounded-[4px] bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] font-mono-code text-[10px]"
              >
                {tag}
              </span>
            ))}
            {!cluster && !(image.tags?.length) && dimensions && (
              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {dimensions} · {image.kind}
              </span>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label={`Reference role for ${title}`}
          className="grid grid-cols-3 gap-1 pt-2 border-t border-[var(--border)]"
        >
          {REF_OPTIONS.map((opt) => {
            const active = refState === opt.value;
            const activeClass =
              opt.value === 'style'
                ? 'bg-[var(--success)]/12 text-[var(--success)] border-[var(--success)]/35'
                : opt.value === 'product'
                  ? 'bg-[var(--warning)]/12 text-[var(--warning)] border-[var(--warning)]/35'
                  : 'bg-[var(--destructive)]/12 text-[var(--destructive)] border-[var(--destructive)]/35';
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onSetRefState(image.id, opt.value)}
                className={`px-2 py-1 rounded-[5px] border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? activeClass
                    : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </article>
  );
}
