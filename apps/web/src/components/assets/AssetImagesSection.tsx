import { Image as ImageIcon, LayoutGrid, ListTree, Upload } from 'lucide-react';
import {
  getImageCategoryMeta,
  type AssetLibrarySummary,
  type CategoryGroup,
  type ImageCategoryId,
} from '../../lib/assetLibrary';
import type { PhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandPhotoCluster } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { AssetClusterBanner } from './AssetClusterBanner';
import { AssetImageCard } from './AssetImageCard';

interface AssetImagesSectionProps {
  brandId?: string;
  brandName: string;
  images: BrandImageAsset[];
  filteredImages: BrandImageAsset[];
  groupedImages: CategoryGroup[];
  clusters: BrandPhotoCluster[];
  summary: AssetLibrarySummary;
  activeCategory: ImageCategoryId | 'all' | 'excluded';
  activeCluster: BrandPhotoCluster | null;
  refFilter: PhotoRefState | 'all';
  viewMode: 'grouped' | 'grid';
  searchQuery: string;
  onSelectCategory: (cat: ImageCategoryId | 'all' | 'excluded') => void;
  onClearCategoryAndCluster: () => void;
  onChangeRefFilter: (filter: PhotoRefState | 'all') => void;
  onChangeViewMode: (mode: 'grouped' | 'grid') => void;
  onResetFilters: () => void;
  onOpenUpload: () => void;
  onInspect: (imageId: string) => void;
  onCopy: (value: string, label: string) => void;
}

export function AssetImagesSection({
  brandId,
  brandName,
  images,
  filteredImages,
  groupedImages,
  clusters,
  summary,
  activeCategory,
  activeCluster,
  refFilter,
  viewMode,
  searchQuery,
  onSelectCategory,
  onClearCategoryAndCluster,
  onChangeRefFilter,
  onChangeViewMode,
  onResetFilters,
  onOpenUpload,
  onInspect,
  onCopy,
}: AssetImagesSectionProps) {
  const isUnfilteredAll = activeCategory === 'all' && !activeCluster && !searchQuery.trim();
  const showGrouped = viewMode === 'grouped' && isUnfilteredAll && groupedImages.length > 0;

  const heading = activeCluster
    ? activeCluster.name
    : activeCategory === 'excluded'
      ? 'Excluded images'
      : activeCategory !== 'all'
        ? `${getImageCategoryMeta(activeCategory).label} images`
        : 'Images';

  return (
    <section aria-labelledby="assets-images-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 id="assets-images-heading" className="text-[14px] font-medium text-[var(--foreground)] text-balance">
            {heading}
          </h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {filteredImages.length}
            {filteredImages.length !== images.length ? ` / ${images.length}` : ''}
          </span>
        </div>

        {images.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex bg-[var(--card)] border border-[var(--border)] rounded-[7px] p-[2px] gap-[2px]"
              role="group"
              aria-label="Filter by reference role"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'style', label: 'Style' },
                  { id: 'product', label: 'Product' },
                  { id: 'exclude', label: 'Excluded' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeRefFilter(opt.id)}
                  className={`px-2 py-0.5 rounded-[5px] text-[11px] transition-colors duration-150 cursor-pointer ${
                    refFilter === opt.id
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {isUnfilteredAll && (
              <div
                className="inline-flex bg-[var(--card)] border border-[var(--border)] rounded-[7px] p-[2px] gap-[2px]"
                role="group"
                aria-label="Image layout"
              >
                <button
                  type="button"
                  aria-label="Group images by category"
                  onClick={() => onChangeViewMode('grouped')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] cursor-pointer ${
                    viewMode === 'grouped'
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <ListTree className="size-3.5" strokeWidth={1.5} />
                  <span>Categorized</span>
                </button>
                <button
                  type="button"
                  aria-label="Show flat image grid"
                  onClick={() => onChangeViewMode('grid')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <LayoutGrid className="size-3.5" strokeWidth={1.5} />
                  <span>Grid</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {images.length > 0 && summary.categoryCounts.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Quick category filter">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all' && !activeCluster}
            onClick={onClearCategoryAndCluster}
            className={`px-2.5 py-1 rounded-[6px] text-[12px] border transition-colors duration-150 cursor-pointer tabular-nums ${
              activeCategory === 'all' && !activeCluster
                ? 'bg-[var(--secondary)] border-[var(--input)] text-[var(--foreground)] font-medium'
                : 'bg-transparent border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            All ({images.length})
          </button>
          {summary.categoryCounts.map(({ category, count }) => (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === category.id}
              onClick={() => onSelectCategory(category.id)}
              className={`px-2.5 py-1 rounded-[6px] text-[12px] border transition-colors duration-150 cursor-pointer tabular-nums ${
                activeCategory === category.id
                  ? 'bg-[var(--secondary)] border-[var(--input)] text-[var(--foreground)] font-medium'
                  : 'bg-transparent border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {category.label} ({count})
            </button>
          ))}
        </div>
      )}

      {activeCluster && <AssetClusterBanner cluster={activeCluster} onCopy={onCopy} />}

      {images.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-[var(--input)] bg-[var(--card)] px-6 py-12 text-center space-y-3">
          <div className="size-10 rounded-[10px] bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--muted-foreground)]">
            <ImageIcon className="size-5" strokeWidth={1.5} />
          </div>
          <div className="space-y-1">
            <h3 className="text-[14px] font-medium text-[var(--foreground)] text-balance">
              No images extracted for {brandName} yet
            </h3>
            <p className="text-[12px] text-[var(--muted-foreground)] text-pretty max-w-[44ch] mx-auto">
              Upload photos, ZIPs, or brandbooks, or paste a website URL to harvest and categorize imagery.
            </p>
          </div>
          <QButton variant="primary" size="sm" onClick={onOpenUpload}>
            <Upload className="size-3.5" strokeWidth={1.5} />
            <span>Upload or harvest images</span>
          </QButton>
        </div>
      ) : filteredImages.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] px-6 py-10 text-center space-y-2">
          <div className="text-[13px] font-medium text-[var(--foreground)]">
            No images match the current filter
          </div>
          <button
            type="button"
            onClick={onResetFilters}
            className="text-[12px] text-[var(--primary-text)] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : showGrouped ? (
        <div className="space-y-8">
          {groupedImages.map((group) => (
            <div key={group.category.id} className="space-y-3">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--border)]">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h3 className="text-[13px] font-medium text-[var(--foreground)] text-balance">
                    {group.category.label}
                  </h3>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {group.images.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCategory(group.category.id)}
                  className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer shrink-0"
                >
                  Filter
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {group.images.map((img) => (
                  <AssetImageCard
                    key={img.id}
                    brandId={brandId}
                    image={img}
                    clusters={clusters}
                    onInspect={(item) => onInspect(item.id)}
                    onCopy={onCopy}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredImages.map((img) => (
            <AssetImageCard
              key={img.id}
              brandId={brandId}
              image={img}
              clusters={clusters}
              onInspect={(item) => onInspect(item.id)}
              onCopy={onCopy}
            />
          ))}
        </div>
      )}
    </section>
  );
}
