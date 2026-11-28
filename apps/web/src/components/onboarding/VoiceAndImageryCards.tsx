import type { BrandImageAsset, BrandQuestion, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface VoiceStepCardProps {
  profile: BrandSystemProfile;
  onUpdateSignals: (patch: {
    pronoun?: string;
    headingCase?: string;
    noEmojis?: boolean;
  }) => void;
  onResolveQuestion: (question: BrandQuestion, value: string, label: string) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function VoiceStepCard({
  profile,
  onUpdateSignals,
  onResolveQuestion,
  onBack,
  onContinue,
}: VoiceStepCardProps) {
  const { intent } = profile.master;
  const signals = intent.signals;
  const pronoun = signals?.pronoun ?? 'You-focused';
  const headingCase = signals?.headingCase ?? 'Sentence case';
  const noEmojis = intent.voiceRules.some((r) => /no emoji/i.test(r)) ||
    (signals?.avoid ?? []).some((a) => /emoji/i.test(a));
  const openQuestions = (profile.questions ?? []).filter((q) => !q.resolvedValue).slice(0, 2);

  const chipClass = (active: boolean) =>
    `h-7 px-2.5 rounded-[6px] text-[12px] border transition-colors cursor-pointer ${
      active
        ? 'bg-[#232325] border-[rgba(237,237,237,0.26)] text-[#ededed] font-medium'
        : 'bg-[#141415] border-[rgba(237,237,237,0.10)] text-[#a1a1a6] hover:text-[#ededed]'
    }`;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          Voice &amp; copy rules
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          Confirm how coding and content agents should write for {profile.master.brandName}.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <span className="q-laser-edge" aria-hidden="true" />
        <div className="divide-y divide-[rgba(237,237,237,0.08)]">
          <div className="py-2.5 first:pt-0 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[13px] text-[#a1a1a6]">Address</span>
            <div className="flex items-center gap-1.5">
              {['Du (informal)', 'Sie (formal)', 'You-focused'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onUpdateSignals({ pronoun: opt })}
                  className={chipClass(pronoun === opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[13px] text-[#a1a1a6]">Emojis</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateSignals({ noEmojis: true })}
                className={chipClass(noEmojis)}
              >
                Strictly none
              </button>
              <button
                type="button"
                onClick={() => onUpdateSignals({ noEmojis: false })}
                className={chipClass(!noEmojis)}
              >
                Allow in social
              </button>
            </div>
          </div>

          <div className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[13px] text-[#a1a1a6]">Headings</span>
            <div className="flex items-center gap-1.5">
              {['Sentence case', 'Uppercase display'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onUpdateSignals({ headingCase: opt })}
                  className={chipClass(headingCase === opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {signals?.ctaVerbs && signals.ctaVerbs.length > 0 && (
            <div className="py-2.5 last:pb-0 flex items-center justify-between gap-3">
              <span className="text-[13px] text-[#a1a1a6]">Detected CTA verbs</span>
              <span className="font-mono-code text-[12px] text-[#85858b] truncate">
                {signals.ctaVerbs.slice(0, 4).join(' · ')}
              </span>
            </div>
          )}
        </div>

        {/* Dynamic extractor ambiguity questions (rendered only when open) */}
        {openQuestions.length > 0 && (
          <div className="pt-3 border-t border-[rgba(237,237,237,0.08)] space-y-3">
            {openQuestions.map((q) => (
              <div key={q.id} className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-[#ededed]">{q.question}</span>
                  <span className="font-mono-code text-[10.5px] text-[#e5a93c] shrink-0">Clarify</span>
                </div>
                <p className="text-[12px] text-[#85858b]">{q.reason}</p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {q.options.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onResolveQuestion(q, opt.value, opt.label)}
                      className={chipClass(false)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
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

interface ImageryStepCardProps {
  brandName: string;
  images: BrandImageAsset[];
  excludedIds: string[];
  onToggleExclude: (id: string) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function ImageryStepCard({
  brandName,
  images,
  excludedIds,
  onToggleExclude,
  onBack,
  onContinue,
}: ImageryStepCardProps) {
  const keptCount = images.filter((img) => !excludedIds.includes(img.id)).length;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          Brand imagery
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          Click any photo extracted from {brandName} to exclude off-brand banners or partner logos.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <span className="q-laser-edge" aria-hidden="true" />
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[#a1a1a6]">On-brand references</span>
          <span className="font-mono-code text-[#85858b] tabular-nums">
            {keptCount} / {images.length} kept
          </span>
        </div>

        {images.length > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            {images.slice(0, 6).map((img) => {
              const excluded = excludedIds.includes(img.id);
              const src = img.dataUri || img.url;
              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => onToggleExclude(img.id)}
                  className={`group relative h-[96px] rounded-[8px] border overflow-hidden text-left transition-all cursor-pointer ${
                    excluded
                      ? 'border-dashed border-[rgba(237,237,237,0.16)] opacity-35'
                      : 'border-[rgba(237,237,237,0.10)] hover:border-[rgba(237,237,237,0.28)]'
                  }`}
                >
                  <img
                    src={src}
                    alt={img.alt || `${brandName} ${img.kind}`}
                    className="w-full h-full object-cover bg-[#141415]"
                  />
                  <span className="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/80 to-transparent font-mono-code text-[10px] text-[#ededed] flex items-center justify-between">
                    <span className="truncate">{img.kind}</span>
                    {excluded && <span className="text-[#e5484d]">Off</span>}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[8px] border border-dashed border-[rgba(237,237,237,0.10)] bg-[#141415] py-8 px-4 text-center text-[12.5px] text-[#85858b]">
            No editorial photos were detected on this site. You can add moodboard imagery later in the hub.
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
