import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, KeyRound } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import {
  buildAgentKitInstallCommand,
  buildAntigravityMcpConfigJson,
  buildClaudeMcpCommand,
  buildCodexMcpCommand,
  buildCursorMcpDeeplinkFromUrl,
  buildMcpConfigJson,
  buildMcpEndpointUrl,
} from '../../lib/brandArtifacts';
import type { BrandSystemProfile } from '../../types/brandSystem';
import {
  AntigravityLogo,
  ClaudeLogo,
  CursorLogo,
  HiggsfieldLogo,
  McpProtocolLogo,
  OpenAiLogo,
} from '../McpClientLogos';

type McpClientOptionId = 'cursor' | 'claude' | 'codex' | 'antigravity' | 'higgsfield' | 'mcp-json';

interface McpConnectCardProps {
  profile: BrandSystemProfile;
  mcpUrlOverride?: string;
  cliCommandOverride?: string;
  showCliToggle?: boolean;
  hideHeader?: boolean;
  compact?: boolean;
  onCopy?: (value: string, label: string) => void;
}

interface ClientTileSpec {
  id: McpClientOptionId;
  label: string;
  hint: string;
  actionLabel: string;
  icon: ReactNode;
  value: string;
  copyLabel: string;
  deeplink?: string;
}

export function McpConnectCard({
  profile,
  mcpUrlOverride,
  cliCommandOverride,
  showCliToggle = true,
  hideHeader = false,
  compact = false,
  onCopy,
}: McpConnectCardProps) {
  const [mode, setMode] = useState<'mcp' | 'cli'>('mcp');
  const [selectedClient, setSelectedClient] = useState<McpClientOptionId>('claude');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [embedPersonalKey, setEmbedPersonalKey] = useState(true);
  const { personalMcpToken, auth } = useAuth();
  const activeToken = embedPersonalKey && personalMcpToken ? personalMcpToken : null;

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://qontext-core-333429242603.europe-west3.run.app';

  const mcpUrl = useMemo(
    () => mcpUrlOverride || buildMcpEndpointUrl(profile, origin),
    [mcpUrlOverride, profile, origin]
  );
  const cursorDeeplink = useMemo(() => {
    if (!activeToken) return buildCursorMcpDeeplinkFromUrl(mcpUrl);
    const configJson = JSON.stringify({
      url: mcpUrl,
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    const encoded = typeof btoa === 'function' ? btoa(configJson) : '';
    return `cursor://anysphere.cursor-deeplink/mcp/install?name=qontext-design&config=${encodeURIComponent(encoded)}`;
  }, [mcpUrl, activeToken]);
  const claudeCmd = useMemo(() => {
    const base = mcpUrlOverride
      ? `claude mcp add --transport http qontext-design ${mcpUrlOverride}`
      : buildClaudeMcpCommand(profile, origin);
    return activeToken ? `${base} --header "Authorization: Bearer ${activeToken}"` : base;
  }, [mcpUrlOverride, profile, origin, activeToken]);
  const codexCmd = useMemo(
    () =>
      mcpUrlOverride
        ? `codex mcp add qontext-design --url ${mcpUrlOverride}`
        : buildCodexMcpCommand(profile, origin),
    [mcpUrlOverride, profile, origin]
  );
  const antigravityJson = useMemo(() => {
    if (!activeToken) return buildAntigravityMcpConfigJson(mcpUrl);
    return JSON.stringify(
      {
        mcpServers: {
          'qontext-design': {
            url: mcpUrl,
            headers: { Authorization: `Bearer ${activeToken}` },
          },
        },
      },
      null,
      2
    );
  }, [mcpUrl, activeToken]);
  const mcpJson = useMemo(() => {
    if (!activeToken) {
      if (!mcpUrlOverride) return buildMcpConfigJson(profile, origin);
      return JSON.stringify(
        { mcpServers: { 'qontext-design': { type: 'http', url: mcpUrlOverride } } },
        null,
        2
      );
    }
    return JSON.stringify(
      {
        mcpServers: {
          'qontext-design': {
            type: 'http',
            url: mcpUrl,
            headers: { Authorization: `Bearer ${activeToken}` },
          },
        },
      },
      null,
      2
    );
  }, [mcpUrlOverride, profile, origin, mcpUrl, activeToken]);
  const cliCmd = useMemo(() => {
    const base = cliCommandOverride || buildAgentKitInstallCommand(profile, origin);
    return activeToken ? `export QONTEXT_API_KEY="${activeToken}"\n${base}` : base;
  }, [cliCommandOverride, profile, origin, activeToken]);

  const copyValue = (id: string, value: string, label: string) => {
    if (!value) return;
    if (onCopy) {
      onCopy(value, label);
    } else {
      void navigator.clipboard?.writeText(value);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const iconClass = compact ? 'w-6 h-6' : 'w-7 h-7';

  const clients: ClientTileSpec[] = [
    {
      id: 'cursor',
      label: 'Cursor',
      hint: compact ? 'Opens Cursor directly' : 'Opens Cursor directly with this MCP server preconfigured.',
      actionLabel: 'Add to Cursor',
      icon: <CursorLogo className={iconClass} />,
      value: mcpJson,
      copyLabel: 'Cursor MCP JSON',
      deeplink: cursorDeeplink,
    },
    {
      id: 'claude',
      label: 'Claude Code',
      hint: compact ? 'Run in project terminal' : 'Run in your project terminal to attach live brand tokens.',
      actionLabel: 'Copy command',
      icon: <ClaudeLogo className={iconClass} />,
      value: claudeCmd,
      copyLabel: 'Claude Code MCP command',
    },
    {
      id: 'codex',
      label: 'Codex',
      hint: compact ? 'Codex CLI & desktop' : 'Works with Codex CLI and the ChatGPT / Codex desktop app.',
      actionLabel: 'Copy command',
      icon: <OpenAiLogo className={iconClass} />,
      value: codexCmd,
      copyLabel: 'Codex MCP command',
    },
    {
      id: 'antigravity',
      label: 'Antigravity',
      hint: compact ? '~/.gemini/config/mcp_config.json' : 'Paste into ~/.gemini/config/mcp_config.json (or ... → MCP Servers).',
      actionLabel: 'Copy config',
      icon: <AntigravityLogo className={iconClass} />,
      value: antigravityJson,
      copyLabel: 'Antigravity mcp_config.json',
    },
    {
      id: 'higgsfield',
      label: 'Higgsfield',
      hint: compact ? 'Generative media MCP' : 'Connect brand colors, logos, and assets to Higgsfield generative media.',
      actionLabel: 'Copy config',
      icon: <HiggsfieldLogo className={iconClass} />,
      value: mcpJson,
      copyLabel: 'Higgsfield MCP config',
    },
    {
      id: 'mcp-json',
      label: 'MCP JSON',
      hint: compact ? 'Universal mcp.json' : 'Universal config for Windsurf, VS Code, Claude Desktop, and more.',
      actionLabel: 'Copy JSON',
      icon: <McpProtocolLogo className={iconClass} />,
      value: mcpJson,
      copyLabel: 'MCP JSON config',
    },
  ];

  const activeClient = clients.find((c) => c.id === selectedClient) ?? clients[1];

  const handleSelectTile = (client: ClientTileSpec) => {
    setSelectedClient(client.id);
    if (!client.deeplink) {
      copyValue(`tile-${client.id}`, client.value, client.copyLabel);
    }
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {(!hideHeader || showCliToggle) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!hideHeader && (
            <div>
              <div className={`${compact ? 'text-[13px]' : 'text-[14px]'} font-semibold text-[var(--foreground)] leading-snug`}>
                Connect an MCP Client
              </div>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
                Connect any AI tool via the {profile.master.brandName} MCP server URL.
              </p>
            </div>
          )}

          {showCliToggle && (
            <div
              className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[7px] p-[2px] gap-[2px]"
              role="tablist"
              aria-label="Connection mode"
            >
              {(
                [
                  ['mcp', 'Hosted MCP'],
                  ['cli', 'CLI & Hooks'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => setMode(id)}
                  className={`px-2.5 py-1 rounded-[5px] text-[11.5px] leading-[15px] transition-colors cursor-pointer ${
                    mode === id
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'mcp' ? (
        <div className={compact ? 'space-y-3' : 'space-y-4'}>
          {/* Qontext-native copyable-text-field */}
          <div
            data-slot="copyable-text-field"
            className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-1.5"
          >
            <code className="font-mono-code text-[12px] text-[var(--foreground)] truncate flex-1 min-w-0">
              {mcpUrl}
            </code>
            <button
              type="button"
              onClick={() => copyValue('mcp-url', mcpUrl, 'Hosted MCP URL')}
              aria-label="Copy MCP server URL"
              title="Copy MCP server URL"
              className="w-8 h-8 rounded-[6px] shrink-0 inline-flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--accent)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              {copiedId === 'mcp-url' ? (
                <Check className="w-4 h-4 text-[var(--success)]" strokeWidth={1.75} />
              ) : (
                <Copy className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-[var(--muted-foreground)]">
                Select your AI tool below for 1-click setup.
              </p>
              {personalMcpToken && (
                <button
                  type="button"
                  onClick={() => setEmbedPersonalKey((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[11.5px] px-2 py-0.5 rounded-[6px] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground)] hover:border-[var(--primary)]/50 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-3 h-3 text-[var(--primary-text)]" />
                  <span>
                    {embedPersonalKey
                      ? `${auth?.user?.displayName || 'Personal'} key included`
                      : 'OAuth 2.1 URL only'}
                  </span>
                </button>
              )}
            </div>

            {/* Qontext-native 6-column option-card-grid */}
            <div
              role="radiogroup"
              aria-label="MCP client"
              data-slot="option-card-grid"
              className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 ${compact ? 'gap-2' : 'gap-2.5'}`}
            >
              {clients.map((client) => {
                const isSelected = selectedClient === client.id;
                const justCopied = copiedId === `tile-${client.id}`;
                return (
                  <button
                    key={client.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    data-state={isSelected ? 'on' : 'off'}
                    data-slot="option-card-item"
                    onClick={() => handleSelectTile(client)}
                    className={`group relative flex flex-col items-center justify-center gap-2 rounded-[8px] border text-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                      compact ? 'p-3' : 'p-4'
                    } ${
                      isSelected
                        ? 'border-[var(--primary)] bg-[var(--primary)]/[0.06] shadow-[0_1px_4px_rgba(65,43,207,0.12)]'
                        : 'border-[var(--border)] bg-[var(--background)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/[0.04]'
                    }`}
                  >
                    {justCopied && (
                      <span className="absolute top-1.5 right-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-[var(--success)]/15 text-[var(--success)]">
                        <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                      </span>
                    )}
                    <div
                      className={`flex items-center justify-center text-[var(--foreground)] ${
                        compact ? 'w-8 h-8' : 'w-10 h-10'
                      }`}
                    >
                      {client.icon}
                    </div>
                    <span className="text-[12px] leading-[15px] font-medium text-[var(--foreground)]">
                      {justCopied ? 'Copied' : client.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected client 1-click command / deeplink tray */}
            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 truncate">
                  <span className="text-[12px] font-medium text-[var(--foreground)]">
                    {activeClient.label}
                  </span>
                  <span className="text-[11.5px] text-[var(--muted-foreground)] ml-1.5">
                    · {activeClient.hint}
                  </span>
                </div>

                {activeClient.deeplink ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyValue('active-cmd', activeClient.value, activeClient.copyLabel)}
                      aria-label="Copy Cursor MCP JSON"
                      title="Copy mcp.json"
                      className="h-7 px-2 rounded-[6px] border border-[var(--input)] bg-[var(--background)] text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {copiedId === 'active-cmd' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" strokeWidth={1.75} />
                      ) : (
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                      )}
                      <span>{copiedId === 'active-cmd' ? 'Copied' : 'JSON'}</span>
                    </button>
                    <a
                      href={activeClient.deeplink}
                      className="q-btn-primary inline-flex items-center gap-1.5 h-7 px-2.5 text-[11.5px] font-medium"
                    >
                      <span>{activeClient.actionLabel}</span>
                      <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                    </a>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => copyValue('active-cmd', activeClient.value, activeClient.copyLabel)}
                    className="q-btn-primary inline-flex items-center gap-1.5 h-7 px-2.5 text-[11.5px] font-medium cursor-pointer shrink-0"
                  >
                    {copiedId === 'active-cmd' || copiedId === `tile-${activeClient.id}` ? (
                      <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>
                      {copiedId === 'active-cmd' || copiedId === `tile-${activeClient.id}`
                        ? 'Copied'
                        : activeClient.actionLabel}
                    </span>
                  </button>
                )}
              </div>

              <pre className="m-0 rounded-[6px] bg-[var(--background)] border border-[var(--border)] px-2.5 py-2 font-mono-code text-[11.5px] leading-[17px] text-[var(--foreground)] overflow-x-auto whitespace-pre-wrap break-all">
                {activeClient.value}
              </pre>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[var(--muted-foreground)]">
              Writes <code className="font-mono-code text-[var(--foreground)]">DESIGN.md</code>,{' '}
              <code className="font-mono-code text-[var(--foreground)]">AGENTS.md</code>, and local compliance hooks.
            </span>
            <button
              type="button"
              onClick={() => copyValue('cli-cmd', cliCmd, 'Agent Kit install command')}
              className="q-btn-primary inline-flex items-center gap-1.5 h-7 px-2.5 text-[11.5px] font-medium cursor-pointer shrink-0"
            >
              {copiedId === 'cli-cmd' ? (
                <Check className="w-3.5 h-3.5" strokeWidth={2} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>{copiedId === 'cli-cmd' ? 'Copied' : 'Copy command'}</span>
            </button>
          </div>
          <pre className="m-0 rounded-[6px] bg-[var(--background)] border border-[var(--border)] px-2.5 py-2 font-mono-code text-[11.5px] leading-[17px] text-[var(--foreground)] overflow-x-auto whitespace-pre-wrap break-all">
            {cliCmd}
          </pre>
        </div>
      )}
    </div>
  );
}
