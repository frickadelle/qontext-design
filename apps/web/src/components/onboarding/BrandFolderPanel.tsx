import { ArrowRight, Check, Code2, Copy, Layers, Loader2, Sparkles } from 'lucide-react';
import type {
  BrandReadinessGap,
  BrandSubLayer,
  BrandSystemProfile,
  TaggedBrandAsset,
} from '../../types/brandSystem';
import type { RagRankedAsset } from '../../lib/onboardingRag';
import { QButton } from '../QButton';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

interface BrandFolderPanelProps {
  profile: BrandSystemProfile;
  activeSub?: BrandSubLayer;
  activeGap?: BrandReadinessGap;
  scopedAssets: RagRankedAsset[];
  openCodeId: string | null;
  isRefining: boolean;
  onToggleCode: (id: string | null) => void;
  onCopy: (value: string, label: string) => void;
  onDeriveGap: (gap: BrandReadinessGap) => void;
}

function AssetVisualPreview({
  asset,
  primaryHex,
  textOnPrimary,
  statusGreen,
}: {
  asset: TaggedBrandAsset;
  primaryHex: string;
  textOnPrimary: string;
  statusGreen: string;
}) {
  const hay = `${asset.title} ${asset.description} ${asset.tags.join(' ')}`.toLowerCase();

  // Compact internal ops button & status pill
  if (asset.category === 'component' && /compact|ops|sally|baam|badge|pill/.test(hay)) {
    return (
      <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-5 items-center rounded-[3px] px-2 text-[11.5px] font-medium"
            style={{ backgroundColor: `${statusGreen}24`, color: statusGreen }}
          >
            Available
          </span>
          <span className="text-[12px] text-[#85858b]">28px dense control</span>
        </div>
        <span
          className="inline-flex h-7 items-center rounded-[4px] px-2.5 text-[12px] font-medium select-none"
          style={{ backgroundColor: primaryHex, color: textOnPrimary }}
        >
          Approve swap
        </span>
      </div>
    );
  }

  // Primary CTA button specimen
  if (asset.category === 'component' || /button|cta/.test(hay)) {
    return (
      <div className="rounded-[8px] bg-[#fafafa] border border-[rgba(237,237,237,0.12)] px-4 py-4 flex items-center justify-between gap-3">
        <span
          className="inline-flex h-11 items-center rounded-[4px] px-5 text-[13.5px] font-medium select-none"
          style={{ backgroundColor: primaryHex, color: textOnPrimary }}
        >
          Auto konfigurieren
        </span>
        <span className="font-mono-code text-[11px] text-[#52525b]">48px · 4px radius · flat</span>
      </div>
    );
  }

  // Overlay-only elevation shadow specimen
  if (/shadow|elevation|modal|overlay/.test(hay)) {
    return (
      <div className="rounded-[8px] bg-[#f4f4f6] border border-[rgba(237,237,237,0.12)] px-4 py-4 flex items-center justify-center gap-4">
        <div className="px-3 py-2 rounded-[4px] bg-white border border-black/10 text-[11.5px] text-[#52525b]">
          Static card (flat)
        </div>
        <div
          className="px-3.5 py-2 rounded-[4px] bg-white text-[11.5px] font-medium text-[#18181b]"
          style={{ boxShadow: '0 2px 15px rgba(26, 26, 26, 0.14)' }}
        >
          Floating modal
        </div>
      </div>
    );
  }

  // Social color-matched aspect frames
  if (asset.category === 'layout' || /social|instagram|hsb|aspect/.test(hay)) {
    return (
      <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-4 py-3.5 flex items-end justify-center gap-4">
        {[
          { label: '1:1', cls: 'w-11 h-11', bg: primaryHex },
          { label: '9:16', cls: 'w-8 h-12', bg: '#263859' },
          { label: '16:9', cls: 'w-16 h-9', bg: '#2d3b32' },
        ].map((frame) => (
          <div key={frame.label} className="flex flex-col items-center gap-1.5">
            <div
              className={`${frame.cls} rounded-[4px] border border-white/15 flex items-center justify-center text-[10px] font-mono-code text-white/90`}
              style={{ backgroundColor: frame.bg }}
            >
              {frame.label}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Broadcast / TV color grading look & feel
  if (asset.category === 'motion' || /tv|film|grading|daylight/.test(hay)) {
    return (
      <div
        className="rounded-[8px] border border-[rgba(237,237,237,0.10)] px-4 py-3.5 flex items-center justify-between"
        style={{
          background: 'linear-gradient(110deg, #2b352c 0%, #5b5239 55%, #d6b67b 100%)',
        }}
      >
        <span className="text-[12px] font-medium text-white drop-shadow-sm">
          Golden hour · 35mm fine grain
        </span>
        <span className="font-mono-code text-[11px] text-white/85">16:9 Broadcast</span>
      </div>
    );
  }

  // Voice / icon rule preview
  if (asset.category === 'voice-rule' || /emoji|icon/.test(hay)) {
    return (
      <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-4 py-3 flex items-center justify-between gap-3 text-[12px]">
        <span className="inline-flex items-center gap-1.5 text-[#4cc38a]">
          <Check className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Material Icons (filled)</span>
        </span>
        <span className="text-[#e5484d] line-through opacity-80">No emojis in UI</span>
      </div>
    );
  }

  return null;
}

export function BrandFolderPanel({
  profile,
  activeSub,
  activeGap,
  scopedAssets,
  openCodeId,
  isRefining,
  onToggleCode,
  onCopy,
  onDeriveGap,
}: BrandFolderPanelProps) {
  const primaryHex =
    normalizeHexInput(
      profile.master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        profile.master.colors[0]?.hex ??
        ''
    ) ?? '#412BCF';
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const statusGreen =
    normalizeHexInput(
      profile.master.colors.find((c) => /green|ok|success|available/i.test(`${c.role} ${c.name}`))?.hex ??
        ''
    ) ?? '#4CC38A';

  return (
    <div className="space-y-6">
      {activeSub && (
        <section className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-5">
          {/* Plain-English channel overview */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-[64ch]">
              <div className="text-[12px] text-[#85858b]">{activeSub.contextHint}</div>
              <p className="text-[15px] leading-[22px] text-[#ededed]">{activeSub.goal}</p>
            </div>
            {activeSub.formats && activeSub.formats.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {activeSub.formats.map((fmt) => (
                  <span
                    key={fmt}
                    className="px-2.5 py-1 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[12px] text-[#d4d4d8]"
                  >
                    {fmt}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Visual Master -> Channel Override Diff Cards */}
          {activeSub.overrides.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-[rgba(237,237,237,0.08)]">
              <div className="text-[13px] font-medium text-[#ededed]">
                What changes from {profile.master.brandName} master
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeSub.overrides.map((ov, idx) => (
                  <div
                    key={idx}
                    className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3.5 space-y-2"
                  >
                    <div className="text-[12.5px] font-medium text-[#ededed]">{ov.property}</div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="px-2 py-0.5 rounded-[5px] bg-[#19191b] text-[#85858b] line-through">
                        {ov.masterValue}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#85858b] shrink-0" strokeWidth={1.5} />
                      <span className="px-2 py-0.5 rounded-[5px] bg-[#412bcf]/15 border border-[#412bcf]/30 text-[#ededed] font-medium">
                        {ov.layerValue}
                      </span>
                    </div>
                    <p className="text-[12px] leading-[17px] text-[#85858b]">{ov.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rules + Inherited DNA */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[rgba(237,237,237,0.08)]">
            <div className="space-y-2">
              <div className="text-[12.5px] font-medium text-[#d4d4d8]">Channel rules</div>
              <ul className="space-y-1.5">
                {activeSub.rules.map((rule, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] leading-[19px] text-[#a1a1a6]">
                    <Check className="w-3.5 h-3.5 text-[#4cc38a] shrink-0 mt-[3px]" strokeWidth={1.75} />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#d4d4d8]">
                <Layers className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
                <span>Inherited from {profile.master.brandName}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeSub.inheritedFromMaster.map((item) => (
                  <span
                    key={item}
                    className="px-2.5 py-1 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[12px] text-[#a1a1a6]"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Open gap callout */}
          {activeGap && (
            <div className="rounded-[10px] bg-[#e5a93c]/[0.07] border border-[#e5a93c]/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[13px] font-medium text-[#ededed]">
                  <span className="w-2 h-2 rounded-full bg-[#e5a93c] shrink-0" />
                  <span>{activeGap.title}</span>
                </div>
                <p className="text-[12px] text-[#a1a1a6] pl-4">{activeGap.suggestion}</p>
              </div>
              <QButton
                variant="outline"
                size="sm"
                disabled={isRefining}
                onClick={() => onDeriveGap(activeGap)}
              >
                {isRefining ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#e5a93c]" strokeWidth={1.5} />
                )}
                <span>Derive rules</span>
              </QButton>
            </div>
          )}
        </section>
      )}

      {/* Visual Components & Guidelines */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <div>
            <h2 className="text-[15px] font-medium text-[#ededed]">Components &amp; guidelines</h2>
            <p className="text-[12.5px] text-[#85858b] mt-0.5">
              Visual examples and reusable patterns active in this channel
            </p>
          </div>
          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
            {scopedAssets.length} items
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {scopedAssets.map(({ asset, inheritedFromRoot }) => {
            const codeOpen = openCodeId === asset.id;
            return (
              <div
                key={asset.id}
                className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[#ededed]">{asset.title}</div>
                      <div className="text-[11.5px] text-[#85858b] mt-0.5">
                        {asset.contextLabel}
                        {inheritedFromRoot ? ' · inherited' : ''}
                      </div>
                    </div>
                    {asset.specCode && (
                      <div className="flex items-center gap-1 shrink-0">
                        <QButton
                          variant="ghost"
                          size="sm"
                          onClick={() => onToggleCode(codeOpen ? null : asset.id)}
                        >
                          <Code2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>{codeOpen ? 'Hide' : 'Code'}</span>
                        </QButton>
                        <QButton
                          variant="outline"
                          size="icon"
                          title="Copy snippet"
                          onClick={() => onCopy(asset.specCode ?? '', asset.title)}
                        >
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </QButton>
                      </div>
                    )}
                  </div>

                  <AssetVisualPreview
                    asset={asset}
                    primaryHex={primaryHex}
                    textOnPrimary={textOnPrimary}
                    statusGreen={statusGreen}
                  />

                  <p className="text-[12.5px] leading-[19px] text-[#a1a1a6]">{asset.description}</p>

                  {codeOpen && asset.specCode && (
                    <pre className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3 text-[11.5px] font-mono-code text-[#cad5e2] overflow-x-auto">
                      {asset.specCode}
                    </pre>
                  )}
                </div>

                {asset.sourceFile && (
                  <div className="pt-2.5 border-t border-[rgba(237,237,237,0.06)] text-[11.5px] text-[#85858b]">
                    Source: {asset.sourceFile}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
