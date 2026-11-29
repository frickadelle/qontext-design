import { useMemo, useState } from 'react';
import { Check, Copy, Download, Pencil, X } from 'lucide-react';
import {
  buildDesignMd,
  buildDtcgTokensJson,
  buildTailwindV4Css,
  buildVariablesCss,
} from '../../lib/brandArtifacts';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { McpConnectCard } from './McpConnectCard';

interface BrandArtifactsExplorerProps {
  profile: BrandSystemProfile;
  treePath?: string;
  onCopy: (value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
}

interface ExportFileItem {
  id: string;
  filename: string;
  summary: string;
  mimeType: string;
  editable?: boolean;
  content: string;
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export function BrandArtifactsExplorer({
  profile,
  onCopy,
  onPublishFile,
}: BrandArtifactsExplorerProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customContent, setCustomContent] = useState<Record<string, string>>({});
  const [draftText, setDraftText] = useState('');

  const files = useMemo<ExportFileItem[]>(
    () => [
      {
        id: 'design-md',
        filename: 'DESIGN.md',
        summary: 'Brand tokens, typography, and rules for coding agents',
        mimeType: 'text/markdown',
        editable: true,
        content: customContent['design-md'] ?? buildDesignMd(profile),
      },
      {
        id: 'variables-css',
        filename: 'variables.css',
        summary: 'CSS custom properties for any stylesheet',
        mimeType: 'text/css',
        editable: true,
        content: customContent['variables-css'] ?? buildVariablesCss(profile),
      },
      {
        id: 'tailwind-v4',
        filename: 'tailwind-v4.css',
        summary: 'Tailwind v4 @theme color and font tokens',
        mimeType: 'text/css',
        editable: true,
        content: customContent['tailwind-v4'] ?? buildTailwindV4Css(profile),
      },
      {
        id: 'tokens-json',
        filename: 'tokens.json',
        summary: 'W3C design tokens for Figma and token pipelines',
        mimeType: 'application/json',
        editable: true,
        content: customContent['tokens-json'] ?? buildDtcgTokensJson(profile),
      },
    ],
    [profile, customContent]
  );

  const triggerCopy = (id: string, text: string, label: string) => {
    onCopy(text, label);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
  };

  const openEditor = (file: ExportFileItem) => {
    setEditingId(file.id);
    setDraftText(file.content);
  };

  const saveEdit = (file: ExportFileItem) => {
    setCustomContent((prev) => ({ ...prev, [file.id]: draftText }));
    if (onPublishFile && file.mimeType === 'text/markdown') {
      onPublishFile(file.filename, draftText);
    }
    setEditingId(null);
  };

  const activeEditingFile = files.find((f) => f.id === editingId) ?? null;

  return (
    <section
      id="files"
      aria-labelledby="agent-connect-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] divide-y divide-[rgba(237,237,237,0.08)]"
    >
      {/* 1. Shared MCP & CLI connect card (same component as Onboarding flow) */}
      <div className="p-5">
        <McpConnectCard profile={profile} onCopy={onCopy} />
      </div>

      {/* 2. Actionable export & edit file rows */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-[13px] leading-[20px] font-medium text-[var(--ink-secondary)]">
            Brand files
          </h3>
        </div>

        <div className="divide-y divide-[rgba(237,237,237,0.08)] border border-[var(--border)] rounded-[8px] bg-[var(--background)]">
          {files.map((file) => {
            const isEditing = editingId === file.id;
            const isCopied = copiedId === file.id;
            return (
              <div
                key={file.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-code text-[13px] font-medium text-[var(--foreground)]">
                      {file.filename}
                    </span>
                    {customContent[file.id] !== undefined && (
                      <span className="font-mono-code text-[11px] text-[#4cc38a]">Edited</span>
                    )}
                  </div>
                  <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5 truncate">{file.summary}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {file.editable && (
                    <QButton
                      variant="ghost"
                      size="sm"
                      onClick={() => (isEditing ? setEditingId(null) : openEditor(file))}
                    >
                      <Pencil className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                      <span>{isEditing ? 'Close' : 'Edit'}</span>
                    </QButton>
                  )}
                  <QButton
                    variant="outline"
                    size="sm"
                    onClick={() => triggerCopy(file.id, file.content, file.filename)}
                  >
                    {isCopied ? (
                      <Check className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
                    ) : (
                      <Copy className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                    )}
                    <span>{isCopied ? 'Copied' : 'Copy'}</span>
                  </QButton>
                  <QButton
                    variant="outline"
                    size="sm"
                    onClick={() => downloadTextFile(file.filename, file.content, file.mimeType)}
                  >
                    <Download className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                    <span>Download</span>
                  </QButton>
                </div>
              </div>
            );
          })}
        </div>

        {/* Focused inline editor — only opens when the user chooses to edit a file */}
        {activeEditingFile && (
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--input)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-code text-[13px] font-medium text-[var(--foreground)]">
                Editing {activeEditingFile.filename}
              </span>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                aria-label="Close editor"
                className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={12}
              spellCheck={false}
              className="w-full rounded-[6px] bg-[var(--card)] border border-[var(--border)] p-3 font-mono-code text-[12px] leading-[18px] text-[var(--foreground)] outline-none focus:border-[rgba(237,237,237,0.28)] resize-y"
            />

            <div className="flex items-center justify-end gap-2">
              <QButton variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                <span>Cancel</span>
              </QButton>
              <QButton variant="primary" size="sm" onClick={() => saveEdit(activeEditingFile)}>
                <span>
                  {onPublishFile && activeEditingFile.mimeType === 'text/markdown'
                    ? 'Save to context'
                    : 'Save changes'}
                </span>
              </QButton>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
