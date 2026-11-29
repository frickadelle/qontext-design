import { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Pencil, X } from 'lucide-react';
import {
  buildAgentKitInstallCommand,
  buildClaudeMcpCommand,
  buildCodexMcpCommand,
  buildCursorMcpDeeplink,
  buildCursorRulesMdc,
  buildDesignMd,
  buildDtcgTokensJson,
  buildMcpConfigJson,
  buildMcpEndpointUrl,
  buildTailwindV4Css,
  buildVariablesCss,
} from '../../lib/brandArtifacts';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandArtifactsExplorerProps {
  profile: BrandSystemProfile;
  treePath?: string;
  onCopy: (value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
}

type AgentClientId = 'mcp' | 'cli' | 'cursor' | 'mcp-json';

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
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://qontext-core.run.app';

  const [agentClient, setAgentClient] = useState<AgentClientId>('mcp');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customContent, setCustomContent] = useState<Record<string, string>>({});
  const [draftText, setDraftText] = useState('');

  const mcpUrl = useMemo(() => buildMcpEndpointUrl(profile, origin), [profile, origin]);
  const cursorDeeplink = useMemo(() => buildCursorMcpDeeplink(profile, origin), [profile, origin]);
  const claudeCmd = useMemo(() => buildClaudeMcpCommand(profile, origin), [profile, origin]);
  const codexCmd = useMemo(() => buildCodexMcpCommand(profile, origin), [profile, origin]);
  const cliCmd = useMemo(() => buildAgentKitInstallCommand(profile, origin), [profile, origin]);
  const cursorRules = useMemo(() => buildCursorRulesMdc(profile), [profile]);
  const mcpJson = useMemo(() => buildMcpConfigJson(profile, origin), [profile, origin]);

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
      {/* 1. Connect coding agents — direct action */}
      <div className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="agent-connect-heading"
              className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]"
            >
              Use in your coding agent
            </h2>
            <p className="text-[12px] leading-[16px] text-[var(--muted-foreground)] mt-1">
              Connect {profile.master.brandName} live via MCP or drop rules into your repo
            </p>
          </div>

          <div
            className="inline-flex flex-wrap bg-[var(--background)] border border-[var(--border)] rounded-[8px] p-1 gap-1"
            role="tablist"
            aria-label="Coding agent target"
          >
            {(
              [
                ['mcp', 'Hosted MCP'],
                ['cli', 'CLI & Hooks'],
                ['cursor', 'Cursor .mdc'],
                ['mcp-json', 'MCP JSON'],
              ] as const
            ).map(([id, label]) => {
              const selected = agentClient === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setAgentClient(id)}
                  className={`h-7 px-3 rounded-[6px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {agentClient === 'mcp-json' && (
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-2 pl-3">
              <code className="flex-1 min-w-0 font-mono-code text-[12px] leading-[20px] text-[var(--foreground)] overflow-x-auto whitespace-nowrap">
                {mcpUrl}
              </code>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={cursorDeeplink}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[7px] bg-[var(--foreground)] text-[var(--background)] text-[12px] font-medium hover:opacity-90 transition-opacity"
                >
                  <span>Add to Cursor</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </a>
                <QButton
                  variant="outline"
                  size="sm"
                  onClick={() => triggerCopy('mcp-url', mcpUrl, 'Hosted MCP URL')}
                >
                  {copiedId === 'mcp-url' ? (
                    <Check className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
                  ) : (
                    <Copy className="w-4 h-4" strokeWidth={1.5} />
                  )}
                  <span>{copiedId === 'mcp-url' ? 'Copied' : 'Copy URL'}</span>
                </QButton>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-2 pl-3">
              <code className="flex-1 min-w-0 font-mono-code text-[12px] leading-[20px] text-[var(--ink-secondary)] overflow-x-auto whitespace-nowrap">
                {claudeCmd}
              </code>
              <QButton
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => triggerCopy('claude-cmd', claudeCmd, 'Claude Code MCP command')}
              >
                {copiedId === 'claude-cmd' ? (
                  <Check className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
                ) : (
                  <Copy className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>{copiedId === 'claude-cmd' ? 'Copied' : 'Claude Code'}</span>
              </QButton>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-2 pl-3">
              <code className="flex-1 min-w-0 font-mono-code text-[12px] leading-[20px] text-[var(--ink-secondary)] overflow-x-auto whitespace-nowrap">
                {codexCmd}
              </code>
              <QButton
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => triggerCopy('codex-cmd', codexCmd, 'Codex MCP command')}
              >
                {copiedId === 'codex-cmd' ? (
                  <Check className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
                ) : (
                  <Copy className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>{copiedId === 'codex-cmd' ? 'Copied' : 'Codex'}</span>
              </QButton>
            </div>
          </div>
        )}

        {agentClient === 'cli' && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-2 pl-3">
            <code className="flex-1 min-w-0 font-mono-code text-[12px] leading-[20px] text-[var(--foreground)] overflow-x-auto whitespace-nowrap">
              {cliCmd}
            </code>
            <QButton
              variant="primary"
              size="sm"
              className="shrink-0"
              onClick={() => triggerCopy('cli-cmd', cliCmd, 'Agent Kit install command')}
            >
              {copiedId === 'cli-cmd' ? (
                <Check className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <Copy className="w-4 h-4" strokeWidth={1.5} />
              )}
              <span>{copiedId === 'cli-cmd' ? 'Copied' : 'Copy command'}</span>
            </QButton>
          </div>
        )}

        {agentClient === 'cursor' && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[8px] bg-[var(--background)] border border-[var(--border)] px-4 py-3">
            <div className="min-w-0">
              <div className="font-mono-code text-[13px] text-[var(--foreground)] truncate">
                .cursor/rules/brand-design.mdc
              </div>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
                Place in your repository to enforce colors, fonts, and copy automatically
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <QButton
                variant="outline"
                size="sm"
                onClick={() => triggerCopy('cursor-rules', cursorRules, 'Cursor rules')}
              >
                {copiedId === 'cursor-rules' ? (
                  <Check className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
                ) : (
                  <Copy className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                )}
                <span>{copiedId === 'cursor-rules' ? 'Copied' : 'Copy'}</span>
              </QButton>
              <QButton
                variant="primary"
                size="sm"
                onClick={() => downloadTextFile('brand-design.mdc', cursorRules, 'text/markdown')}
              >
                <Download className="w-4 h-4" strokeWidth={1.5} />
                <span>Download .mdc</span>
              </QButton>
            </div>
          </div>
        )}

        {agentClient === 'mcp-json' && (
          <div className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-3 space-y-3">
            <pre className="font-mono-code text-[12px] leading-[18px] text-[var(--ink-secondary)] overflow-x-auto">
              {mcpJson}
            </pre>
            <div className="flex items-center justify-end gap-2">
              <QButton
                variant="primary"
                size="sm"
                onClick={() => triggerCopy('mcp-json', mcpJson, 'mcp.json')}
              >
                {copiedId === 'mcp-json' ? (
                  <Check className="w-4 h-4" strokeWidth={1.5} />
                ) : (
                  <Copy className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>{copiedId === 'mcp-json' ? 'Copied' : 'Copy config'}</span>
              </QButton>
            </div>
          </div>
        )}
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
