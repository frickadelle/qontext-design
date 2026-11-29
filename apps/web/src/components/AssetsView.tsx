import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Type } from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../data/onboardingPresets';
import {
  filterBrandImages,
  getImageCategoryMeta,
  groupImagesByCategory,
  summarizeBrandAssets,
  updateImageCategory,
  type ImageCategoryId,
  type LogoSlotKey,
} from '../lib/assetLibrary';
import {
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
import { AssetImagesSection } from './assets/AssetImagesSection';
import { AssetInspectorModal } from './assets/AssetInspectorModal';
import { AssetLogosSection } from './assets/AssetLogosSection';
import { AssetsSidebarRail, type AssetScope } from './assets/AssetsSidebarRail';
import { AssetUploadDrawer } from './assets/AssetUploadDrawer';

interface AssetsViewProps {
  workspaceId: string;
}

export default function AssetsView({ workspaceId }: AssetsViewProps) {
  const [profile, setProfile] = useState<BrandSystemProfile>(
    SAMPLE_BRAND_PROFILES['existing-brand']
  );
  const [sources, setSources] = useState<BrandSourceRecord[]>([]);
  const [loading, setLoading] = useState(true);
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
    setTimeout(() => setStatusText((curr) => (curr === msg ? null : curr)), 2400);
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

  const images = profile.images ?? [];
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
      : activeCluster
        ? activeCluster.name
        : activeCategory === 'excluded'
          ? 'Excluded images'
          : activeCategory !== 'all'
            ? getImageCategoryMeta(activeCategory).label
            : scope === 'images'
              ? 'All images'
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
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[14px] font-medium text-[var(--foreground)] truncate">
              {profile.master.brandName}
            </h1>
            <span className="text-[var(--muted-foreground)]">/</span>
            <span className="text-[13px] text-[var(--ink-secondary)] truncate">{activeHeading}</span>
            {statusText && (
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-[5px] bg-[var(--secondary)] font-mono-code text-[11px] text-[var(--foreground)]">
                {statusText}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] bg-[var(--card)] border border-[var(--border)] w-[220px]">
              <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assets, tags…"
                aria-label="Search brand assets"
                className="w-full bg-transparent text-[12px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
              />
            </div>

            <QButton
              variant={uploadOpen ? 'outline' : 'primary'}
              size="sm"
              onClick={() => setUploadOpen((v) => !v)}
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Add assets</span>
            </QButton>
          </div>
        </SplitHeader>

        {/* Mobile category bar */}
        <div className="lg:hidden px-4 py-2 border-b border-[var(--border)] flex items-center gap-1.5 overflow-x-auto bg-[var(--surface-subtle)] shrink-0">
          {(['all', 'logos', 'images'] as const).map((tab) => (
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
          {summary.categoryCounts.map(({ category, count }) => (
            <button
              key={category.id}
              type="button"
              onClick={() => selectCategory(category.id)}
              className={`px-2.5 py-1 rounded-[6px] text-[12px] whitespace-nowrap cursor-pointer ${
                scope === 'images' && activeCategory === category.id
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                  : 'text-[var(--muted-foreground)]'
              }`}
            >
              {category.label} ({count})
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[1120px] mx-auto px-4 sm:px-8 py-6 space-y-8">
            {loading ? (
              <div className="py-16 text-center text-[13px] text-[var(--muted-foreground)]">
                Loading brand assets…
              </div>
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
                    onSetRefState={handleSetRefState}
                    onCopy={handleCopy}
                  />
                )}

                {scope === 'all' && summary.fontCount > 0 && (
                  <section aria-labelledby="assets-fonts-heading" className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                      <h2 id="assets-fonts-heading" className="text-[14px] font-medium text-[var(--foreground)]">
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
                          <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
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
