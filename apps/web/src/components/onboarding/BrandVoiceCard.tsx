import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { resolveVoiceSignals } from '../../lib/brandExports';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

interface BrandVoiceCardProps {
  profile: BrandSystemProfile;
  onAddVoiceRule: (rule: string) => void;
}

export function BrandVoiceCard({ profile, onAddVoiceRule }: BrandVoiceCardProps) {
  const [ruleDraft, setRuleDraft] = useState('');
  const { master } = profile;
  const voice = resolveVoiceSignals(profile);

  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#412BCF';
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const rawRadius = master.spacing
    .find((s) => /radius/i.test(s.token))
    ?.value.split(/[–-]/)[0]
    ?.trim();
  const btnRadius = rawRadius && /^\d+px$/.test(rawRadius) ? rawRadius : '6px';

  return (
    <section
      id="voice"
      aria-labelledby="voice-heading"
      className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="voice-heading" className="text-[15px] leading-[20px] font-medium text-[#ededed]">
            Voice &amp; tone
          </h2>
          <p className="text-[12.5px] text-[#85858b] mt-0.5">
            How {master.brandName} speaks across interfaces, buttons, and marketing copy
          </p>
        </div>
        {master.intent.brandValues.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {master.intent.brandValues.map((val) => (
              <span
                key={val}
                className="px-2.5 py-0.5 rounded-full bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[12px] text-[#d4d4d8]"
              >
                {val}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Voice pillars */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3.5 py-3">
          <div className="text-[11.5px] text-[#85858b]">Personality</div>
          <div className="text-[13.5px] font-medium text-[#ededed] mt-1 leading-snug">
            {master.intent.toneKeywords.slice(0, 3).join(' · ') || 'Clear & direct'}
          </div>
        </div>
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3.5 py-3">
          <div className="text-[11.5px] text-[#85858b]">How we address people</div>
          <div className="text-[13.5px] font-medium text-[#ededed] mt-1 leading-snug">
            {voice.pronoun}
          </div>
        </div>
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] px-3.5 py-3">
          <div className="text-[11.5px] text-[#85858b]">Headlines</div>
          <div className="text-[13.5px] font-medium text-[#ededed] mt-1 leading-snug">
            {voice.headingCase}
          </div>
        </div>
      </div>

      {/* Do vs Don't human showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* DO */}
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 space-y-4">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#ededed]">
            <span className="w-5 h-5 rounded-full bg-[#4cc38a]/15 text-[#4cc38a] flex items-center justify-center shrink-0">
              <Check className="w-3 h-3" strokeWidth={2} />
            </span>
            <span>Write &amp; label like this</span>
          </div>

          <div className="space-y-2">
            <div className="text-[11.5px] text-[#85858b]">Preferred button actions</div>
            <div className="flex flex-wrap gap-2">
              {voice.ctaVerbs.slice(0, 5).map((verb, idx) => (
                <span
                  key={verb}
                  className="inline-flex items-center h-8 px-3.5 text-[12.5px] font-medium select-none"
                  style={
                    idx === 0
                      ? {
                          backgroundColor: primaryHex,
                          color: textOnPrimary,
                          borderRadius: btnRadius,
                        }
                      : {
                          backgroundColor: '#1f1f23',
                          color: '#ededed',
                          border: '1px solid rgba(237,237,237,0.12)',
                          borderRadius: btnRadius,
                        }
                  }
                >
                  {verb}
                </span>
              ))}
            </div>
          </div>

          <ul className="space-y-2 pt-2 border-t border-[rgba(237,237,237,0.08)]">
            {master.intent.voiceRules.map((rule, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[13px] leading-[19px] text-[#d4d4d8]">
                <Check className="w-3.5 h-3.5 text-[#4cc38a] shrink-0 mt-[3px]" strokeWidth={1.75} />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* DON'T */}
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#ededed]">
              <span className="w-5 h-5 rounded-full bg-[#e5484d]/15 text-[#e5484d] flex items-center justify-center shrink-0">
                <X className="w-3 h-3" strokeWidth={2} />
              </span>
              <span>Avoid in copy &amp; UI</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {voice.avoid.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#e5484d]/10 border border-[#e5484d]/20 text-[12px] text-[#f3a6a8]"
                >
                  <X className="w-3 h-3 text-[#e5484d] shrink-0" strokeWidth={2} />
                  <span>{item}</span>
                </span>
              ))}
            </div>

            <div className="rounded-[8px] bg-[#19191b] border border-[rgba(237,237,237,0.06)] p-3.5 space-y-2.5">
              <div className="space-y-1">
                <div className="text-[11px] text-[#e5484d]">Off-brand example</div>
                <div className="text-[13px] text-[#85858b] line-through">
                  Supercharge {master.brandName} with AI magic today!!
                </div>
              </div>
              <div className="pt-2 border-t border-[rgba(237,237,237,0.06)] space-y-1">
                <div className="text-[11px] text-[#4cc38a]">On-brand voice</div>
                <div className="text-[13.5px] font-medium text-[#ededed]">
                  {master.tagline}
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!ruleDraft.trim()) return;
              onAddVoiceRule(ruleDraft.trim());
              setRuleDraft('');
            }}
            className="pt-3 border-t border-[rgba(237,237,237,0.08)] flex items-center gap-2"
          >
            <input
              type="text"
              value={ruleDraft}
              onChange={(e) => setRuleDraft(e.target.value)}
              placeholder="Add a writing or taste guideline…"
              className="flex-1 h-8 px-3 rounded-[8px] bg-[#19191b] border border-[rgba(237,237,237,0.10)] text-[13px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.24)]"
            />
            <QButton variant="outline" size="sm" type="submit" disabled={!ruleDraft.trim()}>
              <Plus className="w-4 h-4" strokeWidth={1.5} />
              <span>Add</span>
            </QButton>
          </form>
        </div>
      </div>
    </section>
  );
}
