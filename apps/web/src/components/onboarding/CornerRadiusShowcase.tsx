import { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

const MAX_DRAG_RADIUS_PX = 24;
const MAX_INPUT_RADIUS_PX = 32;

// Compact SVG stage geometry (corner vertex at x=22, y=16)
const VX = 22;
const VY = 16;
const RIGHT_X = 104;
const BOTTOM_Y = 66;
const MAX_VISUAL_R = 40;

type DragAxis = 'x' | 'y' | 'diag';

interface CornerRadiusShowcaseProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onUpdateRadius?: (radiusPx: number) => void;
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

function clampRadius(px: number, max = MAX_DRAG_RADIUS_PX): number {
  return Math.max(0, Math.min(max, Math.round(px)));
}

export function CornerRadiusShowcase({
  profile,
  onCopy,
  onUpdateRadius,
}: CornerRadiusShowcaseProps) {
  const { master } = profile;
  const savedRadiusPx = resolveBrandRadiusPx(profile);
  const [draftRadiusPx, setDraftRadiusPx] = useState<number | null>(null);
  const [radiusInput, setRadiusInput] = useState(String(savedRadiusPx));
  const [dragAxis, setDragAxis] = useState<DragAxis | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const latestRadiusRef = useRef(savedRadiusPx);

  const radiusPx = draftRadiusPx ?? savedRadiusPx;
  latestRadiusRef.current = radiusPx;

  useEffect(() => {
    if (draftRadiusPx === null) {
      setRadiusInput(String(savedRadiusPx));
    }
  }, [savedRadiusPx, draftRadiusPx]);

  const isSharp = radiusPx === 0;
  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#412BCF';
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const displayFont = master.typography[0]?.family ?? 'Inter';

  const visualR = isSharp
    ? 0
    : Math.min(MAX_VISUAL_R, Math.max(4, (Math.min(MAX_DRAG_RADIUS_PX, radiusPx) / MAX_DRAG_RADIUS_PX) * MAX_VISUAL_R));

  const pathD = isSharp
    ? `M ${RIGHT_X} ${VY} L ${VX} ${VY} L ${VX} ${BOTTOM_Y}`
    : `M ${RIGHT_X} ${VY} L ${VX + visualR} ${VY} A ${visualR} ${visualR} 0 0 0 ${VX} ${VY + visualR} L ${VX} ${BOTTOM_Y}`;

  const shapeLabel =
    radiusPx === 0 ? 'Sharp (90°)' : radiusPx >= 20 ? 'Pill' : radiusPx >= 10 ? 'Soft' : 'Rounded';

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    return pt.matrixTransform(ctm.inverse());
  };

  const radiusFromPointer = (clientX: number, clientY: number, axis: DragAxis): number => {
    const pt = clientToSvgPoint(clientX, clientY);
    if (!pt) return latestRadiusRef.current;
    const dx = Math.max(0, pt.x - VX);
    const dy = Math.max(0, pt.y - VY);
    const dist = axis === 'x' ? dx : axis === 'y' ? dy : Math.max(dx, dy);
    const clampedDist = Math.max(0, Math.min(MAX_VISUAL_R, dist));
    return clampRadius((clampedDist / MAX_VISUAL_R) * MAX_DRAG_RADIUS_PX, MAX_DRAG_RADIUS_PX);
  };

  const beginDrag = (axis: DragAxis) => (event: React.PointerEvent<SVGCircleElement>) => {
    if (!onUpdateRadius) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragAxis(axis);
    const next = radiusFromPointer(event.clientX, event.clientY, axis);
    setDraftRadiusPx(next);
    setRadiusInput(String(next));
  };

  const handleDragMove = (axis: DragAxis) => (event: React.PointerEvent<SVGCircleElement>) => {
    if (dragAxis !== axis) return;
    const next = radiusFromPointer(event.clientX, event.clientY, axis);
    setDraftRadiusPx(next);
    setRadiusInput(String(next));
  };

  const finishDrag = (event: React.PointerEvent<SVGCircleElement>) => {
    if (!dragAxis) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const finalPx = latestRadiusRef.current;
    setDragAxis(null);
    setDraftRadiusPx(null);
    if (finalPx !== savedRadiusPx) {
      onUpdateRadius?.(finalPx);
    }
  };

  const handleHandleKeyDown = (event: React.KeyboardEvent<SVGCircleElement>) => {
    if (!onUpdateRadius) return;
    const step = event.shiftKey ? 4 : 1;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      next = clampRadius(radiusPx + (event.key === 'ArrowUp' ? -step : step), MAX_INPUT_RADIUS_PX);
    } else if (event.key === 'ArrowLeft') {
      next = clampRadius(radiusPx - step, MAX_INPUT_RADIUS_PX);
    }
    if (next !== null) {
      event.preventDefault();
      setRadiusInput(String(next));
      onUpdateRadius(next);
    }
  };

  const commitRadiusInput = () => {
    const parsed = Number.parseInt(radiusInput.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setRadiusInput(String(savedRadiusPx));
      return;
    }
    const clamped = clampRadius(parsed, MAX_INPUT_RADIUS_PX);
    setRadiusInput(String(clamped));
    if (clamped !== savedRadiusPx) {
      onUpdateRadius?.(clamped);
    }
  };

  const interactive = Boolean(onUpdateRadius);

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
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* Compact Interactive Corner Geometry */}
        <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-3 flex items-center gap-4">
          <svg
            ref={svgRef}
            viewBox="0 0 120 82"
            className="w-[116px] h-[78px] shrink-0 overflow-visible select-none touch-none"
            role="img"
            aria-label={`Corner radius diagram showing ${radiusPx}px (${shapeLabel})`}
          >
            {/* Subtle technical guide grid */}
            <g stroke="var(--border)" strokeWidth="1">
              <line x1="10" y1={VY} x2="112" y2={VY} />
              <line x1={VX} y1="6" x2={VX} y2="74" />
              <line x1="10" y1={BOTTOM_Y} x2="112" y2={BOTTOM_Y} strokeDasharray="2 4" />
            </g>

            {/* Virtual sharp corner guide when rounded */}
            {!isSharp && (
              <path
                d={`M ${VX + visualR} ${VY} L ${VX} ${VY} L ${VX} ${VY + visualR}`}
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
            />

            {/* Guide dots for sharp 90° corner */}
            {isSharp && (
              <>
                <circle cx={RIGHT_X - 16} cy={VY} r="3" fill="var(--background)" stroke="var(--muted-foreground)" strokeWidth="1.5" />
                <circle cx={VX} cy={BOTTOM_Y - 12} r="3" fill="var(--background)" stroke="var(--muted-foreground)" strokeWidth="1.5" />
              </>
            )}

            {/* Visible control points (kept mounted across 0px transitions) */}
            <circle
              cx={VX + visualR}
              cy={VY}
              r={dragAxis === 'x' || (isSharp && dragAxis) ? 5.5 : 4.25}
              fill="var(--foreground)"
              stroke="var(--background)"
              strokeWidth="1.5"
            />
            {!isSharp && (
              <circle
                cx={VX}
                cy={VY + visualR}
                r={dragAxis === 'y' ? 5.5 : 4.25}
                fill="var(--foreground)"
                stroke="var(--background)"
                strokeWidth="1.5"
              />
            )}

            {/* Stable draggable hit targets so pointer capture never drops at 0px */}
            {interactive && (
              <>
                <circle
                  cx={VX + visualR}
                  cy={VY}
                  r="12"
                  fill="transparent"
                  tabIndex={0}
                  role="slider"
                  aria-label="Drag corner radius handle"
                  aria-valuemin={0}
                  aria-valuemax={MAX_DRAG_RADIUS_PX}
                  aria-valuenow={radiusPx}
                  onPointerDown={beginDrag(isSharp ? 'diag' : 'x')}
                  onPointerMove={handleDragMove(dragAxis ?? (isSharp ? 'diag' : 'x'))}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  onKeyDown={handleHandleKeyDown}
                  className={isSharp ? 'cursor-nwse-resize outline-none' : 'cursor-ew-resize outline-none'}
                />
                <circle
                  cx={VX}
                  cy={VY + visualR}
                  r="12"
                  fill="transparent"
                  tabIndex={isSharp ? -1 : 0}
                  role="slider"
                  aria-label="Drag vertical corner radius handle"
                  aria-valuemin={0}
                  aria-valuemax={MAX_DRAG_RADIUS_PX}
                  aria-valuenow={radiusPx}
                  onPointerDown={beginDrag('y')}
                  onPointerMove={handleDragMove('y')}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  onKeyDown={handleHandleKeyDown}
                  className={
                    isSharp && dragAxis !== 'y'
                      ? 'pointer-events-none outline-none'
                      : 'cursor-ns-resize outline-none'
                  }
                />
              </>
            )}
          </svg>

          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13px] font-medium text-[var(--foreground)]">{shapeLabel}</span>
              <div className="inline-flex items-center gap-1 rounded-[6px] bg-[var(--card)] border border-[var(--border)] px-2 h-6">
                {interactive ? (
                  <>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={radiusInput}
                      onChange={(e) => setRadiusInput(e.target.value.replace(/[^0-9]/g, ''))}
                      onBlur={commitRadiusInput}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          setRadiusInput(String(savedRadiusPx));
                          e.currentTarget.blur();
                        }
                      }}
                      aria-label="Border radius in pixels"
                      className="w-6 bg-transparent font-mono-code text-[11.5px] text-[var(--foreground)] tabular-nums text-right outline-none"
                    />
                    <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">px</span>
                  </>
                ) : (
                  <span className="font-mono-code text-[11.5px] text-[var(--foreground)] tabular-nums">
                    {radiusPx}px
                  </span>
                )}
                <button
                  type="button"
                  title={`Copy border-radius: ${radiusPx}px`}
                  aria-label={`Copy border-radius ${radiusPx}px`}
                  onClick={() => onCopy(`${radiusPx}px`, `border-radius ${radiusPx}px`)}
                  className="ml-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  <Copy className="w-3 h-3" strokeWidth={1.5} />
                </button>
              </div>
            </div>
            <p className="text-[11.5px] text-[var(--muted-foreground)] leading-[16px]">
              {interactive
                ? 'Drag points to adjust border radius.'
                : isSharp
                  ? 'Crisp 90° edges on primary elements.'
                  : `Buttons and cards use a ${radiusPx}px radius.`}
            </p>
          </div>
        </div>

        {/* Live Demo Button Preview */}
        <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-4 py-3 flex flex-col justify-center gap-2.5">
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
              className="h-9 px-4 text-[13px] font-medium text-[var(--foreground)] bg-transparent border border-[var(--input)] hover:border-[var(--foreground)]/35 transition-colors cursor-pointer"
              style={{
                borderRadius: `${radiusPx}px`,
                fontFamily: `${displayFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
              }}
            >
              Demo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
