import { useState } from 'react';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { McpConnectCard } from './McpConnectCard';
import {
  normalizeHexInput,
  pickReadableTextHex,
  resolveLogoSvgSummary,
} from './onboardingFlowUtils';

interface LivePreviewReadyCardProps {
  profile: BrandSystemProfile;
  domain: string;
  mcpUrl?: string;
  initCommand?: string;
  onBack: () => void;
  onOpenHub: () => void;
}

export function LivePreviewReadyCard({
  profile,
  domain,
  mcpUrl,
  initCommand,
  onBack,
  onOpenHub,
}: LivePreviewReadyCardProps) {
  const [previewSurface, setPreviewSurface] = useState<'customer' | 'compact'>('customer');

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
  const logoSummary = resolveLogoSvgSummary(profile, domain);
  const activeLogoSrc = isLightCanvas ? logoSummary.lightSrc : logoSummary.darkSrc;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          {master.brandName} is ready in Qontext
        </h1>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Live preview using your confirmed colors, logo, and typography.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[var(--muted-foreground)]">Preview</span>
            <div className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]">
              {(
                [
                  ['customer', 'Customer'],
                  ['compact', 'Compact'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreviewSurface(id)}
                  className={`px-2 py-0.5 rounded-[4px] text-[11.5px] transition-colors cursor-pointer ${
                    previewSurface === id
                      ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="rounded-[8px] border border-[var(--border)] transition-colors"
            style={{
              backgroundColor: canvasHex,
              color: textOnCanvas,
              padding: previewSurface === 'customer' ? '16px' : '12px',
              fontFamily: `${headingFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
            }}
          >
            <div className="flex items-center mb-3">
              <img
                src={activeLogoSrc}
                alt={master.brandName}
                className="h-5 max-w-[120px] object-contain"
              />
            </div>

            {previewSurface === 'customer' ? (
              <div className="space-y-3">
                <div className="text-[15px] font-semibold tracking-[-0.015em] leading-snug">
                  {master.tagline}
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
            ) : (
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-current/10 text-[12px]">
                <span className="font-medium truncate">{master.brandName} Workspace</span>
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

        {(mcpUrl || initCommand) && (
          <div className="pt-3 border-t border-[var(--border)]">
            <McpConnectCard
              profile={profile}
              mcpUrlOverride={mcpUrl}
              cliCommandOverride={initCommand}
              showCliToggle={Boolean(initCommand)}
              compact
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <QButton variant="ghost" size="sm" onClick={onBack}>
            <span>Back</span>
          </QButton>

          <QButton variant="primary" size="sm" onClick={onOpenHub}>
            <span>Open brand hub</span>
          </QButton>
        </div>
      </div>
    </div>
  );
}
