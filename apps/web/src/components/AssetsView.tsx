import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, Type } from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../data/onboardingPresets';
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
  fetchBrandProfile,
  fetchBrandSources,
  saveBrandProfile,
} from '../lib/brandApi';
import { applyPhotoRefState, type PhotoRefState } from '../lib/visualContextState';
import type {
  BrandLogoAsset,
  BrandSourceRecord,
  BrandSystemProfile,
} from '../types/brandSystem';
import { SplitHeader, SplitMain, SplitPane } from './PageShell';
import { QButton } from './QButton';
import { AssetFaviconsSection } from './assets/AssetFaviconsSection';
import { AssetIconsSection } from './assets/AssetIconsSection';
import { AssetImagesSection } from './assets/AssetImagesSection';
import { AssetInspectorModal } from './assets/AssetInspectorModal';
import { AssetLogosSection } from './assets/AssetLogosSection';
import { AssetsSidebarRail, type AssetScope } from './assets/AssetsSidebarRail';
import { AssetUploadDrawer } from './assets/AssetUploadDrawer';

interface AssetsViewProps {
  workspaceId: string;
}

function AssetsSkeleton() {
  return (
    <div className="space-y-8 animate-pulse" aria-label="Loading brand assets">
      <div className="space-y-3">
        <div className="h-4 w-24 rounded bg-[var(--secondary)]" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[172px] rounded-[10px] border border-[var(--border)] bg-[var(--card)]" />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <div className="h-4 w-28 rounded bg-[var(--secondary)]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="aspect-[16/11] rounded-[10px] border border-[var(--border)] bg-[var(--card)]" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AssetsView({ workspaceId }: AssetsViewProps) {
  const [profile, setProfile] = useState<BrandSystemProfile>(
    SAMPLE_BRAND_PROFILES['existing-brand']
  );
  const [sources, setSources] = useState<BrandSourceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [rescrapeBusy, setRescrapeBusy] = useState(false);
  const [scope, setScope] = useState<AssetScope>('all');
  const [activeCategory, setActiveCategory] = useState<ImageCategoryId | 'all' | 'excluded'>('all');
  const [activeClusterId, setActiveClusterId] = useState<string>('all');
  const [refFilter, setRefFilter] = useState<PhotoRefState | 'all'>('all');
  const [viewMode, setViewMode] = useState<'grouped' | 'grid'>('grouped');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [inspectedImageId, setInspectedImageId] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setActiveCategory('all');
    setActiveClusterId('all');
    setRefFilter('all');
    setSearchQuery('');
    setInspectedImageId(null);

    void Promise.all([fetchBrandProfile(workspaceId), fetchBrandSources(workspaceId)]).then(
      ([loaded, loadedSources]) => {
        if (!active) return;
        if (loaded) {
          setProfile(loaded);
        } else if (workspaceId === 'finn') {
          setProfile(SAMPLE_BRAND_PROFILES['existing-brand']);
        }
        setSources(loadedSources);
        setLoading(false);
      }
    );

    return () => {
      active = false;
    };
  }, [workspaceId]);

  const flashStatus = (msg: string) => {
    setStatusText(msg);
    setTimeout(() => setStatusText((curr) => (curr === msg ? null : curr)), 2600);
  };

  const persistProfile = async (next: BrandSystemProfile, message: string) => {
    setProfile(next);
    const saved = await saveBrandProfile(next);
    if (saved?.profile) setProfile(saved.profile);
    flashStatus(saved ? `${message} · saved` : message);
  };

  const handleCopy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    flashStatus(`Copied ${label}`);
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
    flashStatus('Crawling pages for images, favicons & icons…');
    try {
      const res = await extractBrandFromUrl(profile.sourceUrl, {
        brandName: profile.master.brandName,
        maxPages: 4,
      });
      if (res?.profile) {
        setProfile(res.profile);
        const imgCount = res.profile.images?.length ?? 0;
        const iconCount = res.profile.icons?.length ?? 0;
        const favCount = res.profile.favicons?.length ?? 0;
        flashStatus(`Pulled ${imgCount} images · ${favCount} favicons · ${iconCount} icons`);
      } else {
        flashStatus('Could not re-scrape site');
      }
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

  const activeHeading =
    scope === 'logos'
      ? 'Logos'
      : scope === 'favicons'
        ? 'Favicons'
        : scope === 'icons'
          ? 'UI icons'
          : activeCluster
            ? activeCluster.name
            : activeCategory === 'excluded'
              ? 'Excluded images'
              : activeCategory !== 'all'
                ? getImageCategoryMeta(activeCategory).label
                : scope === 'images'
                  ? 'Images'
                  : 'All assets';

  return (
    <SplitPane>
      <AssetsSidebarRail
        summary={summary}
        clusters={clusters}
        scope={scope}
        activeCategory={activeCategory}
        activeClusterId={activeClusterId}
        onSelectScope={selectScope}
        onSelectCategory={selectCategory}
        onSelectCluster={selectCluster}
      />

      <SplitMain>
        <SplitHeader>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-[14px] font-medium text-[var(--foreground)] truncate text-balance">
              {profile.master.brandName}
            </h1>
            <span className="text-[var(--muted-foreground)]">/</span>
            <span className="text-[13px] text-[var(--ink-secondary)] truncate">{activeHeading}</span>
            {statusText && (
              <span className="hidden md:inline-flex px-2 py-0.5 rounded-[5px] bg-[var(--secondary)] font-mono-code text-[11px] text-[var(--foreground)]">
                {statusText}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] bg-[var(--card)] border border-[var(--border)] w-[210px]">
              <Search className="size-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assets…"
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
              <Plus className="size-3.5" strokeWidth={1.75} />
              <span>Add assets</span>
            </QButton>
          </div>
        </SplitHeader>

        {/* Compact mobile scope switcher */}
        <div className="lg:hidden px-4 py-2 border-b border-[var(--border)] flex items-center gap-1.5 overflow-x-auto bg-[var(--surface-subtle)] shrink-0">
          {(['all', 'logos', 'favicons', 'icons', 'images'] as const)
            .filter((tab) =>
              tab === 'favicons' ? summary.faviconCount > 0 : tab === 'icons' ? summary.iconCount > 0 : true
            )
            .map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => selectScope(tab)}
                className={`px-2.5 py-1 rounded-[6px] text-[12px] capitalize whitespace-nowrap cursor-pointer ${
                  scope === tab && activeCategory === 'all' && activeClusterId === 'all'
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)]'
                }`}
              >
                {tab}
              </button>
            ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[1120px] mx-auto px-4 sm:px-8 py-6 space-y-10">
            {loading ? (
              <AssetsSkeleton />
            ) : (
              <>
                {uploadOpen && (
                  <AssetUploadDrawer
                    brandId={profile.id || workspaceId}
                    sources={sources}
                    onSourcesUpdated={setSources}
                    onProfileUpdated={(next, msg) => {
                      setProfile(next);
                      flashStatus(msg);
                    }}
                    onClose={() => setUploadOpen(false)}
                  />
                )}

                {(scope === 'all' || scope === 'logos') && (
                  <AssetLogosSection
                    profile={profile}
                    onCopy={handleCopy}
                    onUploadLogo={handleUploadLogo}
                  />
                )}

                {(scope === 'all' || scope === 'favicons') && (
                  <AssetFaviconsSection favicons={favicons} onCopy={handleCopy} />
                )}

                {(scope === 'all' || scope === 'icons') && (
                  <AssetIconsSection
                    icons={icons}
                    iconStyle={profile.iconStyle}
                    onCopy={handleCopy}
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
                    onCopy={handleCopy}
                  />
                )}

                {scope === 'all' && summary.fontCount > 0 && (
                  <section aria-labelledby="assets-fonts-heading" className="space-y-3">
                    <div className="flex items-baseline gap-2">
                      <Type className="size-4 text-[var(--muted-foreground)] self-center" strokeWidth={1.5} />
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
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--card)] text-[12px]"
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
                          onClick={() => handleCopy(url, 'font stylesheet URL')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--card)] hover:border-[var(--input)] font-mono-code text-[11px] text-[var(--ink-secondary)] cursor-pointer max-w-[340px] truncate"
                          title={url}
                        >
                          {url.replace(/^https?:\/\//i, '')}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      </SplitMain>

      <AssetInspectorModal
        image={inspectedImage}
        clusters={clusters}
        onClose={() => setInspectedImageId(null)}
        onCopy={handleCopy}
        onChangeCategory={handleChangeCategory}
        onSetRefState={handleSetRefState}
      />
    </SplitPane>
  );
}
