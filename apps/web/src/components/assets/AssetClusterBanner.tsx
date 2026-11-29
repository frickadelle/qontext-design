import { Box, Copy, Star } from 'lucide-react';
import type { BrandPhotoCluster } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface AssetClusterBannerProps {
  cluster: BrandPhotoCluster;
  onCopy: (value: string, label: string) => void;
}

export function AssetClusterBanner({ cluster, onCopy }: AssetClusterBannerProps) {
  const donts = cluster.antiSlopDonts?.length ? cluster.antiSlopDonts : cluster.avoid;
  const styleCount = cluster.styleReferenceIds?.length ?? cluster.goldenReferenceIds.length;
  const productCount = cluster.productReferenceIds?.length ?? 0;

  return (
    <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-[14px] font-medium text-[var(--foreground)]">{cluster.name}</h3>
            <span className="inline-flex items-center gap-1 font-mono-code text-[11px] text-[var(--success)] tabular-nums">
              <Star className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>{styleCount} style</span>
            </span>
            <span className="inline-flex items-center gap-1 font-mono-code text-[11px] text-[var(--warning)] tabular-nums">
              <Box className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>{productCount} product</span>
            </span>
            {cluster.audience && (
              <span className="px-2 py-0.5 rounded-[4px] bg-[var(--secondary)] font-mono-code text-[11px] text-[var(--ink-secondary)]">
                {cluster.audience}
              </span>
            )}
          </div>
          <p className="text-[12px] text-[var(--ink-secondary)]">{cluster.summary}</p>
        </div>

        {cluster.nanoBananaPrompt && (
          <QButton
            variant="outline"
            size="sm"
            onClick={() => onCopy(cluster.nanoBananaPrompt, `${cluster.name} prompt`)}
          >
            <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Copy prompt</span>
          </QButton>
        )}
      </div>

      {cluster.signaturePalette && cluster.signaturePalette.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Cluster signature palette">
          <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] mr-1">
            Palette
          </span>
          {cluster.signaturePalette.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => onCopy(hex, hex)}
              title={`Copy ${hex}`}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)] hover:border-[var(--input)] font-mono-code text-[11px] text-[var(--foreground)] transition-colors cursor-pointer"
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

      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-code text-[var(--ink-secondary)]">
        {cluster.mediumAndOptics && (
          <span className="px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]">
            Optics: {cluster.mediumAndOptics}
          </span>
        )}
        {cluster.lighting && (
          <span className="px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)]">
            Light: {cluster.lighting}
          </span>
        )}
        {donts.length > 0 && (
          <span className="px-2 py-0.5 rounded-[5px] bg-[var(--destructive)]/10 border border-[var(--destructive)]/25 text-[var(--destructive)]">
            Avoid: {donts.slice(0, 3).join(' · ')}
          </span>
        )}
      </div>
    </div>
  );
}
