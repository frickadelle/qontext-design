import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BrandColorToken } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { contrastRatio, normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

const COLOR_ROLES = ['primary', 'background', 'surface', 'foreground', 'secondary', 'accent'];

interface ColorPaletteStepCardProps {
  brandName: string;
  colors: BrandColorToken[];
  onChangeColors: (colors: BrandColorToken[]) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function ColorPaletteStepCard({
  brandName,
  colors,
  onChangeColors,
  onBack,
  onContinue,
}: ColorPaletteStepCardProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeIdx = Math.min(selectedIdx, Math.max(0, colors.length - 1));
  const active = colors[safeIdx];
  const [hexDraft, setHexDraft] = useState(active?.hex ?? '#0072EA');

  useEffect(() => {
    if (active?.hex) setHexDraft(active.hex);
  }, [safeIdx, active?.hex]);

  const updateActive = (patch: Partial<BrandColorToken>) => {
    if (!active) return;
    onChangeColors(colors.map((c, idx) => (idx === safeIdx ? { ...c, ...patch } : c)));
  };

  const handleHexInput = (value: string) => {
    setHexDraft(value);
    const normalized = normalizeHexInput(value);
    if (normalized) {
      updateActive({ hex: normalized });
    }
  };

  const handleAddColor = () => {
    if (colors.length >= 8) return;
    const next: BrandColorToken = {
      name: `Accent ${colors.length + 1}`,
      role: 'accent',
      hex: '#412BCF',
      usage: 'Added during onboarding',
    };
    onChangeColors([...colors, next]);
    setSelectedIdx(colors.length);
  };

  const handleRemoveActive = () => {
    if (colors.length <= 1) return;
    const next = colors.filter((_, idx) => idx !== safeIdx);
    onChangeColors(next);
    setSelectedIdx(Math.max(0, safeIdx - 1));
  };

  const activeHex = normalizeHexInput(active?.hex ?? '') ?? '#0072EA';
  const contrastOnDark = contrastRatio(activeHex, '#141415');
  const contrastOnLight = contrastRatio(activeHex, '#FFFFFF');
  const bestTextOnActive = pickReadableTextHex(activeHex);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          Review brand colors
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          Select any swatch from {brandName} to inspect or fine-tune with the color picker.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4">
        <span className="q-laser-edge" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[#85858b] font-mono-code tabular-nums">
            {colors.length} extracted {colors.length === 1 ? 'color' : 'colors'}
          </span>
          {colors.length < 8 && (
            <button
              type="button"
              onClick={handleAddColor}
              className="h-6 px-2 rounded-[6px] text-[12px] text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#232325] inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" strokeWidth={1.6} />
              <span>Add color</span>
            </button>
          )}
        </div>

        {/* Swatch selector grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {colors.map((c, idx) => {
            const isSelected = idx === safeIdx;
            return (
              <button
                key={`${c.name}-${idx}`}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] border text-left transition-colors cursor-pointer min-w-0 ${
                  isSelected
                    ? 'bg-[#232325] border-[rgba(237,237,237,0.26)]'
                    : 'bg-[#141415] border-[rgba(237,237,237,0.08)] hover:border-[rgba(237,237,237,0.16)]'
                }`}
              >
                <span
                  className="w-6 h-6 rounded-[6px] shrink-0 border border-white/15"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] leading-[16px] font-medium text-[#ededed] truncate">
                    {c.name}
                  </span>
                  <span className="block font-mono-code text-[11px] leading-[15px] text-[#85858b] truncate">
                    {c.hex} · {c.role}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline Color Picker inspector for the selected swatch */}
        {active && (
          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <label
                className="relative w-10 h-10 rounded-[8px] border border-white/20 shrink-0 cursor-pointer overflow-hidden shadow-inner"
                style={{ backgroundColor: activeHex }}
                title="Open color picker"
              >
                <input
                  type="color"
                  value={activeHex}
                  onChange={(e) => {
                    const nextHex = e.target.value.toUpperCase();
                    setHexDraft(nextHex);
                    updateActive({ hex: nextHex });
                  }}
                  aria-label={`Pick color for ${active.name}`}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </label>

              <div className="flex-1 grid grid-cols-2 gap-2 min-w-0">
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(e) => handleHexInput(e.target.value)}
                  aria-label="Hex color code"
                  placeholder="#0072EA"
                  className="h-8 px-2.5 rounded-[6px] bg-[#19191b] border border-[rgba(237,237,237,0.12)] font-mono-code text-[12.5px] text-[#ededed] outline-none focus:border-[rgba(237,237,237,0.28)]"
                />
                <select
                  value={COLOR_ROLES.includes(active.role) ? active.role : 'accent'}
                  onChange={(e) => updateActive({ role: e.target.value })}
                  aria-label="Color role"
                  className="h-8 px-2 rounded-[6px] bg-[#19191b] border border-[rgba(237,237,237,0.12)] text-[12px] text-[#ededed] outline-none cursor-pointer"
                >
                  {COLOR_ROLES.map((role) => (
                    <option key={role} value={role} className="bg-[#19191b]">
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              {colors.length > 1 && (
                <button
                  type="button"
                  onClick={handleRemoveActive}
                  title="Remove color"
                  className="h-8 w-8 rounded-[6px] inline-flex items-center justify-center text-[#85858b] hover:text-[#e5484d] hover:bg-[#232325] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[rgba(237,237,237,0.08)] text-[11.5px]">
              <span className="font-mono-code text-[#85858b] tabular-nums">
                Contrast: {contrastOnDark}:1 dark · {contrastOnLight}:1 light
              </span>
              <span
                className="px-2 py-0.5 rounded-[4px] font-medium text-[11px]"
                style={{ backgroundColor: activeHex, color: bestTextOnActive }}
              >
                Sample CTA
              </span>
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
