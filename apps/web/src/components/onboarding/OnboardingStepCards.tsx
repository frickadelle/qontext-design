import { useRef, useState } from 'react';
import { FileCode2, FileImage, FileText, Upload, X } from 'lucide-react';
import type { BrandSystemProfile, UploadedOnboardingAsset } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { LiveCrawlPill } from './LiveCrawlPill';

const DEMO_DOMAINS = ['finn.com', 'linear.app', 'stripe.com'];

interface UrlEntryCardProps {
  urlInput: string;
  onChangeUrl: (val: string) => void;
  figmaToken: string;
  onChangeFigmaToken: (val: string) => void;
  intentBrief: string;
  onChangeIntentBrief: (val: string) => void;
  uploads: UploadedOnboardingAsset[];
  onSelectFiles: (files: FileList | null) => void;
  onRemoveUpload: (id: string) => void;
  error: string | null;
  onSubmit: (overrideUrl?: string) => void;
  onStartIntentPreset: (vibe: 'minimal' | 'warm' | 'bold') => void;
}

export function UrlEntryCard({
  urlInput,
  onChangeUrl,
  figmaToken,
  onChangeFigmaToken,
  intentBrief,
  onChangeIntentBrief,
  uploads,
  onSelectFiles,
  onRemoveUpload,
  error,
  onSubmit,
  onStartIntentPreset,
}: UrlEntryCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showBrief, setShowBrief] = useState(false);
  const looksLikeFigma = /figma\.com/i.test(urlInput);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          Import brand context
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          Enter a website or Figma file URL, or upload a brand PDF or Tokens Studio / W3C DTCG JSON.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4"
      >
        <span className="q-laser-edge" aria-hidden="true" />
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="finn.com or https://www.figma.com/design/..."
            aria-label="Website or Figma URL"
            autoFocus
            className="flex-1 min-w-0 h-9 px-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.14)] text-[14px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.28)] transition-colors"
          />
          <QButton
            type="submit"
            variant="primary"
            className="h-9 px-3 sm:px-3.5 shrink-0"
            shortcut={['↵']}
            disabled={!urlInput.trim() && uploads.length === 0 && !intentBrief.trim()}
          >
            <span>Extract</span>
          </QButton>
        </div>

        {looksLikeFigma && (
          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.12)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="text-[#ededed] font-medium">Figma Personal Access Token</span>
              <a
                href="https://www.figma.com/developers/api#access-tokens"
                target="_blank"
                rel="noreferrer"
                className="text-[#a1a1a6] hover:text-[#ededed] underline"
              >
                Get token (Read-only)
              </a>
            </div>
            <input
              type="password"
              value={figmaToken}
              onChange={(e) => onChangeFigmaToken(e.target.value)}
              placeholder="figd_... (sent directly to Figma API, never stored)"
              aria-label="Figma Personal Access Token"
              className="w-full h-8 px-2.5 rounded-[6px] bg-[#19191b] border border-[rgba(237,237,237,0.12)] text-[13px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.28)]"
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex items-center justify-between gap-2 sm:gap-3 px-3 py-2.5 rounded-[8px] border border-dashed border-[rgba(237,237,237,0.12)] bg-[#141415] text-[12px] text-[#85858b] hover:border-[rgba(237,237,237,0.22)] hover:text-[#a1a1a6] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Upload className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span className="truncate">Optional: attach tokens.json, brand PDF, logos, or screenshots</span>
          </span>
          <span className="font-mono-code text-[11px] shrink-0">Add file</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            onSelectFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {uploads.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {uploads.map((item) => (
              <span
                key={item.id}
                className="h-7 inline-flex items-center gap-1.5 rounded-[6px] border border-[rgba(237,237,237,0.08)] bg-[#141415] px-2 text-[12px] text-[#ededed]"
              >
                {item.mimeType.includes('pdf') ? (
                  <FileText className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
                ) : item.kind === 'text' ? (
                  <FileCode2 className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
                ) : (
                  <FileImage className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
                )}
                <span className="max-w-[160px] truncate">{item.name}</span>
                <button
                  type="button"
                  onClick={() => onRemoveUpload(item.id)}
                  className="text-[#85858b] hover:text-[#ededed] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </span>
            ))}
          </div>
        )}

        {showBrief && (
          <div className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3 space-y-2.5">
            <textarea
              rows={2}
              value={intentBrief}
              onChange={(e) => onChangeIntentBrief(e.target.value)}
              placeholder="Optional: describe brand audience & tone, or pick a starter direction below…"
              className="w-full bg-transparent text-[12.5px] text-[#ededed] placeholder:text-[#85858b] outline-none resize-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['minimal', 'Minimal technical'],
                  ['warm', 'Warm editorial'],
                  ['bold', 'Bold consumer'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onStartIntentPreset(id)}
                  className="h-7 px-2.5 rounded-[6px] border border-[rgba(237,237,237,0.12)] bg-[#19191b] text-[12px] text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="text-[12px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[12px] text-[#85858b] flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>Try:</span>
            {DEMO_DOMAINS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onSubmit(preset)}
                className="font-mono-code text-[12px] text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#232325] px-1.5 py-0.5 rounded-[4px] transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowBrief((v) => !v)}
            className="text-[12px] text-[#85858b] hover:text-[#ededed] transition-colors cursor-pointer"
          >
            {showBrief ? 'Hide brief' : 'No website yet?'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface CrawlProgressCardProps {
  domain: string;
  profile: BrandSystemProfile | null;
  liveLabel: string;
  crawlComplete: boolean;
  stepComplete: boolean;
  completedCount: number;
  totalCount: number;
  onCancel: () => void;
  onContinue: () => void;
}

export function CrawlProgressCard({
  domain,
  profile,
  liveLabel,
  crawlComplete,
  stepComplete,
  completedCount,
  totalCount,
  onCancel,
  onContinue,
}: CrawlProgressCardProps) {
  const uniqueFonts = profile
    ? Array.from(new Set(profile.master.typography.map((t) => t.family).filter(Boolean))).slice(0, 2)
    : [];

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          {crawlComplete ? `${profile?.master.brandName ?? domain} extracted` : `Extracting ${domain}`}
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          {crawlComplete
            ? 'Tokens, typography, and brand logo are ready to review.'
            : 'Reading live pages, computed styles, and verifying the brand logo.'}
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <span
          className={`q-laser-edge ${crawlComplete ? '' : 'q-laser-edge-active'}`}
          aria-hidden="true"
        />
        <LiveCrawlPill
          label={liveLabel}
          isComplete={crawlComplete}
          stepComplete={stepComplete}
          completedCount={completedCount}
          totalCount={Math.max(1, totalCount)}
        />

        <div className="divide-y divide-[rgba(237,237,237,0.08)]">
          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[#a1a1a6]">Colors</span>
            {profile && profile.master.colors.length > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                {profile.master.colors.slice(0, 5).map((c) => (
                  <span
                    key={`${c.name}-${c.hex}`}
                    className="w-3.5 h-3.5 rounded-[4px] border border-white/15"
                    style={{ backgroundColor: c.hex }}
                    title={`${c.name} (${c.hex})`}
                  />
                ))}
                <span className="font-mono-code text-[12px] text-[#85858b] ml-1 tabular-nums">
                  {profile.master.colors.length} core
                </span>
              </span>
            ) : (
              <span className="font-mono-code text-[12px] text-[#85858b]">Detecting…</span>
            )}
          </div>

          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[#a1a1a6]">Typography</span>
            <span className="font-mono-code text-[12px] text-[#85858b] truncate">
              {uniqueFonts.length > 0 ? uniqueFonts.join(' · ') : 'Detecting…'}
            </span>
          </div>

          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[#a1a1a6]">Logo</span>
            <span className="font-mono-code text-[12px] text-[#85858b]">
              {!profile
                ? 'Pending…'
                : profile.logos?.verification?.verifiedBy === 'gemini-vision'
                  ? 'Verified by Gemini'
                  : profile.logos?.onLight || profile.logos?.onDark
                    ? 'Extracted from site'
                    : 'Fallback wordmark'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <QButton variant="ghost" size="sm" onClick={onCancel}>
            <span>Cancel</span>
          </QButton>
          <QButton variant="primary" size="sm" disabled={!profile} onClick={onContinue}>
            <span>Continue</span>
          </QButton>
        </div>
      </div>
    </div>
  );
}
