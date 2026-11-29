import { Search, X } from 'lucide-react';
import {
  decisionToneClass,
  formatShortTime,
  isHexColor,
  type TelemetryEventRow,
} from './types';

export type StreamFilter =
  | 'all'
  | 'drift_detected'
  | 'errors'
  | 'hooks'
  | 'mcp_tool_call'
  | 'extract_job'
  | 'web_action';

interface EventStreamPanelProps {
  events: TelemetryEventRow[];
  brandNames: Record<string, string>;
  filter: StreamFilter;
  onFilterChange: (next: StreamFilter) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedEvent: TelemetryEventRow | null;
  onSelectEvent: (ev: TelemetryEventRow | null) => void;
}

const FILTER_TABS: { id: StreamFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'drift_detected', label: 'Drift' },
  { id: 'errors', label: 'Errors' },
  { id: 'hooks', label: 'Hooks & Stop' },
  { id: 'mcp_tool_call', label: 'MCP' },
  { id: 'extract_job', label: 'Extracts' },
  { id: 'web_action', label: 'Web' },
];

export function EventStreamPanel({
  events,
  brandNames,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  selectedEvent,
  onSelectEvent,
}: EventStreamPanelProps) {
  const q = searchQuery.trim().toLowerCase();
  const filtered = events.filter((ev) => {
    if (filter === 'errors' && ev.decision !== 'error') return false;
    if (filter === 'hooks' && ev.event_type !== 'hook_classify' && ev.event_type !== 'stop_gate') {
      return false;
    }
    if (
      filter !== 'all' &&
      filter !== 'errors' &&
      filter !== 'hooks' &&
      ev.event_type !== filter
    ) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      ev.company_id,
      brandNames[ev.company_id] || '',
      ev.event_type,
      ev.agent_client,
      ev.decision,
      ev.tool_name,
      ev.rule_key,
      ev.offending_value,
      ev.expected_value,
      ev.file_path,
      ev.error_message,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  return (
    <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
      {/* Controls bar */}
      <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 flex-wrap">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onFilterChange(tab.id)}
              className={`px-2.5 py-1 rounded-[6px] text-[12px] transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.6}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by brand, color, rule, URL, error…"
            className="pl-8 pr-3 py-1.5 text-[12.5px] rounded-[7px] bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] w-[260px] focus:outline-none focus:border-[var(--primary)]"
          />
        </div>
      </div>

      {/* Selected Event Diagnostic Inspector */}
      {selectedEvent && (
        <div className="px-5 py-4 border-b border-[var(--border)] bg-[var(--card)]/80">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[12.5px] font-semibold text-[var(--foreground)]">
                {selectedEvent.event_type}
              </span>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-[5px] border ${decisionToneClass(
                  selectedEvent.decision
                )}`}
              >
                {selectedEvent.decision}
              </span>
              <span className="text-[12px] px-2 py-0.5 rounded-[5px] bg-[var(--secondary)] text-[var(--ink-secondary)]">
                {brandNames[selectedEvent.company_id] || selectedEvent.company_id}
              </span>
              <span className="font-mono text-[11.5px] text-[var(--muted-foreground)]">
                {selectedEvent.ts} UTC
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectEvent(null)}
              className="p-1 rounded-[6px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
              aria-label="Close event inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12.5px]">
            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[11px] text-[var(--muted-foreground)] mb-1">
                Offending → Expected
              </div>
              {selectedEvent.offending_value || selectedEvent.expected_value ? (
                <div className="space-y-1 font-mono text-[12px]">
                  {selectedEvent.offending_value && (
                    <div className="flex items-center gap-1.5 text-[var(--destructive)]">
                      {isHexColor(selectedEvent.offending_value) && (
                        <span
                          className="w-3 h-3 rounded-[3px] border border-[var(--input)] shrink-0"
                          style={{ backgroundColor: selectedEvent.offending_value }}
                        />
                      )}
                      <span className="break-all">{selectedEvent.offending_value}</span>
                    </div>
                  )}
                  {selectedEvent.expected_value && (
                    <div className="text-[var(--success)] break-all">
                      → {selectedEvent.expected_value}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[var(--muted-foreground)]">
                  {selectedEvent.rule_key ? `Rule: ${selectedEvent.rule_key}` : 'No drift payload'}
                </div>
              )}
            </div>

            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[11px] text-[var(--muted-foreground)] mb-1">
                Target / Scope / Client
              </div>
              <div className="font-mono text-[12px] text-[var(--foreground)] break-all">
                {selectedEvent.file_path || selectedEvent.tool_name || '—'}
              </div>
              <div className="text-[11.5px] text-[var(--muted-foreground)] mt-1">
                {selectedEvent.agent_client}
                {selectedEvent.tree_path ? ` · scope ${selectedEvent.tree_path}` : ''}
                {` · ${selectedEvent.latency_ms} ms`}
              </div>
            </div>

            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[11px] text-[var(--muted-foreground)] mb-1">
                Diagnostic Detail
              </div>
              <div className="text-[12px] text-[var(--ink-secondary)] break-words">
                {selectedEvent.error_message || 'No error or diagnostic message attached.'}
              </div>
              {selectedEvent.session_id && (
                <div className="font-mono text-[11px] text-[var(--muted-foreground)] mt-1 truncate">
                  session: {selectedEvent.session_id}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-[var(--border)] text-[11.5px] text-[var(--muted-foreground)] bg-[var(--card)]/50">
              <th className="py-2.5 px-4 font-medium">Time (UTC)</th>
              <th className="py-2.5 px-3 font-medium">Brand</th>
              <th className="py-2.5 px-3 font-medium">Event / Client</th>
              <th className="py-2.5 px-3 font-medium">Decision</th>
              <th className="py-2.5 px-3 font-medium">Diagnostic Detail</th>
              <th className="py-2.5 px-4 font-medium text-right">Latency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filtered.map((ev, idx) => {
              const isSelected = selectedEvent === ev;
              const detailPrimary =
                ev.offending_value
                  ? `${ev.offending_value}${ev.expected_value ? ` → ${ev.expected_value}` : ''}`
                  : ev.error_message || ev.file_path || ev.tool_name || ev.rule_key || '—';
              return (
                <tr
                  key={`${ev.ts}-${ev.company_id}-${idx}`}
                  onClick={() => onSelectEvent(isSelected ? null : ev)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-[var(--primary)]/8' : 'hover:bg-[var(--secondary)]/55'
                  }`}
                >
                  <td className="py-2.5 px-4 font-mono text-[11.5px] text-[var(--muted-foreground)] whitespace-nowrap tabular-nums">
                    {formatShortTime(ev.ts)}
                  </td>
                  <td className="py-2.5 px-3 text-[var(--foreground)] whitespace-nowrap">
                    {brandNames[ev.company_id] || ev.company_id}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-mono text-[12px] text-[var(--foreground)]">
                      {ev.event_type}
                    </div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {ev.agent_client}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-[5px] border ${decisionToneClass(
                        ev.decision
                      )}`}
                    >
                      {ev.decision}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 max-w-[340px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {ev.offending_value && isHexColor(ev.offending_value) && (
                        <span
                          className="w-3 h-3 rounded-[3px] border border-[var(--input)] shrink-0"
                          style={{ backgroundColor: ev.offending_value }}
                        />
                      )}
                      <span className="font-mono text-[12px] text-[var(--ink-secondary)] truncate">
                        {detailPrimary}
                      </span>
                    </div>
                    {(ev.file_path && detailPrimary !== ev.file_path) && (
                      <div className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                        {ev.file_path}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--muted-foreground)] whitespace-nowrap">
                    {ev.latency_ms >= 1000
                      ? `${(ev.latency_ms / 1000).toFixed(1)}s`
                      : `${ev.latency_ms} ms`}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[13px] text-[var(--muted-foreground)]">
                  No matching real events in this window.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
