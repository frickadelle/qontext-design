import { Check, Monitor, Moon, Smartphone, Sun, AlertTriangle } from 'lucide-react';
import type {
  CustomerEmailDraft,
  EmailComplianceCheck,
  EmailOnboardingConfig,
} from '../../lib/emailSystem';

interface EmailPreviewFrameProps {
  config: EmailOnboardingConfig;
  draft: CustomerEmailDraft;
  html: string;
  checks: EmailComplianceCheck[];
  viewport: 'desktop' | 'mobile';
  onChangeViewport: (mode: 'desktop' | 'mobile') => void;
  darkInbox: boolean;
  onToggleDarkInbox: (dark: boolean) => void;
}

export function EmailPreviewFrame({
  config,
  draft,
  html,
  checks,
  viewport,
  onChangeViewport,
  darkInbox,
  onToggleDarkInbox,
}: EmailPreviewFrameProps) {
  const passedCount = checks.filter((c) => c.passed).length;

  return (
    <div className="q-onboarding-card rounded-[12px] flex flex-col overflow-hidden h-full min-h-[540px]">
      <span className="q-laser-edge" aria-hidden="true" />

      {/* Top inbox chrome toolbar */}
      <div className="px-4 py-2.5 bg-[#151517] border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[12px] font-medium text-[#ededed]">Live customer email</span>
          <span className="font-mono-code text-[11px] text-[#85858b] truncate">
            {draft.generatedBy === 'gemini' ? 'Gemini copy' : 'Design system'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
            role="group"
            aria-label="Email viewport width"
          >
            <button
              type="button"
              onClick={() => onChangeViewport('desktop')}
              title="Desktop 600px"
              className={`h-6 px-2 rounded-[4px] inline-flex items-center gap-1 text-[11.5px] transition-colors cursor-pointer ${
                viewport === 'desktop' ? 'bg-[#232325] text-[#ededed]' : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>600px</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewport('mobile')}
              title="Mobile 375px"
              className={`h-6 px-2 rounded-[4px] inline-flex items-center gap-1 text-[11.5px] transition-colors cursor-pointer ${
                viewport === 'mobile' ? 'bg-[#232325] text-[#ededed]' : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>375px</span>
            </button>
          </div>

          <div
            className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
            role="group"
            aria-label="Inbox color scheme"
          >
            <button
              type="button"
              onClick={() => onToggleDarkInbox(false)}
              title="Light inbox"
              className={`h-6 w-6 rounded-[4px] inline-flex items-center justify-center transition-colors cursor-pointer ${
                !darkInbox ? 'bg-[#232325] text-[#ededed]' : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => onToggleDarkInbox(true)}
              title="Dark inbox"
              className={`h-6 w-6 rounded-[4px] inline-flex items-center justify-center transition-colors cursor-pointer ${
                darkInbox ? 'bg-[#232325] text-[#ededed]' : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Simulated email metadata envelope */}
      <div className="px-4 py-2.5 bg-[#141415] border-b border-[rgba(237,237,237,0.08)] space-y-1 text-[12px]">
        <div className="flex items-baseline justify-between gap-3">
          <div className="truncate">
            <span className="text-[#85858b] mr-1.5">From</span>
            <span className="text-[#ededed] font-medium">{config.senderName}</span>{' '}
            <span className="font-mono-code text-[11px] text-[#85858b]">&lt;{config.senderEmail}&gt;</span>
          </div>
          <span className="font-mono-code text-[11px] text-[#85858b] shrink-0">Just now</span>
        </div>
        <div className="truncate">
          <span className="text-[#85858b] mr-1.5">Subject</span>
          <span className="text-[#ededed] font-medium">{draft.subject}</span>
        </div>
        <div className="truncate text-[11.5px] text-[#85858b]">
          <span className="mr-1.5">Preheader</span>
          <span>{draft.preheader}</span>
        </div>
      </div>

      {/* Isolated HTML iframe preview */}
      <div className="flex-1 bg-[#101012] p-3 flex justify-center overflow-auto">
        <div
          className="transition-[width] duration-200 h-full min-h-[540px] rounded-[8px] overflow-hidden border border-[rgba(237,237,237,0.10)] shadow-xl bg-white"
          style={{ width: viewport === 'mobile' ? '375px' : '100%', maxWidth: '660px' }}
        >
          <iframe
            title={`Email preview: ${draft.subject}`}
            srcDoc={html}
            sandbox=""
            className="w-full h-full min-h-[540px] border-0 block"
          />
        </div>
      </div>

      {/* Deterministic Design-System Compliance Bar */}
      <div className="px-4 py-2 bg-[#151517] border-t border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-2 flex-wrap">
        <div className="flex flex-wrap items-center gap-1.5">
          {checks.map((check) => (
            <span
              key={check.id}
              title={`${check.label}: ${check.detail}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] font-mono-code text-[11px] border ${
                check.passed
                  ? 'bg-[#4cc38a]/10 border-[#4cc38a]/25 text-[#4cc38a]'
                  : 'bg-[#e5a93c]/10 border-[#e5a93c]/30 text-[#e5a93c]'
              }`}
            >
              {check.passed ? (
                <Check className="w-3 h-3 shrink-0" strokeWidth={2} />
              ) : (
                <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.8} />
              )}
              <span>{check.label}</span>
            </span>
          ))}
        </div>
        <span className="font-mono-code text-[11px] text-[#85858b] tabular-nums">
          {passedCount}/{checks.length} passing
        </span>
      </div>
    </div>
  );
}
