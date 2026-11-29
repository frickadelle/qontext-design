import { useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, FolderUp, Link2, Loader2, Upload, X } from 'lucide-react';
import { QButton } from '../QButton';

export interface ActiveUploadJob {
  mode: 'files' | 'url';
  itemCount: number;
  label: string;
  startedAt: number;
  estimatedSec: number;
}

export interface UploadOutcomeItem {
  name: string;
  status: 'ready' | 'deduped' | 'failed';
  detail: string;
}

export interface UploadOutcomeReport {
  headline: string;
  tone: 'success' | 'warning' | 'error';
  addedImages: number;
  deduped: number;
  failed: number;
  items: UploadOutcomeItem[];
}

const FILE_UPLOAD_STAGES = [
  {
    title: 'Uploading & deduplicating files',
    detail: 'Hashing originals and storing assets in Cloud Storage',
  },
  {
    title: 'Categorizing with Gemini Vision',
    detail: 'Assigning design-system roles (Hero, Product, UI, Icon, Off-brand)',
  },
  {
    title: 'Syncing Asset Library & MCP',
    detail: 'Saving profile and updating agent retrieval index',
  },
] as const;

const URL_HARVEST_STAGES = [
  {
    title: 'Fetching page & scanning media',
    detail: 'Connecting to target URL, inspecting HTML, srcsets & image CDNs',
  },
  {
    title: 'Downloading & categorizing with Gemini Vision',
    detail: 'Filtering tiny icons and assigning design-system tags (Hero, Product, Editorial, Off-brand)',
  },
  {
    title: 'Syncing Asset Library & MCP',
    detail: 'Saving harvested assets and updating brand retrieval index',
  },
] as const;

export function getUploadStageInfo(job: ActiveUploadJob, nowMs: number) {
  const stages = job.mode === 'url' ? URL_HARVEST_STAGES : FILE_UPLOAD_STAGES;
  const elapsedSec = Math.max(0, (nowMs - job.startedAt) / 1000);
  const est = Math.max(5, job.estimatedSec);
  const stageIdx: 0 | 1 | 2 =
    elapsedSec < (job.mode === 'url' ? 3 : 1.5) ? 0 : elapsedSec < est * 0.82 ? 1 : 2;
  const pct = Math.min(95, Math.max(8, Math.round((elapsedSec / est) * 92)));
  const remainingSec = Math.max(0, Math.ceil(est - elapsedSec));
  const etaLabel =
    remainingSec > 0 ? `~${remainingSec}s left` : `${Math.round(elapsedSec)}s elapsed · finalizing…`;
  return { stages, stageIdx, pct, remainingSec, elapsedSec: Math.round(elapsedSec), etaLabel, currentStage: stages[stageIdx] };
}

interface AssetUploadModalProps {
  brandName: string;
  uploadJob: ActiveUploadJob | null;
  outcome: UploadOutcomeReport | null;
  nowMs: number;
  urlInput: string;
  onChangeUrlInput: (next: string) => void;
  uploadError: string | null;
  onIngest: (files: File[], rawUrls?: string) => void;
  onClearOutcome: () => void;
  onClose: () => void;
}

export function AssetUploadModal({
  brandName,
  uploadJob,
  outcome,
  nowMs,
  urlInput,
  onChangeUrlInput,
  uploadError,
  onIngest,
  onClearOutcome,
  onClose,
}: AssetUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isUploading = Boolean(uploadJob);
  const progress = uploadJob ? getUploadStageInfo(uploadJob, nowMs) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] rounded-[12px] bg-[var(--card)] border border-[var(--border)] shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 id="asset-library-heading" className="text-[15px] font-medium text-[var(--foreground)]">
            {isUploading
              ? uploadJob?.mode === 'url'
                ? `Harvesting assets for ${brandName}`
                : `Processing assets for ${brandName}`
              : `Add assets to ${brandName}`}
          </h3>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {isUploading && uploadJob && progress ? (
          <div className="space-y-4">
            <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-4 h-4 text-[var(--foreground)] animate-spin shrink-0" strokeWidth={1.75} />
                  <span className="text-[13px] font-medium text-[var(--foreground)] truncate">
                    {progress.currentStage.title}
                  </span>
                </div>
                <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)] shrink-0 tabular-nums">
                  {progress.etaLabel}
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-[var(--secondary)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--foreground)] transition-all duration-500 ease-out"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>

              <div className="text-[12px] text-[var(--muted-foreground)] truncate">
                {uploadJob.label}
              </div>
            </div>

            <div className="divide-y divide-[var(--border)] rounded-[10px] border border-[var(--border)] bg-[var(--background)]/60 px-3.5">
              {progress.stages.map((stage, idx) => {
                const done = idx < progress.stageIdx;
                const active = idx === progress.stageIdx;
                return (
                  <div key={stage.title} className="py-2.5 flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                        done
                          ? 'bg-[var(--foreground)] border-[var(--foreground)] text-[var(--background)]'
                          : active
                            ? 'border-[var(--foreground)] text-[var(--foreground)]'
                            : 'border-[var(--border)] text-transparent'
                      }`}
                    >
                      {done ? (
                        <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                      ) : active ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--foreground)] animate-pulse" />
                      ) : null}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-[12.5px] ${
                          done || active ? 'text-[var(--foreground)] font-medium' : 'text-[var(--muted-foreground)]'
                        }`}
                      >
                        {stage.title}
                      </div>
                      <div className="text-[11.5px] text-[var(--muted-foreground)]">{stage.detail}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[11.5px] text-[var(--muted-foreground)]">
                Safe to close — keeps running in the background.
              </span>
              <QButton variant="outline" size="sm" onClick={onClose}>
                <span>Continue in background</span>
              </QButton>
            </div>
          </div>
        ) : (
          <>
            {outcome && (
              <div
                className={`rounded-[10px] border p-3.5 space-y-2.5 ${
                  outcome.tone === 'error'
                    ? 'border-[#e5484d]/35 bg-[#e5484d]/5'
                    : outcome.tone === 'warning'
                      ? 'border-[#f59e0b]/35 bg-[#f59e0b]/5'
                      : 'border-[#10b981]/35 bg-[#10b981]/5'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--foreground)]">
                    {outcome.tone === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#10b981] shrink-0" strokeWidth={1.75} />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          outcome.tone === 'error' ? 'text-[#e5484d]' : 'text-[#d97706] dark:text-[#fbbf24]'
                        }`}
                        strokeWidth={1.75}
                      />
                    )}
                    <span>{outcome.headline}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss result"
                    onClick={onClearOutcome}
                    className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>

                {outcome.items.length > 0 && (
                  <ul className="space-y-1 text-[11.5px] text-[var(--muted-foreground)] max-h-[120px] overflow-y-auto">
                    {outcome.items.map((item, i) => (
                      <li key={`${item.name}-${i}`} className="flex items-baseline justify-between gap-2">
                        <span className="font-mono-code text-[11px] text-[var(--foreground)] truncate">
                          {item.name}
                        </span>
                        <span
                          className={`shrink-0 ${
                            item.status === 'failed'
                              ? 'text-[#e5484d]'
                              : item.status === 'deduped'
                                ? 'text-[var(--muted-foreground)]'
                                : 'text-[#10b981]'
                          }`}
                        >
                          {item.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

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
                if (dropped.length > 0) onIngest(dropped);
              }}
              className={`rounded-[10px] border border-dashed p-6 text-center space-y-3 transition-colors ${
                isDragging
                  ? 'border-[var(--foreground)]/40 bg-[var(--secondary)]/60'
                  : 'border-[var(--input)] bg-[var(--background)]'
              }`}
            >
              <Upload className="w-5 h-5 text-[var(--muted-foreground)] mx-auto" strokeWidth={1.5} />
              <div className="text-[13px] text-[var(--foreground)]">
                Drop photos, SVGs, favicons, UI captures, folders, ZIPs, PDFs, or .fig
              </div>
              <p className="text-[11.5px] text-[var(--muted-foreground)]">
                Auto-categorized into Brand Marks, Photography, Graphics, UI, or Off-brand.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <QButton variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  <span>Choose files</span>
                </QButton>
                <QButton variant="outline" size="sm" onClick={() => folderInputRef.current?.click()}>
                  <FolderUp className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  <span>Choose folder</span>
                </QButton>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico,.zip,.pdf,.fig,.html,.htm,.pptx,.docx,.json,.css,.md,.txt,.woff2,.woff,.ttf,.otf"
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                if (list.length > 0) onIngest(list);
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
                if (list.length > 0) onIngest(list);
                e.target.value = '';
              }}
            />

            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onIngest([], urlInput);
              }}
            >
              <div className="flex-1 flex items-center gap-2 px-3 h-9 rounded-[8px] bg-[var(--background)] border border-[var(--border)] focus-within:border-[var(--foreground)]/40 transition-colors">
                <Link2 className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => onChangeUrlInput(e.target.value)}
                  placeholder="Or paste URL (e.g. finn.com, https://…, Google Drive)…"
                  aria-label="Harvest URL"
                  className="w-full bg-transparent text-[12.5px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
                />
              </div>
              <QButton type="submit" variant="primary" size="sm" disabled={!urlInput.trim()}>
                <span>Harvest</span>
              </QButton>
            </form>
          </>
        )}

        {uploadError && (
          <div className="flex items-start gap-2 text-[12px] text-[#e5484d] border border-[#e5484d]/30 bg-[#e5484d]/5 rounded-[8px] px-3 py-2">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={1.75} />
            <span>{uploadError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
