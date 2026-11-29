import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  Star,
  X,
} from 'lucide-react';
import {
  IMAGE_CATEGORIES,
  resolveAssetImageSrc,
  resolveImageCategory,
  type ImageCategoryId,
} from '../../lib/assetLibrary';
import { resolvePhotoRefState, type PhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandPhotoCluster } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface AssetInspectorModalProps {
  image: BrandImageAsset | null;
  clusters: BrandPhotoCluster[];
  onClose: () => void;
  onCopy: (value: string, label: string) => void;
  onChangeCategory: (imageId: string, category: ImageCategoryId) => void;
  onSetRefState: (imageId: string, state: PhotoRefState) => void;
}

const REF_OPTIONS: { value: PhotoRefState; label: string }[] = [
  { value: 'style', label: 'Style Ref' },
  { value: 'product', label: 'Product Ref' },
  { value: 'exclude', label: 'Exclude' },
];

export function AssetInspectorModal({
  image,
  clusters,
  onClose,
  onCopy,
  onChangeCategory,
  onSetRefState,
}: AssetInspectorModalProps) {
  const [stage, setStage] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [image, onClose]);

  if (!image) return null;

  const src = resolveAssetImageSrc(image);
  const categoryId = resolveImageCategory(image);
  const refState = resolvePhotoRefState(image, clusters);
  const cluster = image.clusterId ? clusters.find((c) => c.id === image.clusterId) : undefined;
  const title = image.subject || image.alt || image.id;
  const externalUrl = /^https?:\/\//i.test(image.url) ? image.url : null;

  const metadataRows = [
    { label: 'Lighting', value: image.lighting },
    { label: 'Color mood', value: image.colorMood },
    { label: 'Composition', value: image.composition },
    { label: 'Setting', value: image.setting },
    { label: 'People & pose', value: image.peopleAndPose },
  ].filter((row) => Boolean(row.value));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] max-h-[88vh] rounded-[14px] border border-[var(--border)] bg-[var(--background)] shadow-2xl overflow-hidden flex flex-col lg:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left image stage */}
        <div className="lg:w-[54%] flex flex-col border-b lg:border-b-0 lg:border-r border-[var(--border)]">
          <div className="h-12 px-4 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
            <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] truncate">
              {image.id}
              {image.width && image.height ? ` · ${image.width}×${image.height}` : ''}
            </span>
            <div className="inline-flex bg-[var(--card)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]">
              {(['dark', 'light'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setStage(mode)}
                  className={`px-2 py-0.5 rounded-[4px] text-[11px] capitalize cursor-pointer ${
                    stage === mode
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`flex-1 min-h-[260px] max-h-[520px] flex items-center justify-center p-4 overflow-hidden ${
              stage === 'dark' ? 'bg-[#09090b]' : 'bg-[#f4f4f6]'
            }`}
          >
            <img
              src={src}
              alt={title}
              className="max-w-full max-h-full object-contain rounded-[6px]"
            />
          </div>

          <div className="px-4 py-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--card)]">
            <div className="flex flex-wrap items-center gap-2">
              <QButton variant="outline" size="sm" onClick={() => onCopy(image.url || src, 'image URL')}>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Copy URL</span>
              </QButton>
              <a
                href={src}
                download={`${image.id}.webp`}
                className="inline-flex items-center gap-2 h-8 px-3 rounded-[8px] text-[13px] font-medium q-btn-outline"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Download</span>
              </a>
              {externalUrl && (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Source</span>
                </a>
              )}
            </div>
            {image.referenceScore !== undefined && (
              <span className="inline-flex items-center gap-1 font-mono-code text-[12px] text-[var(--foreground)] tabular-nums">
                {image.goldenCandidate && <Star className="w-3.5 h-3.5 text-[var(--success)]" strokeWidth={1.75} />}
                <span>Score {image.referenceScore}/10</span>
              </span>
            )}
          </div>
        </div>

        {/* Right metadata & categorization panel */}
        <div className="lg:w-[46%] flex flex-col min-h-0">
          <div className="h-12 px-4 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
            <h3 className="text-[14px] font-medium text-[var(--foreground)] truncate">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px]">
            {image.description && (
              <p className="text-[var(--ink-secondary)] leading-relaxed">{image.description}</p>
            )}

            {/* Category selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="asset-category-select"
                className="block text-[11px] font-mono-code uppercase tracking-wide text-[var(--muted-foreground)]"
              >
                Image category
              </label>
              <select
                id="asset-category-select"
                value={categoryId}
                onChange={(e) => onChangeCategory(image.id, e.target.value as ImageCategoryId)}
                className="w-full h-9 px-3 rounded-[8px] bg-[var(--card)] border border-[var(--input)] text-[13px] text-[var(--foreground)] outline-none focus:ring-2 focus:ring-[var(--ring)] cursor-pointer"
              >
                {IMAGE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label} — {cat.description}
                  </option>
                ))}
              </select>
            </div>

            {/* Curation role */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-mono-code uppercase tracking-wide text-[var(--muted-foreground)]">
                Generation reference role
              </span>
              <div className="grid grid-cols-3 gap-1.5">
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
                      onClick={() => onSetRefState(image.id, opt.value)}
                      className={`px-2.5 py-1.5 rounded-[7px] border text-[12px] font-medium transition-colors cursor-pointer ${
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

            {/* Cluster & tags */}
            {cluster && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--foreground)]">
                    Cluster: {cluster.name}
                  </span>
                  {cluster.nanoBananaPrompt && (
                    <button
                      type="button"
                      onClick={() => onCopy(cluster.nanoBananaPrompt, `${cluster.name} prompt`)}
                      className="text-[11px] font-mono-code text-[var(--primary-text)] hover:underline cursor-pointer"
                    >
                      Copy prompt
                    </button>
                  )}
                </div>
                <p className="text-[12px] text-[var(--muted-foreground)]">{cluster.summary}</p>
              </div>
            )}

            {(image.tags?.length || image.anchorObjects?.length) ? (
              <div className="space-y-2">
                {image.anchorObjects && image.anchorObjects.length > 0 && (
                  <div>
                    <div className="text-[11px] font-mono-code uppercase tracking-wide text-[var(--muted-foreground)] mb-1">
                      Anchor objects
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {image.anchorObjects.map((obj) => (
                        <span
                          key={obj}
                          className="px-2 py-0.5 rounded-[5px] bg-[var(--secondary)] text-[var(--foreground)] text-[11px]"
                        >
                          {obj}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {image.tags && image.tags.length > 0 && (
                  <div>
                    <div className="text-[11px] font-mono-code uppercase tracking-wide text-[var(--muted-foreground)] mb-1">
                      Tags
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {image.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-[5px] bg-[var(--card)] border border-[var(--border)] font-mono-code text-[11px] text-[var(--ink-secondary)]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Vision art direction breakdown */}
            {metadataRows.length > 0 && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] divide-y divide-[var(--border)]">
                {metadataRows.map((row) => (
                  <div key={row.label} className="px-3 py-2 flex flex-col gap-0.5">
                    <span className="text-[11px] font-mono-code text-[var(--muted-foreground)]">
                      {row.label}
                    </span>
                    <span className="text-[12px] text-[var(--foreground)]">{row.value}</span>
                  </div>
                ))}
              </div>
            )}

            {image.useFor && image.useFor.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-mono-code uppercase tracking-wide text-[var(--muted-foreground)]">
                  Recommended use
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {image.useFor.map((use) => (
                    <span
                      key={use}
                      className="px-2 py-0.5 rounded-[5px] bg-[var(--success)]/10 border border-[var(--success)]/25 text-[var(--success)] text-[11px]"
                    >
                      {use}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {image.caution && (
              <div className="rounded-[8px] border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-2 flex items-start gap-2 text-[12px] text-[var(--foreground)]">
                <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" strokeWidth={1.5} />
                <span>{image.caution}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
