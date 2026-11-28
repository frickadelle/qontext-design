import { useRef, useState } from 'react';
import { Check, Copy, Download, Pencil, Plus, Upload } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import { resolveVoiceSignals } from '../../lib/brandExports';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type { BrandLogoAsset, BrandQuestion, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BrandArtifactsExplorer } from './BrandArtifactsExplorer';
import { BrandInActionCard } from './BrandInActionCard';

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
  const [ruleDraft, setRuleDraft] = useState('');

  const brandSlug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const primaryDisplayFont = master.typography[0]?.family ?? 'Geist';
  const primaryBodyFont =
    master.typography.find((t) => t.role.toLowerCase().includes('body'))?.family ?? 'Inter';
  const typeScaleLine = master.typography
    .slice(0, 4)
    .map((t) => t.size.replace('px', ''))
    .reverse()
    .join(' / ');

  const resolvedLogo = resolveLogoForSurface(profile.logos, logoMode);
  const openQuestions = (profile.questions ?? []).filter((q) => !q.resolvedValue);
  const voiceSignals = resolveVoiceSignals(profile);
  const spacingScaleTokens = master.spacing.filter((s) => !/radius/i.test(s.token));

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
            <h2 id="questions-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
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

      {/* Specimen Grid: Logos, Colors (inline editable), Typography */}
      <section id="tokens" aria-labelledby="meta-heading" className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 id="meta-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed] whitespace-nowrap">
            Base tokens
          </h2>
          <span className="text-[12px] leading-[16px] text-[#85858b]">
            Inherited by all folders in {master.brandName}
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[240px_1.45fr_1fr] gap-4">
          {/* Logos */}
          <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between h-6">
              <span className="text-[13px] font-medium text-[#a1a1a6]">Logos</span>
              <div
                className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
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
                        ? 'bg-[#232325] text-[#ededed]'
                        : 'text-[#85858b] hover:text-[#ededed]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`h-[120px] rounded-[8px] border border-[rgba(237,237,237,0.08)] flex items-center justify-center p-5 transition-colors select-none ${
                logoMode === 'dark'
                  ? 'bg-[#0f0f10] text-[#ededed]'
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
                  <span className="text-[12px] text-[#85858b]">No logo extracted yet</span>
                  {onUploadLogo && (
                    <button
                      type="button"
                      onClick={() => logoUploadRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-[rgba(237,237,237,0.14)] bg-[#19191b] text-[12px] text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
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

            <div className="flex items-center justify-between gap-2 font-mono-code text-[12px] leading-[16px] text-[#85858b]">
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
                    className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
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
                    className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                )}
                {onUploadLogo && (
                  <button
                    type="button"
                    title={`Replace ${logoMode} logo`}
                    onClick={() => logoUploadRef.current?.click()}
                    className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                )}
              </div>
            </div>
            {resolvedLogo && (
              <div className="text-[11px] text-[#85858b] -mt-2">
                {resolvedLogo.statusLabel}
              </div>
            )}
          </div>

          {/* Colors (click to copy, pencil to edit hex inline) */}
          <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-4 sm:p-5 flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-h-6">
              <span className="text-[13px] font-medium text-[#a1a1a6]">Colors</span>
              <span className="font-mono-code text-[12px] text-[#85858b]">Click to copy or edit</span>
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
                    className="relative flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-[rgba(237,237,237,0.08)] bg-[#141415] hover:border-[rgba(237,237,237,0.16)] transition-colors min-w-0"
                  >
                    <button
                      type="button"
                      onClick={() => onCopy(c.hex, c.hex)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className="w-6 h-6 rounded-[6px] shrink-0 border border-white/15"
                        style={{ backgroundColor: activeHex }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-[16px] font-medium text-[#ededed] truncate">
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
                            className="w-20 mt-[2px] px-1 rounded-[4px] bg-[#232325] font-mono-code text-[12px] text-[#ededed] outline-none"
                            autoFocus
                          />
                        ) : (
                          <span className="block font-mono-code text-[12px] leading-[16px] text-[#85858b] mt-[2px] tabular-nums truncate">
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
                      className="w-6 h-6 shrink-0 rounded-[4px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
                    >
                      {isEditing ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                      ) : (
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </button>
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

          {/* Typography */}
          <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between h-6">
              <span className="text-[13px] font-medium text-[#a1a1a6]">Typography</span>
              <span className="font-mono-code text-[12px] text-[#85858b]">{primaryDisplayFont}</span>
            </div>

            <div className="text-[40px] leading-[44px] font-medium tracking-[-0.02em] text-[#ededed]">
              Aa Bb
            </div>

            <div className="flex flex-col border-t border-[rgba(237,237,237,0.08)] pt-2">
              <div className="h-8 flex items-center justify-between text-[13px]">
                <span className="text-[#a1a1a6]">Heading</span>
                <span className="font-mono-code text-[12px] text-[#85858b]">{primaryDisplayFont}</span>
              </div>
              <div className="h-8 flex items-center justify-between text-[13px]">
                <span className="text-[#a1a1a6]">Body</span>
                <span className="font-mono-code text-[12px] text-[#85858b]">{primaryBodyFont}</span>
              </div>
              <div className="h-8 flex items-center justify-between text-[13px]">
                <span className="text-[#a1a1a6]">Scale</span>
                <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">{typeScaleLine} px</span>
              </div>
              <div className="h-8 flex items-center justify-between text-[13px]">
                <span className="text-[#a1a1a6]">Controls</span>
                <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
                  {profile.constraints?.controlHeight
                    ? `${profile.constraints.controlHeight.min}–${profile.constraints.controlHeight.max} px`
                    : `${master.spacing[master.spacing.length - 1]?.value ?? '4 px'} · 4 px grid`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Space and corners (designlang-inspired quiet visual scale) */}
      {master.spacing.length > 0 && (
        <section
          id="space"
          aria-labelledby="space-heading"
          className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-4"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="space-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
              Space and corners
            </h2>
            <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
              {(spacingScaleTokens.length > 0 ? spacingScaleTokens : master.spacing).length} tokens
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              {(spacingScaleTokens.length > 0 ? spacingScaleTokens : master.spacing).slice(0, 6).map((s) => {
                const px = parseInt(s.value, 10);
                const widthPx = Number.isFinite(px) ? Math.min(220, Math.max(8, px * 2.5)) : 32;
                return (
                  <button
                    key={s.token}
                    type="button"
                    onClick={() => onCopy(s.value, s.token)}
                    className="w-full flex items-center justify-between gap-3 py-1 text-left group cursor-pointer"
                  >
                    <span className="font-mono-code text-[12px] text-[#a1a1a6] group-hover:text-[#ededed] w-28 truncate">
                      {s.token}
                    </span>
                    <span className="flex-1 flex items-center">
                      <span
                        className="h-2 rounded-[2px] bg-[#412bcf]/70 group-hover:bg-[#412bcf] transition-colors"
                        style={{ width: `${widthPx}px` }}
                      />
                    </span>
                    <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
                      {s.value}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 content-start">
              {['4px', '8px', '12px', '16px', '999px'].map((rad) => (
                <button
                  key={rad}
                  type="button"
                  onClick={() => onCopy(rad, `radius ${rad}`)}
                  className="px-3 py-2 bg-[#141415] border border-[rgba(237,237,237,0.12)] hover:border-[rgba(237,237,237,0.24)] font-mono-code text-[12px] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
                  style={{ borderRadius: rad === '999px' ? '20px' : rad }}
                >
                  {rad === '999px' ? 'full' : rad}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Designlang-inspired Accessible Spec, Tokens, Connect Agents & Prompt Pack */}
      <BrandArtifactsExplorer
        profile={profile}
        onCopy={onCopy}
        onPublishFile={onPublishFile}
      />

      {/* Voice & Copy Signals + Global Rules */}
      <section
        id="voice"
        className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-4"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[14px] font-medium text-[#ededed]">Voice and copy</h2>
          <span className="text-[12px] text-[#85858b]">
            {master.intent.brandValues.join(' · ')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3 py-2.5">
            <div className="text-[11px] text-[#85858b]">Tone</div>
            <div className="text-[13px] text-[#ededed] mt-0.5 truncate">
              {master.intent.toneKeywords.slice(0, 3).join(' · ')}
            </div>
          </div>
          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3 py-2.5">
            <div className="text-[11px] text-[#85858b]">Pronoun stance</div>
            <div className="text-[13px] text-[#ededed] mt-0.5 truncate">{voiceSignals.pronoun}</div>
          </div>
          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3 py-2.5">
            <div className="text-[11px] text-[#85858b]">Headings</div>
            <div className="text-[13px] text-[#ededed] mt-0.5 truncate">{voiceSignals.headingCase}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-[#85858b]">CTA verbs</span>
          {voiceSignals.ctaVerbs.map((verb) => (
            <span
              key={verb}
              className="px-2 py-0.5 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.08)] font-mono-code text-[#ededed]"
            >
              {verb}
            </span>
          ))}
          <span className="text-[#85858b] ml-2">Avoid</span>
          {voiceSignals.avoid.map((item) => (
            <span
              key={item}
              className="px-2 py-0.5 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[#a1a1a6]"
            >
              {item}
            </span>
          ))}
        </div>

        <div className="divide-y divide-[rgba(237,237,237,0.08)] border-t border-[rgba(237,237,237,0.08)]">
          {master.intent.voiceRules.map((rule, i) => (
            <div key={i} className="py-3 text-[13px] leading-[20px] text-[#a1a1a6]">
              {rule}
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!ruleDraft.trim()) return;
            onAddVoiceRule(ruleDraft.trim());
            setRuleDraft('');
          }}
          className="pt-2 flex items-center gap-2 border-t border-[rgba(237,237,237,0.08)]"
        >
          <input
            type="text"
            value={ruleDraft}
            onChange={(e) => setRuleDraft(e.target.value)}
            placeholder="Add a voice or taste rule"
            className="flex-1 h-8 px-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[13px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.20)]"
          />
          <QButton variant="outline" size="sm" type="submit" disabled={!ruleDraft.trim()}>
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Add</span>
          </QButton>
        </form>
      </section>

      <BrandInActionCard profile={profile} />
    </div>
  );
}
