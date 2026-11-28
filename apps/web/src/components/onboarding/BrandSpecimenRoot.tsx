import { useRef, useState } from 'react';
import { Check, Copy, Download, Pencil, Upload } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type { BrandLogoAsset, BrandQuestion, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BrandArtifactsExplorer } from './BrandArtifactsExplorer';
import { BrandInActionCard } from './BrandInActionCard';
import { BrandVoiceCard } from './BrandVoiceCard';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

interface BrandSpecimenRootProps {
  profile: BrandSystemProfile;
  logoMode: 'dark' | 'light';
  onChangeLogoMode: (mode: 'dark' | 'light') => void;
  onCopy: (value: string, label: string) => void;
  onUpdateColor: (index: number, hex: string) => void;
  onAddVoiceRule: (rule: string) => void;
  onResolveQuestion: (question: BrandQuestion, value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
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

function previewTypeSize(raw: string): string {
  const px = parseInt(raw, 10);
  if (!Number.isFinite(px)) return '16px';
  if (px >= 40) return '30px';
  if (px >= 28) return '22px';
  if (px >= 18) return '17px';
  if (px >= 14) return '14px';
  return '12px';
}

function previewFontWeight(weight: string): number {
  const lower = weight.toLowerCase();
  if (lower.includes('bold') && !lower.includes('semi')) return 700;
  if (lower.includes('semi') || lower.includes('600')) return 600;
  if (lower.includes('medium') || lower.includes('500')) return 500;
  const num = parseInt(weight, 10);
  return Number.isFinite(num) ? num : 400;
}

export function BrandSpecimenRoot({
  profile,
  logoMode,
  onChangeLogoMode,
  onCopy,
  onUpdateColor,
  onAddVoiceRule,
  onResolveQuestion,
  onPublishFile,
  onUploadLogo,
}: BrandSpecimenRootProps) {
  const { master } = profile;
  const logoUploadRef = useRef<HTMLInputElement | null>(null);
  const [editingColorIdx, setEditingColorIdx] = useState<number | null>(null);
  const [hexDraft, setHexDraft] = useState('');

  const brandSlug =
    profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const darkLogo = resolveLogoForSurface(profile.logos, 'dark');
  const lightLogo = resolveLogoForSurface(profile.logos, 'light');
  const resolvedLogo = logoMode === 'dark' ? darkLogo : lightLogo;
  const openQuestions = (profile.questions ?? []).filter((q) => !q.resolvedValue);
  const spacingScaleTokens = master.spacing.filter((s) => !/radius/i.test(s.token));

  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#412BCF';
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const radiusToken = master.spacing.find((s) => /radius/i.test(s.token));
  const rawRadius = radiusToken?.value.split(/[–-]/)[0]?.trim();
  const brandRadius = rawRadius && /^\d+px$/.test(rawRadius) ? rawRadius : '6px';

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
          className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-4"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="questions-heading" className="text-[15px] leading-[20px] font-medium text-[#ededed]">
              Clarify brand intent
            </h2>
            <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
              {openQuestions.length} open
            </span>
          </div>

          <div className="divide-y divide-[rgba(237,237,237,0.08)]">
            {openQuestions.map((q) => (
              <div key={q.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                <div className="text-[13px] font-medium text-[#ededed]">{q.question}</div>
                <p className="text-[12px] text-[#85858b]">{q.reason}</p>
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

      {/* 1. VISUAL IDENTITY: Logos + Full Tactile Color Palette + Live Typography Specimen */}
      <section id="identity" aria-labelledby="identity-heading" className="space-y-4 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="identity-heading" className="text-[15px] leading-[20px] font-medium text-[#ededed]">
              Visual identity
            </h2>
            <p className="text-[12.5px] text-[#85858b] mt-0.5">
              Core logos, color palette, and typography inherited by every channel in {master.brandName}
            </p>
          </div>
        </div>

        {/* Logo marks (Dark & Light side-by-side) */}
        <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[13px] font-medium text-[#ededed]">Logo marks</span>
              <span className="text-[12px] text-[#85858b] ml-2">
                {resolvedLogo?.statusLabel ?? 'Select a surface to copy, download, or replace'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {resolvedLogo?.svgMarkup && (
                <QButton
                  variant="outline"
                  size="sm"
                  onClick={() => onCopy(resolvedLogo.svgMarkup!, `${brandSlug}-${logoMode}.svg`)}
                >
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Copy {logoMode} SVG</span>
                </QButton>
              )}
              {resolvedLogo && (
                <QButton
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadLogoAsset(
                      `${brandSlug}-${logoMode}.${resolvedLogo.extension}`,
                      resolvedLogo.svgMarkup,
                      resolvedLogo.src
                    )
                  }
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Download</span>
                </QButton>
              )}
              {onUploadLogo && (
                <QButton
                  variant="ghost"
                  size="sm"
                  onClick={() => logoUploadRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Replace</span>
                </QButton>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { mode: 'dark' as const, label: 'On dark surface', asset: darkLogo, stageClass: 'bg-[#0f0f10] text-[#ededed]' },
                { mode: 'light' as const, label: 'On light surface', asset: lightLogo, stageClass: 'bg-[#fafafa] text-[#1a1a1a]' },
              ]
            ).map(({ mode, label, asset, stageClass }) => {
              const selected = logoMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeLogoMode(mode)}
                  className={`rounded-[10px] border p-5 h-[118px] flex flex-col items-center justify-center gap-2 transition-all cursor-pointer select-none relative ${stageClass} ${
                    selected
                      ? 'border-[#8b96fd]/60 ring-1 ring-[#8b96fd]/30'
                      : 'border-[rgba(237,237,237,0.10)] hover:border-[rgba(237,237,237,0.24)]'
                  }`}
                >
                  {asset ? (
                    <img
                      src={asset.src}
                      alt={`${master.brandName} ${mode} logo`}
                      className="max-h-[46px] max-w-[180px] object-contain"
                    />
                  ) : (
                    <span className="text-[12px] opacity-60">No {mode}-surface logo yet</span>
                  )}
                  <span
                    className={`absolute bottom-2 left-3 text-[11px] ${
                      mode === 'dark' ? 'text-[#85858b]' : 'text-[#52525b]'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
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
        </div>

        {/* Full Tactile Color Palette */}
        <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[#ededed]">
              Color palette <span className="text-[#85858b] font-normal">({master.colors.length})</span>
            </span>
            <span className="text-[12px] text-[#85858b]">Click hex to copy · pencil to edit live</span>
          </div>

          {/* Proportional visual palette strip */}
          {master.colors.length > 0 && (
            <div
              className="h-2.5 w-full rounded-full overflow-hidden flex border border-white/10"
              aria-hidden="true"
            >
              {master.colors.map((c, idx) => (
                <div
                  key={`${c.hex}-${idx}`}
                  className="h-full flex-1"
                  style={{ backgroundColor: c.hex }}
                  title={`${c.name} (${c.hex})`}
                />
              ))}
            </div>
          )}

          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
            {master.colors.map((c, idx) => {
              const isEditing = editingColorIdx === idx;
              const activeHex =
                isEditing && /^#[0-9a-fA-F]{6}$/.test(hexDraft.trim())
                  ? hexDraft.trim().toUpperCase()
                  : c.hex;
              const ink = pickReadableTextHex(activeHex);

              return (
                <div
                  key={`${c.name}-${idx}`}
                  className="relative rounded-[10px] border border-[rgba(237,237,237,0.08)] bg-[#141415] hover:border-[rgba(237,237,237,0.18)] transition-colors min-w-0"
                >
                  <div
                    className="h-12 rounded-t-[9px] px-2.5 py-2 flex items-end justify-between gap-1 border-b border-black/10"
                    style={{ backgroundColor: activeHex, color: ink }}
                  >
                    <button
                      type="button"
                      onClick={() => onCopy(c.hex, `${c.name} ${c.hex}`)}
                      title={`Copy ${c.hex}`}
                      className="font-mono-code text-[11px] font-medium opacity-90 hover:opacity-100 cursor-pointer tabular-nums"
                    >
                      {activeHex}
                    </button>
                    <button
                      type="button"
                      title={isEditing ? 'Save hex' : `Edit ${c.name}`}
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
                      className="w-5 h-5 rounded-[4px] flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer"
                      style={{
                        backgroundColor:
                          ink === '#FFFFFF' ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.45)',
                      }}
                    >
                      {isEditing ? (
                        <Check className="w-3 h-3" strokeWidth={2} />
                      ) : (
                        <Pencil className="w-3 h-3" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>

                  <div className="px-2.5 py-2">
                    <div className="text-[12.5px] font-medium text-[#ededed] truncate">{c.name}</div>
                    {isEditing ? (
                      <input
                        type="text"
                        value={hexDraft}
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
                        className="w-full mt-1 px-1.5 py-0.5 rounded-[4px] bg-[#232325] font-mono-code text-[11.5px] text-[#ededed] outline-none"
                        autoFocus
                      />
                    ) : (
                      <div className="text-[11.5px] text-[#85858b] truncate mt-0.5" title={c.usage}>
                        {c.usage}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div
                      className="absolute left-0 top-full mt-2 z-30 p-3 rounded-[10px] bg-[#19191b] border border-[rgba(237,237,237,0.14)] shadow-xl space-y-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <HexColorPicker
                        color={activeHex}
                        onChange={(nextHex) => setHexDraft(nextHex.toUpperCase())}
                        style={{ width: 180, height: 140 }}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-code text-[11px] text-[#a1a1a6] tabular-nums">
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

        {/* Live Typography Specimen — see real scaled type hierarchy, not "Aa Bb" */}
        {master.typography.length > 0 && (
          <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[13px] font-medium text-[#ededed]">Typography scale</span>
              <span className="text-[12px] text-[#85858b]">
                {Array.from(new Set(master.typography.map((t) => t.family))).join(' · ')}
              </span>
            </div>

            <div className="divide-y divide-[rgba(237,237,237,0.07)]">
              {master.typography.map((t, idx) => (
                <div
                  key={`${t.role}-${idx}`}
                  className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 sm:gap-6"
                >
                  <div className="sm:w-[190px] shrink-0">
                    <div className="text-[12.5px] font-medium text-[#d4d4d8]">{t.role}</div>
                    <div className="font-mono-code text-[11.5px] text-[#85858b] mt-0.5 tabular-nums">
                      {t.family} · {t.weight} · {t.size}
                    </div>
                  </div>
                  <div
                    className="flex-1 min-w-0 text-[#ededed] tracking-[-0.015em] truncate"
                    style={{
                      fontFamily: `"${t.family}", -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
                      fontSize: previewTypeSize(t.size),
                      fontWeight: previewFontWeight(t.weight),
                      lineHeight: 1.25,
                    }}
                  >
                    {t.sample || master.brandName}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Layout rhythm & corner shape */}
        {master.spacing.length > 0 && (
          <div
            id="space"
            className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] font-medium text-[#ededed]">Spacing rhythm</span>
                <span className="text-[12px] text-[#85858b]">Click to copy</span>
              </div>
              <div className="space-y-2">
                {(spacingScaleTokens.length > 0 ? spacingScaleTokens : master.spacing)
                  .slice(0, 6)
                  .map((s) => {
                    const px = parseInt(s.value, 10);
                    const widthPx = Number.isFinite(px) ? Math.min(180, Math.max(10, px * 3)) : 32;
                    return (
                      <button
                        key={s.token}
                        type="button"
                        onClick={() => onCopy(s.value, s.token)}
                        className="w-full flex items-center justify-between gap-3 py-1 text-left group cursor-pointer"
                      >
                        <span className="text-[12.5px] text-[#d4d4d8] group-hover:text-white w-44 truncate">
                          {s.usage || s.token}
                        </span>
                        <span className="flex-1 flex items-center">
                          <span
                            className="h-2 rounded-[2px] transition-opacity opacity-75 group-hover:opacity-100"
                            style={{ width: `${widthPx}px`, backgroundColor: primaryHex }}
                          />
                        </span>
                        <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums shrink-0">
                          {s.value}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] font-medium text-[#ededed]">Corners &amp; controls</span>
                <span className="font-mono-code text-[12px] text-[#85858b]">
                  {radiusToken ? radiusToken.value : brandRadius}
                  {profile.constraints?.controlHeight
                    ? ` · ${profile.constraints.controlHeight.min}–${profile.constraints.controlHeight.max}px`
                    : ''}
                </span>
              </div>
              <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-flex items-center h-9 px-4 text-[13px] font-medium select-none"
                    style={{
                      backgroundColor: primaryHex,
                      color: textOnPrimary,
                      borderRadius: brandRadius,
                    }}
                  >
                    Primary button
                  </span>
                  <span
                    className="inline-flex items-center h-9 px-3.5 text-[12.5px] text-[#d4d4d8] bg-[#19191b] border border-[rgba(237,237,237,0.14)] select-none"
                    style={{ borderRadius: brandRadius }}
                  >
                    Input / card
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {['2px', '4px', '8px', '12px', 'full'].map((rad) => (
                    <button
                      key={rad}
                      type="button"
                      onClick={() => onCopy(rad === 'full' ? '999px' : rad, `radius ${rad}`)}
                      className="px-2.5 py-1 bg-[#19191b] border border-[rgba(237,237,237,0.10)] hover:border-[rgba(237,237,237,0.24)] font-mono-code text-[11.5px] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
                      style={{ borderRadius: rad === 'full' ? '999px' : rad }}
                    >
                      {rad}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. LIVE PREVIEW: Before vs After Qontext right up front */}
      <BrandInActionCard profile={profile} />

      {/* 3. VOICE & TONE: Human Do / Don't guide with live brand button copy */}
      <BrandVoiceCard profile={profile} onAddVoiceRule={onAddVoiceRule} />

      {/* 4. USE WITH AI & DEVELOPERS: Guided human setup + on-demand raw specs */}
      <BrandArtifactsExplorer
        profile={profile}
        onCopy={onCopy}
        onPublishFile={onPublishFile}
      />
    </div>
  );
}
