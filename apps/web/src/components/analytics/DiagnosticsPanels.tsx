import { AlertTriangle, CheckCircle2, Palette } from 'lucide-react';
import {
  formatShortTime,
  isHexColor,
  type AnalyticsResponse,
} from './types';

interface DiagnosticsPanelsProps {
  data: AnalyticsResponse;
  brandNames: Record<string, string>;
  onSelectBrand: (brandId: string) => void;
  onJumpToStream: (filter: 'drift_detected' | 'errors', query?: string) => void;
}

export function DiagnosticsPanels({
  data,
  brandNames,
  onSelectBrand,
  onJumpToStream,
}: DiagnosticsPanelsProps) {
  const maxOffender = Math.max(1, ...data.topOffenders.map((o) => o.violations));
  const maxHourly = Math.max(1, ...data.hourly.map((h) => h.events));
  const labelFor = (id: string) => brandNames[id] || id;
  const legacyDriftOmitted = data.summary.legacyDriftOmitted ?? 0;
  const legacyErrorsOmitted = data.summary.legacyErrorsOmitted ?? 0;
  const hourCount = data.hourly.length;
  const hourLabelStep = hourCount > 7 ? Math.ceil(hourCount / 6) : 1;

  return (
    <div className="space-y-5">
      {/* Row 1: Root-Cause Drift & Failure Hotspots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Offending Values */}
        <section className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[var(--foreground)] flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--primary-text)]" strokeWidth={1.6} />
                <span>Top Offending Values</span>
              </h2>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
                Exact off-brand colors, fonts, or copy caught by hooks and MCP checks
              </p>
            </div>
            {data.summary.driftViolations > 0 && (
              <button
                type="button"
                onClick={() => onJumpToStream('drift_detected')}
                className="text-[12px] text-[var(--primary-text)] hover:underline cursor-pointer shrink-0"
              >
                Inspect all
              </button>
            )}
          </div>

          {data.topOffenders.length > 0 ? (
            <div className="space-y-3">
              {data.topOffenders.map((item, idx) => {
                const pct = Math.max(8, Math.round((item.violations / maxOffender) * 100));
                const hasValue = item.offendingValue.length > 0;
                return (
                  <button
                    key={`${item.ruleKey}-${item.offendingValue}-${idx}`}
                    type="button"
                    onClick={() =>
                      onJumpToStream('drift_detected', item.offendingValue || item.ruleKey)
                    }
                    className="w-full text-left rounded-[9px] border border-[var(--border)] bg-[var(--card)]/70 hover:bg-[var(--secondary)]/60 px-3.5 py-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        {hasValue && isHexColor(item.offendingValue) && (
                          <span
                            className="w-3.5 h-3.5 rounded-[4px] border border-[var(--input)] shrink-0"
                            style={{ backgroundColor: item.offendingValue }}
                            title={item.offendingValue}
                          />
                        )}
                        <span className="font-mono text-[12.5px] font-medium text-[var(--foreground)] truncate">
                          {hasValue ? item.offendingValue : item.ruleKey}
                        </span>
                      </div>
                      <span className="font-mono text-[12px] font-semibold text-[var(--destructive)] tabular-nums shrink-0">
                        {item.violations}×
                      </span>
                    </div>

                    {item.expectedValue && (
                      <div className="text-[12px] text-[var(--success)] font-mono truncate mb-1.5">
                        → {item.expectedValue}
                      </div>
                    )}

                    <div className="w-full h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden mb-1.5">
                      <div
                        className="h-full rounded-full bg-[var(--destructive)]/75"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted-foreground)]">
                      <span className="font-mono truncate">
                        {item.ruleKey}
                        {item.sampleFile ? ` · ${item.sampleFile}` : ''}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {data.companyId === 'all' ? `${labelFor(item.sampleCompany)} · ` : ''}
                        {formatShortTime(item.lastSeen)}
                      </span>
                    </div>
                  </button>
                );
              })}
              {legacyDriftOmitted > 0 && (
                <div className="pt-1 text-[11.5px] text-[var(--muted-foreground)]">
                  +{legacyDriftOmitted.toLocaleString()} pre-upgrade drift rows without stored token values omitted
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[9px] border border-dashed border-[var(--border)] py-8 px-4 text-center">
              <CheckCircle2 className="w-5 h-5 text-[var(--success)] mx-auto mb-2" strokeWidth={1.6} />
              <div className="text-[13px] font-medium text-[var(--foreground)]">
                {legacyDriftOmitted > 0
                  ? 'No token-level drift values captured in this window'
                  : 'No design drift caught in this window'}
              </div>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-1">
                {legacyDriftOmitted > 0
                  ? `${legacyDriftOmitted.toLocaleString()} earlier rows were recorded before value-level drift logging.`
                  : 'When an agent uses an off-brand color, font, or voice rule, the exact offending value and fix appear here.'}
              </p>
            </div>
          )}
        </section>

        {/* Failure & Error Hotspots */}
        <section className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[var(--foreground)] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[var(--destructive)]" strokeWidth={1.6} />
                <span>Failures &amp; Extraction Errors</span>
              </h2>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
                Why crawls, MCP tools, or stop-gate escalations failed — grouped by root cause
              </p>
            </div>
            {data.summary.totalErrors > 0 && (
              <button
                type="button"
                onClick={() => onJumpToStream('errors')}
                className="text-[12px] text-[var(--primary-text)] hover:underline cursor-pointer shrink-0"
              >
                Error log
              </button>
            )}
          </div>

          {data.failureHotspots.length > 0 ? (
            <div className="space-y-3">
              {data.failureHotspots.map((err, idx) => (
                <button
                  key={`${err.eventType}-${err.toolName}-${err.ruleKey}-${idx}`}
                  type="button"
                  onClick={() =>
                    onJumpToStream('errors', err.errorMessage || err.toolName || err.ruleKey)
                  }
                  className="w-full text-left rounded-[9px] border border-[var(--destructive)]/25 bg-[var(--destructive)]/[0.04] hover:bg-[var(--destructive)]/[0.08] px-3.5 py-2.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[12px] font-semibold text-[var(--foreground)] truncate">
                        {err.toolName || err.eventType}
                      </span>
                      {err.ruleKey && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--destructive)]/12 text-[var(--destructive)] shrink-0">
                          {err.ruleKey}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[12px] font-semibold text-[var(--destructive)] tabular-nums shrink-0">
                      {err.count}×
                    </span>
                  </div>

                  <p className="text-[12.5px] text-[var(--ink-secondary)] line-clamp-2 mb-1.5">
                    {err.errorMessage || err.ruleKey || 'Error recorded'}
                  </p>

                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted-foreground)]">
                    <span className="font-mono truncate">
                      {err.sampleTarget || err.eventType}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {data.companyId === 'all' ? `${labelFor(err.sampleCompany)} · ` : ''}
                      {formatShortTime(err.lastSeen)}
                    </span>
                  </div>
                </button>
              ))}
              {legacyErrorsOmitted > 0 && (
                <div className="pt-1 text-[11.5px] text-[var(--muted-foreground)]">
                  +{legacyErrorsOmitted.toLocaleString()} pre-upgrade rows without error details omitted
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[9px] border border-dashed border-[var(--border)] py-8 px-4 text-center">
              <CheckCircle2 className="w-5 h-5 text-[var(--success)] mx-auto mb-2" strokeWidth={1.6} />
              <div className="text-[13px] font-medium text-[var(--foreground)]">
                Zero failures in this window
              </div>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-1">
                {legacyErrorsOmitted > 0
                  ? `No diagnostic failures recorded (${legacyErrorsOmitted.toLocaleString()} pre-upgrade rows omitted).`
                  : 'All extraction jobs, MCP calls, and stop-gate checks completed without errors.'}
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Hourly Activity Timeline + Tool & Extractor Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <section className="lg:col-span-3 rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[var(--foreground)]">
                Activity, Blocks &amp; Errors Over Time
              </h2>
              <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
                Hourly UTC buckets · hover any bar for exact breakdown
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11.5px] text-[var(--muted-foreground)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-[2px] bg-[var(--secondary)] border border-[var(--input)]" />
                Total
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-[2px] bg-[var(--primary)]" />
                Injected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-[2px] bg-[var(--warning)]" />
                Blocked
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-[2px] bg-[var(--destructive)]" />
                Error
              </span>
            </div>
          </div>

          {data.hourly.length > 0 ? (
            <>
              <div className="h-[164px] flex items-end gap-1.5 border-b border-[var(--border)]">
                {data.hourly.map((bucket, idx) => {
                  const totalPct = Math.max(8, Math.round((bucket.events / maxHourly) * 100));
                  const errPct = bucket.events > 0 ? Math.round((bucket.errors / bucket.events) * 100) : 0;
                  const blockPct = bucket.events > 0 ? Math.round((bucket.blocks / bucket.events) * 100) : 0;
                  const injPct =
                    bucket.events > 0
                      ? Math.min(100 - errPct - blockPct, Math.round((bucket.injections / bucket.events) * 100))
                      : 0;
                  return (
                    <div
                      key={`${bucket.hour}-${idx}`}
                      className="flex-1 h-full flex flex-col justify-end items-center"
                      title={`${bucket.hour} UTC: ${bucket.events} events · ${bucket.injections} injected · ${bucket.blocks} blocked · ${bucket.errors} errors`}
                    >
                      <div
                        className="w-full max-w-[34px] rounded-t-[4px] bg-[var(--secondary)] border border-[var(--border)] border-b-0 overflow-hidden flex flex-col justify-end"
                        style={{ height: `${totalPct}%` }}
                      >
                        {errPct > 0 && (
                          <div className="w-full bg-[var(--destructive)]" style={{ height: `${errPct}%` }} />
                        )}
                        {blockPct > 0 && (
                          <div className="w-full bg-[var(--warning)]" style={{ height: `${blockPct}%` }} />
                        )}
                        {injPct > 0 && (
                          <div className="w-full bg-[var(--primary)]" style={{ height: `${injPct}%` }} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-1.5 mt-2 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {data.hourly.map((bucket, idx) => {
                  const isEdge = idx === 0 || idx === hourCount - 1;
                  const nearEnd =
                    hourCount > 7 &&
                    idx >= hourCount - Math.max(1, Math.floor(hourLabelStep / 2)) &&
                    idx !== hourCount - 1;
                  const showLabel = isEdge || (!nearEnd && idx % hourLabelStep === 0);
                  return (
                    <div
                      key={`${bucket.hour}-${idx}`}
                      className="flex-1 text-center whitespace-nowrap overflow-visible"
                    >
                      {showLabel ? bucket.hour : ''}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="h-[164px] flex items-center justify-center text-[13px] text-[var(--muted-foreground)]">
              No real events recorded in this window yet.
            </div>
          )}
        </section>

        {/* Tool & Extractor Health */}
        <section className="lg:col-span-2 rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-5">
          <h2 className="text-[14.5px] font-semibold text-[var(--foreground)] mb-0.5">
            Tool &amp; Extractor Health
          </h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mb-3.5">
            Calls, failure rate, and p95 latency per operation
          </p>

          {data.toolBreakdown.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[11px] text-[var(--muted-foreground)]">
                    <th className="py-2 pr-2 font-medium">Operation</th>
                    <th className="py-2 px-2 font-medium text-right">Calls</th>
                    <th className="py-2 px-2 font-medium text-right">Err</th>
                    <th className="py-2 pl-2 font-medium text-right">p95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.toolBreakdown.map((row) => (
                    <tr key={`${row.eventType}-${row.toolName}`}>
                      <td className="py-2 pr-2">
                        <div className="font-mono text-[12px] text-[var(--foreground)] truncate max-w-[165px]">
                          {row.toolName}
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {row.eventType}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                        {row.calls}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums ${
                          row.errors > 0
                            ? 'text-[var(--destructive)] font-semibold'
                            : 'text-[var(--muted-foreground)]'
                        }`}
                      >
                        {row.errors}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--muted-foreground)]">
                        {row.p95Ms >= 1000
                          ? `${(row.p95Ms / 1000).toFixed(1)}s`
                          : `${row.p95Ms}ms`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-[12.5px] text-[var(--muted-foreground)]">
              No tool or extractor calls in this window.
            </div>
          )}

          {data.companyId === 'all' && data.brands.length > 1 && (
            <div className="mt-4 pt-3.5 border-t border-[var(--border)]">
              <div className="text-[11.5px] text-[var(--muted-foreground)] mb-2">
                Active brands (click to scope):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {data.brands.slice(0, 6).map((b) => (
                  <button
                    key={b.companyId}
                    type="button"
                    onClick={() => onSelectBrand(b.companyId)}
                    className="text-[11.5px] px-2 py-0.5 rounded-[6px] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] cursor-pointer transition-colors"
                  >
                    {labelFor(b.companyId)}{' '}
                    <span className="font-mono text-[var(--muted-foreground)]">({b.events})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
