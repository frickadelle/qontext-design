import { useEffect, useRef, useState } from 'react';
import { FileCode2, FileImage, FileText, FolderUp, Upload, X } from 'lucide-react';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { LiveCrawlPill } from './LiveCrawlPill';

const DEMO_DOMAINS = ['finn.com', 'linear.app', 'stripe.com'];
const DUMP_ACCEPT =
  'image/png,image/jpeg,image/webp,image/svg+xml,.zip,.pdf,.fig,.html,.htm,.pptx,.docx,.json,.css,.md,.txt,.woff2,.woff,.ttf,.otf';
const DUMP_FORMATS = ['.fig', 'PDF', 'ZIP', 'HTML', 'PPTX/DOCX', 'SVG', 'PNG/JPG', 'Fonts', 'JSON/CSS', 'MD'];

export interface OnboardingDumpFile {
  id: string;
  file: File;
}

export interface StarterPresetSelection {
  brandName: string;
  vibe: 'minimal' | 'warm' | 'bold';
  skipToHub: boolean;
}

const STARTER_PALETTE_OPTIONS: {
  id: 'minimal' | 'warm' | 'bold';
  label: string;
  swatches: [string, string, string];
}[] = [
  { id: 'minimal', label: 'Minimal', swatches: ['#412BCF', '#141415', '#EDEDED'] },
  { id: 'warm', label: 'Warm', swatches: ['#C2410C', '#FAF8F5', '#1C1917'] },
  { id: 'bold', label: 'Bold', swatches: ['#0072EA', '#26BC58', '#1A1A1A'] },
];

interface UrlEntryCardProps {
  urlInput: string;
  onChangeUrl: (val: string) => void;
  figmaToken: string;
  onChangeFigmaToken: (val: string) => void;
  intentBrief: string;
  onChangeIntentBrief: (val: string) => void;
  files: OnboardingDumpFile[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
  onClearFiles: () => void;
  error: string | null;
  onSubmit: (overrideUrl?: string) => void;
  onStartIntentPreset: (selection: StarterPresetSelection) => void;
}

export function UrlEntryCard({
  urlInput,
  onChangeUrl,
  figmaToken,
  onChangeFigmaToken,
  intentBrief,
  onChangeIntentBrief,
  files,
  onAddFiles,
  onRemoveFile,
  onClearFiles,
  error,
  onSubmit,
  onStartIntentPreset,
}: UrlEntryCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [showStarter, setShowStarter] = useState(false);
  const [selectedVibe, setSelectedVibe] = useState<'minimal' | 'warm' | 'bold'>('minimal');
  const [isDragging, setIsDragging] = useState(false);
  const looksLikeFigma = /figma\.com/i.test(urlInput);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          Import brand context
        </h1>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Enter a website or Figma URL, or dump any brand files &amp; folders below — we extract tokens, logos, fonts, and visual clusters automatically.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="q-onboarding-card rounded-[12px] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="finn.com or https://www.figma.com/design/..."
            aria-label="Website or Figma URL"
            autoFocus
            className="flex-1 min-w-0 h-9 px-3 rounded-[8px] bg-[var(--background)] border border-[var(--input)] text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[rgba(237,237,237,0.28)] transition-colors"
          />
          <QButton
            type="submit"
            variant="primary"
            className="h-9 px-3 sm:px-3.5 shrink-0"
            shortcut={['↵']}
            disabled={!urlInput.trim() && files.length === 0}
          >
            <span>Extract</span>
          </QButton>
        </div>

        {looksLikeFigma && (
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--input)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--foreground)] font-medium">Figma Personal Access Token</span>
              <a
                href="https://www.figma.com/developers/api#access-tokens"
                target="_blank"
                rel="noreferrer"
                className="text-[var(--ink-secondary)] hover:text-[var(--foreground)] underline"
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
              className="w-full h-8 px-2.5 rounded-[6px] bg-[var(--card)] border border-[var(--input)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[rgba(237,237,237,0.28)]"
            />
          </div>
        )}

        {/* Prominent Drop-Everything Brand Dump directly on Page 1 */}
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
            if (dropped.length > 0) onAddFiles(dropped);
          }}
          className={`rounded-[10px] border border-dashed p-3.5 space-y-3 transition-colors ${
            isDragging
              ? 'border-[var(--foreground)]/40 bg-[var(--secondary)]/60'
              : 'border-[var(--input)] bg-[var(--background)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <Upload className="w-4 h-4 text-[var(--ink-secondary)] shrink-0 mt-0.5" strokeWidth={1.5} />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--foreground)]">
                  Drop anything into your brand dump
                </div>
                <div className="text-[11.5px] text-[var(--muted-foreground)]">
                  Drag &amp; drop files or upload a folder — works with or without a URL
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <QButton
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                <span>Files / ZIP / .fig</span>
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

          <div className="flex flex-wrap gap-1" aria-label="Supported file formats">
            {DUMP_FORMATS.map((fmt) => (
              <span
                key={fmt}
                className="px-1.5 py-0.5 rounded-[4px] bg-[var(--card)] border border-[var(--border)] font-mono-code text-[10.5px] text-[var(--muted-foreground)]"
              >
                {fmt}
              </span>
            ))}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={DUMP_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              if (list.length > 0) onAddFiles(list);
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
              if (list.length > 0) onAddFiles(list);
              e.target.value = '';
            }}
          />

          {files.length > 0 && (
            <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11.5px] font-mono-code text-[var(--muted-foreground)]">
                <span>
                  {files.length} {files.length === 1 ? 'file' : 'files'} queued for extraction
                </span>
                <button
                  type="button"
                  onClick={onClearFiles}
                  className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {files.slice(0, 6).map(({ id, file }) => {
                  const lower = file.name.toLowerCase();
                  const isDoc = /\.(pdf|pptx|docx|md|txt)$/.test(lower);
                  const isCode = /\.(json|css|html|htm|fig)$/.test(lower);
                  return (
                    <span
                      key={id}
                      className="h-7 inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--card)] px-2 text-[12px] text-[var(--foreground)]"
                    >
                      {isDoc ? (
                        <FileText className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                      ) : isCode ? (
                        <FileCode2 className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                      ) : (
                        <FileImage className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                      )}
                      <span className="max-w-[150px] truncate">{file.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => onRemoveFile(id)}
                        className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </span>
                  );
                })}
                {files.length > 6 && (
                  <span className="h-7 inline-flex items-center px-2 rounded-[6px] bg-[var(--card)] border border-[var(--border)] font-mono-code text-[11px] text-[var(--muted-foreground)]">
                    +{files.length - 6} more
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {showStarter && (
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-3.5 space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="starter-brand-name" className="block text-[12px] font-medium text-[var(--foreground)]">
                Design system name
              </label>
              <input
                id="starter-brand-name"
                type="text"
                value={intentBrief}
                onChange={(e) => onChangeIntentBrief(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onStartIntentPreset({
                      brandName: intentBrief.trim(),
                      vibe: selectedVibe,
                      skipToHub: true,
                    });
                  }
                }}
                placeholder="e.g. Northstar, Acme"
                className="w-full h-8 px-2.5 rounded-[6px] bg-[var(--card)] border border-[var(--input)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--foreground)]/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Starter palette">
              {STARTER_PALETTE_OPTIONS.map((preset) => {
                const active = selectedVibe === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedVibe(preset.id)}
                    className={`h-7 px-2.5 rounded-[6px] border text-[12px] inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--foreground)]/35 bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                        : 'border-[var(--input)] bg-[var(--card)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60'
                    }`}
                  >
                    <span className="inline-flex items-center -space-x-1">
                      {preset.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-2.5 h-2.5 rounded-full border border-[var(--card)]"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onStartIntentPreset({
                    brandName: intentBrief.trim(),
                    vibe: selectedVibe,
                    skipToHub: false,
                  })
                }
                className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
              >
                Customize colors &amp; fonts first
              </button>
              <QButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  onStartIntentPreset({
                    brandName: intentBrief.trim(),
                    vibe: selectedVibe,
                    skipToHub: true,
                  })
                }
              >
                <span>Open Brand Home</span>
              </QButton>
            </div>
          </div>
        )}

        {error && (
          <div className="text-[12px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--muted-foreground)] flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>Try:</span>
            {DEMO_DOMAINS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onSubmit(preset)}
                className="font-mono-code text-[12px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] px-1.5 py-0.5 rounded-[4px] transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowStarter((v) => !v)}
            className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {showStarter ? 'Hide' : 'No website yet?'}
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

  useEffect(() => {
    if (!crawlComplete || !profile) return;
    const timer = window.setTimeout(() => {
      onContinue();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [crawlComplete, profile, onContinue]);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          {crawlComplete ? `${profile?.master.brandName ?? domain} extracted` : `Extracting ${domain}`}
        </h1>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          {crawlComplete
            ? 'Colors, signature typography, and brand logo are ready to review.'
            : 'Discovering colors, signature typography, and brand marks.'}
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <LiveCrawlPill
          label={liveLabel}
          isComplete={crawlComplete}
          stepComplete={stepComplete}
          completedCount={completedCount}
          totalCount={Math.max(1, totalCount)}
        />

        <div className="divide-y divide-[var(--border)]">
          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[var(--ink-secondary)]">Colors</span>
            {profile && profile.master.colors.length > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                {profile.master.colors.slice(0, 5).map((c) => (
                  <span
                    key={`${c.name}-${c.hex}`}
                    className="w-3.5 h-3.5 rounded-[4px] border border-[var(--border)]"
                    style={{ backgroundColor: c.hex }}
                    title={`${c.name} (${c.hex})`}
                  />
                ))}
              </span>
            ) : (
              <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">Detecting…</span>
            )}
          </div>

          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[var(--ink-secondary)]">Typography</span>
            <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] truncate">
              {uniqueFonts.length > 0 ? uniqueFonts.join(', ') : 'Detecting…'}
            </span>
          </div>

          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[var(--ink-secondary)]">Logo</span>
            <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">
              {!profile
                ? 'Pending…'
                : profile.logos?.onLight || profile.logos?.onDark
                  ? 'Logo found'
                  : 'Wordmark ready'}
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
