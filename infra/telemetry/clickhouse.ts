/**
 * Zero-dependency ClickHouse HTTP telemetry client for Qontext Design.
 *
 * - Writes events asynchronously via a non-blocking in-memory batcher so
 *   sub-200ms hooks never block on analytics I/O.
 * - Uses parameterized ClickHouse HTTP queries (param_<name>) for SQL safety.
 * - Auto-migrates existing qontext_events tables with idempotent ALTER TABLE
 *   ADD COLUMN IF NOT EXISTS statements so diagnostic fields roll out safely.
 * - Excludes simulated bursts by default (is_simulated = 0) and does NOT seed
 *   fake demo data unless explicitly opted in.
 */

export type TelemetryEventType =
  | "hook_classify"
  | "stop_gate"
  | "mcp_tool_call"
  | "drift_detected"
  | "extract_job"
  | "web_action";

export type TelemetryDecision = "allow" | "inject_context" | "block" | "ok" | "error";

export interface TelemetryEventInput {
  ts?: string | number | Date;
  company_id: string;
  event_type: TelemetryEventType;
  agent_client: string;
  decision: TelemetryDecision;
  tool_name?: string;
  rule_key?: string;
  latency_ms?: number;
  token_matches?: number;
  offending_value?: string;
  expected_value?: string;
  file_path?: string;
  tree_path?: string;
  error_message?: string;
  session_id?: string;
  is_simulated?: boolean | number;
}

export interface TelemetryEventRow {
  ts: string;
  company_id: string;
  event_type: TelemetryEventType;
  agent_client: string;
  decision: TelemetryDecision;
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

export interface AnalyticsOptions {
  includeSimulated?: boolean;
}

export interface AnalyticsResponse {
  companyId: string;
  windowHours: number;
  storageMode: "clickhouse" | "memory-fallback";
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
    mcpErrors: number;
    totalErrors: number;
    driftViolations: number;
    legacyDriftOmitted: number;
    legacyErrorsOmitted: number;
    escalations: number;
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

export interface ClickHouseConfig {
  url: string;
  user: string;
  password: string;
  database: string;
  table: string;
  flushIntervalMs: number;
  maxBatchSize: number;
  maxBufferSize: number;
  seedDemoData: boolean;
  fetchImpl: typeof fetch;
}

export interface TelemetryHealth {
  mode: "clickhouse" | "memory-fallback";
  configured: boolean;
  database: string;
  table: string;
  queuedEvents: number;
  bufferedEvents: number;
  lastError: string | null;
}

const VALID_EVENT_TYPES = new Set<TelemetryEventType>([
  "hook_classify",
  "stop_gate",
  "mcp_tool_call",
  "drift_detected",
  "extract_job",
  "web_action",
]);

const VALID_DECISIONS = new Set<TelemetryDecision>([
  "allow",
  "inject_context",
  "block",
  "ok",
  "error",
]);

const DEFAULT_TABLE = "qontext_events";

// Legacy rows inserted by the old simulateBurst() before is_simulated existed.
const LEGACY_SIMULATED_RULES = [
  "button-border-radius",
  "brand-primary-hex",
  "heading-font-family",
  "logo-dark-variant",
  "card-surface-contrast",
] as const;

const LEGACY_SIMULATED_TOOLS = [
  "get_design_tokens",
  "get_logo_assets",
  "get_component_template",
  "check_brand_drift",
] as const;

const LEGACY_SIM_RULE_SET = new Set<string>(LEGACY_SIMULATED_RULES);
const LEGACY_SIM_TOOL_SET = new Set<string>(LEGACY_SIMULATED_TOOLS);

const SCHEMA_MIGRATION_COLUMNS: readonly string[] = [
  "offending_value String DEFAULT ''",
  "expected_value String DEFAULT ''",
  "file_path String DEFAULT ''",
  "tree_path LowCardinality(String) DEFAULT ''",
  "error_message String DEFAULT ''",
  "session_id String DEFAULT ''",
  "is_simulated UInt8 DEFAULT 0",
];

function sanitizeIdentifier(value: string, fallback: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) ? value : fallback;
}

function cleanText(value: unknown, maxLen: number): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function formatClickHouseTimestamp(input?: string | number | Date): string {
  const date = input instanceof Date ? input : input !== undefined ? new Date(input) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return safeDate.toISOString().replace("T", " ").replace("Z", "");
}

function clampUInt16(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(65535, Math.round(value)));
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return Math.round(sorted[idx]);
}

function isLegacySimulatedRow(row: Pick<TelemetryEventRow, "is_simulated" | "rule_key" | "tool_name">): boolean {
  if (row.is_simulated === 1) return true;
  if (row.rule_key && LEGACY_SIM_RULE_SET.has(row.rule_key)) return true;
  if (row.tool_name && LEGACY_SIM_TOOL_SET.has(row.tool_name)) return true;
  return false;
}

/**
 * Before PR #130 separated compliance blocks from tool failures, `check_brand_compliance`
 * violations were logged with `decision = 'error'` and an empty `error_message`.
 */
function isLegacyComplianceBlockRow(
  row: Pick<TelemetryEventRow, "event_type" | "tool_name" | "decision" | "error_message">
): boolean {
  return (
    row.event_type === "mcp_tool_call" &&
    row.tool_name === "check_brand_compliance" &&
    row.decision === "error" &&
    !row.error_message
  );
}

function isRealErrorRow(
  row: Pick<TelemetryEventRow, "event_type" | "tool_name" | "decision" | "error_message">
): boolean {
  return row.decision === "error" && !isLegacyComplianceBlockRow(row);
}

const LEGACY_COMPLIANCE_BLOCK_SQL =
  "(event_type = 'mcp_tool_call' AND tool_name = 'check_brand_compliance' AND decision = 'error' AND error_message = '')";
const REAL_ERROR_SQL = `(decision = 'error' AND NOT ${LEGACY_COMPLIANCE_BLOCK_SQL})`;

function normalizeEvent(input: TelemetryEventInput): TelemetryEventRow {
  const companyId = cleanText(input.company_id || "unassigned", 64) || "unassigned";
  const eventType: TelemetryEventType = VALID_EVENT_TYPES.has(input.event_type)
    ? input.event_type
    : "hook_classify";
  const decision: TelemetryDecision = VALID_DECISIONS.has(input.decision)
    ? input.decision
    : "allow";

  return {
    ts: formatClickHouseTimestamp(input.ts),
    company_id: companyId,
    event_type: eventType,
    agent_client: cleanText(input.agent_client || "claude-code", 64) || "claude-code",
    decision,
    tool_name: cleanText(input.tool_name, 64),
    rule_key: cleanText(input.rule_key, 80),
    latency_ms: clampUInt16(input.latency_ms),
    token_matches: clampUInt16(input.token_matches),
    offending_value: cleanText(input.offending_value, 160),
    expected_value: cleanText(input.expected_value, 160),
    file_path: cleanText(input.file_path, 200),
    tree_path: cleanText(input.tree_path, 80),
    error_message: cleanText(input.error_message, 280),
    session_id: cleanText(input.session_id, 80),
    is_simulated: input.is_simulated ? 1 : 0,
  };
}

function parseJsonEachRow<T>(body: string): T[] {
  const rows: T[] = [];
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    rows.push(JSON.parse(trimmed) as T);
  }
  return rows;
}

function realEventSqlPredicate(): string {
  const rulesList = LEGACY_SIMULATED_RULES.map((r) => `'${r}'`).join(", ");
  const toolsList = LEGACY_SIMULATED_TOOLS.map((t) => `'${t}'`).join(", ");
  return `is_simulated = 0 AND rule_key NOT IN (${rulesList}) AND tool_name NOT IN (${toolsList})`;
}

export class ClickHouseTelemetry {
  private readonly cfg: ClickHouseConfig;
  private readonly queue: TelemetryEventRow[] = [];
  private readonly memoryBuffer: TelemetryEventRow[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private schemaReadyPromise: Promise<void> | null = null;
  private lastError: string | null = null;

  constructor(partial: Partial<ClickHouseConfig> = {}) {
    const rawUrl = (partial.url ?? process.env.CLICKHOUSE_URL ?? "").trim().replace(/\/+$/, "");
    this.cfg = {
      url: rawUrl,
      user: (partial.user ?? process.env.CLICKHOUSE_USER ?? "default").trim() || "default",
      password: partial.password ?? process.env.CLICKHOUSE_PASSWORD ?? "",
      database: sanitizeIdentifier(
        (partial.database ?? process.env.CLICKHOUSE_DATABASE ?? "default").trim(),
        "default"
      ),
      table: sanitizeIdentifier(partial.table ?? DEFAULT_TABLE, DEFAULT_TABLE),
      flushIntervalMs: partial.flushIntervalMs ?? 1500,
      maxBatchSize: partial.maxBatchSize ?? 50,
      maxBufferSize: partial.maxBufferSize ?? 2000,
      seedDemoData: partial.seedDemoData ?? false,
      fetchImpl: partial.fetchImpl ?? fetch,
    };
  }

  isConfigured(): boolean {
    return this.cfg.url.length > 0;
  }

  getHealth(): TelemetryHealth {
    return {
      mode: this.isConfigured() && !this.lastError ? "clickhouse" : "memory-fallback",
      configured: this.isConfigured(),
      database: this.cfg.database,
      table: this.cfg.table,
      queuedEvents: this.queue.length,
      bufferedEvents: this.memoryBuffer.length,
      lastError: this.lastError,
    };
  }

  private authHeaders(): Record<string, string> {
    const token = Buffer.from(`${this.cfg.user}:${this.cfg.password}`).toString("base64");
    return {
      Authorization: `Basic ${token}`,
    };
  }

  private buildEndpoint(params: Record<string, string>): string {
    const qs = new URLSearchParams({
      database: this.cfg.database,
      ...params,
    });
    return `${this.cfg.url}/?${qs.toString()}`;
  }

  private async execDdl(sql: string): Promise<void> {
    const res = await this.cfg.fetchImpl(this.buildEndpoint({}), {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Content-Type": "text/plain; charset=utf-8",
      },
      body: sql,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`ClickHouse DDL failed (${res.status}): ${text.slice(0, 200)}`);
    }
  }

  async ensureSchema(): Promise<void> {
    if (!this.isConfigured()) return;
    if (this.schemaReadyPromise) return this.schemaReadyPromise;

    const ddl = `
      CREATE TABLE IF NOT EXISTS ${this.cfg.table} (
        ts              DateTime64(3, 'UTC') DEFAULT now64(3),
        company_id      LowCardinality(String),
        event_type      LowCardinality(String),
        agent_client    LowCardinality(String),
        decision        LowCardinality(String),
        tool_name       LowCardinality(String) DEFAULT '',
        rule_key        LowCardinality(String) DEFAULT '',
        latency_ms      UInt16 DEFAULT 0,
        token_matches   UInt16 DEFAULT 0,
        offending_value String DEFAULT '',
        expected_value  String DEFAULT '',
        file_path       String DEFAULT '',
        tree_path       LowCardinality(String) DEFAULT '',
        error_message   String DEFAULT '',
        session_id      String DEFAULT '',
        is_simulated    UInt8 DEFAULT 0
      ) ENGINE = MergeTree()
      PARTITION BY toYYYYMM(ts)
      ORDER BY (company_id, event_type, ts)
    `.trim();

    const alterSql = `ALTER TABLE ${this.cfg.table} ${SCHEMA_MIGRATION_COLUMNS.map(
      (col) => `ADD COLUMN IF NOT EXISTS ${col}`
    ).join(", ")}`;

    this.schemaReadyPromise = (async () => {
      try {
        await this.execDdl(ddl);
        await this.execDdl(alterSql);
        this.lastError = null;
      } catch (err) {
        this.schemaReadyPromise = null;
        throw err;
      }
    })();

    return this.schemaReadyPromise;
  }

  private pushMemory(rows: TelemetryEventRow[]): void {
    this.memoryBuffer.push(...rows);
    if (this.memoryBuffer.length > this.cfg.maxBufferSize) {
      this.memoryBuffer.splice(0, this.memoryBuffer.length - this.cfg.maxBufferSize);
    }
  }

  /**
   * Non-blocking event ingestion. Never throws or awaits ClickHouse I/O in the
   * caller's request path.
   */
  track(input: TelemetryEventInput): TelemetryEventRow {
    const [row] = this.trackBatch([input]);
    return row;
  }

  trackBatch(inputs: TelemetryEventInput[]): TelemetryEventRow[] {
    const rows = inputs.map(normalizeEvent);
    if (rows.length === 0) return [];

    this.pushMemory(rows);

    if (this.isConfigured()) {
      this.queue.push(...rows);
      if (this.queue.length >= this.cfg.maxBatchSize) {
        void this.flush();
      } else if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => {
          this.flushTimer = null;
          void this.flush();
        }, this.cfg.flushIntervalMs);
      }
    }

    return rows;
  }

  async flush(): Promise<number> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (!this.isConfigured() || this.queue.length === 0) return 0;

    const batch = this.queue.splice(0, this.cfg.maxBatchSize * 4);
    try {
      await this.ensureSchema();
      const body = batch.map((row) => JSON.stringify(row)).join("\n");
      const endpoint = this.buildEndpoint({
        query: `INSERT INTO ${this.cfg.table} FORMAT JSONEachRow`,
      });
      const res = await this.cfg.fetchImpl(endpoint, {
        method: "POST",
        headers: {
          ...this.authHeaders(),
          "Content-Type": "application/x-ndjson; charset=utf-8",
        },
        body,
        signal: AbortSignal.timeout(8_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`ClickHouse insert failed (${res.status}): ${text.slice(0, 200)}`);
      }

      this.lastError = null;
      return batch.length;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.warn("[clickhouse] flush warning:", this.lastError);
      return 0;
    }
  }

  private async runQuery<T>(sql: string, queryParams: Record<string, string | number>): Promise<T[]> {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(queryParams)) {
      params[`param_${k}`] = String(v);
    }

    const res = await this.cfg.fetchImpl(this.buildEndpoint(params), {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Content-Type": "text/plain; charset=utf-8",
      },
      body: `${sql.trim()}\nFORMAT JSONEachRow`,
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`ClickHouse query failed (${res.status}): ${text.slice(0, 200)}`);
    }

    const text = await res.text();
    return parseJsonEachRow<T>(text);
  }

  async getAnalytics(
    companyIdRaw: string,
    windowHoursRaw = 24,
    options: AnalyticsOptions = {}
  ): Promise<AnalyticsResponse> {
    const rawTrimmed = String(companyIdRaw || "all").trim().slice(0, 64) || "all";
    const isAllBrands = rawTrimmed === "all" || rawTrimmed === "*";
    const companyId = isAllBrands ? "all" : rawTrimmed;
    const windowHours = Math.max(1, Math.min(720, Math.round(Number(windowHoursRaw) || 24)));
    const includeSimulated = Boolean(options.includeSimulated);
    const start = performance.now();

    if (this.isConfigured()) {
      try {
        await this.ensureSchema();
        const t = this.cfg.table;
        const realFilter = realEventSqlPredicate();
        const simWhere = includeSimulated ? "1 = 1" : realFilter;
        const companyWhere = isAllBrands ? "1 = 1" : "company_id = {company_id:String}";
        const params: Record<string, string | number> = isAllBrands
          ? { hours: windowHours }
          : { company_id: companyId, hours: windowHours };
        const recentParams: Record<string, string | number> = isAllBrands
          ? { hours: windowHours }
          : { company_id: companyId, hours: windowHours };

        const [
          summaryRows,
          decisionRows,
          clientRows,
          driftRows,
          offenderRows,
          failureRows,
          toolRows,
          brandRows,
          hourlyRows,
          recentRows,
          sessionRows,
        ] = await Promise.all([
          this.runQuery<{
            total_events: string | number;
            simulated_excluded: string | number;
            hook_calls: string | number;
            stop_gate_calls: string | number;
            mcp_calls: string | number;
            web_actions: string | number;
            extract_jobs: string | number;
            extract_errors: string | number;
            mcp_errors: string | number;
            total_errors: string | number;
            drift_violations: string | number;
            legacy_drift_omitted: string | number;
            legacy_errors_omitted: string | number;
            escalations: string | number;
            hook_injections: string | number;
            hook_p95_ms: string | number;
          }>(
            `SELECT
              countIf(${simWhere}) AS total_events,
              countIf(NOT (${realFilter})) AS simulated_excluded,
              countIf(${simWhere} AND event_type = 'hook_classify') AS hook_calls,
              countIf(${simWhere} AND event_type = 'stop_gate') AS stop_gate_calls,
              countIf(${simWhere} AND event_type = 'mcp_tool_call') AS mcp_calls,
              countIf(${simWhere} AND event_type = 'web_action') AS web_actions,
              countIf(${simWhere} AND event_type = 'extract_job') AS extract_jobs,
              countIf(${simWhere} AND event_type = 'extract_job' AND decision = 'error') AS extract_errors,
              countIf(${simWhere} AND event_type = 'mcp_tool_call' AND ${REAL_ERROR_SQL}) AS mcp_errors,
              countIf(${simWhere} AND ${REAL_ERROR_SQL}) AS total_errors,
              countIf(${simWhere} AND event_type = 'drift_detected') AS drift_violations,
              countIf(${simWhere} AND event_type = 'drift_detected' AND offending_value = '') AS legacy_drift_omitted,
              countIf(${simWhere} AND ${REAL_ERROR_SQL} AND error_message = '') AS legacy_errors_omitted,
              countIf(${simWhere} AND event_type = 'stop_gate' AND decision = 'error') AS escalations,
              countIf(${simWhere} AND event_type = 'hook_classify' AND decision = 'inject_context') AS hook_injections,
              round(quantileIf(0.95)(latency_ms, ${simWhere} AND event_type = 'hook_classify')) AS hook_p95_ms
            FROM ${t}
            WHERE ${companyWhere}
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR`,
            params
          ),
          this.runQuery<{
            decision: string;
            calls: string | number;
            p50_ms: string | number;
            p95_ms: string | number;
          }>(
            `SELECT
              decision,
              count() AS calls,
              round(quantile(0.5)(latency_ms)) AS p50_ms,
              round(quantile(0.95)(latency_ms)) AS p95_ms
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND event_type IN ('hook_classify', 'stop_gate')
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY decision
            ORDER BY calls DESC`,
            params
          ),
          this.runQuery<{ agent_client: string; calls: string | number }>(
            `SELECT agent_client, count() AS calls
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY agent_client
            ORDER BY calls DESC
            LIMIT 10`,
            params
          ),
          this.runQuery<{ rule_key: string; violations: string | number }>(
            `SELECT rule_key, count() AS violations
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND event_type = 'drift_detected'
              AND rule_key != ''
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY rule_key
            ORDER BY violations DESC
            LIMIT 10`,
            params
          ),
          this.runQuery<{
            rule_key: string;
            offending_value: string;
            expected_value: string;
            violations: string | number;
            last_seen: string;
            sample_file: string;
            sample_company: string;
          }>(
            `SELECT
              rule_key,
              offending_value,
              any(expected_value) AS expected_value,
              count() AS violations,
              max(ts) AS last_seen,
              anyIf(file_path, file_path != '') AS sample_file,
              any(company_id) AS sample_company
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND event_type = 'drift_detected'
              AND offending_value != ''
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY rule_key, offending_value
            ORDER BY violations DESC
            LIMIT 12`,
            params
          ),
          this.runQuery<{
            event_type: string;
            tool_name: string;
            rule_key: string;
            error_message: string;
            count: string | number;
            last_seen: string;
            sample_target: string;
            sample_company: string;
          }>(
            `SELECT
              event_type,
              tool_name,
              rule_key,
              error_message,
              count() AS count,
              max(ts) AS last_seen,
              anyIf(file_path, file_path != '') AS sample_target,
              any(company_id) AS sample_company
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND ${REAL_ERROR_SQL}
              AND error_message != ''
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY event_type, tool_name, rule_key, error_message
            ORDER BY count DESC, last_seen DESC
            LIMIT 12`,
            params
          ),
          this.runQuery<{
            tool_name: string;
            event_type: string;
            calls: string | number;
            errors: string | number;
            p95_ms: string | number;
          }>(
            `SELECT
              tool_name,
              event_type,
              count() AS calls,
              countIf(${REAL_ERROR_SQL}) AS errors,
              round(quantile(0.95)(latency_ms)) AS p95_ms
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND tool_name != ''
              AND event_type != 'drift_detected'
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY tool_name, event_type
            ORDER BY calls DESC
            LIMIT 12`,
            params
          ),
          this.runQuery<{
            company_id: string;
            events: string | number;
            drift_violations: string | number;
            errors: string | number;
            mcp_calls: string | number;
            last_seen: string;
          }>(
            `SELECT
              company_id,
              count() AS events,
              countIf(event_type = 'drift_detected') AS drift_violations,
              countIf(${REAL_ERROR_SQL}) AS errors,
              countIf(event_type = 'mcp_tool_call') AS mcp_calls,
              max(ts) AS last_seen
            FROM ${t}
            WHERE ${simWhere}
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            GROUP BY company_id
            ORDER BY events DESC
            LIMIT 25`,
            { hours: windowHours }
          ),
          this.runQuery<{
            hour: string;
            events: string | number;
            injections: string | number;
            blocks: string | number;
            errors: string | number;
          }>(
            `SELECT hour, events, injections, blocks, errors
            FROM (
              SELECT
                toStartOfHour(ts) AS bucket_ts,
                formatDateTime(toStartOfHour(ts), ${windowHours > 24 ? "'%m-%d %H:00'" : "'%H:00'"}) AS hour,
                count() AS events,
                countIf(decision = 'inject_context') AS injections,
                countIf(decision = 'block' OR ${LEGACY_COMPLIANCE_BLOCK_SQL}) AS blocks,
                countIf(${REAL_ERROR_SQL}) AS errors
              FROM ${t}
              WHERE ${companyWhere}
                AND ${simWhere}
                AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
              GROUP BY bucket_ts
              ORDER BY bucket_ts DESC
              LIMIT 24
            )
            ORDER BY bucket_ts ASC`,
            params
          ),
          this.runQuery<TelemetryEventRow>(
            `SELECT ts, company_id, event_type, agent_client, decision, tool_name, rule_key, latency_ms, token_matches, offending_value, expected_value, file_path, tree_path, error_message, session_id, is_simulated
            FROM ${t}
            WHERE ${companyWhere}
              AND ${simWhere}
              AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
            ORDER BY ts DESC
            LIMIT 150`,
            recentParams
          ),
          this.runQuery<{
            drifted_sessions: string | number;
            healed_sessions: string | number;
          }>(
            `SELECT
              countIf(had_drift > 0 AND had_stop > 0) AS drifted_sessions,
              countIf(had_drift > 0 AND passed_stop > 0) AS healed_sessions
            FROM (
              SELECT
                session_id,
                countIf(event_type = 'drift_detected') AS had_drift,
                countIf(event_type = 'stop_gate') AS had_stop,
                countIf(event_type = 'stop_gate' AND decision IN ('allow', 'ok')) AS passed_stop
              FROM ${t}
              WHERE ${companyWhere}
                AND ${simWhere}
                AND session_id != ''
                AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
              GROUP BY session_id
            )`,
            params
          ),
        ]);

        this.lastError = null;
        const s = summaryRows[0];
        const hookCalls = Number(s?.hook_calls ?? 0);
        const hookInjections = Number(s?.hook_injections ?? 0);
        const hookP95Ms = Number.isFinite(Number(s?.hook_p95_ms)) ? Number(s?.hook_p95_ms) : 0;
        const driftedSessions = Number(sessionRows[0]?.drifted_sessions ?? 0);
        const healedSessions = Number(sessionRows[0]?.healed_sessions ?? 0);

        return {
          companyId,
          windowHours,
          storageMode: "clickhouse",
          queryMs: Math.max(1, Math.round(performance.now() - start)),
          lastError: null,
          includeSimulated,
          simulatedExcluded: includeSimulated ? 0 : Number(s?.simulated_excluded ?? 0),
          summary: {
            totalEvents: Number(s?.total_events ?? 0),
            hookCalls,
            stopGateCalls: Number(s?.stop_gate_calls ?? 0),
            mcpCalls: Number(s?.mcp_calls ?? 0),
            webActions: Number(s?.web_actions ?? 0),
            extractJobs: Number(s?.extract_jobs ?? 0),
            extractErrors: Number(s?.extract_errors ?? 0),
            mcpErrors: Number(s?.mcp_errors ?? 0),
            totalErrors: Number(s?.total_errors ?? 0),
            driftViolations: Number(s?.drift_violations ?? 0),
            escalations: Number(s?.escalations ?? 0),
            legacyDriftOmitted: Number(s?.legacy_drift_omitted ?? 0),
            legacyErrorsOmitted: Number(s?.legacy_errors_omitted ?? 0),
            injectionRatePct: hookCalls > 0 ? Math.round((hookInjections / hookCalls) * 100) : 0,
            hookP95Ms,
            selfHealRatePct:
              driftedSessions > 0 ? Math.round((healedSessions / driftedSessions) * 100) : null,
          },
          decisions: decisionRows.map((r) => ({
            decision: r.decision,
            calls: Number(r.calls),
            p50Ms: Number(r.p50_ms) || 0,
            p95Ms: Number(r.p95_ms) || 0,
          })),
          clients: clientRows.map((r) => ({
            agentClient: r.agent_client,
            calls: Number(r.calls),
          })),
          driftRules: driftRows.map((r) => ({
            ruleKey: r.rule_key,
            violations: Number(r.violations),
          })),
          topOffenders: offenderRows.map((r) => ({
            ruleKey: r.rule_key || "brand-compliance",
            offendingValue: r.offending_value || "",
            expectedValue: r.expected_value || "",
            violations: Number(r.violations),
            lastSeen: String(r.last_seen || ""),
            sampleFile: r.sample_file || "",
            sampleCompany: r.sample_company || companyId,
          })),
          failureHotspots: failureRows.map((r) => ({
            eventType: r.event_type,
            toolName: r.tool_name || "",
            ruleKey: r.rule_key || "",
            errorMessage: r.error_message || "",
            count: Number(r.count),
            lastSeen: String(r.last_seen || ""),
            sampleTarget: r.sample_target || "",
            sampleCompany: r.sample_company || companyId,
          })),
          toolBreakdown: toolRows.map((r) => ({
            toolName: r.tool_name,
            eventType: r.event_type,
            calls: Number(r.calls),
            errors: Number(r.errors),
            p95Ms: Number(r.p95_ms) || 0,
          })),
          brands: brandRows.map((r) => ({
            companyId: r.company_id,
            events: Number(r.events),
            driftViolations: Number(r.drift_violations),
            errors: Number(r.errors),
            mcpCalls: Number(r.mcp_calls),
            lastSeen: String(r.last_seen || ""),
          })),
          hourly: hourlyRows.map((r) => ({
            hour: r.hour,
            events: Number(r.events),
            injections: Number(r.injections),
            blocks: Number(r.blocks),
            errors: Number(r.errors),
          })),
          recentEvents: recentRows.map((r) => ({
            ...r,
            decision: isLegacyComplianceBlockRow(r) ? "block" : r.decision,
            latency_ms: Number(r.latency_ms) || 0,
            token_matches: Number(r.token_matches) || 0,
            offending_value: r.offending_value || "",
            expected_value: r.expected_value || "",
            file_path: r.file_path || "",
            tree_path: r.tree_path || "",
            error_message: r.error_message || "",
            session_id: r.session_id || "",
            is_simulated: Number(r.is_simulated) || 0,
          })),
        };
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        console.warn("[clickhouse] query failed, serving memory fallback:", this.lastError);
      }
    }

    return this.computeMemoryAnalytics(companyId, windowHours, includeSimulated, start);
  }

  private computeMemoryAnalytics(
    companyId: string,
    windowHours: number,
    includeSimulated: boolean,
    start: number
  ): AnalyticsResponse {
    const isAllBrands = companyId === "all";
    const cutoffMs = Date.now() - windowHours * 3_600_000;

    const windowEvents = this.memoryBuffer.filter((ev) => {
      const evMs = Date.parse(ev.ts.replace(" ", "T") + "Z");
      return Number.isNaN(evMs) || evMs >= cutoffMs;
    });

    const visibleAllBrands = windowEvents.filter(
      (ev) => includeSimulated || !isLegacySimulatedRow(ev)
    );

    const scopedAll = isAllBrands
      ? windowEvents
      : windowEvents.filter((ev) => ev.company_id === companyId);

    const simulatedExcluded = includeSimulated
      ? 0
      : scopedAll.filter((ev) => isLegacySimulatedRow(ev)).length;

    const companyEvents = scopedAll.filter(
      (ev) => includeSimulated || !isLegacySimulatedRow(ev)
    );

    const hookEvents = companyEvents.filter((e) => e.event_type === "hook_classify");
    const stopGateEvents = companyEvents.filter((e) => e.event_type === "stop_gate");
    const mcpEvents = companyEvents.filter((e) => e.event_type === "mcp_tool_call");
    const webEvents = companyEvents.filter((e) => e.event_type === "web_action");
    const extractEvents = companyEvents.filter((e) => e.event_type === "extract_job");
    const driftEvents = companyEvents.filter((e) => e.event_type === "drift_detected");
    const errorEvents = companyEvents.filter((e) => isRealErrorRow(e));
    const legacyDriftOmitted = driftEvents.filter((e) => !e.offending_value).length;
    const legacyErrorsOmitted = errorEvents.filter((e) => !e.error_message).length;

    const decisionMap = new Map<string, number[]>();
    for (const ev of [...hookEvents, ...stopGateEvents]) {
      const list = decisionMap.get(ev.decision) ?? [];
      list.push(ev.latency_ms);
      decisionMap.set(ev.decision, list);
    }
    const decisions: DecisionBreakdown[] = [...decisionMap.entries()]
      .map(([decision, latencies]) => ({
        decision,
        calls: latencies.length,
        p50Ms: percentile(latencies, 0.5),
        p95Ms: percentile(latencies, 0.95),
      }))
      .sort((a, b) => b.calls - a.calls);

    const clientCounts = new Map<string, number>();
    for (const ev of companyEvents) {
      clientCounts.set(ev.agent_client, (clientCounts.get(ev.agent_client) ?? 0) + 1);
    }
    const clients: ClientBreakdown[] = [...clientCounts.entries()]
      .map(([agentClient, calls]) => ({ agentClient, calls }))
      .sort((a, b) => b.calls - a.calls)
      .slice(0, 10);

    const ruleCounts = new Map<string, number>();
    for (const ev of driftEvents) {
      if (!ev.rule_key) continue;
      ruleCounts.set(ev.rule_key, (ruleCounts.get(ev.rule_key) ?? 0) + 1);
    }
    const driftRules: DriftRuleBreakdown[] = [...ruleCounts.entries()]
      .map(([ruleKey, violations]) => ({ ruleKey, violations }))
      .sort((a, b) => b.violations - a.violations)
      .slice(0, 10);

    const offenderMap = new Map<string, OffenderBreakdown>();
    for (const ev of driftEvents) {
      if (!ev.offending_value) continue;
      const ruleKey = ev.rule_key || "brand-compliance";
      const key = `${ruleKey}\u0000${ev.offending_value}`;
      const existing = offenderMap.get(key) ?? {
        ruleKey,
        offendingValue: ev.offending_value,
        expectedValue: ev.expected_value,
        violations: 0,
        lastSeen: ev.ts,
        sampleFile: ev.file_path,
        sampleCompany: ev.company_id,
      };
      existing.violations += 1;
      if (ev.ts > existing.lastSeen) existing.lastSeen = ev.ts;
      if (!existing.expectedValue && ev.expected_value) existing.expectedValue = ev.expected_value;
      if (!existing.sampleFile && ev.file_path) existing.sampleFile = ev.file_path;
      offenderMap.set(key, existing);
    }
    const topOffenders = [...offenderMap.values()]
      .sort((a, b) => b.violations - a.violations)
      .slice(0, 12);

    const failureMap = new Map<string, FailureHotspot>();
    for (const ev of errorEvents) {
      if (!ev.error_message) continue;
      const key = `${ev.event_type}\u0000${ev.tool_name}\u0000${ev.rule_key}\u0000${ev.error_message}`;
      const existing = failureMap.get(key) ?? {
        eventType: ev.event_type,
        toolName: ev.tool_name,
        ruleKey: ev.rule_key,
        errorMessage: ev.error_message,
        count: 0,
        lastSeen: ev.ts,
        sampleTarget: ev.file_path,
        sampleCompany: ev.company_id,
      };
      existing.count += 1;
      if (ev.ts > existing.lastSeen) existing.lastSeen = ev.ts;
      if (!existing.sampleTarget && ev.file_path) existing.sampleTarget = ev.file_path;
      failureMap.set(key, existing);
    }
    const failureHotspots = [...failureMap.values()]
      .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
      .slice(0, 12);

    const toolMap = new Map<string, { eventType: string; toolName: string; latencies: number[]; errors: number }>();
    for (const ev of companyEvents) {
      if (!ev.tool_name || ev.event_type === "drift_detected") continue;
      const key = `${ev.event_type}\u0000${ev.tool_name}`;
      const existing = toolMap.get(key) ?? {
        eventType: ev.event_type,
        toolName: ev.tool_name,
        latencies: [],
        errors: 0,
      };
      existing.latencies.push(ev.latency_ms);
      if (isRealErrorRow(ev)) existing.errors += 1;
      toolMap.set(key, existing);
    }
    const toolBreakdown: ToolBreakdown[] = [...toolMap.values()]
      .map((item) => ({
        toolName: item.toolName,
        eventType: item.eventType,
        calls: item.latencies.length,
        errors: item.errors,
        p95Ms: percentile(item.latencies, 0.95),
      }))
      .sort((a, b) => b.calls - a.calls)
      .slice(0, 12);

    const brandMap = new Map<string, BrandTelemetrySummary>();
    for (const ev of visibleAllBrands) {
      const existing = brandMap.get(ev.company_id) ?? {
        companyId: ev.company_id,
        events: 0,
        driftViolations: 0,
        errors: 0,
        mcpCalls: 0,
        lastSeen: ev.ts,
      };
      existing.events += 1;
      if (ev.event_type === "drift_detected") existing.driftViolations += 1;
      if (isRealErrorRow(ev)) existing.errors += 1;
      if (ev.event_type === "mcp_tool_call") existing.mcpCalls += 1;
      if (ev.ts > existing.lastSeen) existing.lastSeen = ev.ts;
      brandMap.set(ev.company_id, existing);
    }
    const brands = [...brandMap.values()]
      .sort((a, b) => b.events - a.events)
      .slice(0, 25);

    const hourMap = new Map<string, { sortKey: number; bucket: HourlyBucket }>();
    for (const ev of companyEvents) {
      const d = new Date(ev.ts.replace(" ", "T") + "Z");
      if (Number.isNaN(d.getTime())) continue;
      const bucketDate = new Date(d);
      bucketDate.setUTCMinutes(0, 0, 0);
      const sortKey = bucketDate.getTime();
      const label =
        windowHours > 24
          ? `${String(bucketDate.getUTCMonth() + 1).padStart(2, "0")}-${String(bucketDate.getUTCDate()).padStart(2, "0")} ${String(bucketDate.getUTCHours()).padStart(2, "0")}:00`
          : `${String(bucketDate.getUTCHours()).padStart(2, "0")}:00`;
      const existing = hourMap.get(String(sortKey)) ?? {
        sortKey,
        bucket: { hour: label, events: 0, injections: 0, blocks: 0, errors: 0 },
      };
      existing.bucket.events += 1;
      if (ev.decision === "inject_context") existing.bucket.injections += 1;
      if (ev.decision === "block" || isLegacyComplianceBlockRow(ev)) existing.bucket.blocks += 1;
      if (isRealErrorRow(ev)) existing.bucket.errors += 1;
      hourMap.set(String(sortKey), existing);
    }
    const hourly = [...hourMap.values()]
      .sort((a, b) => a.sortKey - b.sortKey)
      .slice(-24)
      .map((x) => x.bucket);

    const sessionMap = new Map<string, { hadDrift: boolean; hadStop: boolean; passedStop: boolean }>();
    for (const ev of companyEvents) {
      if (!ev.session_id) continue;
      const entry = sessionMap.get(ev.session_id) ?? {
        hadDrift: false,
        hadStop: false,
        passedStop: false,
      };
      if (ev.event_type === "drift_detected") entry.hadDrift = true;
      if (ev.event_type === "stop_gate") {
        entry.hadStop = true;
        if (ev.decision === "allow" || ev.decision === "ok") entry.passedStop = true;
      }
      sessionMap.set(ev.session_id, entry);
    }
    let driftedSessions = 0;
    let healedSessions = 0;
    for (const s of sessionMap.values()) {
      if (s.hadDrift && s.hadStop) {
        driftedSessions += 1;
        if (s.passedStop) healedSessions += 1;
      }
    }

    const recentEvents = [...companyEvents]
      .sort((a, b) => b.ts.localeCompare(a.ts))
      .slice(0, 150)
      .map((ev) => (isLegacyComplianceBlockRow(ev) ? { ...ev, decision: "block" as const } : ev));

    const hookInjections = hookEvents.filter((e) => e.decision === "inject_context").length;

    return {
      companyId,
      windowHours,
      storageMode: "memory-fallback",
      queryMs: Math.max(1, Math.round(performance.now() - start)),
      lastError: this.lastError,
      includeSimulated,
      simulatedExcluded,
      summary: {
        totalEvents: companyEvents.length,
        hookCalls: hookEvents.length,
        stopGateCalls: stopGateEvents.length,
        mcpCalls: mcpEvents.length,
        webActions: webEvents.length,
        extractJobs: extractEvents.length,
        extractErrors: extractEvents.filter((e) => isRealErrorRow(e)).length,
        mcpErrors: mcpEvents.filter((e) => isRealErrorRow(e)).length,
        totalErrors: errorEvents.length,
        driftViolations: driftEvents.length,
        escalations: stopGateEvents.filter((e) => e.decision === "error").length,
        legacyDriftOmitted,
        legacyErrorsOmitted,
        injectionRatePct:
          hookEvents.length > 0 ? Math.round((hookInjections / hookEvents.length) * 100) : 0,
        hookP95Ms: percentile(
          hookEvents.map((e) => e.latency_ms),
          0.95
        ),
        selfHealRatePct:
          driftedSessions > 0 ? Math.round((healedSessions / driftedSessions) * 100) : null,
      },
      decisions,
      clients,
      driftRules,
      topOffenders,
      failureHotspots,
      toolBreakdown,
      brands,
      hourly,
      recentEvents,
    };
  }

  async simulateBurst(companyIdRaw: string, countRaw = 12): Promise<TelemetryEventRow[]> {
    const companyId = cleanText(companyIdRaw || "finn", 64) || "finn";
    const count = Math.max(1, Math.min(50, Math.round(Number(countRaw) || 12)));
    const clients = ["claude-code", "cursor", "codex"];
    const driftSamples = [
      {
        rule: "brand-palette-color",
        offending: "bg-purple-600",
        expected: "replace off-brand Tailwind class with #0072EA",
        file: "src/components/PricingCard.tsx:48",
      },
      {
        rule: "brand-font-family",
        offending: "Roboto",
        expected: "use a brand font family",
        file: "src/styles/hero.css:14",
      },
      {
        rule: "brand-voice-rule",
        offending: 'formal "Sie"',
        expected: 'use informal "Du" instead of formal "Sie"',
        file: "src/pages/Checkout.tsx:89",
      },
    ];
    const tools = ["get_brand_brief", "retrieve_brand_assets", "check_brand_compliance", "get_brand_photos"];
    const now = Date.now();

    const burst: TelemetryEventInput[] = [];
    for (let i = 0; i < count; i++) {
      const ts = new Date(now - i * 850);
      const client = clients[Math.floor(Math.random() * clients.length)];
      const r = Math.random();

      if (r < 0.45) {
        const decision: TelemetryDecision =
          r < 0.3 ? "inject_context" : r < 0.4 ? "allow" : "block";
        burst.push({
          ts,
          company_id: companyId,
          event_type: "hook_classify",
          agent_client: client,
          decision,
          tool_name: "prompt_hook",
          latency_ms: 28 + Math.floor(Math.random() * 68),
          token_matches: decision === "allow" ? 0 : 4 + Math.floor(Math.random() * 12),
          is_simulated: 1,
        });
      } else if (r < 0.75) {
        burst.push({
          ts,
          company_id: companyId,
          event_type: "mcp_tool_call",
          agent_client: client,
          decision: "ok",
          tool_name: tools[Math.floor(Math.random() * tools.length)],
          latency_ms: 12 + Math.floor(Math.random() * 24),
          token_matches: 8 + Math.floor(Math.random() * 14),
          is_simulated: 1,
        });
      } else {
        const sample = driftSamples[i % driftSamples.length];
        burst.push({
          ts,
          company_id: companyId,
          event_type: "drift_detected",
          agent_client: client,
          decision: "block",
          tool_name: "post_edit_check",
          rule_key: sample.rule,
          offending_value: sample.offending,
          expected_value: sample.expected,
          file_path: sample.file,
          tree_path: "/portal",
          error_message: `${sample.rule}: ${sample.offending} -> ${sample.expected}`,
          latency_ms: 35 + Math.floor(Math.random() * 40),
          token_matches: 3 + Math.floor(Math.random() * 5),
          is_simulated: 1,
        });
      }
    }

    const rows = this.trackBatch(burst);
    if (this.isConfigured()) {
      await this.flush();
    }
    return rows;
  }
}

let singleton: ClickHouseTelemetry | null = null;

export function getTelemetry(): ClickHouseTelemetry {
  if (!singleton) {
    singleton = new ClickHouseTelemetry();
  }
  return singleton;
}
