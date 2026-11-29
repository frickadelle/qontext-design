import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import type { BrandColorToken } from '../../types/brandSystem';
import { normalizeHexInput } from './onboardingFlowUtils';

interface EditableColorCardProps {
  color: BrandColorToken;
  isEditing: boolean;
  canRemove?: boolean;
  subtitle?: string;
  onStartEdit: () => void;
  onClose: () => void;
  onSave: (hex: string, name: string) => void;
  onCopy?: (hex: string) => void;
  onRemove?: () => void;
}

export function EditableColorCard({
  color,
  isEditing,
  canRemove = false,
  subtitle,
  onStartEdit,
  onClose,
  onSave,
  onCopy,
  onRemove,
}: EditableColorCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hexDraft, setHexDraft] = useState(color.hex);
  const [nameDraft, setNameDraft] = useState(color.name);

  useEffect(() => {
    if (isEditing) {
      setHexDraft(color.hex);
      setNameDraft(color.name);
    }
  }, [isEditing, color.hex, color.name]);

  useEffect(() => {
    if (!isEditing) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isEditing, onClose]);

  const normalizedDraft = normalizeHexInput(hexDraft);
  const activeHex = isEditing && normalizedDraft ? normalizedDraft : color.hex;

  const commit = () => {
    const validHex = normalizeHexInput(hexDraft) ?? color.hex;
    const validName = nameDraft.trim() || color.name;
    onSave(validHex, validName);
    onClose();
  };

  return (
    <div
      ref={containerRef}
      className="relative flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--background)] hover:border-[var(--input)] transition-colors min-w-0"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          type="button"
          title={isEditing ? 'Close color picker' : `Edit ${color.name}`}
          aria-label={`Edit ${color.name} color`}
          onClick={() => (isEditing ? onClose() : onStartEdit())}
          className="w-6 h-6 rounded-[6px] shrink-0 border border-[var(--border)] cursor-pointer transition-transform hover:scale-105"
          style={{ backgroundColor: activeHex }}
        />

        {isEditing ? (
          <div className="min-w-0 flex-1 space-y-1">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commit();
                }
              }}
              aria-label={`Name for ${color.name}`}
              placeholder="Color name"
              className="w-full px-1.5 py-0.5 rounded-[4px] bg-[var(--secondary)] text-[12.5px] leading-[16px] font-medium text-[var(--foreground)] outline-none"
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => setHexDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commit();
                }
              }}
              aria-label={`Hex value for ${color.name}`}
              className="w-24 px-1.5 py-0.5 rounded-[4px] bg-[var(--secondary)] font-mono-code text-[11.5px] text-[var(--foreground)] outline-none"
              autoFocus
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => (onCopy ? onCopy(color.hex) : onStartEdit())}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <span className="block text-[13px] leading-[16px] font-medium text-[var(--foreground)] truncate">
              {color.name}
            </span>
            <span className="block font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)] mt-[2px] tabular-nums truncate">
              {subtitle ?? color.hex}
            </span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          title={isEditing ? 'Save color' : 'Edit color'}
          aria-label={isEditing ? `Save ${color.name}` : `Edit ${color.name}`}
          onClick={() => {
            if (isEditing) {
              commit();
            } else {
              onStartEdit();
            }
          }}
          className="w-6 h-6 shrink-0 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
        >
          {isEditing ? (
            <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
          ) : (
            <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
        </button>

        {canRemove && onRemove && !isEditing && (
          <button
            type="button"
            title={`Remove ${color.name}`}
            aria-label={`Remove ${color.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="w-6 h-6 shrink-0 rounded-[4px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[#e5484d] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {isEditing && (
        <div
          className="absolute left-0 top-full mt-2 z-30 p-3 rounded-[10px] bg-[var(--card)] border border-[var(--input)] shadow-xl space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <HexColorPicker
            color={activeHex}
            onChange={(nextHex) => setHexDraft(nextHex.toUpperCase())}
            style={{ width: 184, height: 140 }}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-code text-[11px] text-[var(--ink-secondary)] tabular-nums">
              {activeHex}
            </span>
            <div className="flex items-center gap-1.5">
              {canRemove && onRemove && (
                <button
                  type="button"
                  title={`Remove ${color.name}`}
                  aria-label={`Remove ${color.name}`}
                  onClick={() => {
                    onRemove();
                    onClose();
                  }}
                  className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[#e5484d] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              )}
              <button
                type="button"
                onClick={commit}
                className="px-2.5 py-0.5 rounded-[5px] bg-[#27272a] hover:bg-[#3f3f46] text-[11px] font-medium text-[#fafafa] transition-colors cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
