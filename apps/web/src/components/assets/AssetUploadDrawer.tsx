import { useRef, useState } from 'react';
import { FolderUp, Link2, Loader2, Upload, X } from 'lucide-react';
import { uploadBrandSources } from '../../lib/brandApi';
import { formatSourceStatusLabel } from '../../lib/visualContextState';
import type { BrandSourceRecord, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface AssetUploadDrawerProps {
  brandId: string;
  sources: BrandSourceRecord[];
  onSourcesUpdated: (sources: BrandSourceRecord[]) => void;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
  onClose: () => void;
}

export function AssetUploadDrawer({
  brandId,
  sources,
  onSourcesUpdated,
  onProfileUpdated,
  onClose,
}: AssetUploadDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ingest = async (files: File[], rawUrls?: string) => {
    const parsedUrls = (rawUrls ?? '')
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    if (files.length === 0 && parsedUrls.length === 0) return;
    setIsUploading(true);
    setError(null);
    setSummary(null);
    try {
      const res = await uploadBrandSources(brandId, { files, urls: parsedUrls });
      const merged = [
        ...res.sources,
        ...sources.filter((prev) => !res.sources.some((next) => next.id === prev.id)),
      ];
      onSourcesUpdated(merged);
      if (parsedUrls.length > 0) setUrlInput('');
      const msg = [
        res.ingested > 0 ? `${res.ingested} stored` : null,
        res.deduped > 0 ? `${res.deduped} deduped` : null,
        res.addedImages > 0 ? `${res.addedImages} images categorized` : null,
        res.failed && res.failed > 0 ? `${res.failed} failed` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      setSummary(msg || 'Assets processed');
      onProfileUpdated(res.profile, msg || 'Updated brand assets');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Asset upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <section
      aria-label="Add brand assets"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (dropped.length > 0) void ingest(dropped);
      }}
      className={`rounded-[12px] border border-dashed p-4 space-y-3 transition-colors ${
        isDragging
          ? 'border-[var(--primary)] bg-[var(--secondary)]/60'
          : 'border-[var(--input)] bg-[var(--card)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isUploading ? (
            <Loader2 className="w-4 h-4 text-[var(--primary-text)] animate-spin shrink-0" strokeWidth={1.5} />
          ) : (
            <Upload className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" strokeWidth={1.5} />
          )}
          <span className="text-[13px] text-[var(--foreground)]">
            {isUploading
              ? 'Uploading, scraping & categorizing images with Gemini Vision…'
              : 'Drop images, SVGs, ZIPs, PDFs, or folders — or paste a website URL to harvest'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <QButton variant="outline" size="sm" disabled={isUploading} onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Files / ZIP</span>
          </QButton>
          <QButton variant="outline" size="sm" disabled={isUploading} onClick={() => folderInputRef.current?.click()}>
            <FolderUp className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Folder</span>
          </QButton>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload panel"
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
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
          if (list.length > 0) void ingest(list);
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
          if (list.length > 0) void ingest(list);
          e.target.value = '';
        }}
      />

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ingest([], urlInput);
        }}
      >
        <div className="flex-1 min-w-[220px] flex items-center gap-2 px-3 h-8 rounded-[8px] bg-[var(--background)] border border-[var(--border)]">
          <Link2 className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste website, Google Drive, or image URLs to scrape…"
            aria-label="Asset harvest URLs"
            className="w-full bg-transparent text-[12px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
          />
        </div>
        <QButton type="submit" variant="primary" size="sm" disabled={isUploading || !urlInput.trim()}>
          <span>Harvest URL</span>
        </QButton>
      </form>

      {(summary || error) && (
        <div className={`text-[12px] ${error ? 'text-[var(--destructive)]' : 'text-[var(--success)]'}`}>
          {error ?? summary}
        </div>
      )}

      {sources.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {sources.slice(0, 8).map((s) => {
            const badge = formatSourceStatusLabel(s);
            return (
              <span
                key={`${s.id}-${s.status}`}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)] font-mono-code text-[11px]"
                title={s.error || s.sourceUrl || s.name}
              >
                <span className="truncate max-w-[160px] text-[var(--foreground)]">{s.name}</span>
                <span
                  className={
                    badge.tone === 'error'
                      ? 'text-[var(--destructive)]'
                      : badge.tone === 'muted'
                        ? 'text-[var(--muted-foreground)]'
                        : 'text-[var(--success)]'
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
    </section>
  );
}
