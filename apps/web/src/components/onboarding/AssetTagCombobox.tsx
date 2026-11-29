import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { CANONICAL_TAG_SPECS, normalizeCustomTagLabel } from '../../lib/assetTaxonomy';

interface AssetTagComboboxProps {
  existingTags: string[];
  value: string;
  onChange: (next: string) => void;
  onSelect: (tag: string) => void;
  onCancel: () => void;
}

export function AssetTagCombobox({
  existingTags,
  value,
  onChange,
  onSelect,
  onCancel,
}: AssetTagComboboxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const normalizedQuery = value.trim().toLowerCase();
  const existingLower = useMemo(
    () => new Set(existingTags.map((t) => t.toLowerCase())),
    [existingTags],
  );

  const filteredSpecs = useMemo(
    () =>
      CANONICAL_TAG_SPECS.filter(
        (spec) =>
          !existingLower.has(spec.tag.toLowerCase()) &&
          (!normalizedQuery ||
            spec.tag.toLowerCase().includes(normalizedQuery) ||
            spec.placement.toLowerCase().includes(normalizedQuery)),
      ),
    [existingLower, normalizedQuery],
  );

  const customLabel = normalizeCustomTagLabel(value);
  const canCreateCustom =
    Boolean(customLabel) &&
    !existingLower.has(customLabel.toLowerCase()) &&
    !filteredSpecs.some((s) => s.tag.toLowerCase() === customLabel.toLowerCase());

  const options = useMemo(
    () => [
      ...filteredSpecs.map((spec) => ({ label: spec.tag, hint: spec.placement, isCustom: false })),
      ...(canCreateCustom ? [{ label: customLabel, hint: 'Custom tag', isCustom: true }] : []),
    ],
    [filteredSpecs, canCreateCustom, customLabel],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [value]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        if (value.trim()) onSelect(value);
        else onCancel();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [value, onSelect, onCancel]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <input
        type="text"
        role="combobox"
        aria-expanded={options.length > 0}
        aria-autocomplete="list"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (options.length > 0) setActiveIndex((i) => (i + 1) % options.length);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (options.length > 0) setActiveIndex((i) => (i - 1 + options.length) % options.length);
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            const picked = options[activeIndex];
            if (picked) onSelect(picked.label);
            else if (value.trim()) onSelect(value);
          }
        }}
        placeholder="Tag…"
        className="w-28 h-6 px-2 rounded-[5px] bg-[var(--background)] border border-[var(--input)] focus:border-[var(--foreground)] text-[11px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none transition-colors"
        autoFocus
      />

      {options.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 z-30 w-[236px] max-h-[240px] overflow-y-auto rounded-[8px] bg-[var(--card)] border border-[var(--border)] shadow-lg p-1"
        >
          {options.map((option, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${option.isCustom ? 'custom' : 'preset'}-${option.label}`}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(option.label);
                }}
                className={`w-full flex flex-col gap-0.5 px-2 py-1.5 rounded-[5px] text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--foreground)] hover:bg-[var(--secondary)]'
                }`}
              >
                <span className="flex items-center gap-1.5 text-[12px] font-medium">
                  {option.isCustom && <Plus className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" strokeWidth={2} />}
                  <span className="truncate">{option.isCustom ? `Create “${option.label}”` : option.label}</span>
                </span>
                {!option.isCustom && (
                  <span className="text-[10.5px] text-[var(--muted-foreground)] line-clamp-1">
                    {option.hint}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
