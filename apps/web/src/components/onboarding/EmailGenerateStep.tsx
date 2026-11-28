import { Check, Code2, Copy, Download, Loader2, Sparkles } from 'lucide-react';
import type { CustomerEmailDraft } from '../../lib/emailSystem';
import { QButton } from '../QButton';

const inputClass =
  'w-full h-8 px-2.5 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.12)] text-[12.5px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.28)]';

interface GenerateExportStepProps {
  brandName: string;
  draft: CustomerEmailDraft;
  prompt: string;
  onChangePrompt: (val: string) => void;
  isGenerating: boolean;
  notice: string | null;
  copiedKey: string | null;
  onGenerate: (overrideBrief?: string) => void;
  onChangeDraft: (patch: Partial<CustomerEmailDraft>) => void;
  onCopyHtml: () => void;
  onCopyReactEmail: () => void;
  onDownloadHtml: () => void;
  onSaveToHub: () => void;
  onBack: () => void;
}

export function EmailGenerateExportStep({
  brandName,
  draft,
  prompt,
  onChangePrompt,
  isGenerating,
  notice,
  copiedKey,
  onGenerate,
  onChangeDraft,
  onCopyHtml,
  onCopyReactEmail,
  onDownloadHtml,
  onSaveToHub,
  onBack,
}: GenerateExportStepProps) {
  const quickBriefs = [
    `Welcome email for a new ${brandName} customer with 3 quick onboarding steps`,
    `Delivery & handover confirmation with date, reference ID, and support link`,
    `Renewal reminder 14 days before contract end with clear next-step button`,
  ];

  return (
    <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
      <span className="q-laser-edge" aria-hidden="true" />
      <div className="space-y-0.5">
        <h2 className="text-[15px] font-medium text-[#ededed]">3. Generate &amp; export customer email</h2>
        <p className="text-[12.5px] text-[#85858b]">
          Generate on-brand customer emails from a brief, fine-tune copy, or save rules to {brandName}.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGenerate();
        }}
        className="space-y-2"
      >
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => onChangePrompt(e.target.value)}
          placeholder={`Describe a customer email for ${brandName} (e.g. onboarding welcome, delivery confirmation)…`}
          className="w-full p-2.5 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.12)] text-[12.5px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.28)] resize-none"
        />
        <div className="flex flex-wrap gap-1.5">
          {quickBriefs.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => {
                onChangePrompt(idea);
                onGenerate(idea);
              }}
              className="px-2 py-1 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[11px] text-[#a1a1a6] hover:text-[#ededed] hover:border-[rgba(237,237,237,0.18)] text-left transition-colors cursor-pointer"
            >
              {idea.slice(0, 44)}…
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          {notice ? (
            <span className="text-[11.5px] text-[#85858b] truncate">{notice}</span>
          ) : (
            <span className="text-[11.5px] text-[#85858b]">Uses your exact palette &amp; voice rules</span>
          )}
          <QButton variant="outline" size="sm" type="submit" disabled={isGenerating || !prompt.trim()}>
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.6} />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#8b96fd]" strokeWidth={1.6} />
            )}
            <span>{isGenerating ? 'Generating…' : 'Generate email'}</span>
          </QButton>
        </div>
      </form>

      <div className="space-y-2 pt-3 border-t border-[rgba(237,237,237,0.08)]">
        <label className="space-y-1 block">
          <span className="text-[11.5px] text-[#85858b]">Subject line</span>
          <input
            type="text"
            value={draft.subject}
            onChange={(e) => onChangeDraft({ subject: e.target.value })}
            className={inputClass}
          />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[11.5px] text-[#85858b]">Headline</span>
            <input
              type="text"
              value={draft.headline}
              onChange={(e) => onChangeDraft({ headline: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11.5px] text-[#85858b]">CTA button</span>
            <input
              type="text"
              value={draft.ctaLabel}
              onChange={(e) => onChangeDraft({ ctaLabel: e.target.value })}
              className={inputClass}
            />
          </label>
        </div>
      </div>

      <div className="pt-3 border-t border-[rgba(237,237,237,0.08)] flex flex-wrap items-center gap-1.5">
        <QButton variant="outline" size="sm" onClick={onCopyHtml}>
          {copiedKey === 'html' ? <Check className="w-3.5 h-3.5 text-[#4cc38a]" /> : <Copy className="w-3.5 h-3.5 text-[#85858b]" />}
          <span>{copiedKey === 'html' ? 'Copied HTML' : 'Copy HTML'}</span>
        </QButton>
        <QButton variant="outline" size="sm" onClick={onCopyReactEmail}>
          {copiedKey === 'react' ? <Check className="w-3.5 h-3.5 text-[#4cc38a]" /> : <Code2 className="w-3.5 h-3.5 text-[#85858b]" />}
          <span>{copiedKey === 'react' ? 'Copied TSX' : 'React Email'}</span>
        </QButton>
        <QButton variant="outline" size="sm" onClick={onDownloadHtml}>
          <Download className="w-3.5 h-3.5 text-[#85858b]" />
          <span>.html</span>
        </QButton>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <QButton variant="ghost" size="sm" onClick={onBack}>
          <span>Back</span>
        </QButton>
        <QButton variant="primary" size="sm" onClick={onSaveToHub}>
          <span>Save email system to Hub</span>
        </QButton>
      </div>
    </div>
  );
}
