import { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import {
  normalizeHexInput,
  pickReadableTextHex,
  resolveLogoSvgSummary,
} from './onboardingFlowUtils';

interface LivePreviewReadyCardProps {
  profile: BrandSystemProfile;
  domain: string;
  convertedByF13: boolean;
  initCommand: string;
  onBack: () => void;
  onOpenEmailFlow?: () => void;
  onOpenHub: () => void;
}

export function LivePreviewReadyCard({
  profile,
  domain,
  convertedByF13,
  initCommand,
  onBack,
  onOpenEmailFlow,
  onOpenHub,
}: LivePreviewReadyCardProps) {
  const [previewSurface, setPreviewSurface] = useState<'customer' | 'email' | 'compact'>('customer');
  const [copiedCmd, setCopiedCmd] = useState(false);

  const { master } = profile;
  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#0072EA';

  const bgCandidate = master.colors.find((c) => /background|surface|white/i.test(`${c.role} ${c.name}`));
  const canvasHex = normalizeHexInput(bgCandidate?.hex ?? '') ?? '#FAFAFA';
  const textOnCanvas = pickReadableTextHex(canvasHex);
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const isLightCanvas = textOnCanvas === '#111114';

  const radius =
    master.spacing.find((s) => /radius/i.test(s.token))?.value.split(/[–-]/)[0]?.trim() || '6px';
  const headingFont = master.typography[0]?.family ?? 'Inter';
  const ctaVerb = master.intent.signals?.ctaVerbs?.[0] || 'Continue';
  const logoSummary = resolveLogoSvgSummary(profile, domain, convertedByF13);
  const activeLogoSrc = isLightCanvas ? logoSummary.lightSrc : logoSummary.darkSrc;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          {master.brandName} is ready in Qontext
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          Live preview using your confirmed colors, SVG logo, typography, and voice rules.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <span className="q-laser-edge" aria-hidden="true" />
        {/* Live Agent Output Preview */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-[#85858b]">Agent output preview</span>
            <div className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]">
              {(
                [
                  ['customer', 'Customer'],
                  ['email', 'Email'],
                  ['compact', 'Compact'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreviewSurface(id)}
                  className={`px-2 py-0.5 rounded-[4px] text-[11.5px] transition-colors cursor-pointer ${
                    previewSurface === id
                      ? 'bg-[#232325] text-[#ededed]'
                      : 'text-[#85858b] hover:text-[#ededed]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="rounded-[8px] border border-[rgba(237,237,237,0.10)] transition-colors"
            style={{
              backgroundColor: previewSurface === 'email' ? '#FFFFFF' : canvasHex,
              color: previewSurface === 'email' ? '#111114' : textOnCanvas,
              padding: previewSurface === 'compact' ? '12px' : '16px',
              fontFamily: `${headingFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
            }}
          >
            <div className="flex items-center justify-between gap-3 mb-2.5">
              <img
                src={previewSurface === 'email' ? logoSummary.lightSrc : activeLogoSrc}
                alt={master.brandName}
                className="h-5 max-w-[110px] object-contain"
              />
              <span className="font-mono-code text-[10.5px] opacity-60">
                {previewSurface === 'email'
                  ? `hello@${domain} · 600px`
                  : `${headingFont} · ${primaryHex} · ${radius}`}
              </span>
            </div>

            {previewSurface === 'customer' ? (
              <div className="space-y-2.5">
                <div>
                  <div className="text-[15px] font-semibold tracking-[-0.015em] leading-snug">
                    {master.tagline}
                  </div>
                  <div className="text-[12px] opacity-70 mt-0.5">
                    {master.intent.signals?.pronoun ?? 'You-focused'} ·{' '}
                    {master.intent.toneKeywords.slice(0, 2).join(' · ') || 'Clear'}
                  </div>
                </div>
                <span
                  className="inline-flex items-center h-9 px-4 text-[12.5px] font-medium"
                  style={{
                    backgroundColor: primaryHex,
                    color: textOnPrimary,
                    borderRadius: radius,
                  }}
                >
                  {ctaVerb}
                </span>
              </div>
            ) : previewSurface === 'email' ? (
              <div className="space-y-2 pt-2 border-t border-black/10">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: primaryHex }}>
                  Customer onboarding email
                </div>
                <div className="text-[14px] font-semibold tracking-[-0.01em] leading-snug">
                  Welcome to {master.brandName}
                </div>
                <div className="text-[12px] opacity-70 leading-relaxed">
                  {master.tagline}
                </div>
                <span
                  className="inline-flex items-center h-8 px-3.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: primaryHex,
                    color: textOnPrimary,
                    borderRadius: radius,
                  }}
                >
                  {ctaVerb}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-current/10 text-[12px]">
                <span className="font-medium truncate">{master.brandName} Ops · 28px controls</span>
                <span
                  className="inline-flex items-center h-7 px-2.5 text-[11.5px] font-medium shrink-0"
                  style={{
                    backgroundColor: primaryHex,
                    color: textOnPrimary,
                    borderRadius: '4px',
                  }}
                >
                  {ctaVerb}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Connect coding agents */}
        <div className="pt-3 border-t border-[rgba(237,237,237,0.08)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[#ededed]">Connect coding agents</span>
            <span className="font-mono-code text-[11.5px] text-[#85858b]">
              CLI hook · MCP · DESIGN.md
            </span>
          </div>

          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3 py-2 font-mono-code text-[11.5px] text-[#cad5e2] overflow-x-auto whitespace-nowrap">
            {initCommand}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <QButton variant="ghost" size="sm" onClick={onBack}>
              <span>Back</span>
            </QButton>
            <QButton
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(initCommand);
                setCopiedCmd(true);
                setTimeout(() => setCopiedCmd(false), 1600);
              }}
            >
              {copiedCmd ? (
                <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.8} />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
              )}
              <span>{copiedCmd ? 'Copied' : 'Copy command'}</span>
            </QButton>
          </div>

          <div className="flex items-center gap-2">
            {onOpenEmailFlow && (
              <QButton variant="outline" size="sm" onClick={onOpenEmailFlow}>
                <Mail className="w-3.5 h-3.5 text-[#8b96fd]" strokeWidth={1.6} />
                <span>Email flow</span>
              </QButton>
            )}
            <QButton variant="primary" size="sm" onClick={onOpenHub}>
              <span>Open brand hub</span>
            </QButton>
          </div>
        </div>
      </div>
    </div>
  );
}
