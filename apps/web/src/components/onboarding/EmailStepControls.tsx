import { resolveVoiceSignals } from '../../lib/brandExports';
import type {
  EmailButtonShape,
  EmailLayoutPreset,
  EmailOnboardingConfig,
  EmailSurfaceTone,
  EmailTemplateKind,
} from '../../lib/emailSystem';
import { normalizeHexInput } from './onboardingFlowUtils';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

export type EmailFlowStep = 1 | 2 | 3;

const chipClass = (active: boolean) =>
  `h-7 px-2.5 rounded-[6px] text-[12px] border transition-colors cursor-pointer ${
    active
      ? 'bg-[#232325] border-[rgba(237,237,237,0.26)] text-[#ededed] font-medium'
      : 'bg-[#141415] border-[rgba(237,237,237,0.10)] text-[#a1a1a6] hover:text-[#ededed]'
  }`;

const inputClass =
  'w-full h-8 px-2.5 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.12)] text-[12.5px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.28)]';

interface LookAndFeelStepProps {
  profile: BrandSystemProfile;
  config: EmailOnboardingConfig;
  onChangeConfig: (patch: Partial<EmailOnboardingConfig>) => void;
  onContinue: () => void;
}

export function EmailLookAndFeelStep({
  profile,
  config,
  onChangeConfig,
  onContinue,
}: LookAndFeelStepProps) {
  const hasHeroImages = Boolean(profile.images && profile.images.length > 0);
  const activeAccent = normalizeHexInput(config.accentHex) ?? config.accentHex;

  return (
    <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
      <span className="q-laser-edge" aria-hidden="true" />
      <div className="space-y-0.5">
        <h2 className="text-[15px] font-medium text-[#ededed]">1. Email look &amp; feel</h2>
        <p className="text-[12.5px] text-[#85858b]">
          Calibrate layout structure, surface polarity, and CTA styling from {profile.master.brandName}&apos;s tokens.
        </p>
      </div>

      <div className="divide-y divide-[rgba(237,237,237,0.08)]">
        <div className="py-3 first:pt-0 space-y-2">
          <span className="text-[12px] text-[#a1a1a6]">Layout structure</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['clean-card', 'Clean card'],
                ['editorial', 'Editorial'],
                ['bold-header', 'Bold header'],
              ] as [EmailLayoutPreset, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeConfig({ layout: id })}
                className={chipClass(config.layout === id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-[#a1a1a6]">Surface &amp; header alignment</span>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['light', 'Light'],
                  ['brand-tinted', 'Tinted'],
                  ['dark', 'Dark'],
                ] as [EmailSurfaceTone, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeConfig({ surfaceTone: id })}
                  className={chipClass(config.surfaceTone === id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {(['left', 'center'] as const).map((align) => (
                <button
                  key={align}
                  type="button"
                  onClick={() => onChangeConfig({ headerAlignment: align })}
                  className={chipClass(config.headerAlignment === align)}
                >
                  {align === 'left' ? 'Left logo' : 'Centered'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-[#a1a1a6]">Primary CTA color (brand palette)</span>
            <span className="font-mono-code text-[11px] text-[#85858b]">{activeAccent}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {profile.master.colors.slice(0, 8).map((c, idx) => {
              const norm = normalizeHexInput(c.hex) ?? c.hex;
              const active = norm === activeAccent;
              return (
                <button
                  key={`${c.name}-${idx}`}
                  type="button"
                  onClick={() => onChangeConfig({ accentHex: norm })}
                  className={`h-7 pl-1.5 pr-2.5 rounded-[6px] border inline-flex items-center gap-1.5 text-[11.5px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#232325] border-[rgba(237,237,237,0.30)] text-[#ededed]'
                      : 'bg-[#141415] border-[rgba(237,237,237,0.08)] text-[#a1a1a6] hover:text-[#ededed]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-[4px] border border-white/15 shrink-0"
                    style={{ backgroundColor: norm }}
                  />
                  <span className="truncate max-w-[84px]">{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="py-3 space-y-2">
          <span className="text-[12px] text-[#a1a1a6]">Button corners</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['brand', 'Brand default'],
                ['sharp', 'Sharp 4px'],
                ['rounded', 'Rounded 8px'],
                ['pill', 'Pill'],
              ] as [EmailButtonShape, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeConfig({ buttonShape: id })}
                className={chipClass(config.buttonShape === id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="py-3 last:pb-0 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {hasHeroImages && (
              <button
                type="button"
                onClick={() => onChangeConfig({ includeHeroImage: !config.includeHeroImage })}
                className={chipClass(config.includeHeroImage)}
              >
                {config.includeHeroImage ? 'Hero photo: On' : 'Hero photo: Off'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onChangeConfig({ includeFooterLegal: !config.includeFooterLegal })}
              className={chipClass(config.includeFooterLegal)}
            >
              {config.includeFooterLegal ? 'Legal footer: On' : 'Legal footer: Off'}
            </button>
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <QButton variant="primary" size="sm" onClick={onContinue}>
          <span>Next: Sender &amp; scenarios</span>
        </QButton>
      </div>
    </div>
  );
}

interface SenderAndScenariosStepProps {
  profile: BrandSystemProfile;
  config: EmailOnboardingConfig;
  activeKind: EmailTemplateKind;
  onChangeConfig: (patch: Partial<EmailOnboardingConfig>) => void;
  onSelectTemplate: (kind: EmailTemplateKind) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function EmailSenderStep({
  profile,
  config,
  activeKind,
  onChangeConfig,
  onSelectTemplate,
  onBack,
  onContinue,
}: SenderAndScenariosStepProps) {
  const signals = resolveVoiceSignals(profile);

  return (
    <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
      <span className="q-laser-edge" aria-hidden="true" />
      <div className="space-y-0.5">
        <h2 className="text-[15px] font-medium text-[#ededed]">2. Sender &amp; customer scenarios</h2>
        <p className="text-[12.5px] text-[#85858b]">
          Confirm sender details and verify your brand voice across real customer touchpoints.
        </p>
      </div>

      <div className="space-y-2.5">
        <span className="text-[12px] text-[#a1a1a6]">Preview customer email scenario</span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['welcome', 'Welcome & Onboarding'],
              ['confirmation', 'Order Confirmation'],
              ['update', 'Product Update'],
              ['reminder', 'Action Reminder'],
            ] as [EmailTemplateKind, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTemplate(id)}
              className={chipClass(activeKind === id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[rgba(237,237,237,0.08)]">
        <label className="space-y-1">
          <span className="text-[11.5px] text-[#85858b]">Sender name</span>
          <input
            type="text"
            value={config.senderName}
            onChange={(e) => onChangeConfig({ senderName: e.target.value })}
            className={inputClass}
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11.5px] text-[#85858b]">From address</span>
          <input
            type="text"
            value={config.senderEmail}
            onChange={(e) => onChangeConfig({ senderEmail: e.target.value })}
            className={`${inputClass} font-mono-code`}
          />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[11.5px] text-[#85858b]">Footer imprint</span>
          <input
            type="text"
            value={config.footerLegal}
            onChange={(e) => onChangeConfig({ footerLegal: e.target.value })}
            className={inputClass}
          />
        </label>
      </div>

      <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3 space-y-1.5 text-[12px]">
        <div className="text-[#a1a1a6] font-medium">Inherited voice &amp; copy rules</div>
        <div className="text-[#85858b]">
          Pronoun: <span className="text-[#ededed]">{signals.pronoun}</span> · Headings:{' '}
          <span className="text-[#ededed]">{signals.headingCase}</span>
        </div>
        <div className="text-[#85858b]">
          Avoid: <span className="text-[#a1a1a6]">{signals.avoid.join(', ')}</span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <QButton variant="ghost" size="sm" onClick={onBack}>
          <span>Back</span>
        </QButton>
        <QButton variant="primary" size="sm" onClick={onContinue}>
          <span>Next: Generate &amp; export</span>
        </QButton>
      </div>
    </div>
  );
}

