import type { BrandSystemProfile } from '../../types/brandSystem';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

interface CornerRadiusShowcaseProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
}

export function resolveBrandRadiusPx(profile: BrandSystemProfile): number {
  const radiusToken = profile.master.spacing.find((s) => /radius/i.test(s.token));
  if (radiusToken) {
    const match = radiusToken.value.match(/\d+(?:\.\d+)?/);
    if (match) {
      const parsed = Math.round(Number(match[0]));
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
  }
  if (typeof profile.constraints?.controlRadius?.min === 'number') {
    return Math.max(0, Math.round(profile.constraints.controlRadius.min));
  }
  return 0;
}

export function CornerRadiusShowcase({ profile, onCopy }: CornerRadiusShowcaseProps) {
  const { master } = profile;
  const radiusPx = resolveBrandRadiusPx(profile);
  const isSharp = radiusPx === 0;

  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#412BCF';
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const displayFont = master.typography[0]?.family ?? 'Inter';

  // Visual radius mapped cleanly into the 156x108 SVG stage (corner vertex at x=34, y=22)
  const vx = 34;
  const vy = 22;
  const rightX = 136;
  const bottomY = 90;
  const visualR = isSharp ? 0 : Math.min(48, Math.max(10, radiusPx * 2.4));

  const pathD = isSharp
    ? `M ${rightX} ${vy} L ${vx} ${vy} L ${vx} ${bottomY}`
    : `M ${rightX} ${vy} L ${vx + visualR} ${vy} A ${visualR} ${visualR} 0 0 0 ${vx} ${vy + visualR} L ${vx} ${bottomY}`;

  const shapeLabel =
    radiusPx === 0 ? 'Sharp (90°)' : radiusPx >= 20 ? 'Pill' : radiusPx >= 10 ? 'Soft' : 'Rounded';

  return (
    <section
      id="space"
      aria-labelledby="corners-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 id="corners-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
          Corners
        </h2>
        <button
          type="button"
          onClick={() => onCopy(`${radiusPx}px`, `border-radius ${radiusPx}px`)}
          className="px-2.5 py-0.5 rounded-[6px] bg-[var(--background)] border border-[var(--border)] hover:border-[rgba(237,237,237,0.24)] font-mono-code text-[12px] text-[var(--foreground)] tabular-nums transition-colors cursor-pointer"
        >
          {radiusPx}px · {shapeLabel}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* Corner Geometry Graph */}
        <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-4 flex items-center justify-between gap-4">
          <svg
            viewBox="0 0 156 108"
            className="w-[156px] h-[108px] shrink-0 overflow-visible"
            role="img"
            aria-label={`Corner radius diagram showing ${radiusPx}px (${shapeLabel})`}
          >
            {/* Subtle technical guide grid */}
            <g stroke="var(--border)" strokeWidth="1">
              <line x1="16" y1={vy} x2="144" y2={vy} />
              <line x1={vx} y1="8" x2={vx} y2="98" />
              <line x1="16" y1={bottomY} x2="144" y2={bottomY} strokeDasharray="2 4" />
            </g>

            {/* Virtual sharp corner guide when rounded */}
            {!isSharp && (
              <path
                d={`M ${vx + visualR} ${vy} L ${vx} ${vy} L ${vx} ${vy + visualR}`}
                fill="none"
                stroke="var(--input)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* Corner profile curve */}
            <path
              d={pathD}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-[opacity,stroke] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
            />

            {/* Control points: 3 points for 90° sharp corner, 2 tangent points for rounded curve */}
            {isSharp ? (
              <>
                <circle cx={rightX - 18} cy={vy} r="3.5" fill="var(--background)" stroke="var(--muted-foreground)" strokeWidth="1.5" />
                <circle cx={vx} cy={vy} r="4.5" fill="var(--foreground)" stroke="var(--background)" strokeWidth="1.5" />
                <circle cx={vx} cy={bottomY - 14} r="3.5" fill="var(--background)" stroke="var(--muted-foreground)" strokeWidth="1.5" />
              </>
            ) : (
              <>
                <circle cx={vx + visualR} cy={vy} r="4" fill="var(--foreground)" stroke="var(--background)" strokeWidth="1.5" />
                <circle cx={vx} cy={vy + visualR} r="4" fill="var(--foreground)" stroke="var(--background)" strokeWidth="1.5" />
              </>
            )}
          </svg>

          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[var(--foreground)]">{shapeLabel}</div>
            <p className="text-[12px] text-[var(--muted-foreground)] leading-[17px]">
              {isSharp
                ? 'Crisp 90° edges with no rounding on primary elements.'
                : `Buttons and cards use a ${radiusPx}px corner radius.`}
            </p>
          </div>
        </div>

        {/* Live Demo Button Preview */}
        <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-col justify-between gap-3">
          <span className="text-[12px] text-[var(--muted-foreground)]">Button preview</span>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onCopy(`${radiusPx}px`, `border-radius ${radiusPx}px`)}
              className="h-9 px-4 text-[13px] font-medium transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: primaryHex,
                color: textOnPrimary,
                borderRadius: `${radiusPx}px`,
                fontFamily: `${displayFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
              }}
            >
              Demo
            </button>
            <button
              type="button"
              onClick={() => onCopy(`${radiusPx}px`, `border-radius ${radiusPx}px`)}
              className="h-9 px-4 text-[13px] font-medium text-[var(--foreground)] bg-transparent border border-[rgba(237,237,237,0.18)] hover:border-[rgba(237,237,237,0.32)] transition-colors cursor-pointer"
              style={{
                borderRadius: `${radiusPx}px`,
                fontFamily: `${displayFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
              }}
            >
              Demo
            </button>
          </div>
          <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
            border-radius: {radiusPx}px
          </span>
        </div>
      </div>
    </section>
  );
}
