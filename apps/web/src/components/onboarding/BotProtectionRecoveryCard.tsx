import { useRef, useState } from 'react';
import { ExternalLink, FolderUp, RotateCw, ShieldAlert, Upload } from 'lucide-react';
import type { BotProtectionInfo } from '../../lib/brandApi';
import { QButton } from '../QButton';

const RECOVERY_ACCEPT =
  '.html,.htm,.zip,.pdf,.fig,.pptx,.docx,.json,.css,.md,.txt,.woff2,.woff,.ttf,.otf,image/png,image/jpeg,image/webp,image/svg+xml';

const PROVIDER_LABELS: Record<BotProtectionInfo['provider'], string> = {
  cloudflare: 'Cloudflare',
  akamai: 'Akamai / WAF',
  vercel: 'Vercel Security',
  'bot-protection': 'Bot protection',
};

interface BotProtectionRecoveryCardProps {
  domain: string;
  info: BotProtectionInfo;
  onUploadFiles: (files: File[]) => void;
  onRetry: () => void;
  onBack: () => void;
}

export function BotProtectionRecoveryCard({
  domain,
  info,
  onUploadFiles,
  onRetry,
  onBack,
}: BotProtectionRecoveryCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const providerLabel = PROVIDER_LABELS[info.provider] ?? 'Bot protection';
  const safeHref = /^https?:\/\//i.test(info.url) ? info.url : `https://${domain}`;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] border border-[#e5a93c]/30 bg-[#e5a93c]/10 text-[11.5px] font-mono-code text-[#e5a93c]">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>Blocked by {providerLabel}</span>
        </div>
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          {domain} uses bot protection — no problem
        </h1>
        <p className="text-[13px] leading-[19px] text-[var(--ink-secondary)]">
          {providerLabel} blocked our cloud crawler from reading this page automatically. Save the page once in your own browser and drop it below — we will extract the full brand from it.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4">
        {/* Step 1: Save page in your browser */}
        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-5 h-5 rounded-full bg-[var(--secondary)] border border-[var(--border)] font-mono-code text-[11px] font-medium text-[var(--foreground)] inline-flex items-center justify-center shrink-0">
                1
              </span>
              <span className="text-[13px] font-medium text-[var(--foreground)]">
                Open &amp; save the page in your browser
              </span>
            </div>
            <a
              href={safeHref}
              target="_blank"
              rel="noreferrer"
              className="h-7 px-2.5 rounded-[6px] border border-[var(--input)] bg-[var(--card)] text-[12px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              <span>Open {domain}</span>
              <ExternalLink className="w-3 h-3 text-[var(--muted-foreground)]" strokeWidth={1.75} />
            </a>
          </div>
          <p className="text-[12px] leading-[18px] text-[var(--muted-foreground)] pl-7">
            Press{' '}
            <kbd className="px-1.5 py-0.5 rounded-[4px] bg-[var(--card)] border border-[var(--border)] font-mono-code text-[11px] text-[var(--foreground)]">
              ⌘S
            </kbd>{' '}
            or{' '}
            <kbd className="px-1.5 py-0.5 rounded-[4px] bg-[var(--card)] border border-[var(--border)] font-mono-code text-[11px] text-[var(--foreground)]">
              Ctrl+S
            </kbd>{' '}
            and save as <span className="text-[var(--ink-secondary)] font-medium">Webpage, HTML Only</span> (or{' '}
            <span className="text-[var(--ink-secondary)] font-medium">Webpage, Complete</span> to include local images &amp; CSS).
          </p>
        </div>

        {/* Step 2: Drop saved HTML or brand assets */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = Array.from(e.dataTransfer.files ?? []);
            if (dropped.length > 0) onUploadFiles(dropped);
          }}
          className={`rounded-[10px] border border-dashed p-3.5 space-y-3 transition-colors ${
            isDragging
              ? 'border-[var(--foreground)]/45 bg-[var(--secondary)]/60'
              : 'border-[var(--input)] bg-[var(--background)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-5 h-5 rounded-full bg-[var(--secondary)] border border-[var(--border)] font-mono-code text-[11px] font-medium text-[var(--foreground)] inline-flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--foreground)]">
                  Drop the saved <span className="font-mono-code">.html</span> file or brand kit here
                </div>
                <div className="text-[11.5px] text-[var(--muted-foreground)]">
                  Also works with a saved folder, PDF brandbook, <span className="font-mono-code">.fig</span>, ZIP, logos, or screenshots
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
              <QButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Upload .html / files</span>
              </QButton>
              <QButton
                type="button"
                variant="outline"
                size="sm"
                onClick={() => folderInputRef.current?.click()}
              >
                <FolderUp className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                <span>Folder</span>
              </QButton>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={RECOVERY_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              if (list.length > 0) onUploadFiles(list);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: '' } as Record<string, string>)}
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              if (list.length > 0) onUploadFiles(list);
              e.target.value = '';
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 text-[12px] flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            Try a different URL
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Retry cloud crawl</span>
          </button>
        </div>
      </div>
    </div>
  );
}
