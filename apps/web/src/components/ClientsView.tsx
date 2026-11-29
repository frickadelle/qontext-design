import { useCallback, useEffect, useState } from 'react';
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
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ApiKeyRow } from '../types';
import {
  fetchAuthKeys,
  revokeAuthKey,
  type AuthKeyRecord,
  type AuthMeResponse,
} from '../lib/authApi';
import type { BrandSummary } from '../lib/brandApi';
import {
  AntigravityLogo,
  ClaudeLogo,
  CursorLogo,
  GeminiLogo,
  HiggsfieldLogo,
  McpProtocolLogo,
  OpenAiLogo,
} from './McpClientLogos';
import { CreateApiKeyModal } from './CreateApiKeyModal';
import { QButton } from './QButton';
import { PageHeader, PageScroll, SectionCard } from './PageShell';

interface ClientsViewProps {
  apiKeys: ApiKeyRow[];
  workspaceId?: string;
  brands?: BrandSummary[];
  auth?: AuthMeResponse | null;
}

type ClientTab = 'api-keys' | 'mcp-clients' | 'qontext-tag';

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ClientsView({ workspaceId = 'finn', brands = [], auth = null }: ClientsViewProps) {
  const [subTab, setSubTab] = useState<ClientTab>('api-keys');
  const [search, setSearch] = useState('');
  const [mcpSearch, setMcpSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tagInstructions, setTagInstructions] = useState('');
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const [modalClient, setModalClient] = useState<'cursor' | 'claude' | 'codex' | 'antigravity' | 'higgsfield' | 'mcp-json'>('claude');
  const [liveKeys, setLiveKeys] = useState<AuthKeyRecord[]>([]);
  const [keysLoading, setKeysLoading] = useState(true);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://qontext-core-333429242603.europe-west3.run.app';
  const mcpUrl = `${origin}/mcp/${encodeURIComponent(workspaceId)}`;

  const curlSnippet = `curl \\
  --request POST \\
  --url ${mcpUrl} \\
  --header 'Content-Type: application/json' \\
  --header 'Authorization: Bearer <qtx_live_api_key>' \\
  --data '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": { "name": "get_brand_brief", "arguments": {} }
  }'`;

  const loadKeys = useCallback(async () => {
    setKeysLoading(true);
    const items = await fetchAuthKeys();
    setLiveKeys(items);
    setKeysLoading(false);
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleRevoke = async (id: string) => {
    const updated = await revokeAuthKey(id);
    if (updated) {
      setLiveKeys((prev) => prev.map((k) => (k.id === id ? updated : k)));
    }
  };

  const apiKeyRecords = liveKeys.filter((k) => k.tokenType === 'api_key');
  const oauthRecords = liveKeys.filter((k) => k.tokenType === 'oauth_access');

  const filteredKeys = apiKeyRecords.filter(
    (k) =>
      k.name.toLowerCase().includes(search.toLowerCase()) ||
      k.brandId.toLowerCase().includes(search.toLowerCase())
  );
  const filteredMcp = oauthRecords.filter(
    (c) =>
      c.name.toLowerCase().includes(mcpSearch.toLowerCase()) ||
      (c.clientName || '').toLowerCase().includes(mcpSearch.toLowerCase()) ||
      c.verifiedPhoneMasked.toLowerCase().includes(mcpSearch.toLowerCase())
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
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border ${
                      auth?.enforced
                        ? 'bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/25'
                        : 'bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/25'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{auth?.enforced ? 'Vonage 2FA Active' : 'Vonage Ready (Dev Open)'}</span>
                  </span>
                  <QButton variant="primary" onClick={() => setCreateKeyModalOpen(true)}>
                    <Plus className="w-4 h-4" />
                    <span>Create API key</span>
                  </QButton>
                </div>
              }
            />

            <SectionCard className="mb-6 grid grid-cols-1 lg:grid-cols-2 gap-7 items-center">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-2">
                  Vonage 2FA-protected MCP &amp; API keys
                </h2>
                <p className="text-[13.5px] text-[var(--muted-foreground)] leading-[1.6] mb-3">
                  Every API key is minted after Vonage Verify v2 verification, stored only as a
                  SHA-256 hash in Firestore, and strictly scoped to a single brand or workspace.
                  Agents supporting MCP OAuth 2.1 (Cursor, Claude Code) can also authenticate
                  directly via browser Vonage 2FA without copying keys.
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted-foreground)]">
                  <span className="px-2 py-0.5 rounded-[6px] bg-[var(--sidebar)] border border-[var(--border)]">
                    RFC 9728 / OAuth 2.1 PKCE
                  </span>
                  <span className="px-2 py-0.5 rounded-[6px] bg-[var(--sidebar)] border border-[var(--border)]">
                    Brand-scoped Bearer tokens
                  </span>
                  <span className="px-2 py-0.5 rounded-[6px] bg-[var(--sidebar)] border border-[var(--border)]">
                    Instant revoke
                  </span>
                </div>
              </div>

              <div className="relative rounded-[10px] bg-[var(--sidebar)] border border-[var(--border)] p-4 font-mono-code text-[12px] leading-[1.65] overflow-x-auto">
                <button
                  type="button"
                  onClick={() => handleCopy('curl', curlSnippet)}
                  title="Copy cURL snippet"
                  className="absolute top-2.5 right-2.5 p-1.5 rounded-[7px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                >
                  {copiedId === 'curl' ? (
                    <Check className="w-3.5 h-3.5 text-[#00d294]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <pre className="m-0 text-[var(--foreground)] whitespace-pre-wrap break-all">
                  {curlSnippet}
                </pre>
              </div>
            </SectionCard>

            {createKeyModalOpen && (
              <CreateApiKeyModal
                brands={brands}
                defaultBrandId={workspaceId}
                origin={origin}
                channels={auth?.channels ?? ['sms', 'whatsapp']}
                needsStepUp={Boolean(auth?.enforced && !auth?.principal?.hasFreshStepUp)}
                onCreated={(record) => setLiveKeys((prev) => [record, ...prev])}
                onClose={() => setCreateKeyModalOpen(false)}
              />
            )}

            <div className="flex items-center gap-2 mb-3">
              <div className="w-[260px] h-8 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-[var(--primary)]">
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
                <tbody className="divide-y divide-[var(--border)]">
                  {keysLoading ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-[13px] text-[var(--muted-foreground)]">
                        Loading API keys…
                      </td>
                    </tr>
                  ) : filteredKeys.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-[13px] text-[var(--muted-foreground)]">
                        No scoped API keys yet. Click &ldquo;Create API key&rdquo; to mint a Vonage-verified MCP key.
                      </td>
                    </tr>
                  ) : (
                    filteredKeys.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--secondary)]/50 text-[13.5px]">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[var(--foreground)]">{row.name}</div>
                          <div className="text-[12px] text-[var(--muted-foreground)]">
                            Brand: {row.brandId === '*' ? 'All brands' : row.brandId} · {row.scopes.join(', ')}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <code className="font-mono-code text-[12px] px-2 py-1 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[var(--ink-secondary)]">
                            {row.maskedKey}
                          </code>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium border ${
                              row.status === 'Active'
                                ? 'bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/25'
                                : row.status === 'Revoked'
                                  ? 'bg-[#ef4444]/15 text-[#ef4444] border-[#ef4444]/25'
                                  : 'bg-[#f99c00]/15 text-[#f99c00] border-[#f99c00]/25'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-[var(--foreground)]">{row.verifiedPhoneMasked}</div>
                          <div className="text-[12px] text-[var(--muted-foreground)]">
                            {formatShortDate(row.createdAt)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[var(--muted-foreground)]">
                          {formatShortDate(row.expiresAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {row.status === 'Active' && (
                            <QButton
                              variant="ghost"
                              size="icon"
                              title="Revoke key"
                              onClick={() => void handleRevoke(row.id)}
                              className="hover:text-[#ff6568]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </QButton>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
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
                <QButton variant="primary" onClick={() => setConnectModalOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>Connect MCP client</span>
                </QButton>
              }
            />

            <SectionCard className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-[440px]">
                <h2 className="text-[15px] font-medium text-[var(--foreground)] mb-2">
                  Connect AI tools to your context repository
                </h2>
                <p className="text-[14px] text-[var(--ink-secondary)] leading-[1.55] mb-4">
                  AI tools — like Claude, ChatGPT, Gemini, or Higgsfield — retrieve context from
                  your context repository through the Qontext MCP server. Point your AI
                  tool at the server URL on the right to give it access.
                </p>
                <a
                  href="https://docs.qontext.ai/interfaces/MCP"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-[13px] text-[var(--primary-text)] hover:underline font-medium"
                >
                  <span>More about MCP clients in Qontext</span>
                  <ExternalLink className="w-4 h-4" strokeWidth={1.5} />
                </a>
              </div>

              <div className="shrink-0 space-y-2.5 w-full lg:w-[320px]">
                <div className="flex items-center justify-between gap-3 rounded-[8px] bg-[var(--sidebar)] border border-[var(--border)] px-3 py-2">
                  <code className="font-mono-code text-[12px] text-[var(--foreground)] truncate">
                    {mcpUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('mcp', mcpUrl)}
                    title="Copy MCP URL"
                    aria-label="Copy MCP server URL"
                    className="p-1.5 rounded-[6px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer shrink-0"
                  >
                    {copiedId === 'mcp' ? (
                      <Check className="w-4 h-4 text-[var(--success)]" strokeWidth={1.75} />
                    ) : (
                      <Copy className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {(
                    [
                      { id: 'gemini', name: 'Gemini', href: 'https://docs.qontext.ai/clients/gemini', icon: <GeminiLogo className="w-7 h-7" /> },
                      { id: 'claude', name: 'Claude', href: 'https://docs.qontext.ai/clients/claude', icon: <ClaudeLogo className="w-7 h-7" /> },
                      { id: 'chatgpt', name: 'ChatGPT', href: 'https://docs.qontext.ai/clients/chatgpt', icon: <OpenAiLogo className="w-7 h-7 text-[var(--foreground)]" /> },
                      { id: 'higgsfield', name: 'Higgsfield', href: 'https://higgsfield.ai', icon: <HiggsfieldLogo className="w-7 h-7 text-[var(--foreground)]" /> },
                    ] as const
                  ).map((item) => (
                    <a
                      key={item.id}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.name}
                      aria-label={item.name}
                      className="h-20 rounded-[10px] bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/[0.04] flex items-center justify-center transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                    >
                      {item.icon}
                    </a>
                  ))}
                </div>
              </div>
            </SectionCard>

            {connectModalOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="connect-mcp-modal-title"
                className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
                onClick={() => setConnectModalOpen(false)}
              >
                <div
                  className="relative w-full max-w-[480px] rounded-[12px] border border-[var(--border)] bg-[var(--popover)] p-6 shadow-2xl space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(false)}
                    aria-label="Close"
                    className="absolute top-4 right-4 w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>

                  <div>
                    <h2 id="connect-mcp-modal-title" className="text-[16px] font-semibold text-[var(--foreground)]">
                      Connect an MCP Client
                    </h2>
                    <p className="text-[13px] text-[var(--muted-foreground)] mt-1">
                      Connect any AI tool via the Qontext MCP server URL.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2">
                    <code className="font-mono-code text-[12.5px] text-[var(--foreground)] truncate">
                      {mcpUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy('modal-mcp-url', mcpUrl)}
                      aria-label="Copy MCP server URL"
                      className="w-8 h-8 rounded-[6px] shrink-0 inline-flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--accent)] transition-colors cursor-pointer"
                    >
                      {copiedId === 'modal-mcp-url' ? (
                        <Check className="w-4 h-4 text-[var(--success)]" strokeWidth={1.75} />
                      ) : (
                        <Copy className="w-4 h-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <p className="text-[12.5px] text-[var(--muted-foreground)]">
                      OAuth 2.1 enabled: Cursor &amp; Claude Code open Vonage 2FA automatically on first connect, or pass a Bearer API key.
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="MCP client">
                      {(
                        [
                          { id: 'cursor', label: 'Cursor', icon: <CursorLogo className="w-6 h-6" />, cmd: JSON.stringify({ mcpServers: { qontext: { url: mcpUrl } } }, null, 2) },
                          { id: 'claude', label: 'Claude Code', icon: <ClaudeLogo className="w-6 h-6" />, cmd: `claude mcp add --transport http qontext ${mcpUrl}` },
                          { id: 'codex', label: 'Codex', icon: <OpenAiLogo className="w-6 h-6" />, cmd: `codex mcp add qontext --url ${mcpUrl}` },
                          { id: 'antigravity', label: 'Antigravity', icon: <AntigravityLogo className="w-6 h-6" />, cmd: JSON.stringify({ mcpServers: { qontext: { url: mcpUrl } } }, null, 2) },
                          { id: 'higgsfield', label: 'Higgsfield', icon: <HiggsfieldLogo className="w-6 h-6" />, cmd: JSON.stringify({ mcpServers: { qontext: { type: 'http', url: mcpUrl } } }, null, 2) },
                          { id: 'mcp-json', label: 'MCP JSON', icon: <McpProtocolLogo className="w-6 h-6" />, cmd: JSON.stringify({ mcpServers: { qontext: { type: 'http', url: mcpUrl } } }, null, 2) },
                        ] as const
                      ).map((opt) => {
                        const active = modalClient === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setModalClient(opt.id);
                              if (opt.id !== 'cursor') handleCopy(`modal-${opt.id}`, opt.cmd);
                            }}
                            className={`flex flex-col items-center justify-center gap-1.5 rounded-[8px] border p-3 text-center transition cursor-pointer ${
                              active
                                ? 'border-[var(--primary)] bg-[var(--primary)]/[0.06] shadow-sm'
                                : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/[0.04]'
                            }`}
                          >
                            <span className="w-8 h-8 flex items-center justify-center text-[var(--foreground)]">
                              {opt.icon}
                            </span>
                            <span className="text-[11.5px] font-medium text-[var(--foreground)]">
                              {copiedId === `modal-${opt.id}` ? 'Copied' : opt.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-[var(--foreground)]">
                          {modalClient === 'cursor'
                            ? 'Cursor · 1-click install'
                            : modalClient === 'claude'
                              ? 'Claude Code · Run in terminal'
                              : modalClient === 'codex'
                                ? 'Codex · CLI & desktop app'
                                : modalClient === 'antigravity'
                                  ? 'Antigravity · ~/.gemini/config/mcp_config.json'
                                  : modalClient === 'higgsfield'
                                    ? 'Higgsfield · Generative media MCP'
                                    : 'Universal mcp.json'}
                        </span>
                        {modalClient === 'cursor' ? (
                          <a
                            href={`cursor://anysphere.cursor-deeplink/mcp/install?name=qontext&config=${encodeURIComponent(typeof btoa === 'function' ? btoa(JSON.stringify({ url: mcpUrl })) : '')}`}
                            className="q-btn-primary inline-flex items-center gap-1.5 h-7 px-2.5 text-[11.5px] font-medium"
                          >
                            <span>Add to Cursor</span>
                            <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                'modal-cmd',
                                modalClient === 'claude'
                                  ? `claude mcp add --transport http qontext ${mcpUrl}`
                                  : modalClient === 'codex'
                                    ? `codex mcp add qontext --url ${mcpUrl}`
                                    : modalClient === 'antigravity'
                                      ? JSON.stringify({ mcpServers: { qontext: { url: mcpUrl } } }, null, 2)
                                      : JSON.stringify({ mcpServers: { qontext: { type: 'http', url: mcpUrl } } }, null, 2)
                              )
                            }
                            className="q-btn-primary inline-flex items-center gap-1.5 h-7 px-2.5 text-[11.5px] font-medium cursor-pointer"
                          >
                            {copiedId === 'modal-cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedId === 'modal-cmd' ? 'Copied' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                      <pre className="m-0 rounded-[6px] bg-[var(--background)] border border-[var(--border)] px-2.5 py-2 font-mono-code text-[11.5px] text-[var(--foreground)] overflow-x-auto whitespace-pre-wrap break-all">
                        {modalClient === 'claude'
                          ? `claude mcp add --transport http qontext ${mcpUrl}`
                          : modalClient === 'codex'
                            ? `codex mcp add qontext --url ${mcpUrl}`
                            : modalClient === 'antigravity'
                              ? JSON.stringify({ mcpServers: { qontext: { url: mcpUrl } } }, null, 2)
                              : JSON.stringify({ mcpServers: { qontext: { type: 'http', url: mcpUrl } } }, null, 2)}
                      </pre>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <QButton variant="outline" size="sm" onClick={() => setConnectModalOpen(false)}>
                      Done
                    </QButton>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 mb-3">
              <div className="w-[260px] h-8 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--input)] px-3 flex items-center gap-2 focus-within:border-[var(--primary)]">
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
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredMcp.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-[13px] text-[var(--muted-foreground)]">
                        No OAuth 2.1 MCP clients authorized yet. Connect Cursor or Claude Code via the MCP URL to trigger Vonage 2FA consent.
                      </td>
                    </tr>
                  ) : (
                    filteredMcp.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--secondary)]/50 text-[13.5px]">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[var(--foreground)]">{row.name}</div>
                          <div className="text-[12px] text-[var(--muted-foreground)]">
                            Brand: {row.brandId === '*' ? 'All brands' : row.brandId} · {row.status}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[var(--muted-foreground)]">
                          {row.clientName || 'MCP OAuth 2.1'}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--muted-foreground)]">
                          {row.verifiedPhoneMasked}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--muted-foreground)]">
                          {formatShortDate(row.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {row.status === 'Active' && (
                            <QButton
                              variant="ghost"
                              size="icon"
                              title="Revoke OAuth token"
                              onClick={() => void handleRevoke(row.id)}
                              className="hover:text-[#ff6568]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </QButton>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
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
                className="w-full h-24 rounded-[10px] bg-[var(--sidebar)] border border-[var(--input)] p-3 text-[13.5px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--primary)] resize-y"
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
