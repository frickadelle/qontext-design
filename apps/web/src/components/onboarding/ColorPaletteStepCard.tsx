import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { BrandColorToken, BrandTypographyToken } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { EditableColorCard } from './EditableColorCard';

interface ColorPaletteStepCardProps {
  brandName: string;
  colors: BrandColorToken[];
  typography?: BrandTypographyToken[];
  onChangeColors?: (colors: BrandColorToken[]) => void;
  onChangeTypography?: (role: 'heading' | 'body', family: string) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function ColorPaletteStepCard({
  brandName,
  colors,
  typography,
  onChangeColors,
  onChangeTypography,
  onBack,
  onContinue,
}: ColorPaletteStepCardProps) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);

  const headingFont = typography?.[0]?.family ?? 'Geist';
  const bodyFont =
    typography?.find((t) => /body/i.test(t.role))?.family ?? 'Inter';

  const handleUpdateColor = (idx: number, hex: string, name: string) => {
    if (!onChangeColors) return;
    onChangeColors(colors.map((c, i) => (i === idx ? { ...c, hex, name } : c)));
  };

  const handleAddColor = () => {
    if (!onChangeColors) return;
    const nextIdx = colors.length;
    onChangeColors([
      ...colors,
      {
        name: `Custom ${nextIdx + 1}`,
        role: 'accent',
        hex: '#3B82F6',
        usage: 'Custom brand token',
      },
    ]);
    setEditingIdx(nextIdx);
  };

  const handleRemoveColor = (idx: number) => {
    if (!onChangeColors || colors.length <= 1) return;
    onChangeColors(colors.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          Colors &amp; fonts
        </h1>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Adjust swatches, add custom colors, or update fonts for {brandName}.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[var(--muted-foreground)] font-mono-code">
            Colors
          </span>
          {onChangeColors && colors.length < 10 && (
            <button
              type="button"
              onClick={handleAddColor}
              className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-[var(--border)] bg-[var(--background)] hover:border-[var(--input)] text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" strokeWidth={1.75} />
              <span>Add color</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {colors.map((c, idx) => (
            <EditableColorCard
              key={`${c.name}-${idx}`}
              color={c}
              isEditing={editingIdx === idx}
              canRemove={Boolean(onChangeColors) && colors.length > 1}
              subtitle={`${c.hex} · ${c.role}`}
              onStartEdit={() => setEditingIdx(idx)}
              onClose={() => setEditingIdx(null)}
              onSave={(hex, name) => handleUpdateColor(idx, hex, name)}
              onRemove={() => handleRemoveColor(idx)}
            />
          ))}
        </div>

        {onChangeTypography && (
          <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
            <span className="block text-[12px] text-[var(--muted-foreground)] font-mono-code">
              Fonts
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1 block">
                <span className="text-[11.5px] text-[var(--ink-secondary)]">Heading font</span>
                <input
                  type="text"
                  value={headingFont}
                  onChange={(e) => onChangeTypography('heading', e.target.value)}
                  placeholder="Geist"
                  className="w-full h-8 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--input)] font-mono-code text-[12px] text-[var(--foreground)] outline-none focus:border-[var(--foreground)]/30"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11.5px] text-[var(--ink-secondary)]">Body font</span>
                <input
                  type="text"
                  value={bodyFont}
                  onChange={(e) => onChangeTypography('body', e.target.value)}
                  placeholder="Inter"
                  className="w-full h-8 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--input)] font-mono-code text-[12px] text-[var(--foreground)] outline-none focus:border-[var(--foreground)]/30"
                />
              </label>
            </div>
          </div>
        )}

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
