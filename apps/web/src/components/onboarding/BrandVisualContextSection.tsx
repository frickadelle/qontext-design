import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Loader2, Plus, Tag, X } from 'lucide-react';
import {
  ASSET_CATEGORIES,
  type AssetCategoryId,
  normalizeCanonicalTag,
  normalizeCustomTagLabel,
  resolveAssetCategory,
  resolveAssetDisplayTags,
} from '../../lib/assetTaxonomy';
import { saveBrandProfile, uploadBrandSources } from '../../lib/brandApi';
import { resolvePhotoRefState, type PhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { AssetTagCombobox } from './AssetTagCombobox';
import { type ActiveUploadJob, AssetUploadModal, getUploadStageInfo } from './AssetUploadModal';

export { resolveAssetDisplayTags as resolveAssetTags };

interface BrandVisualContextSectionProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
  onSetImageRefState: (imageId: string, state: PhotoRefState) => void;
  /** Optional pre-upload hook (e.g. during onboarding) to persist unsaved profile edits before hitting `/sources`. */
  onBeforeUpload?: () => Promise<BrandSystemProfile | null | void>;
}

function resolveThumbSrc(img: { dataUri?: string; url: string }): string {
  if (img.dataUri) return img.dataUri;
  const mediaMatch = img.url.match(/(\/api\/brands\/[^/]+\/media\/[^/?#]+)$/);
  return mediaMatch ? mediaMatch[1] : img.url;
}

function isSvgOrMarkAsset(img: BrandImageAsset, tags: string[]): boolean {
  return (
    /\.svg(?:\?.*)?$|\.ico(?:\?.*)?$/i.test(img.url || '') ||
    Boolean(img.dataUri?.startsWith('data:image/svg')) ||
    tags.some((t) => t === 'Logo' || t === 'Favicon' || t === 'Icon' || t === 'Button')
  );
}

export function BrandVisualContextSection({
  profile,
  onProfileUpdated,
  onSetImageRefState,
  onBeforeUpload,
}: BrandVisualContextSectionProps) {
  const brandId = profile.id || 'finn';

  const [activeCategory, setActiveCategory] = useState<AssetCategoryId>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [uploadJob, setUploadJob] = useState<ActiveUploadJob | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [addingTagForId, setAddingTagForId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  const clusters = profile.photoClusters ?? [];
  const images = profile.images ?? [];

  useEffect(() => {
    if (!uploadJob) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, [uploadJob]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<AssetCategoryId, number>();
    counts.set('all', images.length);
    for (const img of images) {
      const cat = resolveAssetCategory(img, profile);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return counts;
  }, [images, profile]);

  const visibleCategories = useMemo(
    () =>
      ASSET_CATEGORIES.filter(
        (cat) => cat.id === 'all' || (categoryCounts.get(cat.id) ?? 0) > 0 || activeCategory === cat.id
      ),
    [categoryCounts, activeCategory]
  );

  const visibleImages = useMemo(() => {
    if (activeCategory === 'all') return images;
    return images.filter((img) => resolveAssetCategory(img, profile) === activeCategory);
  }, [activeCategory, images, profile]);

  const updateImageTags = async (imageId: string, nextDisplayTags: string[], message: string) => {
    const canonical: string[] = [];
    const custom: string[] = [];
    for (const raw of nextDisplayTags) {
      const hit = normalizeCanonicalTag(raw);
      if (hit) {
        if (!canonical.includes(hit)) canonical.push(hit);
      } else {
        const clean = normalizeCustomTagLabel(raw);
        if (clean && !custom.includes(clean)) custom.push(clean);
      }
    }

    const nextImages = images.map((img) => {
      if (img.id !== imageId) return img;
      const isOffBrand = canonical.includes('Off-brand');
      const refRole = canonical.includes('Product')
        ? ('product' as const)
        : canonical.includes('Hero') || canonical.includes('Editorial') || canonical.includes('Social')
          ? ('style' as const)
          : img.refRole;
      return {
        ...img,
        tags: canonical,
        customTags: custom.length > 0 ? custom : undefined,
        ...(isOffBrand
          ? { excluded: true, goldenCandidate: false, refRole: undefined }
          : { excluded: img.tags?.includes('Off-brand') ? false : img.excluded, refRole }),
      };
    });

    const nextProfile: BrandSystemProfile = { ...profile, images: nextImages };
    onProfileUpdated(nextProfile, message);
    void saveBrandProfile(nextProfile);
  };

  const handleAddTag = (img: BrandImageAsset, rawTag: string) => {
    const label = normalizeCustomTagLabel(rawTag);
    if (!label) return;
    const current = resolveAssetDisplayTags(img, profile);
    const next =
      label === 'Off-brand'
        ? ['Off-brand']
        : [...current.filter((t) => t !== 'Off-brand' && t !== label), label];
    void updateImageTags(img.id, next, `Tagged "${label}"`);
    setTagDraft('');
    setAddingTagForId(null);
  };

  const handleRemoveTag = (img: BrandImageAsset, tagToRemove: string) => {
    const current = resolveAssetDisplayTags(img, profile);
    const next = current.filter((t) => t !== tagToRemove);
    void updateImageTags(img.id, next, `Removed "${tagToRemove}"`);
  };

  const ingestFilesOrUrls = async (files: File[], rawUrls?: string) => {
    const parsedUrls = (rawUrls ?? '')
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    const itemCount = files.length + parsedUrls.length;
    if (itemCount === 0) return;

    const previewLabel =
      files.length > 0
        ? files.length === 1
          ? files[0].name
          : `${files.length} files (${files
              .slice(0, 2)
              .map((f) => f.name)
              .join(', ')}${files.length > 2 ? '…' : ''})`
        : `${parsedUrls.length} URL${parsedUrls.length > 1 ? 's' : ''}`;

    const estimatedSec = Math.min(28, 4 + itemCount * 2 + (parsedUrls.length > 0 ? 5 : 0));
    setNowMs(Date.now());
    setUploadJob({ itemCount, label: previewLabel, startedAt: Date.now(), estimatedSec });
    setUploadError(null);

    try {
      const persisted = onBeforeUpload ? await onBeforeUpload() : null;
      const targetBrandId = persisted?.id || brandId;
      const res = await uploadBrandSources(targetBrandId, { files, urls: parsedUrls });
      if (parsedUrls.length > 0) setUrlInput('');
      const msg = [
        res.ingested > 0 ? `${res.ingested} stored` : null,
        res.addedImages > 0 ? `${res.addedImages} categorized` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      onProfileUpdated(res.profile, msg || 'Assets updated');
      setUploadOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Asset upload failed');
      setUploadOpen(true);
    } finally {
      setUploadJob(null);
    }
  };

  const backgroundProgress = uploadJob && !uploadOpen ? getUploadStageInfo(uploadJob, nowMs) : null;

  return (
    <section id="asset-library" aria-labelledby="asset-library-heading" className="space-y-5">
      {/* Slim non-blocking progress banner when user continues in background */}
      {backgroundProgress && uploadJob && (
        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-[12.5px]">
              <span className="inline-flex items-center gap-2 font-medium text-[var(--foreground)] truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={1.75} />
                <span className="truncate">{backgroundProgress.currentStage.title}</span>
                <span className="text-[var(--muted-foreground)] font-normal truncate hidden sm:inline">
                  · {uploadJob.label}
                </span>
              </span>
              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] shrink-0 tabular-nums">
                {backgroundProgress.etaLabel}
              </span>
            </div>
            <div className="h-1 w-full rounded-full bg-[var(--secondary)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--foreground)] transition-all duration-500 ease-out"
                style={{ width: `${backgroundProgress.pct}%` }}
              />
            </div>
          </div>
          <QButton variant="outline" size="sm" onClick={() => setUploadOpen(true)}>
            <span>Details</span>
          </QButton>
        </div>
      )}

      {/* Top bar: Clean Design-System Category tabs (max 6) + Add Assets button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter assets by category">
          {visibleCategories.map((cat) => {
            const count = categoryCounts.get(cat.id) ?? 0;
            const selected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-[6px] text-[12px] transition-colors cursor-pointer tabular-nums ${
                  selected
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{cat.label}</span>
                <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">{count}</span>
              </button>
            );
          })}
        </div>

        <QButton variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
          {uploadJob ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
          ) : (
            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
          <span>{uploadJob ? 'Uploading…' : 'Add assets'}</span>
        </QButton>
      </div>

      {/* Asset Grid */}
      {visibleImages.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleImages.map((img) => {
            const thumb = resolveThumbSrc(img);
            const refState = resolvePhotoRefState(img, clusters);
            const excluded = refState === 'exclude';
            const tags = resolveAssetDisplayTags(img, profile);
            const isAdding = addingTagForId === img.id;
            const containFit = isSvgOrMarkAsset(img, tags);

            return (
              <div
                key={img.id}
                className={`relative rounded-[10px] border bg-[var(--card)] flex flex-col transition-opacity ${
                  excluded ? 'border-[var(--border)] opacity-55' : 'border-[var(--border)]'
                } ${isAdding ? 'z-20' : ''}`}
              >
                <div className="relative h-[148px] bg-[var(--surface-subtle)] overflow-hidden rounded-t-[9px] flex items-center justify-center">
                  <img
                    src={thumb}
                    alt={img.subject || img.alt || 'Brand asset'}
                    loading="lazy"
                    className={containFit ? 'max-h-[96px] max-w-[80%] object-contain p-3' : 'w-full h-full object-cover'}
                  />
                  {/* Top-right Eye toggle for include / exclude */}
                  <button
                    type="button"
                    title={excluded ? 'Include asset in Brandbook & agents' : 'Hide / exclude asset'}
                    aria-label={excluded ? 'Include asset' : 'Exclude asset'}
                    aria-pressed={!excluded}
                    onClick={() => onSetImageRefState(img.id, excluded ? 'style' : 'exclude')}
                    className={`absolute top-2 right-2 w-7 h-7 rounded-[6px] flex items-center justify-center backdrop-blur-sm border transition-colors cursor-pointer ${
                      excluded
                        ? 'bg-black/75 border-white/15 text-white/60 hover:text-white'
                        : 'bg-black/60 border-white/15 text-white hover:bg-black/80'
                    }`}
                  >
                    {excluded ? (
                      <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                    ) : (
                      <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                  </button>
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="text-[13px] font-medium text-[var(--foreground)] line-clamp-1">
                    {img.subject || img.alt || img.id}
                  </div>

                  {/* Canonical design-system placement tags + custom user tags */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tags.map((tag) => {
                      const isOffBrand = tag === 'Off-brand';
                      return (
                        <span
                          key={tag}
                          title={
                            isOffBrand
                              ? img.caution || 'Off-brand asset — excluded from Brand in Action & MCP'
                              : undefined
                          }
                          className={`inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-[5px] border text-[11px] font-medium ${
                            isOffBrand
                              ? 'bg-[#f59e0b]/10 border-[#f59e0b]/30 text-[#d97706] dark:text-[#fbbf24]'
                              : 'bg-[var(--background)] border-[var(--border)] text-[var(--foreground)]'
                          }`}
                        >
                          <span>{tag}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${tag} tag`}
                            onClick={() => handleRemoveTag(img, tag)}
                            className="w-4 h-4 rounded-[3px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" strokeWidth={2} />
                          </button>
                        </span>
                      );
                    })}

                    {isAdding ? (
                      <AssetTagCombobox
                        existingTags={tags}
                        value={tagDraft}
                        onChange={setTagDraft}
                        onSelect={(tag) => handleAddTag(img, tag)}
                        onCancel={() => {
                          setTagDraft('');
                          setAddingTagForId(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAddingTagForId(img.id);
                          setTagDraft('');
                        }}
                        className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-dashed border-[var(--border)] hover:border-[var(--input)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                      >
                        <Tag className="w-2.5 h-2.5" strokeWidth={1.75} />
                        <span>+ Tag</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] px-6 py-12 text-center space-y-3">
          <div className="text-[14px] font-medium text-[var(--foreground)]">
            {activeCategory === 'all' ? 'No assets yet' : 'No assets in this category'}
          </div>
          <p className="text-[12.5px] text-[var(--muted-foreground)] max-w-[380px] mx-auto">
            Upload photos, SVGs, favicons, UI captures, folders, ZIPs, PDFs, or harvest a URL to build the
            Asset Library for {profile.master.brandName}.
          </p>
          <div className="pt-1">
            <QButton variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Add assets</span>
            </QButton>
          </div>
        </div>
      )}

      {/* On-click Add Assets Pop-up Modal with Onboarding-style Progress */}
      {uploadOpen && (
        <AssetUploadModal
          brandName={profile.master.brandName}
          uploadJob={uploadJob}
          nowMs={nowMs}
          urlInput={urlInput}
          onChangeUrlInput={setUrlInput}
          uploadError={uploadError}
          onIngest={(files, rawUrls) => void ingestFilesOrUrls(files, rawUrls)}
          onClose={() => setUploadOpen(false)}
        />
      )}
    </section>
  );
}
