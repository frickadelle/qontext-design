import { lazy, useRef, useState } from 'react';
import { Check, Copy, Download, Pencil, Upload } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type { PhotoRefState } from '../../lib/visualContextState';
import type { BrandLogoAsset, BrandQuestion, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { CornerRadiusShowcase } from './CornerRadiusShowcase';
import { LazySection } from './LazySection';

const BrandArtifactsExplorer = lazy(() =>
  import('./BrandArtifactsExplorer').then((m) => ({ default: m.BrandArtifactsExplorer }))
);
const BrandInActionCard = lazy(() =>
  import('./BrandInActionCard').then((m) => ({ default: m.BrandInActionCard }))
);
const BrandInActionShowcase = lazy(() =>
  import('./BrandInActionShowcase').then((m) => ({ default: m.BrandInActionShowcase }))
);
const BrandVoiceSection = lazy(() =>
  import('./BrandVoiceSection').then((m) => ({ default: m.BrandVoiceSection }))
);
const BrandVisualContextSection = lazy(() =>
  import('./BrandVisualContextSection').then((m) => ({ default: m.BrandVisualContextSection }))
);

interface BrandSpecimenRootProps {
  profile: BrandSystemProfile;
  variant?: 'legacy' | 'clean';
  logoMode: 'dark' | 'light';
  onChangeLogoMode: (mode: 'dark' | 'light') => void;
  onCopy: (value: string, label: string) => void;
  onUpdateColor: (index: number, hex: string) => void;
  onUpdateTypography?: (role: 'heading' | 'body', family: string) => void;
  onUpdateVoiceAxis?: (axisId: string, value: number) => void;
  onAddVoiceRule: (rule: string) => void;
  onResolveQuestion: (question: BrandQuestion, value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
  onUploadLogo?: (surface: 'dark' | 'light', asset: BrandLogoAsset) => void;
  onProfileUpdated?: (next: BrandSystemProfile, message: string) => void;
  onSetImageRefState?: (imageId: string, state: PhotoRefState) => void;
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
  variant = 'legacy',
  logoMode,
  onChangeLogoMode,
  onCopy,
  onUpdateColor,
  onUpdateTypography,
  onUpdateVoiceAxis,
  onAddVoiceRule,
  onResolveQuestion,
  onPublishFile,
  onUploadLogo,
  onProfileUpdated,
  onSetImageRefState,
}: BrandSpecimenRootProps) {
  const { master } = profile;
  const logoUploadRef = useRef<HTMLInputElement | null>(null);
  const [editingColorIdx, setEditingColorIdx] = useState<number | null>(null);
  const [hexDraft, setHexDraft] = useState('');
  const [editingFontRole, setEditingFontRole] = useState<'heading' | 'body' | null>(null);
  const [fontDraft, setFontDraft] = useState('');

  const brandSlug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const primaryDisplayFont = master.typography[0]?.family ?? 'Geist';
  const primaryBodyFont =
    master.typography.find((t) => t.role.toLowerCase().includes('body'))?.family ?? 'Inter';
  const typeScaleSizes = Array.from(
    new Set(
      master.typography
        .slice(0, 6)
        .map((t) => t.size.replace(/\s*px$/i, '').trim())
        .filter(Boolean)
    )
  ).sort((a, b) => Number(a) - Number(b));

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

  return (
    <div className="space-y-8">
      {/* Proactive extracted taste questions — surface ambiguities for 1-click confirmation */}
      {openQuestions.length > 0 && (
        <section
          aria-labelledby="questions-heading"
          className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="questions-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
              Clarify brand intent
            </h2>
            <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
              {openQuestions.length} open
            </span>
          </div>

          <div className="divide-y divide-[rgba(237,237,237,0.08)]">
            {openQuestions.map((q) => (
              <div key={q.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                <div className="text-[13px] font-medium text-[var(--foreground)]">{q.question}</div>
                <p className="text-[12px] text-[var(--muted-foreground)]">{q.reason}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {q.options.map((opt) => (
                    <QButton
                      key={opt.value}
                      variant="outline"
                      size="sm"
                      onClick={() => onResolveQuestion(q, opt.value, opt.label)}
                    >
                      <span>{opt.label}</span>
                    </QButton>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Specimen Grid: Logos, Colors (inline editable), Typography */}
      <section id="tokens" aria-labelledby="meta-heading" className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 id="meta-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)] whitespace-nowrap">
            Base tokens
          </h2>
          <span className="text-[12px] leading-[16px] text-[var(--muted-foreground)]">
            Inherited by all folders in {master.brandName}
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[240px_1.45fr_1fr] gap-4">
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
                  <span className="text-[12px] text-[var(--muted-foreground)]">No logo extracted yet</span>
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
                  : 'Not extracted'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {resolvedLogo?.svgMarkup && (
                  <button
                    type="button"
                    title="Copy SVG markup"
                    onClick={() => onCopy(resolvedLogo.svgMarkup!, `${brandSlug}-${logoMode}.svg`)}
                    className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                )}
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
            {resolvedLogo && (
              <div className="text-[11px] text-[var(--muted-foreground)] -mt-2">
                {resolvedLogo.statusLabel}
              </div>
            )}
          </div>

          {/* Colors (click to copy, pencil to edit hex inline) */}
          <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-4 sm:p-5 flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-h-6">
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">Colors</span>
              <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">Click to copy or edit</span>
            </div>

            <div className="grid grid-cols-[repeat(auto-fit,minmax(185px,1fr))] gap-2">
              {master.colors.slice(0, 6).map((c, idx) => {
                const isEditing = editingColorIdx === idx;
                const activeHex =
                  isEditing && /^#[0-9a-fA-F]{6}$/.test(hexDraft.trim())
                    ? hexDraft.trim().toUpperCase()
                    : c.hex;
                return (
                  <div
                    key={`${c.name}-${idx}`}
                    className="relative flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--background)] hover:border-[var(--input)] transition-colors min-w-0"
                  >
                    <button
                      type="button"
                      onClick={() => onCopy(c.hex, c.hex)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className="w-6 h-6 rounded-[6px] shrink-0 border border-[var(--border)]"
                        style={{ backgroundColor: activeHex }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-[16px] font-medium text-[var(--foreground)] truncate">
                          {c.name}
                        </span>
                        {isEditing ? (
                          <input
                            type="text"
                            value={hexDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setHexDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && /^#[0-9a-fA-F]{6}$/.test(hexDraft.trim())) {
                                onUpdateColor(idx, hexDraft.trim().toUpperCase());
                                setEditingColorIdx(null);
                              } else if (e.key === 'Escape') {
                                setEditingColorIdx(null);
                              }
                            }}
                            aria-label={`Hex value for ${c.name}`}
                            className="w-20 mt-[2px] px-1 rounded-[4px] bg-[var(--secondary)] font-mono-code text-[12px] text-[var(--foreground)] outline-none"
                            autoFocus
                          />
                        ) : (
                          <span className="block font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)] mt-[2px] tabular-nums truncate">
                            {c.hex}
                          </span>
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={isEditing ? 'Save hex' : 'Edit hex'}
                      onClick={() => {
                        if (isEditing) {
                          if (/^#[0-9a-fA-F]{6}$/.test(hexDraft.trim())) {
                            onUpdateColor(idx, hexDraft.trim().toUpperCase());
                          }
                          setEditingColorIdx(null);
                        } else {
                          setEditingColorIdx(idx);
                          setHexDraft(c.hex);
                        }
                      }}
                      className="w-6 h-6 shrink-0 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                    >
                      {isEditing ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                      ) : (
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </button>
                    {isEditing && (
                      <div
                        className="absolute left-0 top-full mt-2 z-30 p-3 rounded-[10px] bg-[var(--card)] border border-[var(--input)] shadow-xl space-y-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <HexColorPicker
                          color={activeHex}
                          onChange={(nextHex) => setHexDraft(nextHex.toUpperCase())}
                          style={{ width: 180, height: 140 }}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-code text-[11px] text-[var(--ink-secondary)] tabular-nums">
                            {activeHex}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (/^#[0-9a-fA-F]{6}$/.test(hexDraft.trim())) {
                                onUpdateColor(idx, hexDraft.trim().toUpperCase());
                              }
                              setEditingColorIdx(null);
                            }}
                            className="px-2 py-0.5 rounded-[5px] bg-[#27272a] hover:bg-[#3f3f46] text-[11px] font-medium text-[#fafafa] transition-colors cursor-pointer"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Typography (aligned specimen + inline editable Heading/Body fonts) */}
          <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
            <div className="flex items-center justify-between h-6">
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">Typography</span>
              <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">
                {onUpdateTypography ? 'Click to copy or edit' : 'Click to copy'}
              </span>
            </div>

            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] px-3.5 py-3 flex items-baseline justify-between gap-3">
              <span
                className="text-[28px] leading-[1] font-semibold tracking-[-0.03em] text-[var(--foreground)] shrink-0"
                style={{ fontFamily: `"${primaryDisplayFont}", Inter, -apple-system, BlinkMacSystemFont, sans-serif` }}
              >
                Aa
              </span>
              <span
                className="text-[13px] leading-[18px] text-[var(--muted-foreground)] truncate"
                style={{ fontFamily: `"${primaryBodyFont}", Inter, -apple-system, BlinkMacSystemFont, sans-serif` }}
              >
                {primaryDisplayFont} / {primaryBodyFont}
              </span>
            </div>

            <div className="grid grid-cols-[64px_1fr] items-center gap-x-3 gap-y-2.5">
              {([
                { role: 'heading' as const, label: 'Heading', value: primaryDisplayFont },
                { role: 'body' as const, label: 'Body', value: primaryBodyFont },
              ]).map((row) => {
                const isEditing = editingFontRole === row.role;
                return (
                  <div key={row.role} className="contents">
                    <span className="text-[13px] text-[var(--ink-secondary)]">{row.label}</span>
                    <div className="flex items-center justify-end gap-1.5 min-w-0">
                      {isEditing ? (
                        <input
                          type="text"
                          value={fontDraft}
                          onChange={(e) => setFontDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && fontDraft.trim()) {
                              onUpdateTypography?.(row.role, fontDraft.trim());
                              setEditingFontRole(null);
                            } else if (e.key === 'Escape') {
                              setEditingFontRole(null);
                            }
                          }}
                          aria-label={`${row.label} font family`}
                          className="w-full max-w-[160px] h-7 px-2 rounded-[6px] bg-[var(--background)] border border-[var(--input)] font-mono-code text-[12px] text-[var(--foreground)] outline-none"
                          autoFocus
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onCopy(row.value, row.value)}
                          className="h-7 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--input)] hover:border-[rgba(237,237,237,0.24)] font-mono-code text-[12px] text-[var(--foreground)] truncate max-w-[160px] transition-colors cursor-pointer"
                          title={row.value}
                        >
                          {row.value}
                        </button>
                      )}
                      {onUpdateTypography && (
                        <button
                          type="button"
                          title={isEditing ? `Save ${row.label} font` : `Edit ${row.label} font`}
                          onClick={() => {
                            if (isEditing) {
                              if (fontDraft.trim()) onUpdateTypography(row.role, fontDraft.trim());
                              setEditingFontRole(null);
                            } else {
                              setEditingFontRole(row.role);
                              setFontDraft(row.value);
                            }
                          }}
                          className="w-6 h-6 shrink-0 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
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
                <div className="contents">
                  <span className="text-[13px] text-[var(--ink-secondary)] self-start pt-1">Scale</span>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {typeScaleSizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onCopy(`${size}px`, `${size}px`)}
                        className="px-2 py-0.5 rounded-[6px] bg-[var(--background)] border border-[var(--border)] hover:border-[rgba(237,237,237,0.24)] font-mono-code text-[12px] text-[var(--foreground)] tabular-nums transition-colors cursor-pointer"
                      >
                        {size}px
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Corner geometry graph & live demo button */}
      <CornerRadiusShowcase profile={profile} onCopy={onCopy} />

      {onProfileUpdated && onSetImageRefState && (
        <LazySection minHeight={260}>
          <BrandVisualContextSection
            profile={profile}
            onCopy={onCopy}
            onProfileUpdated={onProfileUpdated}
            onSetImageRefState={onSetImageRefState}
          />
        </LazySection>
      )}

      {variant === 'clean' ? (
        <LazySection minHeight={360}>
          <BrandInActionShowcase profile={profile} />
        </LazySection>
      ) : (
        <>
          {/* Actionable coding-agent connect & editable brand files */}
          <LazySection minHeight={320}>
            <BrandArtifactsExplorer
              profile={profile}
              onCopy={onCopy}
              onPublishFile={onPublishFile}
            />
          </LazySection>

          {/* Voice & Copy Spectrum + Concise Do/Don't Examples */}
          <LazySection minHeight={260}>
            <BrandVoiceSection
              profile={profile}
              onUpdateVoiceAxis={onUpdateVoiceAxis}
              onAddVoiceRule={onAddVoiceRule}
            />
          </LazySection>

          <LazySection minHeight={260}>
            <BrandInActionCard profile={profile} />
          </LazySection>
        </>
      )}
    </div>
  );
}
