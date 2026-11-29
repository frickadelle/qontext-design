import { useEffect, useMemo, useState } from 'react';
import {
  Globe,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  Stamp,
} from 'lucide-react';
import {
  extractBrandFavicons,
  filterBrandImages,
  getImageCategoryMeta,
  groupImagesByCategory,
  summarizeBrandAssets,
  updateImageCategory,
  type ImageCategoryId,
  type LogoSlotKey,
} from '../lib/assetLibrary';
import {
  extractBrandFromUrl,
  fetchBrandSources,
  saveBrandProfile,
} from '../lib/brandApi';
import { applyPhotoRefState, type PhotoRefState } from '../lib/visualContextState';
import type {
  BrandLogoAsset,
  BrandSourceRecord,
  BrandSystemProfile,
} from '../types/brandSystem';
import { QButton } from './QButton';
import { AssetFaviconsSection } from './assets/AssetFaviconsSection';
import { AssetIconsSection } from './assets/AssetIconsSection';
import { AssetImagesSection } from './assets/AssetImagesSection';
import { AssetInspectorModal } from './assets/AssetInspectorModal';
import { AssetLogosSection } from './assets/AssetLogosSection';
import { AssetUploadDrawer } from './assets/AssetUploadDrawer';

export type AssetScope = 'all' | 'logos' | 'favicons' | 'icons' | 'images';

interface AssetsViewProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
}

export default function AssetsView({
  profile,
  onCopy,
  onProfileUpdated,
}: AssetsViewProps) {
  const brandId = profile.id || 'finn';
  const [sources, setSources] = useState<BrandSourceRecord[]>([]);
  const [sourcesLoadedFor, setSourcesLoadedFor] = useState<string | null>(null);
  const [rescrapeBusy, setRescrapeBusy] = useState(false);
  const [scope, setScope] = useState<AssetScope>('all');
  const [activeCategory, setActiveCategory] = useState<ImageCategoryId | 'all' | 'excluded'>('all');
  const [activeClusterId, setActiveClusterId] = useState<string>('all');
  const [refFilter, setRefFilter] = useState<PhotoRefState | 'all'>('all');
  const [viewMode, setViewMode] = useState<'grouped' | 'grid'>('grouped');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [inspectedImageId, setInspectedImageId] = useState<string | null>(null);

  // Lazily fetch brand sources when opening the upload drawer so tab switches stay instant.
  useEffect(() => {
    if (!uploadOpen || sourcesLoadedFor === brandId) return;
    let active = true;
    void fetchBrandSources(brandId).then((loaded) => {
      if (!active) return;
      setSources(loaded);
      setSourcesLoadedFor(brandId);
    });
    return () => {
      active = false;
    };
  }, [uploadOpen, brandId, sourcesLoadedFor]);

  const persistProfile = async (next: BrandSystemProfile, message: string) => {
    onProfileUpdated(next, message);
    const saved = await saveBrandProfile(next);
    if (saved?.profile) {
      onProfileUpdated(saved.profile, `${message} · saved`);
    }
  };

  const handleUploadLogo = (slot: LogoSlotKey, asset: BrandLogoAsset) => {
    const nextLogos = { ...(profile.logos ?? {}), [slot]: asset };
    void persistProfile({ ...profile, logos: nextLogos }, 'Updated logo');
  };

  const handleSetRefState = (imageId: string, nextState: PhotoRefState) => {
    const next = applyPhotoRefState(profile, imageId, nextState);
    const label =
      nextState === 'product'
        ? 'Marked as Product Ref'
        : nextState === 'style'
          ? 'Marked as Style Ref'
          : 'Excluded image';
    void persistProfile(next, label);
  };

  const handleChangeCategory = (imageId: string, nextCategory: ImageCategoryId) => {
    const next = updateImageCategory(profile, imageId, nextCategory);
    void persistProfile(next, `Category → ${getImageCategoryMeta(nextCategory).label}`);
  };

  const handleRescrapeAssets = async () => {
    if (!profile.sourceUrl || rescrapeBusy) return;
    setRescrapeBusy(true);
    onProfileUpdated(profile, 'Crawling pages for images, favicons & icons…');
    try {
      const res = await extractBrandFromUrl(profile.sourceUrl, {
        brandName: profile.master.brandName,
        maxPages: 4,
      });
      if (res?.profile) {
        const imgCount = res.profile.images?.length ?? 0;
        const iconCount = res.profile.icons?.length ?? 0;
        const favCount = res.profile.favicons?.length ?? 0;
        onProfileUpdated(
          res.profile,
          `Pulled ${imgCount} images · ${favCount} favicons · ${iconCount} icons`
        );
      } else {
        onProfileUpdated(profile, 'Could not re-scrape site');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not re-scrape site';
      onProfileUpdated(profile, msg);
    } finally {
      setRescrapeBusy(false);
    }
  };

  const images = profile.images ?? [];
  const favicons = useMemo(() => extractBrandFavicons(profile), [profile]);
  const icons = profile.icons ?? [];
  const clusters = profile.photoClusters ?? [];
  const summary = useMemo(() => summarizeBrandAssets(profile), [profile]);

  const filteredImages = useMemo(
    () =>
      filterBrandImages(images, clusters, {
        category: activeCategory,
        clusterId: activeClusterId,
        refState: refFilter,
        query: searchQuery,
      }),
    [images, clusters, activeCategory, activeClusterId, refFilter, searchQuery]
  );

  const groupedImages = useMemo(() => groupImagesByCategory(filteredImages), [filteredImages]);
  const activeCluster = clusters.find((c) => c.id === activeClusterId) ?? null;
  const inspectedImage = inspectedImageId
    ? images.find((img) => img.id === inspectedImageId) ?? null
    : null;

  const selectScope = (nextScope: AssetScope) => {
    setScope(nextScope);
    setActiveCategory('all');
    setActiveClusterId('all');
  };

  const selectCategory = (cat: ImageCategoryId | 'all' | 'excluded') => {
    setScope('images');
    setActiveCategory(cat);
    setActiveClusterId('all');
  };

  const selectCluster = (clusterId: string) => {
    setScope('images');
    setActiveClusterId(clusterId);
    setActiveCategory('all');
  };

  const scopeTabs: { id: AssetScope; label: string; count: number; icon: typeof Layers }[] = [
    { id: 'all', label: 'All', count: summary.totalCount, icon: Layers },
    { id: 'logos', label: 'Logos', count: summary.logoCount, icon: Stamp },
    ...(summary.faviconCount > 0
      ? [{ id: 'favicons' as const, label: 'Favicons', count: summary.faviconCount, icon: Globe }]
      : []),
    ...(summary.iconCount > 0
      ? [{ id: 'icons' as const, label: 'UI icons', count: summary.iconCount, icon: Shapes }]
      : []),
    { id: 'images', label: 'Images', count: summary.imageCount, icon: ImageIcon },
  ];

  return (
    <section id="asset-library" aria-label={`${profile.master.brandName} asset library`} className="space-y-6">
      {profile.deepCrawlStatus === 'crawling' && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[12.5px] text-[var(--ink-secondary)]"
        >
          <RefreshCw className="size-3.5 shrink-0 animate-spin text-[var(--muted-foreground)]" strokeWidth={1.75} />
          <span>
            Deep-crawling 5 site levels in the background for more images, icons &amp; brand knowledge…
          </span>
        </div>
      )}

      {/* Toolbar: Scope tabs + Search + Re-scrape + Add assets */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Asset type">
            {scopeTabs.map((tab) => {
              const Icon = tab.icon;
              const active =
                scope === tab.id &&
                (tab.id !== 'images' || (activeCategory === 'all' && activeClusterId === 'all'));
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectScope(tab.id)}
                  className={`inline-flex items-center gap-2 h-8 px-3 rounded-[8px] text-[13px] transition-colors duration-150 cursor-pointer tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                    active
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
                  }`}
                >
                  <Icon className="size-3.5 shrink-0" strokeWidth={1.5} />
                  <span>{tab.label}</span>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 h-8 px-3 rounded-[8px] bg-[var(--card)] border border-[var(--border)] focus-within:border-[var(--input)] w-[180px] sm:w-[208px]">
              <Search className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                aria-label="Search brand assets"
                className="w-full bg-transparent text-[12px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
              />
            </div>

            {profile.sourceUrl && (
              <QButton
                variant="outline"
                size="sm"
                disabled={rescrapeBusy}
                onClick={() => void handleRescrapeAssets()}
                title={`Re-scrape ${profile.sourceUrl} for all images, favicons, and icons`}
              >
                <RefreshCw
                  className={`size-3.5 ${rescrapeBusy ? 'animate-spin' : ''}`}
                  strokeWidth={1.5}
                />
                <span className="hidden sm:inline">{rescrapeBusy ? 'Scraping…' : 'Re-scrape'}</span>
              </QButton>
            )}

            <QButton
              variant={uploadOpen ? 'outline' : 'primary'}
              size="sm"
              onClick={() => setUploadOpen((v) => !v)}
            >
              <Plus className="size-3.5" strokeWidth={1.5} />
              <span>Add assets</span>
            </QButton>
          </div>
        </div>

        {/* Style cluster quick-filters when clusters exist */}
        {clusters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-[var(--muted-foreground)] mr-1">Style clusters</span>
            {clusters.map((cluster) => {
              const active = scope === 'images' && activeClusterId === cluster.id;
              return (
                <button
                  key={cluster.id}
                  type="button"
                  onClick={() =>
                    active ? selectScope('all') : selectCluster(cluster.id)
                  }
                  className={`inline-flex items-center gap-2 h-7 px-2.5 rounded-[6px] border text-[12px] transition-colors duration-150 cursor-pointer tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                    active
                      ? 'bg-[var(--secondary)] border-[var(--input)] text-[var(--foreground)] font-medium'
                      : 'bg-[var(--card)] border-[var(--border)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:border-[var(--input)]'
                  }`}
                >
                  <span>{cluster.name}</span>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                    {summary.clusterCounts[cluster.id] ?? cluster.goldenReferenceIds.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {uploadOpen && (
        <AssetUploadDrawer
          brandId={brandId}
          sources={sources}
          onSourcesUpdated={setSources}
          onProfileUpdated={(next, msg) => onProfileUpdated(next, msg)}
          onClose={() => setUploadOpen(false)}
        />
      )}

      <div className="space-y-10">
        {(scope === 'all' || scope === 'logos') && (
          <AssetLogosSection
            profile={profile}
            onCopy={onCopy}
            onUploadLogo={handleUploadLogo}
          />
        )}

        {(scope === 'all' || scope === 'favicons') && (
          <AssetFaviconsSection favicons={favicons} onCopy={onCopy} />
        )}

        {(scope === 'all' || scope === 'icons') && (
          <AssetIconsSection
            icons={icons}
            iconStyle={profile.iconStyle}
            onCopy={onCopy}
          />
        )}

        {(scope === 'all' || scope === 'images') && (
          <AssetImagesSection
            brandName={profile.master.brandName}
            images={images}
            filteredImages={filteredImages}
            groupedImages={groupedImages}
            clusters={clusters}
            summary={summary}
            activeCategory={activeCategory}
            activeCluster={activeCluster}
            refFilter={refFilter}
            viewMode={viewMode}
            searchQuery={searchQuery}
            onSelectCategory={selectCategory}
            onClearCategoryAndCluster={() => {
              setActiveCategory('all');
              setActiveClusterId('all');
            }}
            onChangeRefFilter={setRefFilter}
            onChangeViewMode={setViewMode}
            onResetFilters={() => {
              setActiveCategory('all');
              setActiveClusterId('all');
              setRefFilter('all');
              setSearchQuery('');
            }}
            onOpenUpload={() => setUploadOpen(true)}
            onInspect={setInspectedImageId}
            onCopy={onCopy}
          />
        )}

        {scope === 'all' && summary.fontCount > 0 && (
          <section aria-labelledby="assets-fonts-heading" className="space-y-3">
            <div className="flex items-baseline gap-2">
              <h2 id="assets-fonts-heading" className="text-[14px] font-medium text-[var(--foreground)] text-balance">
                Brand fonts
              </h2>
              <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
                {summary.fontCount}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(profile.fontAssets ?? []).map((font) => (
                <span
                  key={font.id}
                  className="inline-flex items-center gap-2 h-8 px-3 rounded-[8px] border border-[var(--border)] bg-[var(--card)] text-[12px]"
                >
                  <span className="font-medium text-[var(--foreground)]">{font.family}</span>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {font.weight} · {font.format}
                  </span>
                </span>
              ))}
              {(profile.fontStylesheetUrls ?? []).map((url) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => onCopy(url, 'font stylesheet URL')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] border border-[var(--border)] bg-[var(--card)] hover:border-[var(--input)] font-mono-code text-[11px] text-[var(--ink-secondary)] transition-colors duration-150 cursor-pointer max-w-[340px] truncate"
                  title={url}
                >
                  {url.replace(/^https?:\/\//i, '')}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      <AssetInspectorModal
        image={inspectedImage}
        clusters={clusters}
        onClose={() => setInspectedImageId(null)}
        onCopy={onCopy}
        onChangeCategory={handleChangeCategory}
        onSetRefState={handleSetRefState}
      />
    </section>
  );
}
