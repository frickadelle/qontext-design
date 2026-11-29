import { useState } from 'react';
import {
  AtSign,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  ListFilter,
  MoreVertical,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ApiKeyRow } from '../types';
import { QButton } from './QButton';
import { PageHeader, PageScroll, SectionCard } from './PageShell';

interface ClientsViewProps {
  apiKeys: ApiKeyRow[];
}

type ClientTab = 'api-keys' | 'mcp-clients' | 'qontext-tag';

const CURL_SNIPPET = `curl \\
  --request POST \\
  --url https://api.qontext.ai/v1/search/hybrid \\
  --header 'Content-Type: application/json' \\
  --header 'Authorization: Bearer <api-key>' \\
  --data '{
    "query": "What is the status of project X?",
    "mode": "files",
    "limit": 5
  }'`;

const MCP_URL = 'https://api.qontext.ai/mcp';

const MCP_CLIENTS = [
  {
    id: 'mcp-1',
    name: 'Anthropic/ClaudeAI',
    client: 'Anthropic/ClaudeAI',
    connectedBy: 'Jan Heiselbetz',
    connectedOn: 'Aug 7, 2026',
  },
  {
    id: 'mcp-2',
    name: 'Anthropic/ClaudeAI',
    client: 'Anthropic/ClaudeAI',
    connectedBy: 'Maximilian Gebhard',
    connectedOn: 'May 19, 2026',
  },
];

export function ClientsView({ apiKeys }: ClientsViewProps) {
  const [subTab, setSubTab] = useState<ClientTab>('api-keys');
  const [search, setSearch] = useState('');
  const [mcpSearch, setMcpSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tagInstructions, setTagInstructions] = useState('');

  const filteredKeys = apiKeys.filter((k) =>
    k.name.toLowerCase().includes(search.toLowerCase())
  );
  const filteredMcp = MCP_CLIENTS.filter(
    (c) =>
      c.name.toLowerCase().includes(mcpSearch.toLowerCase()) ||
      c.connectedBy.toLowerCase().includes(mcpSearch.toLowerCase())
  );

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <PageScroll withSubnav>
      {/* Inner sub-navigation aligned identically with Billing */}
      <div className="w-[184px] shrink-0 select-none">
        <h2 className="text-[15px] font-semibold text-[var(--foreground)] px-2.5 mb-3.5 leading-[34px]">
          Clients
        </h2>
        <div className="space-y-0.5">
          {(
            [
              { id: 'api-keys', label: 'API Keys', icon: KeyRound },
              { id: 'mcp-clients', label: 'MCP Clients', icon: Sparkles },
              { id: 'qontext-tag', label: 'Qontext Tag', icon: AtSign },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`w-full h-8 px-2.5 rounded-[8px] flex items-center gap-2.5 text-[13.5px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--secondary)]/70 text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/40'
                }`}
              >
                <Icon
                  className={`w-4 h-4 ${active ? 'text-[var(--primary-text)]' : 'text-[var(--muted-foreground)]'}`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main right pane */}
      <div className="flex-1 min-w-0">
        {subTab === 'api-keys' && (
          <>
            <PageHeader
              title="API Keys"
              action={
                <QButton variant="primary">
                  <Plus className="w-4 h-4" />
                  <span>Create API key</span>
                </QButton>
              }
            />

            <SectionCard className="mb-6 grid grid-cols-1 lg:grid-cols-2 gap-7 items-center">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-2">
                  Create an API key to connect Qontext to your tool.
                </h2>
                <p className="text-[13.5px] text-[var(--muted-foreground)] leading-[1.6] mb-4">
                  API keys let your AI tools, like Claude Code, Codex, or any AI
                  application, reach the right context repository. Connect the tools
                  your team already uses, and Qontext serves each one exactly the
                  context it&apos;s allowed to see.
                </p>
                <a
                  href="#api-docs"
                  onClick={(e) => e.preventDefault()}
                  className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--primary-text)] hover:underline font-medium"
                >
                  <span>More about API keys in Qontext</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="relative rounded-[10px] bg-[var(--sidebar)] border border-[var(--border)] p-4 font-mono-code text-[12px] leading-[1.65] overflow-x-auto">
                <button
                  type="button"
                  onClick={() => handleCopy('curl', CURL_SNIPPET)}
                  title="Copy cURL snippet"
                  className="absolute top-2.5 right-2.5 p-1.5 rounded-[7px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                >
                  {copiedId === 'curl' ? (
                    <Check className="w-3.5 h-3.5 text-[#00d294]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <pre className="m-0 text-[#cad5e2] whitespace-pre">
                  <span className="text-[var(--foreground)]">curl \</span>
                  {'\n'}
                  {'  --request POST \\\n'}
                  {'  --url https://api.qontext.ai/v1/search/hybrid \\\n'}
                  {'  --header '}
                  <span className="text-[#00d294]">
                    &apos;Content-Type: application/json&apos;
                  </span>
                  {' \\\n  --header '}
                  <span className="text-[#00d294]">
                    &apos;Authorization: Bearer &lt;api-key&gt;&apos;
                  </span>
                  {' \\\n  --data '}
                  <span className="text-[#00d294]">
                    {`'{
    "query": "What is the status of project X?",
    "mode": "files",
    "limit": 5
  }'`}
                  </span>
                </pre>
              </div>
            </SectionCard>

            <div className="flex items-center gap-2 mb-3">
              <div className="w-[260px] h-8 rounded-[8px] bg-white/[0.03] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-white/30">
                <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search API keys"
                  className="bg-transparent text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none flex-1"
                />
              </div>
              <QButton variant="outline" size="icon" title="Filter API keys">
                <ListFilter className="w-4 h-4 text-[var(--ink-secondary)]" />
              </QButton>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[12.5px] text-[var(--muted-foreground)]">
                    <th className="py-3 px-4 font-normal">Name</th>
                    <th className="py-3 px-4 font-normal">API Key</th>
                    <th className="py-3 px-4 font-normal">Status</th>
                    <th className="py-3 px-4 font-normal">Created</th>
                    <th className="py-3 px-4 font-normal">Expiry</th>
                    <th className="py-3 px-4 w-10 font-normal" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.07]">
                  {filteredKeys.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02] text-[13.5px]">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[var(--foreground)]">{row.name}</div>
                        <div className="text-[12px] text-[var(--muted-foreground)]">{row.subtitle}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <code className="font-mono-code text-[12px] px-2 py-1 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[var(--ink-secondary)]">
                          {row.maskedKey}
                        </code>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium bg-[#f99c00]/15 text-[#f99c00] border border-[#f99c00]/25">
                          <Clock className="w-3 h-3" />
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-[var(--foreground)]">{row.createdBy}</div>
                        <div className="text-[12px] text-[var(--muted-foreground)]">{row.createdAt}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--muted-foreground)]">{row.expiry}</td>
                      <td className="py-3.5 px-4 text-right">
                        <QButton
                          variant="ghost"
                          size="icon"
                          title="Delete key"
                          className="hover:text-[#ff6568]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </QButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {subTab === 'mcp-clients' && (
          <>
            <PageHeader
              title="MCP Clients"
              action={
                <QButton variant="primary">
                  <Plus className="w-4 h-4" />
                  <span>Connect MCP client</span>
                </QButton>
              }
            />

            <SectionCard className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-[430px]">
                <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-2">
                  Connect AI tools to your context repository.
                </h2>
                <p className="text-[13.5px] text-[var(--muted-foreground)] leading-[1.6] mb-4">
                  AI tools — like Claude, ChatGPT, or Gemini — retrieve context from
                  your context repository through the Qontext MCP server. Point your AI
                  tool at the server URL on the right to give it access.
                </p>
                <a
                  href="#mcp-docs"
                  onClick={(e) => e.preventDefault()}
                  className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--primary-text)] hover:underline font-medium"
                >
                  <span>More about MCP clients in Qontext</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="shrink-0 space-y-2.5">
                <div className="flex items-center justify-between gap-4 rounded-[10px] bg-[var(--sidebar)] border border-[var(--border)] px-3.5 py-2.5">
                  <code className="font-mono-code text-[12.5px] text-[var(--ink-secondary)]">
                    {MCP_URL}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('mcp', MCP_URL)}
                    title="Copy MCP URL"
                    className="p-1 rounded-[6px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
                  >
                    {copiedId === 'mcp' ? (
                      <Check className="w-3.5 h-3.5 text-[#00d294]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { name: 'Gemini', glyph: '✦', color: '#60a5fa' },
                    { name: 'Claude', glyph: '✳', color: '#d97757' },
                    { name: 'ChatGPT', glyph: '◎', color: '#a1a1aa' },
                  ].map((tool) => (
                    <div
                      key={tool.name}
                      title={tool.name}
                      className="h-[60px] rounded-[11px] bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[22px]"
                      style={{ color: tool.color }}
                    >
                      {tool.glyph}
                    </div>
                  ))}
                </div>
              </div>
            </SectionCard>

            <div className="flex items-center gap-2 mb-3">
              <div className="w-[260px] h-8 rounded-[8px] bg-white/[0.03] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-white/30">
                <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
                <input
                  type="text"
                  value={mcpSearch}
                  onChange={(e) => setMcpSearch(e.target.value)}
                  placeholder="Search MCP clients"
                  className="bg-transparent text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none flex-1"
                />
              </div>
              <QButton variant="outline" size="icon" title="Filter MCP clients">
                <ListFilter className="w-4 h-4 text-[var(--ink-secondary)]" />
              </QButton>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden mb-3">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[12.5px] text-[var(--muted-foreground)]">
                    <th className="py-3 px-4 font-normal">Name</th>
                    <th className="py-3 px-4 font-normal">Client</th>
                    <th className="py-3 px-4 font-normal">Connected By</th>
                    <th className="py-3 px-4 font-normal">Connected on</th>
                    <th className="py-3 px-4 w-10 font-normal" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.07]">
                  {filteredMcp.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02] text-[13.5px]">
                      <td className="py-3.5 px-4 font-medium text-[var(--foreground)]">
                        {row.name}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--muted-foreground)]">{row.client}</td>
                      <td className="py-3.5 px-4 text-[var(--muted-foreground)]">{row.connectedBy}</td>
                      <td className="py-3.5 px-4 text-[var(--muted-foreground)]">{row.connectedOn}</td>
                      <td className="py-3.5 px-4 text-right">
                        <QButton variant="ghost" size="icon">
                          <MoreVertical className="w-4 h-4" />
                        </QButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-[12.5px] text-[var(--muted-foreground)]">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <QButton variant="outline" size="sm">
                  <span>20</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
                </QButton>
              </div>
              <div className="flex items-center gap-2">
                <ChevronLeft className="w-4 h-4 text-[#52525b]" />
                <span>Page 1 of 1</span>
                <ChevronRight className="w-4 h-4 text-[#52525b]" />
              </div>
            </div>
          </>
        )}

        {subTab === 'qontext-tag' && (
          <>
            <PageHeader title="Qontext Tag" />

            <SectionCard className="mb-5 flex items-center justify-between gap-6">
              <div className="max-w-[460px]">
                <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-2">
                  Let Qontext help your team in Slack.
                </h2>
                <p className="text-[13.5px] text-[var(--muted-foreground)] leading-[1.6] mb-5">
                  Mention the Qontext bot in Slack and it answers your team&apos;s
                  questions from this workspace&apos;s knowledge, right in the thread.
                  It reads only what you let it read.
                </p>
                <div className="flex items-center gap-4">
                  <QButton variant="primary">Add to Slack</QButton>
                  <a
                    href="#tag-docs"
                    onClick={(e) => e.preventDefault()}
                    className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--primary-text)] hover:underline font-medium"
                  >
                    <span>More about Qontext Tag</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </SectionCard>

            <SectionCard className="mb-5">
              <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-1.5">
                Instructions
              </h2>
              <p className="text-[13.5px] text-[var(--muted-foreground)] mb-4">
                Instructions guide the tone and format of Qontext Tag answers. They do
                not change what Qontext Tag can read.
              </p>
              <textarea
                value={tagInstructions}
                onChange={(e) => setTagInstructions(e.target.value.slice(0, 4000))}
                placeholder="Answer in English. Keep answers short."
                className="w-full h-24 rounded-[10px] bg-[var(--sidebar)] border border-[var(--input)] p-3 text-[13.5px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-white/30 resize-y"
              />
              <div className="flex items-center justify-end gap-3 mt-3">
                <span className="text-[12px] text-[var(--muted-foreground)] tabular-nums">
                  {tagInstructions.length} / 4,000
                </span>
                <QButton
                  variant="primary"
                  disabled={!tagInstructions.trim()}
                  shortcut={['⌘', 'S']}
                >
                  Save
                </QButton>
              </div>
            </SectionCard>

            <SectionCard>
              <h2 className="text-[15px] font-semibold text-[var(--foreground)]">
                Access controls
              </h2>
              <p className="text-[13.5px] text-[var(--muted-foreground)] mt-1">
                Configure which Context folders Qontext Tag can cite inside Slack
                channels.
              </p>
            </SectionCard>
          </>
        )}
      </div>
    </PageScroll>
  );
}
