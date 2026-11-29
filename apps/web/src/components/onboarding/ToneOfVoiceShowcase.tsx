import { Loader2 } from 'lucide-react';
import type { BrandSystemProfile } from '../../types/brandSystem';

interface ToneOfVoiceShowcaseProps {
  profile: BrandSystemProfile;
  onUpdateAxis?: (axisId: string, value: number) => void;
}

export function ToneOfVoiceShowcase({ profile, onUpdateAxis }: ToneOfVoiceShowcaseProps) {
  const { intent } = profile.master;
  const isUpdating = intent.toneStatus === 'extracting';
  const signals = intent.signals;
  const voiceRules = intent.voiceRules.filter(Boolean).slice(0, 4);
  const avoidList = (signals?.avoid ?? []).filter(Boolean).slice(0, 4);
  const ctaVerbs = (signals?.ctaVerbs ?? []).filter(Boolean).slice(0, 4);
  const axes = (signals?.axes ?? []).slice(0, 4);
  const examples = (signals?.examples ?? []).slice(0, 2);

  return (
    <section
      id="tone"
      aria-labelledby="tone-heading"
      aria-busy={isUpdating}
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="tone-heading"
          className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]"
        >
          Tone of voice
        </h2>
        {isUpdating && (
          <Loader2
            className="w-3.5 h-3.5 animate-spin text-[var(--muted-foreground)]"
            strokeWidth={1.75}
            aria-label="Updating tone of voice"
          />
        )}
      </div>

      <div
        className={`space-y-4 transition-opacity duration-200 ${
          isUpdating ? 'opacity-50 pointer-events-none select-none' : 'opacity-100'
        }`}
      >
        {/* Core signals */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
            <div className="text-[11px] text-[var(--muted-foreground)]">Address</div>
            <div className="text-[13px] font-medium text-[var(--foreground)] truncate">
              {signals?.pronoun || 'You-focused'}
            </div>
          </div>
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
            <div className="text-[11px] text-[var(--muted-foreground)]">Headings</div>
            <div className="text-[13px] font-medium text-[var(--foreground)] truncate">
              {signals?.headingCase || 'Sentence case'}
            </div>
          </div>
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
            <div className="text-[11px] text-[var(--muted-foreground)]">CTAs</div>
            <div className="text-[13px] font-medium text-[var(--foreground)] truncate">
              {ctaVerbs.length > 0 ? ctaVerbs.join(' · ') : 'Start · Explore'}
            </div>
          </div>
        </div>

        {/* Interactive voice spectrum */}
        {axes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {axes.map((axis) => {
              const clamped = Math.max(1, Math.min(5, Math.round(axis.value)));
              return (
                <div
                  key={axis.id}
                  className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-[12px] text-[var(--ink-secondary)]">
                    <span>{axis.left}</span>
                    <span>{axis.right}</span>
                  </div>
                  <div
                    className="grid grid-cols-5 gap-1.5"
                    role="group"
                    aria-label={`${axis.left} to ${axis.right}`}
                  >
                    {[1, 2, 3, 4, 5].map((step) => {
                      const active = step === clamped;
                      return (
                        <button
                          key={step}
                          type="button"
                          disabled={!onUpdateAxis}
                          onClick={() => onUpdateAxis?.(axis.id, step)}
                          aria-label={`${axis.left} to ${axis.right}: ${step} of 5`}
                          aria-pressed={active}
                          className={`h-2 rounded-full transition-colors ${
                            onUpdateAxis ? 'cursor-pointer hover:bg-[var(--foreground)]/50' : 'cursor-default'
                          } ${active ? 'bg-[var(--foreground)]' : 'bg-[var(--border)]'}`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Guidelines & Avoid */}
        {(voiceRules.length > 0 || avoidList.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {voiceRules.length > 0 && (
              <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-3 space-y-1.5">
                <div className="text-[11px] text-[var(--muted-foreground)]">Do</div>
                <ul className="space-y-1 text-[12.5px] text-[var(--foreground)] leading-[18px]">
                  {voiceRules.map((rule) => (
                    <li key={rule} className="flex items-start gap-2">
                      <span className="mt-[7px] w-1 h-1 rounded-full bg-[var(--foreground)]/60 shrink-0" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {avoidList.length > 0 && (
              <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-3 space-y-1.5">
                <div className="text-[11px] text-[var(--muted-foreground)]">Don&apos;t</div>
                <ul className="space-y-1 text-[12.5px] text-[var(--muted-foreground)] leading-[18px]">
                  {avoidList.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-[7px] w-1 h-1 rounded-full bg-[var(--muted-foreground)]/50 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Concise Say / Avoid copy pairs */}
        {examples.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {examples.map((ex) => (
              <div
                key={`${ex.context}-${ex.say}`}
                className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-1"
              >
                <div className="text-[11px] text-[var(--muted-foreground)]">{ex.context}</div>
                <div className="text-[12.5px] text-[var(--foreground)] leading-[18px]">
                  &ldquo;{ex.say}&rdquo;
                </div>
                <div className="text-[12px] text-[var(--muted-foreground)] line-through leading-[17px]">
                  &ldquo;{ex.avoid}&rdquo;
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
