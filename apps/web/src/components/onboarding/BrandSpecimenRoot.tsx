import { useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { resolveVoiceSignals } from '../../lib/brandExports';
import type { BrandLogoAsset, BrandQuestion, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BrandArtifactsExplorer } from './BrandArtifactsExplorer';

interface BrandSpecimenRootProps {
  profile: BrandSystemProfile;
  logoMode: 'dark' | 'light';
  onChangeLogoMode: (mode: 'dark' | 'light') => void;
  onCopy: (value: string, label: string) => void;
  onUpdateColor: (index: number, hex: string) => void;
  onAddVoiceRule: (rule: string) => void;
  onResolveQuestion: (question: BrandQuestion, value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
}

function logoSrc(logo?: BrandLogoAsset): string | null {
  if (!logo) return null;
  if (logo.dataUri) return logo.dataUri;
  if (logo.svgMarkup) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logo.svgMarkup)}`;
  }
  return logo.imageUrl ?? null;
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
}: BrandSpecimenRootProps) {
  const { master } = profile;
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

  const activeLogo = logoMode === 'dark' ? profile.logos?.onDark : profile.logos?.onLight;
  const activeLogoSrc = logoSrc(activeLogo);
  const openQuestions = (profile.questions ?? []).filter((q) => !q.resolvedValue);
  const voiceSignals = resolveVoiceSignals(profile);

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
      <section id="tokens" aria-labelledby="meta-heading">
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <h2 id="meta-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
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
              className={`h-[120px] rounded-[8px] border border-[rgba(237,237,237,0.08)] flex items-center justify-center p-4 transition-colors select-none ${
                logoMode === 'dark'
                  ? 'bg-[#0f0f10] text-[#ededed]'
                  : 'bg-[#fafafa] text-[#1a1a1a]'
              }`}
            >
              {activeLogoSrc ? (
                <img
                  src={activeLogoSrc}
                  alt={`${master.brandName} ${logoMode} logo`}
                  className="max-h-[72px] max-w-full object-contain"
                />
              ) : (
                <span className="text-[28px] font-medium tracking-[-0.02em]">
                  {master.brandName}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between font-mono-code text-[12px] leading-[16px] text-[#85858b]">
              <span className="truncate">
                {logoMode === 'dark' ? `${brandSlug}-dark.svg` : `${brandSlug}-light.svg`}
              </span>
              <span>{activeLogoSrc ? 'Extracted' : 'Wordmark'}</span>
            </div>
          </div>

          {/* Colors (click to copy, pencil to edit hex inline) */}
          <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between h-6">
              <span className="text-[13px] font-medium text-[#a1a1a6]">Colors</span>
              <span className="font-mono-code text-[12px] text-[#85858b]">Click to copy or edit</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {master.colors.slice(0, 6).map((c, idx) => {
                const isEditing = editingColorIdx === idx;
                return (
                  <div
                    key={`${c.name}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-[rgba(237,237,237,0.08)] bg-[#141415] hover:border-[rgba(237,237,237,0.16)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onCopy(c.hex, c.hex)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className="w-6 h-6 rounded-[6px] shrink-0 border border-white/15"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="min-w-0">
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
                          <span className="block font-mono-code text-[12px] leading-[16px] text-[#85858b] mt-[2px] tabular-nums">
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
                      className="w-6 h-6 rounded-[4px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
                    >
                      {isEditing ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                      ) : (
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </button>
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
              {master.spacing.length} tokens
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              {master.spacing.slice(0, 6).map((s) => {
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
    </div>
  );
}
