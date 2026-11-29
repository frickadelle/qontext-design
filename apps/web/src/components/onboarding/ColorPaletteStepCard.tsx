import type { BrandColorToken } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface ColorPaletteStepCardProps {
  brandName: string;
  colors: BrandColorToken[];
  onChangeColors?: (colors: BrandColorToken[]) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function ColorPaletteStepCard({
  brandName,
  colors,
  onBack,
  onContinue,
}: ColorPaletteStepCardProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          Review brand colors
        </h1>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Colors extracted from {brandName}.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[var(--muted-foreground)] font-mono-code">
            Extracted colors
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {colors.map((c, idx) => (
            <div
              key={`${c.name}-${idx}`}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] border bg-[var(--background)] border-[var(--border)] min-w-0"
            >
              <span
                className="w-6 h-6 rounded-[6px] shrink-0 border border-[var(--border)]"
                style={{ backgroundColor: c.hex }}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] leading-[16px] font-medium text-[var(--foreground)] truncate">
                  {c.name}
                </span>
                <span className="block font-mono-code text-[11px] leading-[15px] text-[var(--muted-foreground)] truncate">
                  {c.hex} · {c.role}
                </span>
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1">
          <QButton variant="ghost" size="sm" onClick={onBack}>
            <span>Back</span>
          </QButton>
          <QButton variant="primary" size="sm" onClick={onContinue}>
            <span>Continue</span>
          </QButton>
        </div>
      </div>
    </div>
  );
}
