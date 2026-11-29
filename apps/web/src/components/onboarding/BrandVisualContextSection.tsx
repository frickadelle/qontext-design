import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, FolderUp, Link2, Plus, Tag, Upload, X } from 'lucide-react';
import { saveBrandProfile, uploadBrandSources } from '../../lib/brandApi';
import { resolvePhotoRefState, type PhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandVisualContextSectionProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
  onSetImageRefState: (imageId: string, state: PhotoRefState) => void;
  /** Optional pre-upload hook (e.g. during onboarding) to persist unsaved profile edits before hitting `/sources`. */
  onBeforeUpload?: () => Promise<BrandSystemProfile | null | void>;
}

const SUGGESTED_TAGS = ['Product', 'Hero', 'Style', 'Logo', 'Icon', 'Button', 'Favicon', 'Banner'];

function resolveThumbSrc(img: { dataUri?: string; url: string }): string {
  if (img.dataUri) return img.dataUri;
  const mediaMatch = img.url.match(/(\/api\/brands\/[^/]+\/media\/[^/?#]+)$/);
  return mediaMatch ? mediaMatch[1] : img.url;
}

function normalizeTagLabel(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Derives clean semantic tags for an asset from its explicit user tags + extraction metadata
 * (`refRole`, `kind`, `role`), so every asset is automatically categorized on import.
 */
export function resolveAssetTags(img: BrandImageAsset, profile: BrandSystemProfile): string[] {
  const explicit = (img.tags ?? []).map(normalizeTagLabel).filter(Boolean);
  if (explicit.length > 0) return Array.from(new Set(explicit));

  const derived: string[] = [];
  const state = resolvePhotoRefState(img, profile.photoClusters ?? []);
  if (state === 'product' || img.kind === 'product' || img.role === 'product') derived.push('Product');
  if (img.kind === 'hero') derived.push('Hero');
  if (state === 'style' && derived.length === 0) derived.push('Style');
  if (img.kind === 'editorial' || img.role === 'lifestyle') derived.push('Style');
  if (derived.length === 0) derived.push('Asset');
  return Array.from(new Set(derived));
}

function AssetTagCombobox({
  existingTags,
  value,
  onChange,
  onSelect,
  onCancel,
}: {
  existingTags: string[];
  value: string;
  onChange: (next: string) => void;
  onSelect: (tag: string) => void;
  onCancel: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const normalizedQuery = value.trim().toLowerCase();
  const existingLower = useMemo(
    () => new Set(existingTags.map((t) => t.toLowerCase())),
    [existingTags],
  );

  const filteredSuggestions = useMemo(
    () =>
      SUGGESTED_TAGS.filter(
        (tag) =>
          !existingLower.has(tag.toLowerCase()) &&
          (!normalizedQuery || tag.toLowerCase().includes(normalizedQuery)),
      ),
    [existingLower, normalizedQuery],
  );

  const customLabel = normalizeTagLabel(value);
  const canCreateCustom =
    Boolean(customLabel) &&
    !existingLower.has(customLabel.toLowerCase()) &&
    !filteredSuggestions.some((s) => s.toLowerCase() === customLabel.toLowerCase());

  const options = useMemo(
    () => [
      ...filteredSuggestions.map((label) => ({ label, isCustom: false })),
      ...(canCreateCustom ? [{ label: customLabel, isCustom: true }] : []),
    ],
    [filteredSuggestions, canCreateCustom, customLabel],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [value]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        if (value.trim()) onSelect(value);
        else onCancel();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [value, onSelect, onCancel]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <input
        type="text"
        role="combobox"
        aria-expanded={options.length > 0}
        aria-autocomplete="list"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (options.length > 0) setActiveIndex((i) => (i + 1) % options.length);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (options.length > 0) setActiveIndex((i) => (i - 1 + options.length) % options.length);
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            const picked = options[activeIndex];
            if (picked) onSelect(picked.label);
            else if (value.trim()) onSelect(value);
          }
        }}
        placeholder="Tag…"
        className="w-28 h-6 px-2 rounded-[5px] bg-[var(--background)] border border-[var(--input)] focus:border-[var(--foreground)] text-[11px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none transition-colors"
        autoFocus
      />

      {options.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 z-30 min-w-[164px] max-h-[216px] overflow-y-auto rounded-[8px] bg-[var(--card)] border border-[var(--border)] shadow-lg p-1"
        >
          {options.map((option, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${option.isCustom ? 'custom' : 'preset'}-${option.label}`}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(option.label);
                }}
                className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-[5px] text-left text-[12px] transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--foreground)] hover:bg-[var(--secondary)]'
                }`}
              >
                {option.isCustom ? (
                  <>
                    <Plus className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" strokeWidth={2} />
                    <span className="truncate">Create &ldquo;{option.label}&rdquo;</span>
                  </>
                ) : (
                  <span className="truncate">{option.label}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function BrandVisualContextSection({
  profile,
  onProfileUpdated,
  onSetImageRefState,
  onBeforeUpload,
}: BrandVisualContextSectionProps) {
  const brandId = profile.id || 'finn';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTag, setActiveTag] = useState<string>('All');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [addingTagForId, setAddingTagForId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  const clusters = profile.photoClusters ?? [];
  const images = profile.images ?? [];

  const allTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const img of images) {
      for (const tag of resolveAssetTags(img, profile)) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [images, profile]);

  const visibleImages = useMemo(() => {
    if (activeTag === 'All') return images;
    return images.filter((img) => resolveAssetTags(img, profile).includes(activeTag));
  }, [activeTag, images, profile]);

  const updateImageTags = async (imageId: string, nextTags: string[], message: string) => {
    const cleaned = Array.from(new Set(nextTags.map(normalizeTagLabel).filter(Boolean)));
    const nextImages = images.map((img) => {
      if (img.id !== imageId) return img;
      const lower = cleaned.map((t) => t.toLowerCase());
      const refRole = lower.includes('product')
        ? ('product' as const)
        : lower.includes('style') || lower.includes('hero')
          ? ('style' as const)
          : img.refRole;
      return { ...img, tags: cleaned, refRole };
    });
    const nextProfile: BrandSystemProfile = { ...profile, images: nextImages };
    onProfileUpdated(nextProfile, message);
    void saveBrandProfile(nextProfile);
  };

  const handleAddTag = (img: BrandImageAsset, rawTag: string) => {
    const label = normalizeTagLabel(rawTag);
    if (!label) return;
    const current = resolveAssetTags(img, profile);
    if (!current.includes(label)) {
      void updateImageTags(img.id, [...current, label], `Tagged "${label}"`);
    }
    setTagDraft('');
    setAddingTagForId(null);
  };

  const handleRemoveTag = (img: BrandImageAsset, tagToRemove: string) => {
    const current = resolveAssetTags(img, profile);
    const next = current.filter((t) => t !== tagToRemove);
    void updateImageTags(img.id, next, `Removed "${tagToRemove}"`);
  };

  const ingestFilesOrUrls = async (files: File[], rawUrls?: string) => {
    const parsedUrls = (rawUrls ?? '')
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    if (files.length === 0 && parsedUrls.length === 0) return;
    setIsUploading(true);
    setUploadError(null);
    try {
      const persisted = onBeforeUpload ? await onBeforeUpload() : null;
      const targetBrandId = persisted?.id || brandId;
      const res = await uploadBrandSources(targetBrandId, { files, urls: parsedUrls });
      if (parsedUrls.length > 0) setUrlInput('');
      const msg = [
        res.ingested > 0 ? `${res.ingested} stored` : null,
        res.addedImages > 0 ? `${res.addedImages} assets added` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      onProfileUpdated(res.profile, msg || 'Assets updated');
      setUploadOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Asset upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <section
      id="asset-library"
      aria-labelledby="asset-library-heading"
      className="space-y-5"
    >
      {/* Top bar: Category/Tag filter pills + on-click Add Assets button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter assets by tag">
          <button
            type="button"
            role="tab"
            aria-selected={activeTag === 'All'}
            onClick={() => setActiveTag('All')}
            className={`h-7 px-3 rounded-[6px] text-[12px] transition-colors cursor-pointer tabular-nums ${
              activeTag === 'All'
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            All ({images.length})
          </button>
          {allTagCounts.map(([tag, count]) => (
            <button
              key={tag}
              type="button"
              role="tab"
              aria-selected={activeTag === tag}
              onClick={() => setActiveTag(tag)}
              className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-[6px] text-[12px] transition-colors cursor-pointer tabular-nums ${
                activeTag === tag
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <span>{tag}</span>
              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">{count}</span>
            </button>
          ))}
        </div>

        <QButton variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Add assets</span>
        </QButton>
      </div>

      {/* Asset Grid */}
      {visibleImages.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleImages.map((img) => {
            const thumb = resolveThumbSrc(img);
            const refState = resolvePhotoRefState(img, clusters);
            const excluded = refState === 'exclude';
            const tags = resolveAssetTags(img, profile);
            const isAdding = addingTagForId === img.id;

            return (
              <div
                key={img.id}
                className={`relative rounded-[10px] border bg-[var(--card)] flex flex-col transition-opacity ${
                  excluded ? 'border-[var(--border)] opacity-50' : 'border-[var(--border)]'
                } ${isAdding ? 'z-20' : ''}`}
              >
                <div className="relative h-[148px] bg-[var(--surface-subtle)] overflow-hidden rounded-t-[9px]">
                  <img
                    src={thumb}
                    alt={img.subject || img.alt || 'Brand asset'}
                    loading="lazy"
                    className="w-full h-full object-cover"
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

                  {/* Flexible custom tags */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-[5px] bg-[var(--background)] border border-[var(--border)] text-[11px] font-medium text-[var(--foreground)]"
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
                    ))}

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
          <div className="text-[14px] font-medium text-[var(--foreground)]">No assets yet</div>
          <p className="text-[12.5px] text-[var(--muted-foreground)] max-w-[380px] mx-auto">
            Upload images, SVGs, folders, ZIPs, PDFs, or harvest a URL to build the Asset Library for{' '}
            {profile.master.brandName}.
          </p>
          <div className="pt-1">
            <QButton variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Add assets</span>
            </QButton>
          </div>
        </div>
      )}

      {/* On-click Add Assets Pop-up Modal */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !isUploading && setUploadOpen(false)}
        >
          <div
            className="w-full max-w-[520px] rounded-[12px] bg-[var(--card)] border border-[var(--border)] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 id="asset-library-heading" className="text-[15px] font-medium text-[var(--foreground)]">
                Add assets to {profile.master.brandName}
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !isUploading && setUploadOpen(false)}
                className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = Array.from(e.dataTransfer.files ?? []);
                if (dropped.length > 0) void ingestFilesOrUrls(dropped);
              }}
              className={`rounded-[10px] border border-dashed p-6 text-center space-y-3 transition-colors ${
                isDragging
                  ? 'border-[var(--foreground)]/40 bg-[var(--secondary)]/60'
                  : 'border-[var(--input)] bg-[var(--background)]'
              }`}
            >
              <Upload className="w-5 h-5 text-[var(--muted-foreground)] mx-auto" strokeWidth={1.5} />
              <div className="text-[13px] text-[var(--foreground)]">
                {isUploading
                  ? 'Uploading & categorizing assets…'
                  : 'Drop files, folders, ZIPs, PDFs, .fig, SVGs, or fonts'}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <QButton variant="outline" size="sm" disabled={isUploading} onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  <span>Choose files</span>
                </QButton>
                <QButton variant="outline" size="sm" disabled={isUploading} onClick={() => folderInputRef.current?.click()}>
                  <FolderUp className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  <span>Choose folder</span>
                </QButton>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/svg+xml,.zip,.pdf,.fig,.html,.htm,.pptx,.docx,.json,.css,.md,.txt,.woff2,.woff,.ttf,.otf"
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                if (list.length > 0) void ingestFilesOrUrls(list);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '' } as Record<string, string>)}
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                if (list.length > 0) void ingestFilesOrUrls(list);
                e.target.value = '';
              }}
            />

            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void ingestFilesOrUrls([], urlInput);
              }}
            >
              <div className="flex-1 flex items-center gap-2 px-3 h-9 rounded-[8px] bg-[var(--background)] border border-[var(--border)]">
                <Link2 className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Or paste website / Google Drive URL to harvest…"
                  aria-label="Harvest URL"
                  className="w-full bg-transparent text-[12.5px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
                />
              </div>
              <QButton type="submit" variant="primary" size="sm" disabled={isUploading || !urlInput.trim()}>
                <span>Harvest</span>
              </QButton>
            </form>

            {uploadError && (
              <div className="text-[12px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
                {uploadError}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
