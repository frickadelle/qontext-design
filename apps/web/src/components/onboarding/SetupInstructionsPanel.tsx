import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  buildCursorRulesMdc,
  buildDesignMd,
  buildDtcgTokensJson,
  buildMcpConfigJson,
  buildTailwindV4Css,
  buildVariablesCss,
} from '../../lib/brandArtifacts';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface SetupInstructionsPanelProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
}

type SetupKind = 'claude' | 'cli' | 'cursor' | 'mcp' | 'files';

const SETUP_TABS: { id: SetupKind; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'cli', label: 'Agent Kit CLI' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'mcp', label: 'MCP JSON' },
  { id: 'files', label: 'Files' },
];

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export function SetupInstructionsPanel({ profile, onCopy }: SetupInstructionsPanelProps) {
  const [kind, setKind] = useState<SetupKind>('claude');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://qontext-core.run.app';
  const brandSlug =
    profile.id || profile.master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';

  const claudeCmd = `claude mcp add --transport http qontext-design ${origin}/mcp`;
  const cliCmd = `npx @qontext/agent-kit init --source ${origin}/api/brands/${brandSlug}`;
  const cursorRules = useMemo(() => buildCursorRulesMdc(profile), [profile]);
  const mcpJson = useMemo(() => buildMcpConfigJson(profile, origin), [profile, origin]);

  const exportFiles = useMemo(
    () => [
      { id: 'design-md', filename: 'DESIGN.md', mime: 'text/markdown', content: buildDesignMd(profile) },
      { id: 'variables-css', filename: 'variables.css', mime: 'text/css', content: buildVariablesCss(profile) },
      { id: 'tailwind-v4', filename: 'tailwind-v4.css', mime: 'text/css', content: buildTailwindV4Css(profile) },
      { id: 'tokens-json', filename: 'tokens.json', mime: 'application/json', content: buildDtcgTokensJson(profile) },
    ],
    [profile]
  );

  const handleCopy = (id: string, value: string, label: string) => {
    onCopy(value, label);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  return (
    <div className="space-y-6">
      <div
        className="inline-flex flex-wrap bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] p-[3px] gap-[3px]"
        role="tablist"
        aria-label="Setup method"
      >
        {SETUP_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={kind === tab.id}
            onClick={() => setKind(tab.id)}
            className={`px-3 py-1.5 rounded-[6px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
              kind === tab.id
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {kind === 'claude' && (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium text-[var(--foreground)]">Run in your terminal</span>
            <QButton
              variant="outline"
              size="sm"
              onClick={() => handleCopy('claude', claudeCmd, 'Claude MCP command')}
            >
              {copiedId === 'claude' ? (
                <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
              )}
              <span>{copiedId === 'claude' ? 'Copied' : 'Copy'}</span>
            </QButton>
          </div>
          <pre className="p-3.5 rounded-[8px] bg-[var(--sidebar)] border border-[var(--border)] font-mono-code text-[12px] text-[var(--foreground)] overflow-x-auto">
            {claudeCmd}
          </pre>
        </div>
      )}

      {kind === 'cli' && (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium text-[var(--foreground)]">Run in your project root</span>
            <QButton
              variant="outline"
              size="sm"
              onClick={() => handleCopy('cli', cliCmd, 'Agent Kit CLI command')}
            >
              {copiedId === 'cli' ? (
                <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
              )}
              <span>{copiedId === 'cli' ? 'Copied' : 'Copy'}</span>
            </QButton>
          </div>
          <pre className="p-3.5 rounded-[8px] bg-[var(--sidebar)] border border-[var(--border)] font-mono-code text-[12px] text-[var(--foreground)] overflow-x-auto">
            {cliCmd}
          </pre>
        </div>
      )}

      {kind === 'cursor' && (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium text-[var(--foreground)]">
              Save to <code className="font-mono-code text-[12px] text-[var(--ink-secondary)]">.cursor/rules/brand.mdc</code>
            </span>
            <div className="flex items-center gap-2">
              <QButton
                variant="outline"
                size="sm"
                onClick={() => handleCopy('cursor', cursorRules, 'brand.mdc')}
              >
                {copiedId === 'cursor' ? (
                  <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                )}
                <span>{copiedId === 'cursor' ? 'Copied' : 'Copy'}</span>
              </QButton>
              <QButton
                variant="outline"
                size="sm"
                onClick={() => downloadFile('brand.mdc', cursorRules, 'text/markdown')}
              >
                <Download className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                <span>Download</span>
              </QButton>
            </div>
          </div>
          <pre className="p-3.5 rounded-[8px] bg-[var(--sidebar)] border border-[var(--border)] font-mono-code text-[12px] text-[var(--prose-body)] max-h-[300px] overflow-auto">
            {cursorRules}
          </pre>
        </div>
      )}

      {kind === 'mcp' && (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium text-[var(--foreground)]">Add to your MCP config</span>
            <QButton
              variant="outline"
              size="sm"
              onClick={() => handleCopy('mcp', mcpJson, 'MCP config JSON')}
            >
              {copiedId === 'mcp' ? (
                <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
              )}
              <span>{copiedId === 'mcp' ? 'Copied' : 'Copy'}</span>
            </QButton>
          </div>
          <pre className="p-3.5 rounded-[8px] bg-[var(--sidebar)] border border-[var(--border)] font-mono-code text-[12px] text-[var(--prose-body)] overflow-x-auto">
            {mcpJson}
          </pre>
        </div>
      )}

      {kind === 'files' && (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] divide-y divide-[rgba(237,237,237,0.08)]">
          {exportFiles.map((file) => (
            <div key={file.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="font-mono-code text-[13px] text-[var(--foreground)]">{file.filename}</span>
              <div className="flex items-center gap-2">
                <QButton
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopy(file.id, file.content, file.filename)}
                >
                  {copiedId === file.id ? (
                    <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                  )}
                  <span>{copiedId === file.id ? 'Copied' : 'Copy'}</span>
                </QButton>
                <QButton
                  variant="outline"
                  size="sm"
                  onClick={() => downloadFile(file.filename, file.content, file.mime)}
                >
                  <Download className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                  <span>Download</span>
                </QButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
