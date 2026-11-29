import { Loader2 } from 'lucide-react';
import type { BrandSystemProfile } from '../../types/brandSystem';

interface ToneOfVoiceShowcaseProps {
  profile: BrandSystemProfile;
}

export function ToneOfVoiceShowcase({ profile }: ToneOfVoiceShowcaseProps) {
  const { intent } = profile.master;
  const isExtracting = intent.toneStatus === 'extracting';
  const signals = intent.signals;
  const keywords = intent.toneKeywords.filter(Boolean).slice(0, 6);
  const voiceRules = intent.voiceRules.filter(Boolean).slice(0, 4);
  const avoidList = (signals?.avoid ?? []).filter(Boolean).slice(0, 4);
  const ctaVerbs = (signals?.ctaVerbs ?? []).filter(Boolean).slice(0, 6);
  const axes = (signals?.axes ?? []).slice(0, 4);

  const metaParts = [signals?.pronoun, signals?.headingCase].filter(Boolean);

  return (
    <section
      id="tone"
      aria-labelledby="tone-heading"
      aria-busy={isExtracting}
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="tone-heading"
          className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]"
        >
          Tone of voice
        </h2>
        {isExtracting ? (
          <span className="inline-flex items-center gap-1.5 font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
            <span>Extracting with AI</span>
          </span>
        ) : metaParts.length > 0 ? (
          <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
            {metaParts.join(' · ')}
          </span>
        ) : null}
      </div>

      <div
        className={`relative rounded-[10px] overflow-hidden transition-colors ${
          isExtracting ? 'bg-[var(--muted)]/45 border border-[var(--border)] p-4' : ''
        }`}
      >
        {/* Foreground loading overlay while LLM extracts Tone in the background */}
        {isExtracting && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[var(--muted)]/55 backdrop-blur-[2px] px-6 text-center"
          >
            <div className="w-9 h-9 rounded-full bg-[var(--card)] border border-[var(--border)] shadow-sm flex items-center justify-center text-[var(--foreground)]">
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            </div>
            <div className="space-y-0.5 max-w-[340px]">
              <p className="text-[13px] font-medium text-[var(--foreground)]">
                Extracting tone of voice with AI…
              </p>
              <p className="text-[12px] text-[var(--muted-foreground)] leading-[17px]">
                Running in the background — colors, fonts, and logos are ready to edit.
              </p>
            </div>
          </div>
        )}

        {/* Tone content (slightly blurred & desaturated while extracting) */}
        <div
          aria-hidden={isExtracting || undefined}
          className={`space-y-4 transition-all duration-300 ${
            isExtracting ? 'blur-[3px] opacity-45 grayscale select-none pointer-events-none' : ''
          }`}
        >
          {/* Tone keywords */}
          {keywords.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center px-2.5 py-1 rounded-[6px] bg-[var(--background)] border border-[var(--border)] text-[12px] font-medium text-[var(--foreground)]"
                >
                  {kw}
                </span>
              ))}
            </div>
          )}

          {/* Voice signals strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[var(--muted-foreground)]">Address &amp; pronoun</div>
              <div className="text-[12.5px] font-medium text-[var(--foreground)] truncate">
                {signals?.pronoun || 'You-focused'}
              </div>
            </div>
            <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[var(--muted-foreground)]">Headings</div>
              <div className="text-[12.5px] font-medium text-[var(--foreground)] truncate">
                {signals?.headingCase || 'Sentence case'}
              </div>
            </div>
            <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[var(--muted-foreground)]">CTA verbs</div>
              <div className="text-[12.5px] font-medium text-[var(--foreground)] truncate">
                {ctaVerbs.length > 0 ? ctaVerbs.slice(0, 4).join(' · ') : 'Start · Explore'}
              </div>
            </div>
          </div>

          {/* Voice spectrum axes (when provided by LLM or preset) */}
          {axes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {axes.map((axis) => {
                const clamped = Math.max(1, Math.min(5, Math.round(axis.value)));
                return (
                  <div
                    key={axis.id}
                    className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-secondary)]">
                      <span>{axis.left}</span>
                      <span>{axis.right}</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1" aria-label={`${axis.left} to ${axis.right}: ${clamped} of 5`}>
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 rounded-full ${
                            step === clamped ? 'bg-[var(--foreground)]' : 'bg-[var(--border)]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Voice rules & Avoid */}
          {(voiceRules.length > 0 || avoidList.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {voiceRules.length > 0 && (
                <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-3 space-y-1.5">
                  <div className="text-[11.5px] font-medium text-[var(--ink-secondary)]">Guidelines</div>
                  <ul className="space-y-1 text-[12px] text-[var(--foreground)] leading-[17px]">
                    {voiceRules.map((rule) => (
                      <li key={rule} className="flex items-start gap-2">
                        <span className="mt-[6px] w-1 h-1 rounded-full bg-[var(--muted-foreground)] shrink-0" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {avoidList.length > 0 && (
                <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-3 space-y-1.5">
                  <div className="text-[11.5px] font-medium text-[var(--ink-secondary)]">Avoid</div>
                  <ul className="space-y-1 text-[12px] text-[var(--muted-foreground)] leading-[17px]">
                    {avoidList.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-[6px] w-1 h-1 rounded-full bg-[var(--muted-foreground)]/60 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
