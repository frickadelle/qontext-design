import { useMemo, useState } from 'react';
import { Copy, Ruler } from 'lucide-react';
import { deriveSpaceCornerSpec } from '../../lib/spaceCornerSpec';
import type { BrandSystemProfile } from '../../types/brandSystem';

interface SpaceAndCornersSectionProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
}

export function SpaceAndCornersSection({ profile, onCopy }: SpaceAndCornersSectionProps) {
  const spec = useMemo(() => deriveSpaceCornerSpec(profile), [profile]);
  const [surfaceOverride, setSurfaceOverride] = useState<'brand' | 'dark'>('brand');
  const [showGuides, setShowGuides] = useState(false);
  const [primaryHovered, setPrimaryHovered] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [inputDraft, setInputDraft] = useState('');

  const isDarkStage = surfaceOverride === 'dark' || !spec.surface.isLightCanvas;
  const stageBg = surfaceOverride === 'dark' ? '#0f0f10' : spec.surface.canvasHex;
  const stageCardBg = surfaceOverride === 'dark' ? '#19191b' : spec.surface.cardHex;
  const stageInk = surfaceOverride === 'dark' ? '#ededed' : spec.surface.inkHex;
  const stageMuted = surfaceOverride === 'dark' ? '#85858b' : spec.surface.mutedInkHex;
  const stageBorder = surfaceOverride === 'dark' ? 'rgba(237, 237, 237, 0.14)' : spec.surface.borderHex;
  const fontStack = `${spec.typography.bodyFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`;
  const headingStack = `${spec.typography.headingFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`;
  const buttonRows = [spec.buttons.primary, spec.buttons.secondary, spec.buttons.compact];

  return (
    <section
      id="space"
      aria-labelledby="space-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="space-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
            Space and corners
          </h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
            Spacing rhythm, corner radii by role, and live {spec.brandName} components
          </p>
        </div>

        <div className="flex items-center gap-2">
          {spec.surface.isLightCanvas && (
            <div
              className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]"
              role="group"
              aria-label="Component preview surface"
            >
              {([['brand', 'Brand canvas'], ['dark', 'Dark']] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSurfaceOverride(mode)}
                  className={`px-2 py-1 rounded-[4px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                    surfaceOverride === mode ? 'bg-[var(--secondary)] text-[var(--foreground)]' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowGuides((v) => !v)}
            aria-pressed={showGuides}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border text-[12px] transition-colors cursor-pointer ${
              showGuides
                ? 'bg-[var(--secondary)] border-[rgba(237,237,237,0.22)] text-[var(--foreground)]'
                : 'bg-[var(--background)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Guides</span>
          </button>
        </div>
      </div>

      {/* Token scales: Spacing rhythm + Corner radii by role */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">Spacing scale</span>
            <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)] tabular-nums">
              {spec.spacingScale.length} steps · click to copy
            </span>
          </div>

          <div className="space-y-1.5">
            {spec.spacingScale.map((s) => {
              const px = parseInt(s.value, 10);
              const widthPx = Number.isFinite(px) ? Math.min(120, Math.max(8, px * 3)) : 28;
              return (
                <button
                  key={s.token}
                  type="button"
                  onClick={() => onCopy(s.value, s.token)}
                  className="w-full flex items-center justify-between gap-3 py-1 px-1.5 -mx-1.5 rounded-[6px] hover:bg-[var(--card)] text-left group transition-colors cursor-pointer"
                >
                  <span className="font-mono-code text-[12px] text-[var(--foreground)] w-24 shrink-0 truncate">
                    {s.token}
                  </span>
                  <span className="flex-1 flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2 rounded-[2px] shrink-0 opacity-85 group-hover:opacity-100"
                      style={{ width: `${widthPx}px`, backgroundColor: spec.surface.primaryHex }}
                    />
                    <span className="text-[11.5px] text-[var(--muted-foreground)] truncate hidden sm:inline">
                      {s.usage}
                    </span>
                  </span>
                  <span className="font-mono-code text-[12px] text-[var(--ink-secondary)] tabular-nums shrink-0">
                    {s.value}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">Corner radii by role</span>
            <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
              Default: {spec.buttons.primary.radius}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {spec.radiusRoles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => onCopy(`border-radius: ${role.value};`, `${role.usage} radius`)}
                className={`flex items-center gap-2.5 p-2.5 rounded-[8px] border text-left transition-colors cursor-pointer ${
                  role.isDefault
                    ? 'bg-[var(--card)] border-[rgba(237,237,237,0.20)] hover:border-[rgba(237,237,237,0.32)]'
                    : 'bg-[var(--card)]/60 border-[var(--border)] hover:border-[rgba(237,237,237,0.18)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-7 h-7 shrink-0 border-2"
                  style={{
                    borderRadius: role.previewRadius,
                    borderColor: role.isDefault ? spec.surface.primaryHex : 'rgba(237,237,237,0.28)',
                    backgroundColor: role.isDefault ? `${spec.surface.primaryHex}1f` : 'rgba(237,237,237,0.03)',
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-1">
                    <span className="font-mono-code text-[12px] font-medium text-[var(--foreground)] tabular-nums">
                      {role.label}
                    </span>
                    {role.isDefault && (
                      <span className="font-mono-code text-[10px] px-1.5 py-[1px] rounded-[4px] bg-[var(--secondary)] text-[var(--ink-secondary)]">
                        Default
                      </span>
                    )}
                  </span>
                  <span className="block text-[11.5px] text-[var(--muted-foreground)] truncate mt-0.5">{role.usage}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Component Specimens */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[12px] font-medium text-[var(--ink-secondary)]">Live component specimens</span>
          <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)]">{spec.elevationNote}</span>
        </div>

        {/* Buttons showcase */}
        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-[13px] font-medium text-[var(--foreground)]">Buttons</span>
              <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
                Main CTA · Secondary · Ghost · Compact
              </span>
            </div>
            <button
              type="button"
              onClick={() => onCopy(spec.buttons.primary.cssSnippet, 'primary button CSS')}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[5px] text-[11.5px] font-mono-code text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
            >
              <Copy className="w-3 h-3" strokeWidth={1.5} />
              <span>Copy CSS</span>
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-4 items-stretch">
            <div
              className="rounded-[8px] border p-4 sm:p-5 flex flex-col justify-between gap-4"
              style={{ backgroundColor: stageBg, borderColor: stageBorder, fontFamily: fontStack }}
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex flex-col items-start gap-1">
                  <button
                    type="button"
                    onMouseEnter={() => setPrimaryHovered(true)}
                    onMouseLeave={() => setPrimaryHovered(false)}
                    onClick={() => onCopy(spec.buttons.primary.cssSnippet, 'primary button CSS')}
                    className="inline-flex items-center justify-center transition-colors cursor-pointer"
                    style={{
                      height: `${spec.buttons.primary.heightPx}px`,
                      padding: `0 ${spec.buttons.primary.paddingX}px`,
                      borderRadius: spec.buttons.primary.radius,
                      backgroundColor: primaryHovered ? spec.surface.primaryPressedHex : spec.surface.primaryHex,
                      color: spec.surface.primaryTextHex,
                      fontSize: spec.buttons.primary.fontSize,
                      fontWeight: 500,
                      outline: showGuides ? `1px dashed ${spec.surface.primaryHex}` : undefined,
                      outlineOffset: showGuides ? '3px' : undefined,
                    }}
                  >
                    {spec.buttons.primary.label}
                  </button>
                  {showGuides && (
                    <span className="font-mono-code text-[10px] tabular-nums" style={{ color: stageMuted }}>
                      h:{spec.buttons.primary.heightPx}px · r:{spec.buttons.primary.radius} · px:{spec.buttons.primary.paddingX}px
                    </span>
                  )}
                </div>

                <div className="inline-flex flex-col items-start gap-1">
                  <button
                    type="button"
                    onClick={() => onCopy(spec.buttons.secondary.cssSnippet, 'secondary button CSS')}
                    className="inline-flex items-center justify-center transition-opacity hover:opacity-85 cursor-pointer"
                    style={{
                      height: `${spec.buttons.secondary.heightPx}px`,
                      padding: `0 ${spec.buttons.secondary.paddingX}px`,
                      borderRadius: spec.buttons.secondary.radius,
                      backgroundColor: stageCardBg,
                      color: stageInk,
                      border: `1px solid ${stageBorder}`,
                      fontSize: spec.buttons.secondary.fontSize,
                      fontWeight: 500,
                    }}
                  >
                    {spec.buttons.secondary.label}
                  </button>
                  {showGuides && (
                    <span className="font-mono-code text-[10px] tabular-nums" style={{ color: stageMuted }}>
                      h:{spec.buttons.secondary.heightPx}px · r:{spec.buttons.secondary.radius}
                    </span>
                  )}
                </div>

                <div className="inline-flex flex-col items-start gap-1">
                  <button
                    type="button"
                    onClick={() => onCopy(spec.buttons.ghost.cssSnippet, 'ghost button CSS')}
                    className="inline-flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
                    style={{
                      height: `${spec.buttons.ghost.heightPx}px`,
                      padding: `0 ${spec.buttons.ghost.paddingX}px`,
                      borderRadius: spec.buttons.ghost.radius,
                      backgroundColor: 'transparent',
                      color: stageInk,
                      fontSize: spec.buttons.ghost.fontSize,
                      fontWeight: 500,
                    }}
                  >
                    {spec.buttons.ghost.label}
                  </button>
                  {showGuides && (
                    <span className="font-mono-code text-[10px] tabular-nums" style={{ color: stageMuted }}>
                      ghost · r:{spec.buttons.ghost.radius}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t" style={{ borderColor: stageBorder }}>
                <span className="text-[11.5px]" style={{ color: stageMuted }}>
                  Compact / internal ops control
                </span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onCopy(spec.buttons.compact.cssSnippet, 'compact button CSS')}
                    className="inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-90"
                    style={{
                      height: `${spec.buttons.compact.heightPx}px`,
                      padding: `0 ${spec.buttons.compact.paddingX}px`,
                      borderRadius: spec.buttons.compact.radius,
                      backgroundColor: spec.surface.primaryHex,
                      color: spec.surface.primaryTextHex,
                      fontSize: spec.buttons.compact.fontSize,
                      fontWeight: 500,
                    }}
                  >
                    {spec.buttons.compact.label}
                  </button>
                  {showGuides && (
                    <span className="font-mono-code text-[10px] tabular-nums" style={{ color: stageMuted }}>
                      h:{spec.buttons.compact.heightPx}px · r:{spec.buttons.compact.radius}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="divide-y divide-[rgba(237,237,237,0.08)] flex flex-col justify-center">
              {buttonRows.map((btn) => (
                <button
                  key={btn.role}
                  type="button"
                  onClick={() => onCopy(btn.cssSnippet, `${btn.role} CSS`)}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left group cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--foreground)] group-hover:text-white">{btn.role}</div>
                    <div className="text-[11.5px] text-[var(--muted-foreground)] truncate">{btn.specNote}</div>
                  </div>
                  <div className="font-mono-code text-[11.5px] text-[var(--ink-secondary)] tabular-nums text-right shrink-0">
                    <div>{btn.heightPx}px · r {btn.radius}</div>
                    <div className="text-[var(--muted-foreground)]">px {btn.paddingX}px · {btn.fontSize}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Supporting component specimens: Inputs, Badges, Card */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--foreground)]">Inputs</span>
              <button
                type="button"
                onClick={() => onCopy(spec.input.cssSnippet, 'input CSS')}
                className="font-mono-code text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
              >
                Copy CSS
              </button>
            </div>
            <div className="rounded-[8px] border p-3.5 space-y-1.5" style={{ backgroundColor: stageBg, borderColor: stageBorder, fontFamily: fontStack }}>
              <label htmlFor="specimen-demo-input" className="block text-[12px] font-medium" style={{ color: stageInk }}>
                {spec.input.label}
              </label>
              <input
                id="specimen-demo-input"
                type="text"
                value={inputDraft}
                onChange={(e) => setInputDraft(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder={spec.input.placeholder}
                className="w-full outline-none transition-shadow text-[13px]"
                style={{
                  height: `${spec.input.heightPx}px`,
                  padding: `0 ${spec.input.paddingX}px`,
                  borderRadius: spec.input.radius,
                  backgroundColor: stageCardBg,
                  color: stageInk,
                  border: `1px solid ${inputFocused ? spec.surface.primaryHex : stageBorder}`,
                  boxShadow: inputFocused ? `0 0 0 2px ${spec.surface.primaryHex}33` : 'none',
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11.5px] font-mono-code text-[var(--muted-foreground)] tabular-nums pt-1 border-t border-[var(--border)]">
              <span>Height {spec.input.heightPx}px</span>
              <span>Radius {spec.input.radius}</span>
            </div>
          </div>

          <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--foreground)]">Badges &amp; tags</span>
              <button
                type="button"
                onClick={() => onCopy(spec.badges.cssSnippet, 'badge CSS')}
                className="font-mono-code text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
              >
                Copy CSS
              </button>
            </div>
            <div
              className="rounded-[8px] border p-3.5 flex flex-wrap items-center gap-2 min-h-[82px] content-center"
              style={{ backgroundColor: stageBg, borderColor: stageBorder, fontFamily: fontStack }}
            >
              {spec.badges.items.map((badge) => (
                <span
                  key={badge.label}
                  className="inline-flex items-center px-2 font-medium"
                  style={{
                    height: `${spec.badges.heightPx}px`,
                    borderRadius: spec.badges.radius,
                    fontSize: spec.badges.fontSize,
                    backgroundColor: `${badge.hex}${isDarkStage ? '26' : '1c'}`,
                    color: badge.hex,
                  }}
                >
                  {badge.label}
                </span>
              ))}
              <span
                className="inline-flex items-center px-2 font-medium"
                style={{
                  height: `${spec.badges.heightPx}px`,
                  borderRadius: '999px',
                  fontSize: spec.badges.fontSize,
                  backgroundColor: `${spec.surface.primaryHex}${isDarkStage ? '28' : '18'}`,
                  color: spec.surface.primaryHex,
                }}
              >
                {spec.brandName}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11.5px] font-mono-code text-[var(--muted-foreground)] tabular-nums pt-1 border-t border-[var(--border)]">
              <span>Radius {spec.badges.radius}</span>
              <span>{spec.badges.heightPx}px · {spec.badges.fontSize}</span>
            </div>
          </div>

          <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-col justify-between gap-3 sm:col-span-2 xl:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--foreground)]">Card container</span>
              <button
                type="button"
                onClick={() => onCopy(spec.card.cssSnippet, 'card CSS')}
                className="font-mono-code text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
              >
                Copy CSS
              </button>
            </div>
            <div className="rounded-[8px] border p-3" style={{ backgroundColor: stageBg, borderColor: stageBorder }}>
              <div
                className="flex flex-col border"
                style={{
                  backgroundColor: stageCardBg,
                  borderColor: stageBorder,
                  borderRadius: spec.card.radius,
                  padding: `${spec.card.paddingPx}px`,
                  gap: `${spec.card.gapPx}px`,
                  fontFamily: fontStack,
                  outline: showGuides ? `1px dashed ${spec.surface.primaryHex}` : undefined,
                  outlineOffset: showGuides ? '-1px' : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium truncate" style={{ color: stageInk, fontFamily: headingStack }}>
                    {spec.brandName} Surface
                  </span>
                  {showGuides && (
                    <span className="font-mono-code text-[10px] shrink-0" style={{ color: spec.surface.primaryHex }}>
                      pad {spec.card.paddingPx}px
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] leading-[16px] m-0" style={{ color: stageMuted }}>
                  {showGuides
                    ? `gap ${spec.card.gapPx}px · radius ${spec.card.radius}`
                    : `Uses ${spec.card.paddingPx}px padding and ${spec.card.radius} corners.`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11.5px] font-mono-code text-[var(--muted-foreground)] tabular-nums pt-1 border-t border-[var(--border)]">
              <span>Pad {spec.card.paddingPx}px · Gap {spec.card.gapPx}px</span>
              <span>Radius {spec.card.radius}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
