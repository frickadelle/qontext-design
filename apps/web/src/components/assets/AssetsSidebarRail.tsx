import { Globe, Image as ImageIcon, Layers, Shapes, Sparkles, Stamp } from 'lucide-react';
import type { AssetLibrarySummary, ImageCategoryId } from '../../lib/assetLibrary';
import type { BrandPhotoCluster } from '../../types/brandSystem';
import { SplitHeader, SplitSidebar } from '../PageShell';

export type AssetScope = 'all' | 'logos' | 'favicons' | 'icons' | 'images';

interface AssetsSidebarRailProps {
  summary: AssetLibrarySummary;
  clusters: BrandPhotoCluster[];
  scope: AssetScope;
  activeCategory: ImageCategoryId | 'all' | 'excluded';
  activeClusterId: string;
  onSelectScope: (scope: AssetScope) => void;
  onSelectCategory: (category: ImageCategoryId | 'all' | 'excluded') => void;
  onSelectCluster: (clusterId: string) => void;
}

export function AssetsSidebarRail({
  summary,
  clusters,
  scope,
  activeCategory,
  activeClusterId,
  onSelectScope,
  onSelectCategory,
  onSelectCluster,
}: AssetsSidebarRailProps) {
  const railItemClass = (active: boolean) =>
    `w-full h-8 px-2.5 rounded-[8px] text-left flex items-center justify-between gap-2 text-[13px] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
      active
        ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
        : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60'
    }`;

  return (
    <SplitSidebar className="hidden lg:flex">
      <SplitHeader>
        <span className="text-[13px] font-medium text-[var(--foreground)]">Assets</span>
        <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {summary.totalCount}
        </span>
      </SplitHeader>

      <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Asset library navigation">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => onSelectScope('all')}
            className={railItemClass(scope === 'all')}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Layers className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <span className="truncate">All assets</span>
            </span>
            <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {summary.totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectScope('logos')}
            className={railItemClass(scope === 'logos')}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Stamp className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <span className="truncate">Logos</span>
            </span>
            <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {summary.logoCount}
            </span>
          </button>

          {summary.faviconCount > 0 && (
            <button
              type="button"
              onClick={() => onSelectScope('favicons')}
              className={railItemClass(scope === 'favicons')}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Globe className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                <span className="truncate">Favicons</span>
              </span>
              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {summary.faviconCount}
              </span>
            </button>
          )}

          {summary.iconCount > 0 && (
            <button
              type="button"
              onClick={() => onSelectScope('icons')}
              className={railItemClass(scope === 'icons')}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Shapes className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                <span className="truncate">UI icons</span>
              </span>
              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {summary.iconCount}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectScope('images')}
            className={railItemClass(
              scope === 'images' && activeCategory === 'all' && activeClusterId === 'all'
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <ImageIcon className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <span className="truncate">Images</span>
            </span>
            <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {summary.imageCount}
            </span>
          </button>
        </div>

        {summary.categoryCounts.length > 0 && (
          <div className="space-y-1">
            <div className="px-2.5 text-[12px] text-[var(--muted-foreground)]">
              Image categories
            </div>
            <div className="space-y-0.5">
              {summary.categoryCounts.map(({ category, count }) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => onSelectCategory(category.id)}
                  className={railItemClass(scope === 'images' && activeCategory === category.id)}
                >
                  <span className="truncate">{category.label}</span>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {count}
                  </span>
                </button>
              ))}
              {summary.excludedCount > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('excluded')}
                  className={railItemClass(scope === 'images' && activeCategory === 'excluded')}
                >
                  <span className="truncate">Excluded</span>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {summary.excludedCount}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {clusters.length > 0 && (
          <div className="space-y-1">
            <div className="px-2.5 text-[12px] text-[var(--muted-foreground)]">
              Style clusters
            </div>
            <div className="space-y-0.5">
              {clusters.map((cluster) => (
                <button
                  key={cluster.id}
                  type="button"
                  onClick={() => onSelectCluster(cluster.id)}
                  className={railItemClass(scope === 'images' && activeClusterId === cluster.id)}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Sparkles className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                    <span className="truncate">{cluster.name}</span>
                  </span>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {summary.clusterCounts[cluster.id] ?? cluster.goldenReferenceIds.length}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </nav>
    </SplitSidebar>
  );
}
