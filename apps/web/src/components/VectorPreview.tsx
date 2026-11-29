import { useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, PenTool } from 'lucide-react';
import { downloadSvgFile, svgToDataUrl } from '../lib/f13';

interface VectorPreviewProps {
  svg: string;
  title: string;
  photoDataUrl?: string;
  compact?: boolean;
}

export function VectorPreview({
  svg,
  title,
  photoDataUrl,
  compact = false,
}: VectorPreviewProps) {
  const [view, setView] = useState<'svg' | 'photo'>('svg');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(svg);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const showingPhoto = view === 'photo' && Boolean(photoDataUrl);
  const src = showingPhoto && photoDataUrl ? photoDataUrl : svgToDataUrl(svg);

  return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      <div
        className={`relative w-full rounded-[8px] bg-white border border-[var(--border)] overflow-hidden flex items-center justify-center ${
          compact ? 'h-[176px] p-2' : 'flex-1 min-h-[180px] p-3'
        }`}
      >
        <img
          src={src}
          alt={title}
          draggable={false}
          className="max-w-full max-h-full w-auto h-auto object-contain select-none"
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <div className="flex items-center gap-1">
          {photoDataUrl ? (
            <div className="inline-flex items-center rounded-[6px] bg-[var(--card)] border border-[var(--border)] p-0.5">
              <button
                type="button"
                onClick={() => setView('svg')}
                className={`px-2 py-0.5 rounded-[4px] flex items-center gap-1 transition-colors cursor-pointer ${
                  !showingPhoto
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <PenTool className="w-3 h-3" />
                <span>SVG</span>
              </button>
              <button
                type="button"
                onClick={() => setView('photo')}
                className={`px-2 py-0.5 rounded-[4px] flex items-center gap-1 transition-colors cursor-pointer ${
                  showingPhoto
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                <span>Photo</span>
              </button>
            </div>
          ) : (
            <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
              SVG · {(new TextEncoder().encode(svg).byteLength / 1024).toFixed(1)} KB
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            title="Copy raw SVG"
            className="h-6 px-2 rounded-[6px] bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] flex items-center gap-1 transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3 h-3 text-[#00d294]" />
            ) : (
              <Copy className="w-3 h-3 text-[var(--muted-foreground)]" />
            )}
            <span>{copied ? 'Copied' : 'SVG'}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSvgFile(svg, title)}
            title="Download .svg"
            className="h-6 px-2 rounded-[6px] bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-[var(--muted-foreground)]" />
            <span>.svg</span>
          </button>
        </div>
      </div>
    </div>
  );
}
