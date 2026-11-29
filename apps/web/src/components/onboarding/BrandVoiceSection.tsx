import { useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { resolveVoiceSignals } from '../../lib/brandExports';
import type { BrandSystemProfile, BrandVoiceAxis } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandVoiceSectionProps {
  profile: BrandSystemProfile;
  onUpdateVoiceAxis?: (axisId: string, value: number) => void;
  onAddVoiceRule: (rule: string) => void;
}

function VoiceSpectrumRow({
  axis,
  isEditing,
  onChange,
}: {
  axis: BrandVoiceAxis;
  isEditing: boolean;
  onChange?: (value: number) => void;
}) {
  const pct = ((axis.value - 1) / 4) * 100;

  return (
    <div className="grid grid-cols-[92px_1fr_76px] items-center gap-3.5">
      {isEditing ? (
        <button
          type="button"
          onClick={() => onChange?.(Math.max(1, axis.value - 1))}
          className={`text-left text-[12.5px] leading-[16px] transition-colors cursor-pointer ${
            axis.value <= 2 ? 'text-[var(--foreground)] font-medium' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {axis.left}
        </button>
      ) : (
        <span
          className={`text-left text-[12.5px] leading-[16px] ${
            axis.value <= 2 ? 'text-[var(--foreground)] font-medium' : 'text-[var(--muted-foreground)]'
          }`}
        >
          {axis.left}
        </span>
      )}

      <div className="relative h-5 flex items-center">
        {isEditing && (
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={axis.value}
            onChange={(e) => onChange?.(Number(e.target.value))}
            aria-label={`${axis.left} to ${axis.right}`}
            className="peer absolute inset-0 z-10 w-full h-full opacity-0 cursor-ew-resize"
          />
        )}

        <div
          className={`relative w-full h-[4px] rounded-full transition-all ${
            isEditing
              ? 'brightness-115 peer-focus-visible:ring-2 peer-focus-visible:ring-[#8b96fd]/60 peer-focus-visible:ring-offset-4 peer-focus-visible:ring-offset-[#19191b]'
              : ''
          }`}
          style={{
            background:
              'linear-gradient(90deg, rgba(237,237,237,0.08) 0%, rgba(65,43,207,0.55) 55%, rgba(139,150,253,0.72) 100%)',
          }}
        >
          {isEditing &&
            [0, 25, 50, 75, 100].map((pos) => (
              <span
                key={pos}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[1px] h-2.5 bg-[rgba(237,237,237,0.20)]"
                style={{ left: `${pos}%` }}
              />
            ))}

          <span
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-[1px] bg-[#ededed] transition-[left,height,box-shadow] duration-150 ${
              isEditing
                ? 'w-[2.5px] h-[18px] shadow-[0_0_0_2px_#19191b,0_0_0_4px_rgba(139,150,253,0.35)]'
                : 'w-[2px] h-4 shadow-[0_0_0_2px_#19191b]'
            }`}
            style={{ left: `${pct}%` }}
          />
        </div>
      </div>

      {isEditing ? (
        <button
          type="button"
          onClick={() => onChange?.(Math.min(5, axis.value + 1))}
          className={`text-right text-[12.5px] leading-[16px] transition-colors cursor-pointer ${
            axis.value >= 4 ? 'text-[var(--foreground)] font-medium' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {axis.right}
        </button>
      ) : (
        <span
          className={`text-right text-[12.5px] leading-[16px] ${
            axis.value >= 4 ? 'text-[var(--foreground)] font-medium' : 'text-[var(--muted-foreground)]'
          }`}
        >
          {axis.right}
        </span>
      )}
    </div>
  );
}

export function BrandVoiceSection({
  profile,
  onUpdateVoiceAxis,
  onAddVoiceRule,
}: BrandVoiceSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [ruleDraft, setRuleDraft] = useState('');
  const { master } = profile;
  const voiceSignals = resolveVoiceSignals(profile);

  return (
    <section
      id="voice"
      aria-labelledby="voice-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 id="voice-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
            Voice and copy
          </h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">
            {voiceSignals.pronoun} · {voiceSignals.headingCase}
          </span>
        </div>

        {onUpdateVoiceAxis && (
          <QButton
            variant="outline"
            size="sm"
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
          >
            {isEditing ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
                <span>Done</span>
              </>
            ) : (
              <>
                <Pencil className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                <span>Edit</span>
              </>
            )}
          </QButton>
        )}
      </div>

      {/* Flat 2-column split matching Space and corners */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_1fr] gap-6 items-start">
        <div className="space-y-3.5 pt-1">
          {voiceSignals.axes.map((axis) => (
            <VoiceSpectrumRow
              key={axis.id}
              axis={axis}
              isEditing={isEditing}
              onChange={onUpdateVoiceAxis ? (val) => onUpdateVoiceAxis(axis.id, val) : undefined}
            />
          ))}
        </div>

        <div className="lg:border-l lg:border-[var(--border)] lg:pl-6 border-t border-[var(--border)] pt-4 lg:border-t-0 lg:pt-0">
          <div className="grid grid-cols-2 gap-3.5 mb-2.5 text-[12px] text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
              <span>Say this</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#e5484d]" />
              <span>Not this</span>
            </span>
          </div>

          <div className="divide-y divide-[rgba(237,237,237,0.08)]">
            {voiceSignals.examples.map((ex) => (
              <div
                key={ex.context}
                className="grid grid-cols-2 gap-3.5 py-2 first:pt-0 last:pb-0 text-[12.5px] leading-[18px]"
              >
                <div className="text-[var(--foreground)]">
                  <span className="block font-mono-code text-[10.5px] text-[var(--muted-foreground)] mb-0.5">
                    {ex.context}
                  </span>
                  {ex.say}
                </div>
                <div className="text-[var(--muted-foreground)]">
                  <span className="block font-mono-code text-[10.5px] mb-0.5">&nbsp;</span>
                  {ex.avoid}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Use / Avoid footer strip */}
      <div className="mt-4 pt-3.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-code text-[var(--muted-foreground)] mr-1">Use</span>
          {voiceSignals.ctaVerbs.map((verb) => (
            <span
              key={verb}
              className="px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)] font-mono-code text-[11.5px] text-[var(--foreground)]"
            >
              {verb}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-code text-[var(--muted-foreground)] mr-1">Avoid</span>
          {voiceSignals.avoid.map((item) => (
            <span
              key={item}
              className="px-2 py-0.5 rounded-[5px] bg-[var(--background)] border border-[var(--border)] text-[11.5px] text-[var(--muted-foreground)]"
            >
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* Explicit rules + inline add (shown in edit mode or when adding) */}
      {master.intent.voiceRules.length > 0 && (
        <div className="mt-3.5 pt-1 divide-y divide-[rgba(237,237,237,0.08)] border-t border-[var(--border)]">
          {master.intent.voiceRules.map((rule, i) => (
            <div key={i} className="py-2.5 text-[12.5px] leading-[18px] text-[var(--ink-secondary)]">
              {rule}
            </div>
          ))}
        </div>
      )}

      {isEditing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!ruleDraft.trim()) return;
            onAddVoiceRule(ruleDraft.trim());
            setRuleDraft('');
          }}
          className="mt-2 pt-3 flex items-center gap-2 border-t border-[var(--border)]"
        >
          <input
            type="text"
            value={ruleDraft}
            onChange={(e) => setRuleDraft(e.target.value)}
            placeholder="Add a voice or copy rule"
            className="flex-1 h-8 px-3 rounded-[8px] bg-[var(--background)] border border-[var(--border)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[rgba(237,237,237,0.20)]"
          />
          <QButton variant="outline" size="sm" type="submit" disabled={!ruleDraft.trim()}>
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Add</span>
          </QButton>
        </form>
      )}
    </section>
  );
}
