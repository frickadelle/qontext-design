import { useCallback, useEffect, useMemo, useState } from 'react';
import { Database, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { QButton } from './QButton';
import { DiagnosticsPanels } from './analytics/DiagnosticsPanels';
import { EventStreamPanel, type StreamFilter } from './analytics/EventStreamPanel';
import {
  decisionToneClass,
  formatShortTime,
  type AnalyticsResponse,
  type BrandOption,
  type TelemetryEventRow,
} from './analytics/types';

interface AnalyticsViewProps {
  workspaceId: string;
  brandName?: string;
}

const WINDOW_OPTIONS = [
  { label: '6h', hours: 6 },
  { label: '24h', hours: 24 },
  { label: '7d', hours: 168 },
  { label: '30d', hours: 720 },
];

type AnalyticsTab = 'diagnostics' | 'stream' | 'brands';

export function AnalyticsView({ workspaceId, brandName }: AnalyticsViewProps) {
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [windowHours, setWindowHours] = useState<number>(168);
  const [includeSimulated, setIncludeSimulated] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('diagnostics');
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedEvent, setSelectedEvent] = useState<TelemetryEventRow | null>(null);
  const [brandCatalog, setBrandCatalog] = useState<BrandOption[]>([]);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/brands', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { brands?: { id: string; brandName?: string; name?: string }[] } | null) => {
        if (!active || !payload?.brands) return;
        setBrandCatalog(
          payload.brands.map((b) => ({
            id: b.id,
            name: b.brandName || b.name || b.id,
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadAnalytics = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          hours: String(windowHours),
          ...(includeSimulated ? { includeSimulated: '1' } : {}),
        });
        const res = await fetch(
          `/api/analytics/${encodeURIComponent(selectedBrand)}?${qs.toString()}`,
          { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal }
        );
        if (!res.ok) {
          if (res.status === 401) {
            throw new Error('Authentication required (HTTP 401) — sign in via Vonage 2FA and retry.');
          }
          throw new Error(`Analytics endpoint returned HTTP ${res.status}`);
        }
        const payload = (await res.json()) as AnalyticsResponse;
        if (!signal?.aborted) {
          setData(payload);
          setSelectedEvent(null);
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
    [selectedBrand, windowHours, includeSimulated]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics]);

  const brandNames = useMemo(() => {
    const map: Record<string, string> = {
      all: 'All brands',
      finn: 'FINN',
      bbh: 'Big Berlin Hack',
      onboarding: 'Onboarding',
    };
    for (const b of brandCatalog) {
      map[b.id] = b.name;
    }
    if (workspaceId && brandName) {
      map[workspaceId] = brandName;
    }
    return map;
  }, [brandCatalog, workspaceId, brandName]);

  const brandOptions = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; events?: number }>();
    for (const b of brandCatalog) {
      seen.set(b.id, { id: b.id, name: b.name });
    }
    if (workspaceId && !seen.has(workspaceId)) {
      seen.set(workspaceId, { id: workspaceId, name: brandNames[workspaceId] || workspaceId });
    }
    for (const row of data?.brands ?? []) {
      const existing = seen.get(row.companyId);
      seen.set(row.companyId, {
        id: row.companyId,
        name: existing?.name || brandNames[row.companyId] || row.companyId,
        events: row.events,
      });
    }
    return [...seen.values()].sort((a, b) => (b.events ?? 0) - (a.events ?? 0) || a.name.localeCompare(b.name));
  }, [brandCatalog, data?.brands, workspaceId, brandNames]);

  const handleJumpToStream = (filter: 'drift_detected' | 'errors', query = '') => {
    setStreamFilter(filter);
    setSearchQuery(query);
    setActiveTab('stream');
  };

  const handleSelectBrand = (brandId: string) => {
    setSelectedBrand(brandId);
    setActiveTab('diagnostics');
  };

  const isClickHouseLive = data?.storageMode === 'clickhouse';
  const summary = data?.summary;
  const maxClient = Math.max(1, ...(data?.clients.map((c) => c.calls) ?? [1]));

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[var(--background)]">
      <div className="max-w-[1140px] mx-auto px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[var(--foreground)]">
                Analytics
              </h1>
              {data && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11.5px] px-2.5 py-0.5 rounded-full border ${
                    isClickHouseLive
                      ? 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/25'
                      : 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/25'
                  }`}
                >
                  <Database className="w-3 h-3" />
                  <span>{isClickHouseLive ? 'ClickHouse Live' : 'Memory Buffer'}</span>
                  <span className="opacity-75 tabular-nums">({data.queryMs} ms)</span>
                </span>
              )}
              {data && (data.simulatedExcluded > 0 || includeSimulated) && (
                <button
                  type="button"
                  onClick={() => setIncludeSimulated((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[11.5px] px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer transition-colors"
                  title="Simulated demo bursts are hidden by default so metrics reflect real traffic only"
                >
                  {includeSimulated ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  <span>
                    {includeSimulated
                      ? 'Showing simulated rows'
                      : `${data.simulatedExcluded} simulated hidden`}
                  </span>
                </button>
              )}
            </div>
            <p className="text-[13px] text-[var(--muted-foreground)] mt-1">
              Real brand-drift root causes, extraction failures, and MCP/hook telemetry across all brands.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter analytics by brand"
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className="h-8 px-2.5 rounded-[8px] bg-[var(--card)] border border-[var(--border)] text-[12.5px] text-[var(--foreground)] cursor-pointer focus:outline-none focus:border-[var(--primary)]"
            >
              <option value="all">All brands</option>
              {brandOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {typeof b.events === 'number' && b.events > 0 ? ` (${b.events})` : ''}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-[8px] bg-[var(--card)] border border-[var(--border)] p-0.5">
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.hours}
                  type="button"
                  onClick={() => setWindowHours(opt.hours)}
                  className={`px-2.5 py-1 text-[12px] rounded-[6px] transition-colors cursor-pointer ${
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
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.6} />
              <span>Refresh</span>
            </QButton>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-[10px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-[13px] text-[var(--destructive)]">
            {error}
          </div>
        )}

        {!error && data?.storageMode === 'memory-fallback' && data.lastError && (
          <div className="mb-5 rounded-[10px] border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-4 py-3 text-[12.5px] text-[var(--foreground)]">
            <span className="font-medium text-[var(--warning)]">ClickHouse unavailable (serving Memory Buffer):</span>{' '}
            <span className="font-mono text-[12px] text-[var(--muted-foreground)]">{data.lastError}</span>
          </div>
        )}

        {/* 4 Reconciled Diagnostic KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)]/55 p-4">
            <div className="text-[12px] text-[var(--muted-foreground)] mb-1.5">
              Drift violations caught
            </div>
            <div className="text-[26px] leading-none font-semibold tabular-nums text-[var(--foreground)]">
              {summary ? summary.driftViolations.toLocaleString() : '—'}
            </div>
            <div className="text-[11.5px] text-[var(--muted-foreground)] mt-2 truncate">
              {data?.topOffenders[0]
                ? `Top: ${data.topOffenders[0].offendingValue} (${data.topOffenders[0].violations}×)`
                : data?.driftRules[0]
                  ? `Top rule: ${data.driftRules[0].ruleKey} (${data.driftRules[0].violations}×)`
                  : 'No off-brand tokens caught'}
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)]/55 p-4">
            <div className="text-[12px] text-[var(--muted-foreground)] mb-1.5">
              Errors &amp; escalations
            </div>
            <div
              className={`text-[26px] leading-none font-semibold tabular-nums ${
                summary && summary.totalErrors > 0
                  ? 'text-[var(--destructive)]'
                  : 'text-[var(--success)]'
              }`}
            >
              {summary ? summary.totalErrors.toLocaleString() : '—'}
            </div>
            <div className="text-[11.5px] text-[var(--muted-foreground)] mt-2 tabular-nums truncate">
              {summary
                ? `${summary.extractErrors} extract · ${summary.mcpErrors ?? 0} MCP · ${summary.escalations} stop-gate`
                : 'Loading…'}
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)]/55 p-4">
            <div className="text-[12px] text-[var(--muted-foreground)] mb-1.5">
              Self-heal &amp; hook p95
            </div>
            <div className="text-[26px] leading-none font-semibold tabular-nums text-[var(--foreground)]">
              {summary
                ? summary.selfHealRatePct !== null
                  ? `${summary.selfHealRatePct}%`
                  : summary.hookCalls > 0
                    ? `${summary.hookP95Ms} ms`
                    : '—'
                : '—'}
            </div>
            <div className="text-[11.5px] text-[var(--muted-foreground)] mt-2 tabular-nums">
              {summary
                ? summary.selfHealRatePct !== null
                  ? `Sessions fixed before stop · p95 ${summary.hookP95Ms} ms`
                  : summary.hookCalls > 0
                    ? `${summary.injectionRatePct}% injected · ${summary.hookCalls} hooks`
                    : 'No hook sessions recorded yet'
                : 'Loading…'}
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)]/55 p-4">
            <div className="text-[12px] text-[var(--muted-foreground)] mb-1.5">
              Real events tracked
            </div>
            <div className="text-[26px] leading-none font-semibold tabular-nums text-[var(--foreground)]">
              {summary ? summary.totalEvents.toLocaleString() : '—'}
            </div>
            <div className="text-[11.5px] text-[var(--muted-foreground)] mt-2 tabular-nums truncate">
              {summary
                ? [
                    summary.mcpCalls > 0 ? `${summary.mcpCalls} MCP` : null,
                    summary.driftViolations > 0 ? `${summary.driftViolations} drift` : null,
                    summary.extractJobs > 0 ? `${summary.extractJobs} extracts` : null,
                    summary.hookCalls + summary.stopGateCalls > 0
                      ? `${summary.hookCalls + summary.stopGateCalls} hooks`
                      : null,
                    summary.webActions > 0 ? `${summary.webActions} web` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No events recorded'
                : 'Loading…'}
            </div>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] mb-5">
          {(
            [
              { id: 'diagnostics', label: 'Root-cause diagnostics' },
              {
                id: 'stream',
                label: `Event stream${data ? ` (${data.recentEvents.length})` : ''}`,
              },
              {
                id: 'brands',
                label: `Brands & clients${data ? ` (${data.brands.length})` : ''}`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-[13px] border-b-2 -mb-px transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-[var(--primary)] text-[var(--foreground)] font-medium'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Diagnostics */}
        {activeTab === 'diagnostics' && data && (
          <DiagnosticsPanels
            data={data}
            brandNames={brandNames}
            onSelectBrand={handleSelectBrand}
            onJumpToStream={handleJumpToStream}
          />
        )}

        {/* Tab 2: Event Stream */}
        {activeTab === 'stream' && data && (
          <EventStreamPanel
            events={data.recentEvents}
            brandNames={brandNames}
            filter={streamFilter}
            onFilterChange={setStreamFilter}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedEvent={selectedEvent}
            onSelectEvent={setSelectedEvent}
          />
        )}

        {/* Tab 3: Brands & Clients */}
        {activeTab === 'brands' && data && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="lg:col-span-2 rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[var(--border)]">
                <h2 className="text-[14.5px] font-semibold text-[var(--foreground)]">
                  Telemetry by Brand
                </h2>
                <p className="text-[12px] text-[var(--muted-foreground)]">
                  Click any brand to scope diagnostics to that brand
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[11.5px] text-[var(--muted-foreground)] bg-[var(--card)]/50">
                      <th className="py-2.5 px-4 font-medium">Brand</th>
                      <th className="py-2.5 px-3 font-medium text-right">Events</th>
                      <th className="py-2.5 px-3 font-medium text-right">MCP</th>
                      <th className="py-2.5 px-3 font-medium text-right">Drift</th>
                      <th className="py-2.5 px-3 font-medium text-right">Errors</th>
                      <th className="py-2.5 px-4 font-medium text-right">Last seen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.brands.map((b) => (
                      <tr
                        key={b.companyId}
                        onClick={() => handleSelectBrand(b.companyId)}
                        className="cursor-pointer hover:bg-[var(--secondary)]/55 transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-[var(--foreground)]">
                            {brandNames[b.companyId] || b.companyId}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                            {b.companyId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--foreground)]">
                          {b.events}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                          {b.mcpCalls}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--warning)]">
                          {b.driftViolations}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                            b.errors > 0
                              ? 'text-[var(--destructive)] font-semibold'
                              : 'text-[var(--muted-foreground)]'
                          }`}
                        >
                          {b.errors}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-[11.5px] text-[var(--muted-foreground)] tabular-nums">
                          {formatShortTime(b.lastSeen)}
                        </td>
                      </tr>
                    ))}
                    {data.brands.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[var(--muted-foreground)]">
                          No brand telemetry recorded in this window.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="space-y-4">
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-5">
                <h2 className="text-[14.5px] font-semibold text-[var(--foreground)] mb-0.5">
                  Active Clients
                </h2>
                <p className="text-[12px] text-[var(--muted-foreground)] mb-3.5">
                  Traffic by coding agent or app client
                </p>
                <div className="space-y-3">
                  {data.clients.map((c) => (
                    <div key={c.agentClient}>
                      <div className="flex items-center justify-between text-[12.5px] mb-1">
                        <span className="font-mono text-[var(--foreground)]">{c.agentClient}</span>
                        <span className="font-mono text-[var(--muted-foreground)] tabular-nums">
                          {c.calls}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--primary)]"
                          style={{ width: `${Math.max(6, Math.round((c.calls / maxClient) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {data.clients.length === 0 && (
                    <div className="text-[12.5px] text-[var(--muted-foreground)]">
                      No client traffic in this window.
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-5">
                <h2 className="text-[14.5px] font-semibold text-[var(--foreground)] mb-0.5">
                  Hook &amp; Stop-Gate Decisions
                </h2>
                <p className="text-[12px] text-[var(--muted-foreground)] mb-3.5">
                  Latency and volume per decision
                </p>
                <div className="space-y-2.5">
                  {data.decisions.map((item) => (
                    <div
                      key={item.decision}
                      className="rounded-[8px] border border-[var(--border)] bg-[var(--card)] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-[4px] border ${decisionToneClass(
                            item.decision
                          )}`}
                        >
                          {item.decision}
                        </span>
                        <span className="font-mono text-[12px] font-medium tabular-nums text-[var(--foreground)]">
                          {item.calls}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                        <span>p50 {item.p50Ms} ms</span>
                        <span>p95 {item.p95Ms} ms</span>
                      </div>
                    </div>
                  ))}
                  {data.decisions.length === 0 && (
                    <div className="text-[12.5px] text-[var(--muted-foreground)]">
                      No hook decisions recorded in this window.
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default AnalyticsView;
