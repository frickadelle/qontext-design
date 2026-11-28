import { useMemo, useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { generateCustomerEmailWithGemini } from '../../lib/emailAi';
import {
  auditCustomerEmail,
  buildTemplateEmailDraft,
  deriveDefaultEmailConfig,
  mergeEmailSubLayerIntoProfile,
  renderCustomerEmailHtml,
  renderReactEmailSource,
  type CustomerEmailDraft,
  type EmailOnboardingConfig,
  type EmailTemplateKind,
} from '../../lib/emailSystem';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { EmailGenerateExportStep } from './EmailGenerateStep';
import { EmailPreviewFrame } from './EmailPreviewFrame';
import {
  EmailLookAndFeelStep,
  EmailSenderStep,
  type EmailFlowStep,
} from './EmailStepControls';

const EMAIL_STEPS: { id: EmailFlowStep; label: string }[] = [
  { id: 1, label: '1. Look & Feel' },
  { id: 2, label: '2. Sender & Voice' },
  { id: 3, label: '3. Generate & Export' },
];

interface EmailOnboardingStudioProps {
  profile: BrandSystemProfile;
  onSaveProfile: (updated: BrandSystemProfile, emailHtml: string) => Promise<void> | void;
  onBack: () => void;
}

export default function EmailOnboardingStudio({
  profile,
  onSaveProfile,
  onBack,
}: EmailOnboardingStudioProps) {
  const [step, setStep] = useState<EmailFlowStep>(1);
  const [config, setConfig] = useState<EmailOnboardingConfig>(() =>
    deriveDefaultEmailConfig(profile)
  );
  const [templateKind, setTemplateKind] = useState<EmailTemplateKind>('welcome');
  const [draft, setDraft] = useState<CustomerEmailDraft>(() =>
    buildTemplateEmailDraft(profile, 'welcome')
  );
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [darkInbox, setDarkInbox] = useState(false);

  const html = useMemo(
    () => renderCustomerEmailHtml(profile, config, draft, { darkModePreview: darkInbox }),
    [profile, config, draft, darkInbox]
  );

  const exportHtml = useMemo(
    () => renderCustomerEmailHtml(profile, config, draft),
    [profile, config, draft]
  );

  const checks = useMemo(
    () => auditCustomerEmail(profile, config, draft),
    [profile, config, draft]
  );

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSelectTemplate = (kind: EmailTemplateKind) => {
    setTemplateKind(kind);
    setDraft(buildTemplateEmailDraft(profile, kind));
    setNotice(null);
  };

  const handleGenerate = async (overrideBrief?: string) => {
    const activeBrief = (overrideBrief ?? prompt).trim();
    if (!activeBrief || isGenerating) return;
    setIsGenerating(true);
    setNotice(null);
    try {
      const result = await generateCustomerEmailWithGemini({
        profile,
        config,
        kind: templateKind,
        brief: activeBrief,
      });
      setDraft(result.draft);
      setNotice(
        result.usedAi
          ? 'Generated with Gemini using your brand system.'
          : result.notice ?? 'Updated draft from your design system.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadHtml = () => {
    const slug =
      (profile.id || profile.master.brandName)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'brand';
    const blob = new Blob([exportHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-${templateKind}-email.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleSaveToHub = async () => {
    const merged = mergeEmailSubLayerIntoProfile(profile, config, draft);
    await onSaveProfile(merged, exportHtml);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#141415] overflow-hidden">
      <header className="h-12 px-5 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-7 inline-flex items-center gap-1.5 text-[13px] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Back</span>
          </button>
          <span className="text-[rgba(237,237,237,0.14)]">/</span>
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#ededed] truncate">
            <Mail className="w-3.5 h-3.5 text-[#8b96fd] shrink-0" strokeWidth={1.6} />
            <span>{profile.master.brandName} · Email Onboarding</span>
          </span>
        </div>

        <nav className="hidden md:inline-flex items-center gap-0.5" aria-label="Email onboarding steps">
          {EMAIL_STEPS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={`h-6 px-2.5 rounded-[6px] font-mono-code text-[11px] transition-colors cursor-pointer ${
                step === item.id
                  ? 'bg-[#232325] text-[#ededed] border border-[rgba(237,237,237,0.08)]'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="q-onboarding-dither flex-1 overflow-y-auto px-6 py-6">
        <div className="q-onboarding-halo" aria-hidden="true" />
        <div className="relative z-10 max-w-[1160px] mx-auto grid grid-cols-1 xl:grid-cols-[440px_1fr] gap-5 items-start">
          <div className="space-y-4">
            <div className="space-y-1">
              <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
                Customer email onboarding
              </h1>
              <p className="text-[13px] text-[#a1a1a6]">
                Configure how {profile.master.brandName}&apos;s design system translates into live customer emails.
              </p>
            </div>

            {step === 1 && (
              <EmailLookAndFeelStep
                profile={profile}
                config={config}
                onChangeConfig={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
                onContinue={() => setStep(2)}
              />
            )}

            {step === 2 && (
              <EmailSenderStep
                profile={profile}
                config={config}
                activeKind={templateKind}
                onChangeConfig={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
                onSelectTemplate={handleSelectTemplate}
                onBack={() => setStep(1)}
                onContinue={() => setStep(3)}
              />
            )}

            {step === 3 && (
              <EmailGenerateExportStep
                brandName={profile.master.brandName}
                draft={draft}
                prompt={prompt}
                onChangePrompt={setPrompt}
                isGenerating={isGenerating}
                notice={notice}
                copiedKey={copiedKey}
                onGenerate={(override) => void handleGenerate(override)}
                onChangeDraft={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
                onCopyHtml={() => {
                  navigator.clipboard?.writeText(exportHtml);
                  flashCopied('html');
                }}
                onCopyReactEmail={() => {
                  navigator.clipboard?.writeText(renderReactEmailSource(profile, config, draft));
                  flashCopied('react');
                }}
                onDownloadHtml={handleDownloadHtml}
                onSaveToHub={() => void handleSaveToHub()}
                onBack={() => setStep(2)}
              />
            )}
          </div>

          <EmailPreviewFrame
            config={config}
            draft={draft}
            html={html}
            checks={checks}
            viewport={viewport}
            onChangeViewport={setViewport}
            darkInbox={darkInbox}
            onToggleDarkInbox={setDarkInbox}
          />
        </div>
      </div>
    </div>
  );
}
