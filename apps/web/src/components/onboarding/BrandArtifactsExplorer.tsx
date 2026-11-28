import { Suspense, lazy, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import {
  buildBrandArtifactGroups,
  type BrandArtifactFile,
} from '../../lib/brandArtifacts';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

const ArtifactPreviewBody = lazy(() =>
  import('./ArtifactPreviewBody').then((m) => ({ default: m.ArtifactPreviewBody }))
);

interface BrandArtifactsExplorerProps {
  profile: BrandSystemProfile;
  treePath?: string;
  onCopy: (value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
}

type SetupMode = 'connect' | 'tokens' | 'specs';
type AgentTool = 'claude-code' | 'cursor' | 'chat' | 'builders';

function downloadArtifact(file: BrandArtifactFile): void {
  const blob = new Blob([file.content], { type: `${file.mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

function kbSize(text: string): string {
  return `${Math.max(0.1, text.length / 1024).toFixed(1)} KB`;
}

export function BrandArtifactsExplorer({
  profile,
  treePath = '/',
  onCopy,
  onPublishFile,
}: BrandArtifactsExplorerProps) {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://qontext-core.run.app';

  const groups = useMemo(
    () => buildBrandArtifactGroups(profile, origin, treePath),
    [profile, origin, treePath]
  );

  const fileById = useMemo(() => {
    const map = new Map<string, BrandArtifactFile>();
    for (const g of groups) {
      for (const f of g.files) map.set(f.id, f);
    }
    return map;
  }, [groups]);

  const [mode, setMode] = useState<SetupMode>('connect');
  const [tool, setTool] = useState<AgentTool>('claude-code');
  const [inspectedFileId, setInspectedFileId] = useState<string | null>(null);
  const [inspectViewMode, setInspectViewMode] = useState<'readable' | 'raw'>('readable');

  const slug =
    (profile.id || profile.master.brandName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'brand';
  const liveProfileUrl = `${origin}/api/brands/${encodeURIComponent(slug)}`;
  const initCmd = `qontext init --source ${liveProfileUrl}`;
  const mcpCmd = `claude mcp add --transport http qontext-design ${origin}/mcp`;

  const inspectedFile = inspectedFileId ? fileById.get(inspectedFileId) ?? null : null;
  const toggleInspect = (id: string) => {
    setInspectedFileId((prev) => (prev === id ? null : id));
    setInspectViewMode('readable');
  };

  const { master, subLayers } = profile;
  const promptClaude = fileById.get('prompt-claude');
  const promptLovable = fileById.get('prompt-lovable');
  const promptV0 = fileById.get('prompt-v0');
  const cursorMdc = fileById.get('cursor-mdc');
  const mcpJson = fileById.get('mcp-json');
  const claudeGuide = fileById.get('claude-code');
  const tokenFiles = groups.find((g) => g.id === 'tokens')?.files ?? [];
  const specFiles = groups.find((g) => g.id === 'spec')?.files ?? [];

  const bundleSummary = [
    `${master.colors.length} approved colors`,
    `${master.typography.length} typography roles`,
    `${master.intent.voiceRules.length} voice rules`,
    ...(subLayers.length > 0 ? [`${subLayers.length} channel scopes`] : []),
  ];

  return (
    <section
      id="files"
      aria-labelledby="artifacts-explorer-heading"
      className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] overflow-hidden"
    >
      {/* Top header + human-goal tabs */}
      <div className="px-5 py-4 border-b border-[rgba(237,237,237,0.08)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="artifacts-explorer-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
            Accessible specs &amp; agent setup
          </h2>
          <p className="text-[12px] leading-[16px] text-[#85858b] mt-0.5">
            Connect coding agents for live brand enforcement, paste a prompt, or export tokens
          </p>
        </div>

        <div
          className="inline-flex flex-wrap bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[8px] p-[2px] gap-[2px]"
          role="tablist"
          aria-label="Integration mode"
        >
          {(
            [
              { id: 'connect', label: 'Connect AI', icon: Sparkles },
              { id: 'tokens', label: 'Dev tokens', icon: Code2 },
              { id: 'specs', label: 'Machine specs', icon: FileText },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMode(id);
                  setInspectedFileId(null);
                }}
                className={`px-3 py-1.5 rounded-[6px] text-[12.5px] leading-[16px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                    : 'text-[#85858b] hover:text-[#ededed]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* MODE 1: CONNECT AI — guided human setup, zero wall of markdown */}
        {mode === 'connect' && (
          <>
            {/* 3-step visual mental model */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {[
                {
                  step: '01',
                  title: 'Loads automatically',
                  desc: 'Every prompt gets the active channel palette, fonts & tone.',
                },
                {
                  step: '02',
                  title: 'Checks every UI edit',
                  desc: 'Flags off-palette hexes, foreign fonts & banned copy live.',
                },
                {
                  step: '03',
                  title: 'Escalates edge cases',
                  desc: 'Unresolved drift lands in Changes for human approval.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.06)] px-3.5 py-3 flex items-start gap-3"
                >
                  <span className="font-mono-code text-[11px] text-[#8b96fd] bg-[#412bcf]/15 border border-[#412bcf]/30 rounded-[5px] px-1.5 py-0.5 shrink-0 mt-0.5">
                    {item.step}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#ededed]">{item.title}</div>
                    <p className="text-[12px] leading-[17px] text-[#85858b] mt-0.5">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Tool picker */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" role="tablist" aria-label="Choose your AI tool">
              {(
                [
                  { id: 'claude-code', name: 'Claude Code', tag: 'Hooks + MCP' },
                  { id: 'cursor', name: 'Cursor', tag: 'Rules + MCP' },
                  { id: 'chat', name: 'Claude / ChatGPT', tag: '1-click prompt' },
                  { id: 'builders', name: 'Lovable / v0', tag: 'UI builders' },
                ] as const
              ).map((item) => {
                const selected = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setTool(item.id);
                      setInspectedFileId(null);
                    }}
                    className={`rounded-[10px] px-3.5 py-2.5 text-left border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#232325] border-[rgba(237,237,237,0.18)] text-[#ededed]'
                        : 'bg-[#141415] border-[rgba(237,237,237,0.07)] text-[#a1a1a6] hover:border-[rgba(237,237,237,0.15)] hover:text-[#ededed]'
                    }`}
                  >
                    <div className="text-[13px] font-medium">{item.name}</div>
                    <div className="text-[11.5px] text-[#85858b] mt-0.5">{item.tag}</div>
                  </button>
                );
              })}
            </div>

            {/* Tool setup panel */}
            {tool === 'claude-code' && (
              <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] divide-y divide-[rgba(237,237,237,0.08)]">
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#232325] text-[11px] font-medium text-[#ededed] inline-flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span className="text-[13.5px] font-medium text-[#ededed]">
                        Install automatic enforcement hooks
                      </span>
                    </div>
                    <p className="text-[12px] text-[#85858b] pl-7">
                      Run once in your repo root so Claude loads {master.brandName} rules and verifies UI files automatically.
                    </p>
                    <div className="pl-7 pt-1">
                      <div className="inline-flex max-w-full items-center gap-2 rounded-[6px] bg-[#0f0f10] border border-[rgba(237,237,237,0.08)] px-3 py-1.5 font-mono-code text-[12px] text-[#d4d4d8] overflow-x-auto">
                        <Terminal className="w-3.5 h-3.5 text-[#85858b] shrink-0" strokeWidth={1.5} />
                        <span className="truncate">{initCmd}</span>
                      </div>
                    </div>
                  </div>
                  <QButton variant="primary" size="sm" className="shrink-0 self-start sm:self-center" onClick={() => onCopy(initCmd, 'CLI install command')}>
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Copy command</span>
                  </QButton>
                </div>

                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#232325] text-[11px] font-medium text-[#a1a1a6] inline-flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span className="text-[13.5px] font-medium text-[#ededed]">
                        Add live MCP server <span className="text-[#85858b] font-normal">(optional)</span>
                      </span>
                    </div>
                    <p className="text-[12px] text-[#85858b] pl-7">
                      Enables on-demand brand search and live compliance checks over Streamable HTTP.
                    </p>
                    <div className="pl-7 pt-1">
                      <div className="inline-flex max-w-full items-center gap-2 rounded-[6px] bg-[#0f0f10] border border-[rgba(237,237,237,0.08)] px-3 py-1.5 font-mono-code text-[12px] text-[#a1a1a6] overflow-x-auto">
                        <span className="truncate">{mcpCmd}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                    <QButton variant="outline" size="sm" onClick={() => onCopy(mcpCmd, 'MCP command')}>
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Copy</span>
                    </QButton>
                    {claudeGuide && (
                      <QButton variant="ghost" size="sm" onClick={() => toggleInspect(claudeGuide.id)}>
                        <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>{inspectedFileId === claudeGuide.id ? 'Hide' : 'Guide'}</span>
                      </QButton>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tool === 'cursor' && (
              <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] divide-y divide-[rgba(237,237,237,0.08)]">
                {cursorMdc && (
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#232325] text-[11px] font-medium text-[#ededed] inline-flex items-center justify-center shrink-0">
                          1
                        </span>
                        <span className="text-[13.5px] font-medium text-[#ededed]">
                          Drop rule file into <span className="font-mono-code text-[12.5px] text-[#d4d4d8]">.cursor/rules/</span>
                        </span>
                      </div>
                      <p className="text-[12px] text-[#85858b] pl-7">
                        Applies automatically whenever Cursor edits `.tsx`, `.jsx`, `.css`, or `.html` files ({kbSize(cursorMdc.content)}).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
                      <QButton variant="primary" size="sm" onClick={() => downloadArtifact(cursorMdc)}>
                        <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Download .mdc</span>
                      </QButton>
                      <QButton variant="outline" size="sm" onClick={() => onCopy(cursorMdc.content, cursorMdc.filename)}>
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Copy</span>
                      </QButton>
                      <QButton variant="ghost" size="sm" onClick={() => toggleInspect(cursorMdc.id)}>
                        <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>{inspectedFileId === cursorMdc.id ? 'Hide' : 'Inspect'}</span>
                      </QButton>
                    </div>
                  </div>
                )}

                {mcpJson && (
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#232325] text-[11px] font-medium text-[#a1a1a6] inline-flex items-center justify-center shrink-0">
                          2
                        </span>
                        <span className="text-[13.5px] font-medium text-[#ededed]">
                          Connect Qontext MCP server
                        </span>
                      </div>
                      <p className="text-[12px] text-[#85858b] pl-7">
                        Paste into <span className="font-mono-code text-[#a1a1a6]">.cursor/mcp.json</span> to stream live brand updates without re-downloading.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
                      <QButton variant="outline" size="sm" onClick={() => onCopy(mcpJson.content, mcpJson.filename)}>
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Copy mcp.json</span>
                      </QButton>
                      <QButton variant="ghost" size="sm" onClick={() => toggleInspect(mcpJson.id)}>
                        <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>{inspectedFileId === mcpJson.id ? 'Hide' : 'Inspect'}</span>
                      </QButton>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tool === 'chat' && promptClaude && (
              <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="text-[13.5px] font-medium text-[#ededed]">
                      Ready-to-paste {master.brandName} brand brief
                    </span>
                    <span className="font-mono-code text-[11.5px] text-[#85858b]">
                      {kbSize(promptClaude.content)}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#85858b] max-w-[58ch]">
                    Paste into a new Claude Project, Custom GPT, or chat thread so every UI mockup, landing page, or copy draft follows {master.brandName} automatically.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="inline-flex items-center -space-x-1 mr-1" aria-hidden="true">
                      {master.colors.slice(0, 5).map((c) => (
                        <span
                          key={c.hex + c.name}
                          className="w-4 h-4 rounded-full border border-[#141415]"
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </span>
                    {bundleSummary.map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1 text-[12px] text-[#d4d4d8]"
                      >
                        <Check className="w-3 h-3 text-[#4cc38a]" strokeWidth={2} />
                        <span>{item}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <QButton
                    variant="primary"
                    size="sm"
                    onClick={() => onCopy(promptClaude.content, 'Claude / ChatGPT prompt')}
                  >
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Copy brand prompt</span>
                  </QButton>
                  <QButton variant="outline" size="sm" onClick={() => toggleInspect(promptClaude.id)}>
                    <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>{inspectedFileId === promptClaude.id ? 'Hide preview' : 'Preview'}</span>
                  </QButton>
                </div>
              </div>
            )}

            {tool === 'builders' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  {
                    file: promptLovable,
                    title: 'Lovable',
                    desc: `Full React + Tailwind brand prompt tuned for Lovable apps using ${master.brandName} colors, fonts & tone.`,
                  },
                  {
                    file: promptV0,
                    title: 'Vercel v0',
                    desc: `Component-focused prompt tuned for v0 — prevents default purple/indigo drift and enforces ${master.brandName} spacing.`,
                  },
                ].map(({ file, title, desc }) =>
                  file ? (
                    <div
                      key={file.id}
                      className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-medium text-[#ededed]">{title}</span>
                          <span className="font-mono-code text-[11.5px] text-[#85858b]">
                            {kbSize(file.content)}
                          </span>
                        </div>
                        <p className="text-[12.5px] leading-[18px] text-[#85858b]">{desc}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <QButton
                          variant="primary"
                          size="sm"
                          onClick={() => onCopy(file.content, `${title} prompt`)}
                        >
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>Copy for {title}</span>
                        </QButton>
                        <QButton variant="ghost" size="sm" onClick={() => toggleInspect(file.id)}>
                          <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>{inspectedFileId === file.id ? 'Hide' : 'Preview'}</span>
                        </QButton>
                      </div>
                    </div>
                  ) : null
                )}
              </div>
            )}
          </>
        )}

        {/* MODE 2: DEV TOKENS — tactile export cards instead of raw CSS dumps */}
        {mode === 'tokens' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {tokenFiles.map((file) => {
              const title =
                file.id === 'variables-css'
                  ? 'CSS Variables'
                  : file.id === 'tailwind-v4'
                    ? 'Tailwind v4 @theme'
                    : 'W3C Design Tokens';
              const isOpen = inspectedFileId === file.id;
              return (
                <div
                  key={file.id}
                  className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13.5px] font-medium text-[#ededed]">{title}</span>
                      <span className="font-mono-code text-[11.5px] text-[#85858b]">
                        {file.filename}
                      </span>
                    </div>
                    <p className="text-[12px] leading-[18px] text-[#85858b]">{file.description}</p>
                    <div className="flex items-center gap-1.5 pt-1">
                      {master.colors.slice(0, 6).map((c) => (
                        <span
                          key={c.hex + c.name}
                          className="w-4 h-4 rounded-[4px] border border-white/15"
                          style={{ backgroundColor: c.hex }}
                          title={`${c.name} ${c.hex}`}
                        />
                      ))}
                      <span className="text-[11.5px] text-[#85858b] ml-1">
                        {master.colors.length} colors
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <QButton variant="outline" size="sm" onClick={() => onCopy(file.content, file.filename)}>
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Copy</span>
                    </QButton>
                    <QButton variant="outline" size="sm" onClick={() => downloadArtifact(file)}>
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </QButton>
                    <QButton variant="ghost" size="sm" onClick={() => toggleInspect(file.id)}>
                      <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{isOpen ? 'Hide' : 'Inspect'}</span>
                    </QButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* MODE 3: MACHINE SPECS — DESIGN.md & AGENTS.md as clean cards, inspectable on demand */}
        {mode === 'specs' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {specFiles.map((file) => {
              const isOpen = inspectedFileId === file.id;
              return (
                <div
                  key={file.id}
                  className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-code text-[13.5px] font-medium text-[#ededed]">
                        {file.filename}
                      </span>
                      <span className="font-mono-code text-[11.5px] text-[#85858b]">
                        {kbSize(file.content)}
                      </span>
                    </div>
                    <p className="text-[12.5px] leading-[18px] text-[#85858b]">{file.description}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {bundleSummary.map((item) => (
                        <span
                          key={item}
                          className="px-2 py-0.5 rounded-[5px] bg-[#19191b] border border-[rgba(237,237,237,0.07)] text-[11.5px] text-[#a1a1a6]"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <QButton variant="outline" size="sm" onClick={() => onCopy(file.content, file.filename)}>
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Copy</span>
                    </QButton>
                    <QButton variant="outline" size="sm" onClick={() => downloadArtifact(file)}>
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </QButton>
                    {onPublishFile && (
                      <QButton
                        variant="outline"
                        size="sm"
                        onClick={() => onPublishFile(file.filename, file.content)}
                      >
                        <FileCode2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Save to context</span>
                      </QButton>
                    )}
                    <QButton variant="ghost" size="sm" onClick={() => toggleInspect(file.id)}>
                      <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{isOpen ? 'Hide' : 'Inspect'}</span>
                    </QButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* On-demand collapsible inspector — never shown by default */}
      {inspectedFile && (
        <div className="border-t border-[rgba(237,237,237,0.08)]">
          <div className="px-5 py-2.5 bg-[#151517] border-b border-[rgba(237,237,237,0.08)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono-code text-[12.5px] text-[#ededed]">
                {inspectedFile.filename}
              </span>
              <span className="font-mono-code text-[11.5px] text-[#85858b]">
                {kbSize(inspectedFile.content)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {(inspectedFile.mimeType === 'text/markdown' ||
                inspectedFile.mimeType === 'application/json') && (
                <div className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]">
                  {(['readable', 'raw'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setInspectViewMode(m)}
                      className={`px-2 py-0.5 rounded-[4px] text-[11.5px] transition-colors cursor-pointer ${
                        inspectViewMode === m
                          ? 'bg-[#232325] text-[#ededed]'
                          : 'text-[#85858b] hover:text-[#ededed]'
                      }`}
                    >
                      {m === 'readable' ? 'Formatted' : 'Raw'}
                    </button>
                  ))}
                </div>
              )}
              <QButton
                variant="ghost"
                size="icon"
                title="Close preview"
                onClick={() => setInspectedFileId(null)}
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </QButton>
            </div>
          </div>
          <Suspense
            fallback={
              <div className="bg-[#111114] px-5 py-6 text-[12px] text-[#85858b]">
                Loading preview…
              </div>
            }
          >
            <ArtifactPreviewBody file={inspectedFile} viewMode={inspectViewMode} onCopy={onCopy} />
          </Suspense>
        </div>
      )}
    </section>
  );
}
