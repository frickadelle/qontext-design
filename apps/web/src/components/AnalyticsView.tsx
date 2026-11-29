import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Database,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import { QButton } from './QButton';

interface DecisionBreakdown {
  decision: string;
  calls: number;
  p50Ms: number;
  p95Ms: number;
}

interface ClientBreakdown {
  agentClient: string;
  calls: number;
}

interface DriftRuleBreakdown {
  ruleKey: string;
  violations: number;
}

interface HourlyBucket {
  hour: string;
  events: number;
  injections: number;
  blocks: number;
}

interface TelemetryEventRow {
  ts: string;
  company_id: string;
  event_type: string;
  agent_client: string;
  decision: string;
  tool_name: string;
  rule_key: string;
  latency_ms: number;
  token_matches: number;
}

interface AnalyticsResponse {
  companyId: string;
  windowHours: number;
  storageMode: 'clickhouse' | 'memory-fallback';
  queryMs: number;
  lastError: string | null;
  summary: {
    totalEvents: number;
    hookCalls: number;
    mcpCalls: number;
    driftViolations: number;
    injectionRatePct: number;
    hookP95Ms: number;
  };
  decisions: DecisionBreakdown[];
  clients: ClientBreakdown[];
  driftRules: DriftRuleBreakdown[];
  hourly: HourlyBucket[];
  recentEvents: TelemetryEventRow[];
}

interface AnalyticsViewProps {
  workspaceId: string;
}

const WORKSPACE_LABELS: Record<string, string> = {
  finn: 'FINN',
  bbh: 'Big Berlin Hack',
};

const WINDOW_OPTIONS = [
  { label: '6h', hours: 6 },
  { label: '24h', hours: 24 },
  { label: '7d', hours: 168 },
];

const CONNECT_SNIPPET = `printf '%s' 'https://<service>.europe-west4.gcp.clickhouse.cloud:8443' | \\
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud secrets versions add clickhouse-url --data-file=- --project=berlinhack26ber-4372
printf '%s' '<CLICKHOUSE_PASSWORD>' | \\
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud secrets versions add clickhouse-password --data-file=- --project=berlinhack26ber-4372`;

function decisionBadgeStyle(decision: string): string {
  if (decision === 'inject_context') {
    return 'bg-[#412bcf]/20 text-[#a5aeff] border-[#412bcf]/40';
  }
  if (decision === 'block' || decision === 'error') {
    return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  }
  if (decision === 'allow' || decision === 'ok') {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
  return 'bg-white/[0.06] text-[var(--ink-secondary)] border-[var(--border)]';
}

export function AnalyticsView({ workspaceId }: AnalyticsViewProps) {
  const [windowHours, setWindowHours] = useState<number>(24);
  const [eventFilter, setEventFilter] = useState<
    'all' | 'hook_classify' | 'mcp_tool_call' | 'drift_detected' | 'extract_job'
  >('all');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [simulating, setSimulating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const loadAnalytics = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/analytics/${encodeURIComponent(workspaceId)}?hours=${windowHours}`,
          { headers: { Accept: 'application/json' }, signal }
        );
        if (!res.ok) {
          throw new Error(`Analytics endpoint returned HTTP ${res.status}`);
        }
        const payload = (await res.json()) as AnalyticsResponse;
        if (!signal?.aborted) {
          setData(payload);
        }
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to reach /api/analytics');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [workspaceId, windowHours]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics]);

  const handleSimulateBurst = async () => {
    setSimulating(true);
    setError(null);
    try {
      const res = await fetch('/api/telemetry/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: workspaceId, count: 14, hours: windowHours }),
      });
      if (!res.ok) {
        throw new Error(`Simulate failed (HTTP ${res.status})`);
      }
      const payload = (await res.json()) as { analytics: AnalyticsResponse };
      setData(payload.analytics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  const handleCopySnippet = () => {
    void navigator.clipboard?.writeText(CONNECT_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const maxHourly = Math.max(1, ...(data?.hourly.map((h) => h.events) ?? [1]));
  const maxClient = Math.max(1, ...(data?.clients.map((c) => c.calls) ?? [1]));
  const maxDrift = Math.max(1, ...(data?.driftRules.map((d) => d.violations) ?? [1]));
  const filteredEvents = (data?.recentEvents ?? []).filter((ev) =>
    eventFilter === 'all' ? true : ev.event_type === eventFilter
  );

  const isClickHouseLive = data?.storageMode === 'clickhouse';
  const wsLabel = WORKSPACE_LABELS[workspaceId] ?? workspaceId;

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[var(--background)]">
      <div className="max-w-[1140px] mx-auto px-10 py-10">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[var(--foreground)]">
                Analytics
              </h1>
              <span className="text-[12px] px-2 py-0.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[var(--ink-secondary)]">
                {wsLabel}
              </span>
              {data && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[12px] px-2.5 py-0.5 rounded-full border ${
                    isClickHouseLive
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-200 border-amber-500/30'
                  }`}
                >
                  <Database className="w-3 h-3" />
                  <span>
                    {isClickHouseLive ? 'ClickHouse Cloud · Live' : 'Local Buffer · ClickHouse Ready'}
                  </span>
                  <span className="opacity-70 tabular-nums">({data.queryMs} ms)</span>
                </span>
              )}
            </div>
            <p className="text-[13.5px] text-[var(--muted-foreground)] mt-1">
              Real-time prompt-classifier hooks, MCP token calls, and design-drift telemetry.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-[8px] bg-[var(--card)] border border-[var(--border)] p-0.5">
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.hours}
                  type="button"
                  onClick={() => setWindowHours(opt.hours)}
                  className={`px-2.5 py-1 text-[12.5px] rounded-[6px] transition-colors cursor-pointer ${
                    windowHours === opt.hours
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <QButton variant="outline" onClick={() => void loadAnalytics()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </QButton>

            <QButton
              variant="primary"
              onClick={() => void handleSimulateBurst()}
              disabled={simulating}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{simulating ? 'Ingesting…' : 'Simulate Agent Burst'}</span>
            </QButton>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-[12px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
            {error}
            {typeof window !== 'undefined' &&
            (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') ? (
              <>
                {' '}— make sure <code className="font-mono">bun run infra/server.core.ts</code> is running on port 8080.
              </>
            ) : (
              ' — click Refresh to retry.'
            )}
          </div>
        )}

        {/* ClickHouse Cloud Connection Banner when running in local fallback */}
        {data && !isClickHouseLive && (
          <div className="mb-6 rounded-[12px] border border-[var(--border)] bg-[var(--card)]/70 p-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-[13px] text-[var(--ink-secondary)]">
                {data.lastError ? (
                  <>
                    <span className="font-medium text-amber-200">
                      ClickHouse Cloud temporarily unreachable.
                    </span>{' '}
                    Serving in-memory buffer ({data.lastError}). Click Refresh to reconnect.
                  </>
                ) : (
                  <>
                    <span className="font-medium text-[var(--foreground)]">ClickHouse Cloud not linked yet.</span>{' '}
                    Showing in-memory telemetry buffer. Add{' '}
                    <code className="font-mono text-[12px] text-[#a5aeff]">clickhouse-url</code> and{' '}
                    <code className="font-mono text-[12px] text-[#a5aeff]">clickhouse-password</code> in
                    GCP Secret Manager to persist events in ClickHouse MergeTree automatically.
                  </>
                )}
              </div>
              {!data.lastError && (
                <QButton variant="outline" onClick={() => setShowSetup((v) => !v)}>
                  {showSetup ? 'Hide setup' : 'Connect ClickHouse'}
                </QButton>
              )}
            </div>

            {showSetup && (
              <div className="mt-3 pt-3 border-t border-[var(--border)]">
                <div className="flex items-center justify-between mb-1.5 text-[12px] text-[var(--muted-foreground)]">
                  <span>Add ClickHouse Cloud credentials to Secret Manager (auto-creates table qontext_events):</span>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-3 rounded-[8px] bg-[var(--sidebar)] border border-[var(--border)] text-[12px] font-mono text-[var(--ink-secondary)] overflow-x-auto">
                  {CONNECT_SNIPPET}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-5">
            <div className="flex items-center justify-between text-[12.5px] text-[var(--muted-foreground)] mb-2">
              <span>Total Agent Events</span>
              <Activity className="w-4 h-4 text-[var(--primary-text)]" />
            </div>
            <div className="text-[26px] font-semibold tabular-nums text-[var(--foreground)]">
              {data ? data.summary.totalEvents.toLocaleString() : '—'}
            </div>
            <div className="text-[12px] text-[var(--muted-foreground)] mt-1 tabular-nums">
              {data ? `${data.summary.hookCalls} hooks · ${data.summary.mcpCalls} MCP calls` : 'Loading…'}
            </div>
          </div>

          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-5">
            <div className="flex items-center justify-between text-[12.5px] text-[var(--muted-foreground)] mb-2">
              <span>Context Injection Rate</span>
              <Sparkles className="w-4 h-4 text-[var(--primary-text)]" />
            </div>
            <div className="text-[26px] font-semibold tabular-nums text-[var(--foreground)]">
              {data ? `${data.summary.injectionRatePct}%` : '—'}
            </div>
            <div className="text-[12px] text-[var(--muted-foreground)] mt-1">
              UI prompts auto-enriched with brand tokens
            </div>
          </div>

          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-5">
            <div className="flex items-center justify-between text-[12.5px] text-[var(--muted-foreground)] mb-2">
              <span>Hook p95 Latency</span>
              <Zap className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-[26px] font-semibold tabular-nums text-[var(--foreground)]">
              {data ? `${data.summary.hookP95Ms} ms` : '—'}
            </div>
            <div className="text-[12px] text-emerald-400/80 mt-1">
              Target &lt; 200 ms · async telemetry write
            </div>
          </div>

          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-5">
            <div className="flex items-center justify-between text-[12.5px] text-[var(--muted-foreground)] mb-2">
              <span>Drift Violations Caught</span>
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-[26px] font-semibold tabular-nums text-[var(--foreground)]">
              {data ? data.summary.driftViolations.toLocaleString() : '—'}
            </div>
            <div className="text-[12px] text-[var(--muted-foreground)] mt-1">
              Off-brand tokens intercepted before ship
            </div>
          </div>
        </div>

        {/* Hourly Activity + Decisions */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
          <div className="lg:col-span-2 rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--foreground)]">Hourly Agent Activity</h2>
                <p className="text-[12.5px] text-[var(--muted-foreground)]">
                  Total events &amp; context injections per UTC hour
                </p>
              </div>
              <div className="flex items-center gap-4 text-[12px] text-[var(--muted-foreground)]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#232258] border border-[#363487]" />
                  <span>Total</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#412bcf]" />
                  <span>Injected</span>
                </span>
              </div>
            </div>

            {data && data.hourly.length > 0 ? (
              <>
                <div className="h-[168px] flex items-end gap-2.5 border-b border-[var(--border)] pb-0.5">
                  {data.hourly.map((bucket, idx) => {
                    const totalPct = Math.max(8, Math.round((bucket.events / maxHourly) * 100));
                    const injPct =
                      bucket.events > 0
                        ? Math.round((bucket.injections / bucket.events) * 100)
                        : 0;
                    return (
                      <div
                        key={`${bucket.hour}-${idx}`}
                        className="flex-1 h-full flex flex-col justify-end items-center group"
                        title={`${bucket.hour}: ${bucket.events} events (${bucket.injections} injected, ${bucket.blocks} blocked)`}
                      >
                        <div
                          className="w-full max-w-[42px] rounded-t-[6px] bg-[#232258] border border-[#363487]/70 overflow-hidden flex flex-col justify-end transition-all"
                          style={{ height: `${totalPct}%` }}
                        >
                          {injPct > 0 && (
                            <div
                              className="w-full bg-[#412bcf]"
                              style={{ height: `${injPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2.5 mt-2 text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {data.hourly.map((bucket, idx) => (
                    <div key={`${bucket.hour}-${idx}`} className="flex-1 text-center truncate">
                      {bucket.hour}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="h-[168px] flex items-center justify-center text-[13px] text-[var(--muted-foreground)]">
                No events recorded in this window yet.
              </div>
            )}
          </div>

          {/* Hook Decision Breakdown */}
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-6">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Hook Decisions</h2>
            <p className="text-[12.5px] text-[var(--muted-foreground)] mb-4">Volume &amp; p95 latency per outcome</p>

            <div className="space-y-3">
              {(data?.decisions ?? []).map((item) => {
                const pct =
                  data && data.summary.hookCalls > 0
                    ? Math.round((item.calls / data.summary.hookCalls) * 100)
                    : 0;
                return (
                  <div key={item.decision} className="rounded-[10px] bg-[var(--card)]/70 border border-[rgba(237,237,237,0.06)] p-3">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span
                        className={`text-[11.5px] font-medium px-2 py-0.5 rounded-[5px] border ${decisionBadgeStyle(
                          item.decision
                        )}`}
                      >
                        {item.decision}
                      </span>
                      <span className="text-[12.5px] text-[var(--foreground)] tabular-nums font-medium">
                        {item.calls} <span className="text-[var(--muted-foreground)]">({pct}%)</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] text-[var(--muted-foreground)] tabular-nums">
                      <span>p50: {item.p50Ms} ms</span>
                      <span>p95: {item.p95Ms} ms</span>
                    </div>
                  </div>
                );
              })}
              {data && data.decisions.length === 0 && (
                <div className="text-[13px] text-[var(--muted-foreground)]">No hook calls yet.</div>
              )}
            </div>
          </div>
        </div>

        {/* Clients + Drift Hotspots */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-6">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Active Agent Clients</h2>
            <p className="text-[12.5px] text-[var(--muted-foreground)] mb-4">MCP &amp; hook traffic by coding agent</p>
            <div className="space-y-3">
              {(data?.clients ?? []).map((client) => (
                <div key={client.agentClient}>
                  <div className="flex items-center justify-between text-[13px] mb-1">
                    <span className="text-[#e4e4e7] font-mono text-[12.5px]">
                      {client.agentClient}
                    </span>
                    <span className="text-[var(--muted-foreground)] tabular-nums">{client.calls} calls</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--secondary)] overflow-hidden">
                    <div
                      className="h-full bg-[#412bcf] rounded-full"
                      style={{ width: `${Math.max(6, Math.round((client.calls / maxClient) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-6">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Top Design-Drift Rules</h2>
            <p className="text-[12.5px] text-[var(--muted-foreground)] mb-4">Most frequent brand-token violations caught</p>
            <div className="space-y-3">
              {(data?.driftRules ?? []).map((rule) => (
                <div key={rule.ruleKey}>
                  <div className="flex items-center justify-between text-[13px] mb-1">
                    <span className="text-[#e4e4e7] font-mono text-[12.5px]">{rule.ruleKey}</span>
                    <span className="text-rose-300 tabular-nums">{rule.violations}x</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--secondary)] overflow-hidden">
                    <div
                      className="h-full bg-rose-500/80 rounded-full"
                      style={{
                        width: `${Math.max(8, Math.round((rule.violations / maxDrift) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
              {data && data.driftRules.length === 0 && (
                <div className="text-[13px] text-[var(--muted-foreground)]">No drift violations detected.</div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Events Table */}
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border)] flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--foreground)]">Recent Event Stream</h2>
              <p className="text-[12.5px] text-[var(--muted-foreground)]">
                Latest rows from <code className="font-mono">qontext_events</code>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'hook_classify', label: 'Hooks' },
                  { id: 'mcp_tool_call', label: 'MCP' },
                  { id: 'drift_detected', label: 'Drift' },
                  { id: 'extract_job', label: 'Extract' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEventFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-[6px] text-[12px] transition-colors cursor-pointer ${
                    eventFilter === tab.id
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-[12px] text-[var(--muted-foreground)] bg-[var(--card)]/40">
                  <th className="py-2.5 px-5 font-medium">Timestamp (UTC)</th>
                  <th className="py-2.5 px-4 font-medium">Event</th>
                  <th className="py-2.5 px-4 font-medium">Client</th>
                  <th className="py-2.5 px-4 font-medium">Decision</th>
                  <th className="py-2.5 px-4 font-medium">Tool / Rule</th>
                  <th className="py-2.5 px-5 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredEvents.map((ev, idx) => (
                  <tr key={`${ev.ts}-${idx}`} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-5 font-mono text-[12px] text-[var(--muted-foreground)] whitespace-nowrap">
                      {ev.ts}
                    </td>
                    <td className="py-2.5 px-4 text-[#e4e4e7] font-mono text-[12px]">
                      {ev.event_type}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--ink-secondary)]">{ev.agent_client}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-[11.5px] font-medium px-2 py-0.5 rounded-[5px] border ${decisionBadgeStyle(
                          ev.decision
                        )}`}
                      >
                        {ev.decision}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[12px] text-[var(--muted-foreground)]">
                      {ev.tool_name || ev.rule_key || '—'}
                    </td>
                    <td className="py-2.5 px-5 text-right tabular-nums text-[var(--ink-secondary)]">
                      {ev.latency_ms} ms
                    </td>
                  </tr>
                ))}
                {filteredEvents.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--muted-foreground)]">
                      No matching events yet. Click &ldquo;Simulate Agent Burst&rdquo; to ingest sample telemetry.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AnalyticsView;
