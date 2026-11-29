import { useEffect, useRef, useState } from 'react';

interface LiveCrawlPillProps {
  label: string;
  isComplete: boolean;
  stepComplete: boolean;
  completedCount: number;
  totalCount: number;
}

/**
 * Single quiet status pill that morphs its label in place with a smooth
 * vertical crossfade (outgoing glides up/fades out while incoming glides in)
 * and smoothly swaps the spinner ring for a drawn SVG checkmark.
 */
export function LiveCrawlPill({
  label,
  isComplete,
  stepComplete,
  completedCount,
  totalCount,
}: LiveCrawlPillProps) {
  const [displayed, setDisplayed] = useState(label);
  const [exiting, setExiting] = useState<string | null>(null);
  const [transitionId, setTransitionId] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (label === displayed) return;
    setExiting(displayed);
    setDisplayed(label);
    setTransitionId((n) => n + 1);

    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setExiting(null);
    }, 360);

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [label, displayed]);

  const showCheck = isComplete || stepComplete;
  const pct = totalCount > 0 ? Math.min(100, Math.max(10, Math.round((completedCount / totalCount) * 100))) : 10;

  return (
    <div className="space-y-3">
      <div
        className="h-11 px-3.5 rounded-[8px] bg-[var(--background)] border border-[var(--input)] flex items-center justify-between gap-3 transition-colors duration-300"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="relative w-4 h-4 shrink-0 flex items-center justify-center">
            <span
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                showCheck ? 'opacity-0 scale-75' : 'opacity-100 scale-100'
              }`}
              aria-hidden="true"
            >
              <svg
                className="w-3.5 h-3.5 animate-spin"
                viewBox="0 0 16 16"
                fill="none"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6"
                  stroke="var(--border)"
                  strokeWidth="1.75"
                />
                <path
                  d="M8 2a6 6 0 0 1 6 6"
                  stroke="var(--foreground)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </span>

            <span
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                showCheck ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
              }`}
              aria-hidden="true"
            >
              <svg
                className="w-3.5 h-3.5 text-[var(--success)]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path
                  key={`chk-${transitionId}-${showCheck ? '1' : '0'}`}
                  d="M3.2 8.4 6.4 11.5 12.8 4.6"
                  className={showCheck ? 'q-check-draw' : ''}
                />
              </svg>
            </span>
          </span>

          <div className="relative h-5 flex-1 overflow-hidden">
            {exiting !== null && (
              <span
                key={`out-${transitionId}`}
                className="q-pill-out absolute inset-0 flex items-center font-mono-code text-[12px] text-[var(--ink-secondary)] truncate pointer-events-none"
              >
                {exiting}
              </span>
            )}
            <span
              key={`in-${transitionId}`}
              className={`${exiting !== null ? 'q-pill-in' : ''} absolute inset-0 flex items-center font-mono-code text-[12px] text-[var(--foreground)] truncate`}
            >
              {displayed}
            </span>
          </div>
        </div>

        <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums shrink-0">
          {completedCount} / {totalCount}
        </span>
      </div>

      <div className="h-[3px] rounded-full bg-[var(--border)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isComplete ? 'bg-[var(--success)]' : 'bg-[var(--foreground)]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
