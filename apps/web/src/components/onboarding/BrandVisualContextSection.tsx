import { useEffect, useRef, useState } from 'react';
import { Box, Copy, FolderUp, Link2, Sparkles, Star, Upload } from 'lucide-react';
import { fetchBrandSources, uploadBrandSources } from '../../lib/brandApi';
import {
  formatSourceStatusLabel,
  resolvePhotoRefState,
  type PhotoRefState,
} from '../../lib/visualContextState';
import type { BrandSourceRecord, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandVisualContextSectionProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
  onSetImageRefState: (imageId: string, state: PhotoRefState) => void;
  /** Optional pre-upload hook (e.g. during onboarding) to persist unsaved profile edits before hitting `/sources`. */
  onBeforeUpload?: () => Promise<BrandSystemProfile | null | void>;
}

const REF_OPTIONS: { value: PhotoRefState; label: string }[] = [
  { value: 'style', label: 'Style Ref' },
  { value: 'product', label: 'Product Ref' },
  { value: 'exclude', label: 'Exclude' },
];

function resolveThumbSrc(img: { dataUri?: string; url: string }): string {
  if (img.dataUri) return img.dataUri;
  // Prefer same-origin relative path for qontext-core /media routes so both HTTP localhost and HTTPS Cloud Run work cleanly.
  const mediaMatch = img.url.match(/(\/api\/brands\/[^/]+\/media\/[^/?#]+)$/);
  return mediaMatch ? mediaMatch[1] : img.url;
}

export function BrandVisualContextSection({
  profile,
  onCopy,
  onProfileUpdated,
  onSetImageRefState,
  onBeforeUpload,
}: BrandVisualContextSectionProps) {
  const brandId = profile.id || 'finn';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [sources, setSources] = useState<BrandSourceRecord[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activeClusterId, setActiveClusterId] = useState<string>('all');

  useEffect(() => {
    let active = true;
    void fetchBrandSources(brandId).then((list) => {
      if (active) setSources(list);
    });
    return () => {
      active = false;
    };
  }, [brandId]);

  const clusters = profile.photoClusters ?? [];
  const images = profile.images ?? [];
  const guidelines = profile.visualGuidelines ?? [];
  const activeCluster = clusters.find((c) => c.id === activeClusterId) ?? null;

  const visibleImages = activeCluster
    ? images.filter(
        (img) =>
          img.clusterId === activeCluster.id ||
          activeCluster.goldenReferenceIds.includes(img.id) ||
          Boolean(activeCluster.productReferenceIds?.includes(img.id)) ||
          Boolean(activeCluster.styleReferenceIds?.includes(img.id))
      )
    : images;

  const activeStyleCount = images.filter((i) => resolvePhotoRefState(i, clusters) === 'style').length;
  const activeProductCount = images.filter((i) => resolvePhotoRefState(i, clusters) === 'product').length;

  const ingestFilesOrUrls = async (files: File[], rawUrls?: string) => {
    const parsedUrls = (rawUrls ?? '')
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    if (files.length === 0 && parsedUrls.length === 0) return;
    setIsUploading(true);
    setUploadError(null);
    setUploadSummary(null);
    try {
      const persisted = onBeforeUpload ? await onBeforeUpload() : null;
      const targetBrandId = persisted?.id || brandId;
      const res = await uploadBrandSources(targetBrandId, { files, urls: parsedUrls });
      setSources((prev) => [...res.sources, ...prev.filter((p) => !res.sources.some((n) => n.id === p.id))]);
      if (parsedUrls.length > 0) setUrlInput('');
      const msg = [
        res.ingested > 0 ? `${res.ingested} stored` : null,
        res.deduped > 0 ? `${res.deduped} deduped` : null,
        res.addedImages > 0 ? `${res.addedImages} photos indexed` : null,
        res.failed && res.failed > 0 ? `${res.failed} failed` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      setUploadSummary(msg || 'Sources processed');
      onProfileUpdated(res.profile, msg || 'Updated visual context');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Source upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  const clusterDonts = activeCluster
    ? activeCluster.antiSlopDonts?.length
      ? activeCluster.antiSlopDonts
      : activeCluster.avoid
    : [];

  return (
    <section
      id="visual-context"
      aria-labelledby="visual-context-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="visual-context-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
            Visual context &amp; brand sources
          </h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
            Drop images, folders, ZIPs, PDFs, .fig files, HTML, PPTX/DOCX decks, SVGs, JSON/CSS tokens, fonts, .md rules, or URLs — distilled into Style &amp; Product refs for Nano Banana and MCP.
          </p>
        </div>
        <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
          {activeStyleCount} style · {activeProductCount} product · {clusters.length} clusters
        </span>
      </div>

      {/* NotebookLM-style free multi-source dropzone */}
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
        className={`rounded-[10px] border border-dashed p-4 transition-colors ${
          isDragging
            ? 'border-[#ededed]/40 bg-[var(--secondary)]/60'
            : 'border-[var(--input)] bg-[var(--background)]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" strokeWidth={1.5} />
            <span className="text-[13px] text-[var(--foreground)]">
              {isUploading
                ? 'Harvesting assets, storing in bucket & distilling clusters…'
                : 'Drop photos, folder, ZIP, PDF, .fig, HTML, PPTX/DOCX, SVG, JSON/CSS, fonts, or .md'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <QButton variant="outline" size="sm" disabled={isUploading} onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <span>Files / ZIP / .fig</span>
            </QButton>
            <QButton variant="outline" size="sm" disabled={isUploading} onClick={() => folderInputRef.current?.click()}>
              <FolderUp className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <span>Folder</span>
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
          className="mt-3 pt-3 border-t border-[var(--border)] flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void ingestFilesOrUrls([], urlInput);
          }}
        >
          <div className="flex-1 min-w-[220px] flex items-center gap-2 px-3 h-8 rounded-[7px] bg-[var(--card)] border border-[var(--border)]">
            <Link2 className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste website, Google Drive, or direct image URLs…"
              aria-label="Brand source URLs"
              className="w-full bg-transparent text-[12px] text-[var(--foreground)] placeholder:text-[#6f6f76] outline-none"
            />
          </div>
          <QButton type="submit" variant="primary" size="sm" disabled={isUploading || !urlInput.trim()}>
            <span>Harvest URL</span>
          </QButton>
        </form>

        {(uploadSummary || uploadError) && (
          <div className={`mt-2.5 text-[12px] ${uploadError ? 'text-[#e5484d]' : 'text-[var(--ink-secondary)]'}`}>
            {uploadError ?? uploadSummary}
          </div>
        )}

        {sources.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Ingested sources">
            {sources.slice(0, 8).map((s) => {
              const badge = formatSourceStatusLabel(s);
              return (
                <span
                  key={`${s.id}-${s.status}`}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)] font-mono-code text-[11px] text-[var(--ink-secondary)]"
                  title={s.error || s.sourceUrl || s.name}
                >
                  <span className="truncate max-w-[160px] text-[var(--foreground)]">{s.name}</span>
                  <span
                    className={
                      badge.tone === 'error'
                        ? 'text-[#e5484d]'
                        : badge.tone === 'muted'
                          ? 'text-[var(--muted-foreground)]'
                          : 'text-[#34d399]'
                    }
                  >
                    {badge.text}
                  </span>
                </span>
              );
            })}
            {sources.length > 8 && (
              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] self-center">
                +{sources.length - 8} more
              </span>
            )}
          </div>
        )}

        {guidelines.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[rgba(237,237,237,0.06)] flex flex-wrap items-center gap-2">
            <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">
              Active rules
            </span>
            {guidelines.slice(0, 4).map((g, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded-[4px] bg-[var(--card)] border border-[var(--border)] text-[12px] text-[var(--ink-secondary)] truncate max-w-[280px]"
                title={g}
              >
                {g}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Style Cluster selector + Visual DNA Verification Card */}
      {clusters.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Visual style clusters">
            <button
              type="button"
              role="tab"
              aria-selected={activeClusterId === 'all'}
              onClick={() => setActiveClusterId('all')}
              className={`px-3 py-1 rounded-[6px] text-[12px] transition-colors cursor-pointer tabular-nums ${
                activeClusterId === 'all'
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              All photos ({images.length})
            </button>
            {clusters.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={activeClusterId === c.id}
                onClick={() => setActiveClusterId(c.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] text-[12px] transition-colors cursor-pointer tabular-nums ${
                  activeClusterId === c.id
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{c.name}</span>
                <span className="font-mono-code text-[var(--muted-foreground)]">{c.goldenReferenceIds.length}</span>
              </button>
            ))}
          </div>

          {activeCluster && (
            <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[13px] font-medium text-[var(--foreground)]">{activeCluster.name}</span>
                    <span className="inline-flex items-center gap-1 font-mono-code text-[12px] text-[#4cc38a] tabular-nums">
                      <Star className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{activeCluster.styleReferenceIds?.length ?? activeCluster.goldenReferenceIds.length} style</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-code text-[12px] text-[#e5a93c] tabular-nums">
                      <Box className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{activeCluster.productReferenceIds?.length ?? 0} product</span>
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--ink-secondary)] mt-1">{activeCluster.summary}</p>
                </div>
                {activeCluster.nanoBananaPrompt && (
                  <QButton
                    variant="outline"
                    size="sm"
                    onClick={() => onCopy(activeCluster.nanoBananaPrompt, `${activeCluster.name} prompt`)}
                  >
                    <Copy className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                    <span>Copy Nano Banana prompt</span>
                  </QButton>
                )}
              </div>

              {/* Visual DNA: Signature Palette Swatches + Optics + Lighting/Color + Anti-Slop Don'ts */}
              {activeCluster.signaturePalette && activeCluster.signaturePalette.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" aria-label="Cluster signature palette">
                  <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">Palette</span>
                  {activeCluster.signaturePalette.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onCopy(hex, hex)}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] bg-[var(--card)] border border-[var(--border)] hover:border-[rgba(237,237,237,0.24)] font-mono-code text-[12px] text-[var(--foreground)] transition-colors cursor-pointer"
                      title={`Copy ${hex}`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-[var(--border)] shrink-0"
                        style={{ backgroundColor: hex }}
                      />
                      <span>{hex}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 text-[12px] font-mono-code text-[var(--ink-secondary)]">
                {activeCluster.mediumAndOptics && (
                  <span className="px-2 py-0.5 rounded-[4px] bg-[var(--card)] text-[var(--foreground)]">
                    Optics: {activeCluster.mediumAndOptics}
                  </span>
                )}
                {activeCluster.lighting && (
                  <span className="px-2 py-0.5 rounded-[4px] bg-[var(--card)]">Light: {activeCluster.lighting}</span>
                )}
                {activeCluster.color && (
                  <span className="px-2 py-0.5 rounded-[4px] bg-[var(--card)]">Color: {activeCluster.color}</span>
                )}
                {clusterDonts.length > 0 && (
                  <span className="px-2 py-0.5 rounded-[4px] bg-[#2a1c1d] border border-[#e5484d]/25 text-[#f28b8d]">
                    Avoid: {clusterDonts.slice(0, 4).join(' · ')}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fallback shared photoStyle summary when no separate clusters exist yet */}
      {clusters.length === 0 && profile.photoStyle?.summary && (
        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--foreground)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <span>Distilled photo style</span>
            </div>
            <p className="text-[12px] text-[var(--ink-secondary)]">{profile.photoStyle.summary}</p>
          </div>
          {profile.photoStyle.generationPrompt && (
            <QButton
              variant="outline"
              size="sm"
              onClick={() => onCopy(profile.photoStyle!.generationPrompt, 'photo style prompt')}
            >
              <Copy className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <span>Copy prompt</span>
            </QButton>
          )}
        </div>
      )}

      {/* Verification-first reference grid with 1-click Style Ref / Product Ref / Exclude curation */}
      {visibleImages.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleImages.slice(0, 12).map((img) => {
            const thumb = resolveThumbSrc(img);
            const refState = resolvePhotoRefState(img, clusters);
            const excluded = refState === 'exclude';
            const isProductRef = refState === 'product';
            return (
              <div
                key={img.id}
                className={`rounded-[10px] border overflow-hidden bg-[var(--background)] flex flex-col transition-opacity ${
                  excluded
                    ? 'border-[rgba(237,237,237,0.05)] opacity-55'
                    : isProductRef
                      ? 'border-[#f5b942]/30'
                      : 'border-[var(--border)]'
                }`}
              >
                <div className="relative h-[132px] bg-[var(--sidebar)]">
                  <img
                    src={thumb}
                    alt={img.subject || img.alt || 'Brand reference'}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    {excluded ? (
                      <span className="px-2 py-0.5 rounded-[4px] bg-black/80 text-[#f28b8d] font-mono-code text-[11px]">
                        Excluded
                      </span>
                    ) : isProductRef ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-black/80 text-[#e5a93c] font-mono-code text-[11px]">
                        <Box className="w-3 h-3" strokeWidth={1.5} />
                        <span>Product ref</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-black/80 text-[#4cc38a] font-mono-code text-[11px]">
                        {img.goldenCandidate && <Star className="w-3 h-3" strokeWidth={1.5} />}
                        <span>{img.goldenCandidate ? 'Golden style ref' : 'Style ref'}</span>
                      </span>
                    )}
                  </div>
                  {img.referenceScore !== undefined && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-[4px] bg-black/75 text-white/90 font-mono-code text-[11px] tabular-nums">
                      {img.referenceScore}/10
                    </span>
                  )}
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--foreground)] line-clamp-2">
                      {img.subject || img.alt || img.id}
                    </div>
                    {img.anchorObjects?.length ? (
                      <div className="text-[12px] text-[var(--muted-foreground)] mt-1 truncate">
                        {img.anchorObjects.join(' · ')}
                      </div>
                    ) : null}
                  </div>
                  <div
                    role="group"
                    aria-label={`Reference role for ${img.subject || img.alt || img.id}`}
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
                          onClick={() => onSetImageRefState(img.id, opt.value)}
                          className={`px-2 py-1 rounded-[4px] border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? activeClass
                              : 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] px-4 py-6 text-center text-[13px] text-[var(--muted-foreground)]">
          No reference photos yet. Drop images, a folder, ZIP, PDF, .md rules, or paste a website URL above to build visual style clusters.
        </div>
      )}
    </section>
  );
}
