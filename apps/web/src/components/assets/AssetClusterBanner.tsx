import { Copy } from 'lucide-react';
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
    <div className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h3 className="text-[14px] font-medium text-[var(--foreground)] text-balance">
              {cluster.name}
            </h3>
            <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {styleCount} style · {productCount} product
              {cluster.audience ? ` · ${cluster.audience}` : ''}
            </span>
          </div>
          <p className="text-[12px] text-[var(--ink-secondary)] text-pretty">{cluster.summary}</p>
        </div>

        {cluster.nanoBananaPrompt && (
          <QButton
            variant="outline"
            size="sm"
            onClick={() => onCopy(cluster.nanoBananaPrompt, `${cluster.name} prompt`)}
          >
            <Copy className="size-3.5" strokeWidth={1.5} />
            <span>Copy prompt</span>
          </QButton>
        )}
      </div>

      {cluster.signaturePalette && cluster.signaturePalette.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Cluster signature palette">
          <span className="text-[11px] text-[var(--muted-foreground)] mr-1">Palette</span>
          {cluster.signaturePalette.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`Copy palette color ${hex}`}
              onClick={() => onCopy(hex, hex)}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)] hover:border-[var(--input)] font-mono-code text-[11px] text-[var(--foreground)] transition-colors duration-150 cursor-pointer"
            >
              <span
                className="size-2.5 rounded-full border border-[var(--border)] shrink-0"
                style={{ backgroundColor: hex }}
              />
              <span>{hex}</span>
            </button>
          ))}
        </div>
      )}

      {(cluster.mediumAndOptics || cluster.lighting || donts.length > 0) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted-foreground)]">
          {cluster.mediumAndOptics && (
            <span>
              <strong className="font-medium text-[var(--ink-secondary)]">Optics:</strong>{' '}
              {cluster.mediumAndOptics}
            </span>
          )}
          {cluster.lighting && (
            <span>
              <strong className="font-medium text-[var(--ink-secondary)]">Lighting:</strong>{' '}
              {cluster.lighting}
            </span>
          )}
          {donts.length > 0 && (
            <span>
              <strong className="font-medium text-[var(--ink-secondary)]">Avoid:</strong>{' '}
              {donts.slice(0, 3).join(' · ')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
