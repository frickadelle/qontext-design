import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FolderUp, Link2, Sparkles, Upload, X } from 'lucide-react';
import { fetchBrandSources, uploadBrandSources } from '../../lib/brandApi';
import type { BrandSourceRecord, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandVisualContextSectionProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
  onToggleExcludeImage: (imageId: string) => void;
}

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
  onToggleExcludeImage,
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
  const activeCluster = clusters.find((c) => c.id === activeClusterId) ?? null;

  const visibleImages = activeCluster
    ? images.filter(
        (img) =>
          img.clusterId === activeCluster.id ||
          activeCluster.goldenReferenceIds.includes(img.id)
      )
    : images;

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
      const res = await uploadBrandSources(brandId, { files, urls: parsedUrls });
      setSources((prev) => [...res.sources, ...prev.filter((p) => !res.sources.some((n) => n.id === p.id))]);
      if (parsedUrls.length > 0) setUrlInput('');
      const msg = [
        res.ingested > 0 ? `${res.ingested} stored` : null,
        res.deduped > 0 ? `${res.deduped} deduped` : null,
        res.addedImages > 0 ? `${res.addedImages} photos indexed` : null,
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

  return (
    <section
      id="visual-context"
      aria-labelledby="visual-context-heading"
      className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="visual-context-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
            Visual context &amp; brand sources
          </h2>
          <p className="text-[12px] text-[#85858b] mt-0.5">
            Drop images, folders, ZIPs, PDFs, SVGs, or paste URLs — stored in GCS, deduplicated, clustered, and indexed in Brand RAG.
          </p>
        </div>
        <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
          {images.filter((i) => !i.excluded).length} active refs · {clusters.length} clusters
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
            ? 'border-[#ededed]/40 bg-[#232325]/60'
            : 'border-[rgba(237,237,237,0.14)] bg-[#141415]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="w-4 h-4 text-[#a1a1a6] shrink-0" strokeWidth={1.5} />
            <span className="text-[13px] text-[#ededed]">
              {isUploading ? 'Uploading to bucket & distilling clusters…' : 'Drop photos, a folder, ZIP, PDF, or SVG here'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <QButton
              variant="outline"
              size="sm"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
              <span>Files / ZIP</span>
            </QButton>
            <QButton
              variant="outline"
              size="sm"
              disabled={isUploading}
              onClick={() => folderInputRef.current?.click()}
            >
              <FolderUp className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
              <span>Folder</span>
            </QButton>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/svg+xml,.zip,.pdf"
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
          className="mt-3 pt-3 border-t border-[rgba(237,237,237,0.08)] flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void ingestFilesOrUrls([], urlInput);
          }}
        >
          <div className="flex-1 min-w-[220px] flex items-center gap-2 px-3 h-8 rounded-[7px] bg-[#19191b] border border-[rgba(237,237,237,0.10)]">
            <Link2 className="w-3.5 h-3.5 text-[#85858b] shrink-0" strokeWidth={1.5} />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste website, Figma, or direct image URLs…"
              aria-label="Brand source URLs"
              className="w-full bg-transparent text-[12px] text-[#ededed] placeholder:text-[#6f6f76] outline-none"
            />
          </div>
          <QButton type="submit" variant="primary" size="sm" disabled={isUploading || !urlInput.trim()}>
            <span>Add URL</span>
          </QButton>
        </form>

        {(uploadSummary || uploadError) && (
          <div className={`mt-2.5 text-[12px] ${uploadError ? 'text-[#e5484d]' : 'text-[#a1a1a6]'}`}>
            {uploadError ?? uploadSummary}
          </div>
        )}

        {sources.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sources.slice(0, 8).map((s) => (
              <span
                key={`${s.id}-${s.status}`}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] font-mono-code text-[11px] text-[#a1a1a6]"
              >
                <span className="truncate max-w-[160px]">{s.name}</span>
                <span className={s.status === 'deduped' ? 'text-[#85858b]' : 'text-[#34d399]'}>
                  {s.status}
                </span>
              </span>
            ))}
            {sources.length > 8 && (
              <span className="font-mono-code text-[11px] text-[#85858b] self-center">
                +{sources.length - 8} more
              </span>
            )}
          </div>
        )}
      </div>

      {/* Style Cluster selector + Nano Banana Prompt */}
      {clusters.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Visual style clusters">
            <button
              type="button"
              role="tab"
              aria-selected={activeClusterId === 'all'}
              onClick={() => setActiveClusterId('all')}
              className={`px-2.5 py-1 rounded-[6px] text-[12px] transition-colors cursor-pointer ${
                activeClusterId === 'all'
                  ? 'bg-[#232325] text-[#ededed] font-medium'
                  : 'text-[#85858b] hover:text-[#ededed]'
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
                className={`px-2.5 py-1 rounded-[6px] text-[12px] transition-colors cursor-pointer ${
                  activeClusterId === c.id
                    ? 'bg-[#232325] text-[#ededed] font-medium'
                    : 'text-[#85858b] hover:text-[#ededed]'
                }`}
              >
                {c.name} ({c.goldenReferenceIds.length} ★)
              </button>
            ))}
          </div>

          {activeCluster && (
            <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-[13px] font-medium text-[#ededed]">{activeCluster.name}</div>
                  <p className="text-[12px] text-[#a1a1a6] mt-0.5">{activeCluster.summary}</p>
                </div>
                {activeCluster.nanoBananaPrompt && (
                  <QButton
                    variant="outline"
                    size="sm"
                    onClick={() => onCopy(activeCluster.nanoBananaPrompt, `${activeCluster.name} prompt`)}
                  >
                    <Copy className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
                    <span>Copy Nano Banana prompt</span>
                  </QButton>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-code text-[#a1a1a6]">
                {activeCluster.lighting && <span className="px-2 py-0.5 rounded bg-[#19191b]">Light: {activeCluster.lighting}</span>}
                {activeCluster.color && <span className="px-2 py-0.5 rounded bg-[#19191b]">Color: {activeCluster.color}</span>}
                {activeCluster.avoid.length > 0 && (
                  <span className="px-2 py-0.5 rounded bg-[#19191b] text-[#e5484d]">
                    Avoid: {activeCluster.avoid.slice(0, 3).join(' · ')}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fallback shared photoStyle summary when no separate clusters exist yet */}
      {clusters.length === 0 && profile.photoStyle?.summary && (
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#ededed]">
              <Sparkles className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
              <span>Distilled photo style</span>
            </div>
            <p className="text-[12px] text-[#a1a1a6]">{profile.photoStyle.summary}</p>
          </div>
          {profile.photoStyle.generationPrompt && (
            <QButton
              variant="outline"
              size="sm"
              onClick={() => onCopy(profile.photoStyle!.generationPrompt, 'photo style prompt')}
            >
              <Copy className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
              <span>Copy prompt</span>
            </QButton>
          )}
        </div>
      )}

      {/* Verification-first reference grid (Keep / Exclude toggle) */}
      {visibleImages.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleImages.slice(0, 12).map((img) => {
            const thumb = resolveThumbSrc(img);
            const excluded = Boolean(img.excluded);
            return (
              <div
                key={img.id}
                className={`rounded-[10px] border overflow-hidden bg-[#141415] flex flex-col transition-opacity ${
                  excluded
                    ? 'border-[rgba(237,237,237,0.05)] opacity-55'
                    : 'border-[rgba(237,237,237,0.10)]'
                }`}
              >
                <div className="relative h-[132px] bg-[#0f0f10]">
                  <img
                    src={thumb}
                    alt={img.subject || img.alt || 'Brand reference'}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    {img.goldenCandidate && !excluded && (
                      <span className="px-1.5 py-0.5 rounded bg-black/75 text-[#34d399] font-mono-code text-[10px]">
                        ★ Golden
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-black/75 text-[#ededed] font-mono-code text-[10px]">
                      {img.role ?? img.kind}
                    </span>
                  </div>
                  {img.referenceScore !== undefined && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[#a1a1a6] font-mono-code text-[10px] tabular-nums">
                      {img.referenceScore}/10
                    </span>
                  )}
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-[12.5px] font-medium text-[#ededed] line-clamp-2">
                      {img.subject || img.alt || img.id}
                    </div>
                    {img.anchorObjects?.length ? (
                      <div className="text-[11px] text-[#85858b] mt-1 truncate">
                        {img.anchorObjects.join(' · ')}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-[rgba(237,237,237,0.06)]">
                    <span className="font-mono-code text-[10.5px] text-[#85858b]">
                      {excluded ? 'Excluded from MCP/RAG' : 'Active reference'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleExcludeImage(img.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer ${
                        excluded
                          ? 'bg-[#232325] text-[#ededed] hover:bg-[#323236]'
                          : 'bg-[#19191b] text-[#a1a1a6] hover:text-[#ededed] border border-[rgba(237,237,237,0.10)]'
                      }`}
                    >
                      {excluded ? (
                        <>
                          <Check className="w-3 h-3" strokeWidth={1.5} />
                          <span>Keep</span>
                        </>
                      ) : (
                        <>
                          <X className="w-3 h-3" strokeWidth={1.5} />
                          <span>Exclude</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.06)] px-4 py-6 text-center text-[12.5px] text-[#85858b]">
          No reference photos yet. Drop images, a folder, ZIP, or brand PDF above to build visual style clusters for Nano Banana, video, and coding agents.
        </div>
      )}
    </section>
  );
}
