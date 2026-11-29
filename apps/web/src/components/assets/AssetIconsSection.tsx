import { Copy, Download } from 'lucide-react';
import { resolveIconDataUri } from '../../lib/assetLibrary';
import { ensureStandaloneSvg } from '../../lib/logoAsset';
import type { BrandIconAsset, BrandIconStyleSummary } from '../../types/brandSystem';

interface AssetIconsSectionProps {
  icons: BrandIconAsset[];
  iconStyle?: BrandIconStyleSummary;
  onCopy: (value: string, label: string) => void;
}

function downloadSvg(name: string, svgMarkup: string) {
  const clean = ensureStandaloneSvg(svgMarkup);
  const blob = new Blob([clean], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'icon';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AssetIconsSection({ icons, iconStyle, onCopy }: AssetIconsSectionProps) {
  if (icons.length === 0) return null;

  return (
    <section aria-labelledby="assets-icons-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id="assets-icons-heading" className="text-[14px] font-medium text-[var(--foreground)] text-balance">
            UI icons
          </h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {icons.length}
          </span>
        </div>

        {iconStyle && (
          <div className="flex items-center gap-2 font-mono-code text-[11px] text-[var(--muted-foreground)]">
            {iconStyle.library && (
              iconStyle.libraryUrl ? (
                <a
                  href={iconStyle.libraryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--foreground)] hover:border-[var(--input)] transition-colors"
                  title={iconStyle.libraryPackage ? `Reusable icon library (${iconStyle.libraryPackage})` : iconStyle.library}
                >
                  <span>{iconStyle.library}</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--foreground)]">
                  {iconStyle.library}
                </span>
              )
            )}
            <span className="capitalize">{iconStyle.style}</span>
            {iconStyle.dominantColorHex && (
              <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <span
                  className="size-2.5 rounded-full border border-[var(--border)] shrink-0"
                  style={{ backgroundColor: iconStyle.dominantColorHex }}
                />
                <span>{iconStyle.dominantColorHex}</span>
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8 gap-3">
        {icons.map((icon) => {
          const dataUri = resolveIconDataUri(icon);
          const cleanSvg = ensureStandaloneSvg(icon.svgMarkup);
          return (
            <div
              key={icon.id}
              className="group relative rounded-[10px] border border-[var(--border)] bg-[var(--card)] hover:border-[var(--input)] transition-colors duration-150 flex flex-col items-center p-3 gap-2"
            >
              <button
                type="button"
                onClick={() => onCopy(cleanSvg, `${icon.name} SVG`)}
                aria-label={`Copy ${icon.name} SVG markup`}
                title={`Copy ${icon.name} SVG`}
                className="w-full h-12 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <img
                  src={dataUri}
                  alt={icon.name}
                  loading="lazy"
                  className="size-5 object-contain"
                />
              </button>

              <div className="w-full flex items-center justify-between gap-1 min-w-0">
                <span className="text-[11px] text-[var(--ink-secondary)] truncate" title={icon.name}>
                  {icon.name}
                </span>
                <span className="font-mono-code text-[10px] text-[var(--muted-foreground)] tabular-nums shrink-0">
                  {icon.width}
                </span>
              </div>

              <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                <button
                  type="button"
                  aria-label={`Copy ${icon.name} SVG`}
                  title="Copy SVG"
                  onClick={() => onCopy(cleanSvg, `${icon.name} SVG`)}
                  className="size-6 rounded-[6px] bg-[var(--background)]/95 border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <Copy className="size-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  aria-label={`Download ${icon.name} SVG`}
                  title="Download SVG"
                  onClick={() => downloadSvg(icon.name, icon.svgMarkup)}
                  className="size-6 rounded-[6px] bg-[var(--background)]/95 border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <Download className="size-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
