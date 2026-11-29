import { lazy, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Download, Pencil, Plus, Upload, X } from 'lucide-react';

const SYSTEM_FONTS = new Set([
  'inter',
  'geist',
  'arial',
  'helvetica',
  'helvetica neue',
  'georgia',
  'times new roman',
  'courier new',
  'system-ui',
  'sans-serif',
  'serif',
  'monospace',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  '-apple-system',
  'blinkmacsystemfont',
]);

function loadGoogleFontPreview(family: string) {
  if (typeof document === 'undefined') return;
  const clean = family.replace(/['"]/g, '').split(',')[0]?.trim();
  if (!clean || SYSTEM_FONTS.has(clean.toLowerCase())) return;
  const key = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (document.querySelector(`link[data-qontext-font="${key}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.dataset.qontextFont = key;
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(clean)}:wght@400;500;600;700&display=swap`;
  document.head.appendChild(link);
}
import type { ToneOfVoicePatch } from '../../lib/brandApi';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type {
  BrandColorToken,
  BrandLogoAsset,
  BrandQuestion,
  BrandSystemProfile,
} from '../../types/brandSystem';
import { CornerRadiusShowcase } from './CornerRadiusShowcase';
import { EditableColorCard } from './EditableColorCard';
import { LazySection } from './LazySection';
import { ToneOfVoiceShowcase } from './ToneOfVoiceShowcase';

const BrandInActionShowcase = lazy(() =>
  import('./BrandInActionShowcase').then((m) => ({ default: m.BrandInActionShowcase }))
);

interface BrandSpecimenRootProps {
  profile: BrandSystemProfile;
  logoMode: 'dark' | 'light';
  onChangeLogoMode: (mode: 'dark' | 'light') => void;
  onUpdateColor: (index: number, hex: string, name?: string) => void;
  onAddColor?: (color: BrandColorToken) => void;
  onRemoveColor?: (index: number) => void;
  onUpdateTypography?: (role: 'heading' | 'body', family: string) => void;
  onUpdateScaleSize?: (oldSize: string, newSizePx: string) => void;
  onUpdateRadius?: (radiusPx: number) => void;
  onUpdateVoiceAxis?: (axisId: string, value: number) => void;
  onUpdateTone?: (patch: ToneOfVoicePatch) => void;
  onResolveQuestion: (question: BrandQuestion, value: string, label: string) => void;
  onUploadLogo?: (surface: 'dark' | 'light', asset: BrandLogoAsset) => void;
}

function downloadLogoAsset(filename: string, svgMarkup?: string, dataUri?: string) {
  let url: string;
  let shouldRevoke = false;
  if (svgMarkup) {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    url = URL.createObjectURL(blob);
    shouldRevoke = true;
  } else if (dataUri) {
    url = dataUri;
  } else {
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  if (shouldRevoke) setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BrandSpecimenRoot({
  profile,
  logoMode,
  onChangeLogoMode,
  onUpdateColor,
  onAddColor,
  onRemoveColor,
  onUpdateTypography,
  onUpdateScaleSize,
  onUpdateRadius,
  onUpdateVoiceAxis,
  onUpdateTone,
  onResolveQuestion,
  onUploadLogo,
}: BrandSpecimenRootProps) {
  const { master } = profile;
  const logoUploadRef = useRef<HTMLInputElement | null>(null);
  const [editingColorIdx, setEditingColorIdx] = useState<number | null>(null);
  const [editingFontRole, setEditingFontRole] = useState<'heading' | 'body' | null>(null);
  const [fontDraft, setFontDraft] = useState('');
  const [editingScale, setEditingScale] = useState(false);
  const [scaleDraft, setScaleDraft] = useState('');
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [selectedScale, setSelectedScale] = useState<string>('');

  const brandSlug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const primaryDisplayFont = master.typography[0]?.family ?? 'Geist';
  const primaryBodyFont =
    master.typography.find((t) => t.role.toLowerCase().includes('body'))?.family ?? 'Inter';

  useEffect(() => {
    loadGoogleFontPreview(primaryDisplayFont);
    loadGoogleFontPreview(primaryBodyFont);
  }, [primaryDisplayFont, primaryBodyFont]);
  const typeScaleSizes = Array.from(
    new Set(
      master.typography
        .slice(0, 6)
        .map((t) => t.size.replace(/\s*px$/i, '').trim())
        .filter(Boolean)
    )
  ).sort((a, b) => Number(a) - Number(b));
  const activeScale =
    selectedScale && typeScaleSizes.includes(selectedScale)
      ? selectedScale
      : typeScaleSizes[0] ?? '';

  const resolvedLogo = resolveLogoForSurface(profile.logos, logoMode);
  const openQuestions = (profile.questions ?? []).filter((q) => !q.resolvedValue);

  const handleLogoFilePick = async (file: File | undefined) => {
    if (!file || !onUploadLogo) return;
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    if (isSvg) {
      const text = (await file.text()).trim();
      if (!/<svg\b/i.test(text)) return;
      onUploadLogo(logoMode, { surface: logoMode, svgMarkup: text });
      return;
    }
    if (!file.type.startsWith('image/')) return;
    const dataUri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read logo file'));
      reader.readAsDataURL(file);
    });
    if (dataUri) onUploadLogo(logoMode, { surface: logoMode, dataUri });
  };

  const handleAddColor = () => {
    if (!onAddColor) return;
    const nextIdx = master.colors.length;
    onAddColor({
      name: `Custom ${nextIdx + 1}`,
      role: 'accent',
      hex: '#3B82F6',
      usage: 'Custom brand token',
    });
    setEditingColorIdx(nextIdx);
  };

  const commitFontDraft = (role: 'heading' | 'body') => {
    if (fontDraft.trim()) {
      onUpdateTypography?.(role, fontDraft.trim());
    }
    setEditingFontRole(null);
  };

  const commitScaleDraft = () => {
    const cleaned = scaleDraft.replace(/[^0-9]/g, '').trim();
    const num = Number.parseInt(cleaned, 10);
    if (cleaned && Number.isFinite(num) && num >= 8 && num <= 128 && activeScale) {
      onUpdateScaleSize?.(activeScale, `${num}px`);
      setSelectedScale(String(num));
    }
    setEditingScale(false);
  };

  return (
    <div className="space-y-8">
      {/* Compact, dismissible warning banner for unresolved brand intent */}
      {openQuestions.length > 0 && !dismissedBanner && (
        <div
          role="status"
          className="rounded-[10px] border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                {openQuestions.length === 1
                  ? '1 brand detail needs confirmation'
                  : `${openQuestions.length} brand details need confirmation`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedBanner(true)}
              aria-label="Dismiss reminder"
              className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <div className="space-y-2">
            {openQuestions.map((q) => (
              <div
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-2 pt-2 first:pt-0 border-t first:border-t-0 border-amber-500/15"
              >
                <span className="text-[12.5px] text-[var(--foreground)]">{q.question}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {q.options.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onResolveQuestion(q, opt.value, opt.label)}
                      className="h-7 px-2.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)] hover:border-[var(--input)] text-[11.5px] font-medium text-[var(--foreground)] transition-colors cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Specimen Grid: Logos, Typography, Colors */}
      <section id="tokens" aria-labelledby="meta-heading" className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 id="meta-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)] whitespace-nowrap">
            Base tokens
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Logos */}
          <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between h-6">
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">Logos</span>
              <div
                className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]"
                role="group"
                aria-label="Logo surface"
              >
                {(['dark', 'light'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeLogoMode(m)}
                    className={`px-2 py-1 rounded-[4px] text-[12px] leading-[16px] capitalize transition-colors cursor-pointer ${
                      logoMode === m
                        ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`h-[120px] rounded-[8px] border border-[var(--border)] flex items-center justify-center p-5 transition-colors select-none ${
                logoMode === 'dark'
                  ? 'bg-[#09090b] text-[#ededed]'
                  : 'bg-[#fafafa] text-[#1a1a1a]'
              }`}
            >
              {resolvedLogo ? (
                <img
                  src={resolvedLogo.src}
                  alt={`${master.brandName} ${logoMode} logo`}
                  className="max-h-[56px] max-w-[180px] object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-center">
                  <span className="text-[12px] text-[var(--muted-foreground)]">No logo yet</span>
                  {onUploadLogo && (
                    <button
                      type="button"
                      onClick={() => logoUploadRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-[var(--input)] bg-[var(--card)] text-[12px] text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Upload SVG / PNG</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <input
              ref={logoUploadRef}
              type="file"
              accept="image/svg+xml,image/png,image/webp,image/jpeg"
              className="hidden"
              onChange={(e) => {
                void handleLogoFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="flex items-center justify-between gap-2 font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)]">
              <span className="truncate">
                {resolvedLogo
                  ? `${brandSlug}-${logoMode}.${resolvedLogo.extension}`
                  : 'Not uploaded'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {resolvedLogo && (
                  <button
                    type="button"
                    title={`Download ${brandSlug}-${logoMode}.${resolvedLogo.extension}`}
                    onClick={() =>
                      downloadLogoAsset(
                        `${brandSlug}-${logoMode}.${resolvedLogo.extension}`,
                        resolvedLogo.svgMarkup,
                        resolvedLogo.src
                      )
                    }
                    className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                )}
                {onUploadLogo && (
                  <button
                    type="button"
                    title={`Replace ${logoMode} logo`}
                    onClick={() => logoUploadRef.current?.click()}
                    className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Colors (full-width row below Logos + Typography) */}
          <div className="md:col-span-2 order-3 rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-4 sm:p-5 flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-h-6">
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">Colors</span>
              {onAddColor && master.colors.length < 12 && (
                <button
                  type="button"
                  onClick={handleAddColor}
                  className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-[var(--border)] bg-[var(--background)] hover:border-[var(--input)] text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" strokeWidth={1.75} />
                  <span>Add color</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {master.colors.slice(0, 12).map((c, idx) => (
                <EditableColorCard
                  key={`${c.name}-${idx}`}
                  color={c}
                  isEditing={editingColorIdx === idx}
                  canRemove={Boolean(onRemoveColor) && master.colors.length > 1}
                  onStartEdit={() => setEditingColorIdx(idx)}
                  onClose={() => setEditingColorIdx(null)}
                  onSave={(hex, name) => onUpdateColor(idx, hex, name)}
                  onRemove={onRemoveColor ? () => onRemoveColor(idx) : undefined}
                />
              ))}
            </div>
          </div>

          {/* Typography */}
          <div className="order-2 rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-2 h-6">
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">Typography</span>
            </div>

            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5 flex items-baseline justify-between gap-4">
              <span
                className="text-[32px] leading-[1] font-semibold tracking-[-0.03em] text-[var(--foreground)] shrink-0"
                style={{ fontFamily: `"${primaryDisplayFont}", Inter, -apple-system, BlinkMacSystemFont, sans-serif` }}
              >
                Aa
              </span>
              <span
                className="text-[13px] leading-[18px] text-[var(--muted-foreground)] truncate"
                style={{ fontFamily: `"${primaryBodyFont}", Inter, -apple-system, BlinkMacSystemFont, sans-serif` }}
              >
                {primaryDisplayFont} · {primaryBodyFont}
              </span>
            </div>

            <div className="flex flex-col divide-y divide-[var(--border)]">
              {([
                { role: 'heading' as const, label: 'Heading', value: primaryDisplayFont },
                { role: 'body' as const, label: 'Body', value: primaryBodyFont },
              ]).map((row) => {
                const isEditing = editingFontRole === row.role;
                return (
                  <div key={row.role} className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
                    <span className="text-[13px] text-[var(--ink-secondary)] shrink-0">{row.label}</span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isEditing ? (
                        <input
                          type="text"
                          value={fontDraft}
                          onChange={(e) => setFontDraft(e.target.value)}
                          onBlur={() => commitFontDraft(row.role)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitFontDraft(row.role);
                            } else if (e.key === 'Escape') {
                              setEditingFontRole(null);
                            }
                          }}
                          aria-label={`${row.label} font family`}
                          className="w-[180px] h-7 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--input)] font-mono-code text-[12px] text-[var(--foreground)] outline-none"
                          autoFocus
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (!onUpdateTypography) return;
                            setEditingFontRole(row.role);
                            setFontDraft(row.value);
                          }}
                          className={`h-7 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--input)] font-mono-code text-[12px] text-[var(--foreground)] truncate max-w-[200px] transition-colors ${
                            onUpdateTypography ? 'hover:border-[var(--foreground)]/25 cursor-pointer' : 'cursor-default'
                          }`}
                          title={row.value}
                        >
                          {row.value}
                        </button>
                      )}
                      {onUpdateTypography && (
                        <button
                          type="button"
                          title={isEditing ? `Save ${row.label} font` : `Edit ${row.label} font`}
                          onMouseDown={(e) => {
                            if (isEditing) e.preventDefault();
                          }}
                          onClick={() => {
                            if (isEditing) {
                              commitFontDraft(row.role);
                            } else {
                              setEditingFontRole(row.role);
                              setFontDraft(row.value);
                            }
                          }}
                          className="w-7 h-7 shrink-0 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                        >
                          {isEditing ? (
                            <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                          ) : (
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {typeScaleSizes.length > 0 && (
                <div className="pt-2.5 flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[var(--ink-secondary)] shrink-0">Scale</span>
                  <div className="flex items-center gap-1.5">
                    {editingScale ? (
                      <div className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] bg-[var(--background)] border border-[var(--input)]">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={scaleDraft}
                          onChange={(e) => setScaleDraft(e.target.value.replace(/[^0-9]/g, ''))}
                          onBlur={commitScaleDraft}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitScaleDraft();
                            } else if (e.key === 'Escape') {
                              setEditingScale(false);
                            }
                          }}
                          aria-label="Scale size in pixels"
                          className="w-10 bg-transparent font-mono-code text-[12px] text-[var(--foreground)] tabular-nums text-right outline-none"
                          autoFocus
                        />
                        <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">px</span>
                      </div>
                    ) : (
                      <div className="relative inline-flex items-center">
                        <select
                          aria-label="Typography scale step"
                          value={activeScale}
                          onChange={(e) => setSelectedScale(e.target.value)}
                          className="h-7 pl-2.5 pr-7 rounded-[6px] bg-[var(--background)] border border-[var(--input)] hover:border-[var(--foreground)]/25 font-mono-code text-[12px] text-[var(--foreground)] tabular-nums cursor-pointer outline-none appearance-none transition-colors"
                        >
                          {typeScaleSizes.map((size) => (
                            <option key={size} value={size}>
                              {size}px
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-[var(--muted-foreground)] pointer-events-none absolute right-2"
                          strokeWidth={1.75}
                        />
                      </div>
                    )}
                    {onUpdateScaleSize && (
                      <button
                        type="button"
                        title={editingScale ? 'Save scale size' : 'Edit scale size'}
                        onMouseDown={(e) => {
                          if (editingScale) e.preventDefault();
                        }}
                        onClick={() => {
                          if (editingScale) {
                            commitScaleDraft();
                          } else {
                            setScaleDraft(activeScale);
                            setEditingScale(true);
                          }
                        }}
                        className="w-7 h-7 shrink-0 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                      >
                        {editingScale ? (
                          <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive corner radius editor & live demo button */}
      <CornerRadiusShowcase
        profile={profile}
        onUpdateRadius={onUpdateRadius}
      />

      <ToneOfVoiceShowcase
        profile={profile}
        onUpdateAxis={onUpdateVoiceAxis}
        onUpdateTone={onUpdateTone}
      />

      <LazySection minHeight={360}>
        <BrandInActionShowcase profile={profile} />
      </LazySection>
    </div>
  );
}
