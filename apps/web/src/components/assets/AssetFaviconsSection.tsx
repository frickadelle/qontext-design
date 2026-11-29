import { useState } from 'react';
import { Copy, Download, Globe } from 'lucide-react';
import { formatFaviconRelLabel, resolveFaviconSrc } from '../../lib/assetLibrary';
import type { BrandFaviconAsset } from '../../types/brandSystem';

interface AssetFaviconsSectionProps {
  favicons: BrandFaviconAsset[];
  onCopy: (value: string, label: string) => void;
}

function FaviconTile({
  favicon,
  onCopy,
}: {
  favicon: BrandFaviconAsset;
  onCopy: (value: string, label: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const src = resolveFaviconSrc(favicon);
  const label = formatFaviconRelLabel(favicon.rel);
  const ext =
    favicon.svgMarkup || favicon.mimeType?.includes('svg') || /\.svg(?:[?#]|$)/i.test(favicon.url)
      ? 'SVG'
      : /\.ico(?:[?#]|$)/i.test(favicon.url)
        ? 'ICO'
        : 'PNG';

  return (
    <div className="group rounded-[10px] border border-[var(--border)] bg-[var(--card)] p-3 flex flex-col gap-2.5 hover:border-[var(--input)] transition-colors duration-150">
      <div className="h-16 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center relative">
        {!failed ? (
          <img
            src={src}
            alt={`${label} ${favicon.sizes ?? ''}`.trim()}
            loading="lazy"
            onError={() => setFailed(true)}
            className="size-8 object-contain"
          />
        ) : (
          <Globe className="size-5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
        )}

        <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            aria-label={`Copy ${label} URL`}
            title="Copy URL"
            onClick={() => onCopy(favicon.url, `${label} URL`)}
            className="size-6 rounded-[5px] bg-[var(--background)]/95 border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <Copy className="size-3" strokeWidth={1.5} />
          </button>
          <a
            href={src}
            download={`${favicon.id}.${ext.toLowerCase()}`}
            aria-label={`Download ${label}`}
            title="Download"
            className="size-6 rounded-[5px] bg-[var(--background)]/95 border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <Download className="size-3" strokeWidth={1.5} />
          </a>
        </div>
      </div>

      <div className="min-w-0">
        <div className="text-[12px] font-medium text-[var(--foreground)] truncate">{label}</div>
        <div className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums truncate">
          {favicon.sizes ? `${favicon.sizes} · ${ext}` : ext}
        </div>
      </div>
    </div>
  );
}

export function AssetFaviconsSection({ favicons, onCopy }: AssetFaviconsSectionProps) {
  if (favicons.length === 0) return null;

  return (
    <section aria-labelledby="assets-favicons-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id="assets-favicons-heading" className="text-[14px] font-medium text-[var(--foreground)] text-balance">
            Favicons &amp; app icons
          </h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {favicons.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {favicons.map((fav) => (
          <FaviconTile key={fav.id} favicon={fav} onCopy={onCopy} />
        ))}
      </div>
    </section>
  );
}
