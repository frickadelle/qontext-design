export interface DecisionBreakdown {
  decision: string;
  calls: number;
  p50Ms: number;
  p95Ms: number;
}

export interface ClientBreakdown {
  agentClient: string;
  calls: number;
}

export interface DriftRuleBreakdown {
  ruleKey: string;
  violations: number;
}

export interface OffenderBreakdown {
  ruleKey: string;
  offendingValue: string;
  expectedValue: string;
  violations: number;
  lastSeen: string;
  sampleFile: string;
  sampleCompany: string;
}

export interface FailureHotspot {
  eventType: string;
  toolName: string;
  ruleKey: string;
  errorMessage: string;
  count: number;
  lastSeen: string;
  sampleTarget: string;
  sampleCompany: string;
}

export interface ToolBreakdown {
  toolName: string;
  eventType: string;
  calls: number;
  errors: number;
  p95Ms: number;
}

export interface BrandTelemetrySummary {
  companyId: string;
  events: number;
  driftViolations: number;
  errors: number;
  mcpCalls: number;
  lastSeen: string;
}

export interface HourlyBucket {
  hour: string;
  events: number;
  injections: number;
  blocks: number;
  errors: number;
}

export interface TelemetryEventRow {
  ts: string;
  company_id: string;
  event_type: string;
  agent_client: string;
  decision: string;
  tool_name: string;
  rule_key: string;
  latency_ms: number;
  token_matches: number;
  offending_value: string;
  expected_value: string;
  file_path: string;
  tree_path: string;
  error_message: string;
  session_id: string;
  is_simulated: number;
}

export interface AnalyticsResponse {
  companyId: string;
  windowHours: number;
  storageMode: 'clickhouse' | 'memory-fallback';
  queryMs: number;
  lastError: string | null;
  includeSimulated: boolean;
  simulatedExcluded: number;
  summary: {
    totalEvents: number;
    hookCalls: number;
    stopGateCalls: number;
    mcpCalls: number;
    webActions: number;
    extractJobs: number;
    extractErrors: number;
    mcpErrors?: number;
    totalErrors: number;
    driftViolations: number;
    escalations: number;
    legacyDriftOmitted?: number;
    legacyErrorsOmitted?: number;
    injectionRatePct: number;
    hookP95Ms: number;
    selfHealRatePct: number | null;
  };
  decisions: DecisionBreakdown[];
  clients: ClientBreakdown[];
  driftRules: DriftRuleBreakdown[];
  topOffenders: OffenderBreakdown[];
  failureHotspots: FailureHotspot[];
  toolBreakdown: ToolBreakdown[];
  brands: BrandTelemetrySummary[];
  hourly: HourlyBucket[];
  recentEvents: TelemetryEventRow[];
}

export interface BrandOption {
  id: string;
  name: string;
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export function isHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function formatShortTime(ts: string): string {
  if (!ts) return '—';
  // ClickHouse UTC format: "2026-11-29 08:19:17.423"
  const clean = ts.replace(/\.\d+$/, '');
  return clean.length >= 16 ? clean.slice(5, 16) : clean;
}

export function decisionToneClass(decision: string): string {
  if (decision === 'inject_context') {
    return 'bg-[var(--primary)]/12 text-[var(--primary-text)] border-[var(--primary)]/25';
  }
  if (decision === 'block' || decision === 'error') {
    return 'bg-[var(--destructive)]/12 text-[var(--destructive)] border-[var(--destructive)]/25';
  }
  if (decision === 'allow' || decision === 'ok') {
    return 'bg-[var(--success)]/12 text-[var(--success)] border-[var(--success)]/25';
  }
  return 'bg-[var(--secondary)] text-[var(--ink-secondary)] border-[var(--border)]';
}
