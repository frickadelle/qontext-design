import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { buildAgentPrompt, type PromptTarget } from '../../lib/brandExports';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface AgentPromptPackCardProps {
  profile: BrandSystemProfile;
  treePath?: string;
  onCopy: (value: string, label: string) => void;
}

type DeliveryTab = PromptTarget | 'dev';

const TABS: { id: DeliveryTab; label: string; hint: string }[] = [
  { id: 'claude', label: 'Claude / GPT', hint: 'Paste as system or first prompt' },
  { id: 'lovable', label: 'Lovable', hint: 'Paste into Lovable project prompt' },
  { id: 'v0', label: 'v0', hint: 'Paste into v0 component generator' },
  { id: 'cursor', label: 'Cursor', hint: 'Paste into .cursorrules or chat' },
  { id: 'dev', label: 'CLI & MCP', hint: 'Automatic hooks & live MCP server' },
];

export function AgentPromptPackCard({
  profile,
  treePath = '/',
  onCopy,
}: AgentPromptPackCardProps) {
  const [tab, setTab] = useState<DeliveryTab>('claude');

  const brandSlug =
    profile.id ||
    profile.master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') ||
    'brand';

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://qontext-core.run.app';
  const liveProfileUrl = `${origin}/api/brands/${encodeURIComponent(brandSlug)}`;
  const designMdUrl = `${liveProfileUrl}/design.md`;
  const initCmd = `qontext init --source ${liveProfileUrl}`;
  const curlCmd = `curl -s ${designMdUrl} > DESIGN.md`;
  const mcpUrl = `${origin}/mcp`;

  const activeTabMeta = TABS.find((t) => t.id === tab) ?? TABS[0];

  const promptText = useMemo(() => {
    if (tab === 'dev') return '';
    return buildAgentPrompt(profile, tab, treePath);
  }, [profile, tab, treePath]);

  const kbLabel = `${(promptText.length / 1024).toFixed(1)} KB`;

  return (
    <section
      aria-labelledby="use-with-ai-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="use-with-ai-heading" className="text-[14px] font-medium text-[var(--foreground)]">
            Use with AI
          </h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">{activeTabMeta.hint}</p>
        </div>

        <div
          className="inline-flex flex-wrap bg-[var(--background)] border border-[var(--border)] rounded-[8px] p-[2px] gap-[2px]"
          role="tablist"
          aria-label="AI delivery target"
        >
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-2.5 py-1 rounded-[6px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'dev' ? (
        <div className="divide-y divide-[rgba(237,237,237,0.08)]">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] text-[var(--foreground)]">Install enforcement hooks</div>
              <div className="font-mono-code text-[12px] text-[var(--muted-foreground)] truncate">{initCmd}</div>
            </div>
            <QButton variant="outline" size="sm" onClick={() => onCopy(initCmd, 'CLI command')}>
              <Copy className="w-4 h-4" strokeWidth={1.5} />
              <span>Copy</span>
            </QButton>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] text-[var(--foreground)]">MCP endpoint</div>
              <div className="font-mono-code text-[12px] text-[var(--muted-foreground)] truncate">{mcpUrl}</div>
            </div>
            <QButton variant="outline" size="sm" onClick={() => onCopy(mcpUrl, 'MCP URL')}>
              <Copy className="w-4 h-4" strokeWidth={1.5} />
              <span>Copy</span>
            </QButton>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] text-[var(--foreground)]">Fetch DESIGN.md</div>
              <div className="font-mono-code text-[12px] text-[var(--muted-foreground)] truncate">{curlCmd}</div>
            </div>
            <QButton variant="outline" size="sm" onClick={() => onCopy(curlCmd, 'curl command')}>
              <Copy className="w-4 h-4" strokeWidth={1.5} />
              <span>Copy</span>
            </QButton>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <pre className="max-h-[200px] overflow-y-auto rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-3.5 font-mono-code text-[12px] leading-[18px] text-[var(--ink-secondary)] whitespace-pre-wrap">
            {promptText}
          </pre>
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
              {kbLabel} · Ready to paste
            </span>
            <QButton
              variant="primary"
              size="sm"
              onClick={() => onCopy(promptText, `${activeTabMeta.label} prompt`)}
            >
              <Copy className="w-4 h-4" strokeWidth={1.5} />
              <span>Copy {activeTabMeta.label} prompt</span>
            </QButton>
          </div>
        </div>
      )}
    </section>
  );
}
