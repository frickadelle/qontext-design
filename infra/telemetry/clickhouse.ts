/**
 * Zero-dependency ClickHouse HTTP telemetry client for Qontext Design.
 *
 * - Writes events asynchronously via a non-blocking in-memory batcher so the
 *   sub-200ms prompt-classifier hook never blocks on analytics I/O.
 * - Uses parameterized ClickHouse HTTP queries (param_<name>) for SQL safety.
 * - Falls back seamlessly to a bounded in-memory ring buffer when CLICKHOUSE_URL
 *   is not configured yet (or temporarily unreachable), so local dev and early
 *   hackathon demos work immediately and flip to ClickHouse Cloud as soon as
 *   GCP Secret Manager secrets are populated.
 */

export type TelemetryEventType =
  | "hook_classify"
  | "mcp_tool_call"
  | "drift_detected"
  | "extract_job";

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

export interface HourlyBucket {
  hour: string;
  events: number;
  injections: number;
  blocks: number;
}

export interface AnalyticsResponse {
  companyId: string;
  windowHours: number;
  storageMode: "clickhouse" | "memory-fallback";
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
  "mcp_tool_call",
  "drift_detected",
  "extract_job",
]);

const VALID_DECISIONS = new Set<TelemetryDecision>([
  "allow",
  "inject_context",
  "block",
  "ok",
  "error",
]);

const DEFAULT_TABLE = "qontext_events";

function sanitizeIdentifier(value: string, fallback: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) ? value : fallback;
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

function normalizeEvent(input: TelemetryEventInput): TelemetryEventRow {
  const companyId = String(input.company_id || "finn").trim().slice(0, 64) || "finn";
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
    agent_client: String(input.agent_client || "claude-code").trim().slice(0, 64) || "claude-code",
    decision,
    tool_name: String(input.tool_name || "").trim().slice(0, 64),
    rule_key: String(input.rule_key || "").trim().slice(0, 80),
    latency_ms: clampUInt16(input.latency_ms),
    token_matches: clampUInt16(input.token_matches),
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

function createSeedEvents(nowMs = Date.now()): TelemetryEventRow[] {
  const companies = ["finn", "bbh"];
  const clients = ["claude-code", "cursor", "codex", "web-ui"];
  const rules = [
    "button-border-radius",
    "brand-primary-hex",
    "heading-font-family",
    "logo-dark-variant",
    "card-surface-contrast",
  ];
  const tools = ["get_design_tokens", "get_logo_assets", "get_component_template", "check_brand_drift"];

  const seeded: TelemetryEventRow[] = [];
  for (const company of companies) {
    const multiplier = company === "finn" ? 1 : 0.65;
    const totalPoints = Math.round(48 * multiplier);

    for (let i = 0; i < totalPoints; i++) {
      const hoursAgo = (i * 0.45) % 23.5;
      const ts = new Date(nowMs - hoursAgo * 3_600_000 - (i % 17) * 41_000);
      const client = clients[(i + (company === "finn" ? 0 : 1)) % clients.length];
      const mod = i % 10;

      if (mod < 5) {
        const decision: TelemetryDecision = mod === 0 ? "allow" : mod === 4 ? "block" : "inject_context";
        seeded.push(
          normalizeEvent({
            ts,
            company_id: company,
            event_type: "hook_classify",
            agent_client: client,
            decision,
            latency_ms: decision === "allow" ? 28 + (i % 19) : decision === "block" ? 74 + (i % 34) : 52 + (i % 38),
            token_matches: decision === "allow" ? 0 : 6 + (i % 11),
          })
        );
      } else if (mod < 8) {
        seeded.push(
          normalizeEvent({
            ts,
            company_id: company,
            event_type: "mcp_tool_call",
            agent_client: client,
            decision: "ok",
            tool_name: tools[i % tools.length],
            latency_ms: 14 + (i % 24),
            token_matches: 8 + (i % 16),
          })
        );
      } else {
        seeded.push(
          normalizeEvent({
            ts,
            company_id: company,
            event_type: "drift_detected",
            agent_client: client,
            decision: i % 3 === 0 ? "block" : "inject_context",
            rule_key: rules[i % rules.length],
            latency_ms: 41 + (i % 28),
            token_matches: 3 + (i % 6),
          })
        );
      }
    }
  }
  return seeded.sort((a, b) => a.ts.localeCompare(b.ts));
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
      seedDemoData: partial.seedDemoData ?? true,
      fetchImpl: partial.fetchImpl ?? fetch,
    };

    if (!this.isConfigured() && this.cfg.seedDemoData) {
      this.memoryBuffer.push(...createSeedEvents());
    }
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

  async ensureSchema(): Promise<void> {
    if (!this.isConfigured()) return;
    if (this.schemaReadyPromise) return this.schemaReadyPromise;

    const ddl = `
      CREATE TABLE IF NOT EXISTS ${this.cfg.table} (
        ts            DateTime64(3, 'UTC') DEFAULT now64(3),
        company_id    LowCardinality(String),
        event_type    LowCardinality(String),
        agent_client  LowCardinality(String),
        decision      LowCardinality(String),
        tool_name     LowCardinality(String) DEFAULT '',
        rule_key      LowCardinality(String) DEFAULT '',
        latency_ms    UInt16 DEFAULT 0,
        token_matches UInt16 DEFAULT 0
      ) ENGINE = MergeTree()
      PARTITION BY toYYYYMM(ts)
      ORDER BY (company_id, event_type, ts)
    `.trim();

    this.schemaReadyPromise = (async () => {
      try {
        const res = await this.cfg.fetchImpl(this.buildEndpoint({}), {
          method: "POST",
          headers: {
            ...this.authHeaders(),
            "Content-Type": "text/plain; charset=utf-8",
          },
          body: ddl,
          signal: AbortSignal.timeout(8_000),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new Error(`ClickHouse DDL failed (${res.status}): ${text.slice(0, 200)}`);
        }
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

  async getAnalytics(companyIdRaw: string, windowHoursRaw = 24): Promise<AnalyticsResponse> {
    const companyId = String(companyIdRaw || "finn").trim().slice(0, 64) || "finn";
    const windowHours = Math.max(1, Math.min(720, Math.round(Number(windowHoursRaw) || 24)));
    const start = performance.now();

    if (this.isConfigured()) {
      try {
        await this.ensureSchema();
        const params = { company_id: companyId, hours: windowHours };
        const t = this.cfg.table;

        const [summaryRows, decisionRows, clientRows, driftRows, hourlyRows, recentRows] =
          await Promise.all([
            this.runQuery<{
              total_events: string | number;
              hook_calls: string | number;
              mcp_calls: string | number;
              drift_violations: string | number;
              hook_injections: string | number;
              hook_p95_ms: string | number;
            }>(
              `SELECT
                count() AS total_events,
                countIf(event_type = 'hook_classify') AS hook_calls,
                countIf(event_type = 'mcp_tool_call') AS mcp_calls,
                countIf(event_type = 'drift_detected') AS drift_violations,
                countIf(event_type = 'hook_classify' AND decision = 'inject_context') AS hook_injections,
                round(quantileIf(0.95)(latency_ms, event_type = 'hook_classify')) AS hook_p95_ms
              FROM ${t}
              WHERE company_id = {company_id:String}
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
              WHERE company_id = {company_id:String}
                AND event_type = 'hook_classify'
                AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
              GROUP BY decision
              ORDER BY calls DESC`,
              params
            ),
            this.runQuery<{ agent_client: string; calls: string | number }>(
              `SELECT agent_client, count() AS calls
              FROM ${t}
              WHERE company_id = {company_id:String}
                AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
              GROUP BY agent_client
              ORDER BY calls DESC
              LIMIT 8`,
              params
            ),
            this.runQuery<{ rule_key: string; violations: string | number }>(
              `SELECT rule_key, count() AS violations
              FROM ${t}
              WHERE company_id = {company_id:String}
                AND event_type = 'drift_detected'
                AND rule_key != ''
                AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
              GROUP BY rule_key
              ORDER BY violations DESC
              LIMIT 8`,
              params
            ),
            this.runQuery<{
              hour: string;
              events: string | number;
              injections: string | number;
              blocks: string | number;
            }>(
              `SELECT hour, events, injections, blocks
              FROM (
                SELECT
                  toStartOfHour(ts) AS bucket_ts,
                  formatDateTime(toStartOfHour(ts), ${windowHours > 24 ? "'%m-%d %H:00'" : "'%H:00'"}) AS hour,
                  count() AS events,
                  countIf(decision = 'inject_context') AS injections,
                  countIf(decision = 'block') AS blocks
                FROM ${t}
                WHERE company_id = {company_id:String}
                  AND ts >= now64(3) - INTERVAL {hours:UInt16} HOUR
                GROUP BY bucket_ts
                ORDER BY bucket_ts DESC
                LIMIT 24
              )
              ORDER BY bucket_ts ASC`,
              params
            ),
            this.runQuery<TelemetryEventRow>(
              `SELECT ts, company_id, event_type, agent_client, decision, tool_name, rule_key, latency_ms, token_matches
              FROM ${t}
              WHERE company_id = {company_id:String}
              ORDER BY ts DESC
              LIMIT 15`,
              { company_id: companyId }
            ),
          ]);

        this.lastError = null;
        const s = summaryRows[0];
        const hookCalls = Number(s?.hook_calls ?? 0);
        const hookInjections = Number(s?.hook_injections ?? 0);
        const hookP95Ms = Number.isFinite(Number(s?.hook_p95_ms)) ? Number(s?.hook_p95_ms) : 0;

        return {
          companyId,
          windowHours,
          storageMode: "clickhouse",
          queryMs: Math.max(1, Math.round(performance.now() - start)),
          lastError: null,
          summary: {
            totalEvents: Number(s?.total_events ?? 0),
            hookCalls,
            mcpCalls: Number(s?.mcp_calls ?? 0),
            driftViolations: Number(s?.drift_violations ?? 0),
            injectionRatePct: hookCalls > 0 ? Math.round((hookInjections / hookCalls) * 100) : 0,
            hookP95Ms,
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
          hourly: hourlyRows.map((r) => ({
            hour: r.hour,
            events: Number(r.events),
            injections: Number(r.injections),
            blocks: Number(r.blocks),
          })),
          recentEvents: recentRows.map((r) => ({
            ...r,
            latency_ms: Number(r.latency_ms) || 0,
            token_matches: Number(r.token_matches) || 0,
          })),
        };
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        console.warn("[clickhouse] query failed, serving memory fallback:", this.lastError);
      }
    }

    return this.computeMemoryAnalytics(companyId, windowHours, start);
  }

  private computeMemoryAnalytics(
    companyId: string,
    windowHours: number,
    start: number
  ): AnalyticsResponse {
    const cutoffMs = Date.now() - windowHours * 3_600_000;
    const companyEvents = this.memoryBuffer.filter((ev) => {
      if (ev.company_id !== companyId) return false;
      const evMs = Date.parse(ev.ts.replace(" ", "T") + "Z");
      return Number.isNaN(evMs) || evMs >= cutoffMs;
    });

    const hookEvents = companyEvents.filter((e) => e.event_type === "hook_classify");
    const mcpEvents = companyEvents.filter((e) => e.event_type === "mcp_tool_call");
    const driftEvents = companyEvents.filter((e) => e.event_type === "drift_detected");

    const decisionMap = new Map<string, number[]>();
    for (const ev of hookEvents) {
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
      .slice(0, 8);

    const ruleCounts = new Map<string, number>();
    for (const ev of driftEvents) {
      if (!ev.rule_key) continue;
      ruleCounts.set(ev.rule_key, (ruleCounts.get(ev.rule_key) ?? 0) + 1);
    }
    const driftRules: DriftRuleBreakdown[] = [...ruleCounts.entries()]
      .map(([ruleKey, violations]) => ({ ruleKey, violations }))
      .sort((a, b) => b.violations - a.violations)
      .slice(0, 8);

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
        bucket: { hour: label, events: 0, injections: 0, blocks: 0 },
      };
      existing.bucket.events += 1;
      if (ev.decision === "inject_context") existing.bucket.injections += 1;
      if (ev.decision === "block") existing.bucket.blocks += 1;
      hourMap.set(String(sortKey), existing);
    }
    const hourly = [...hourMap.values()]
      .sort((a, b) => a.sortKey - b.sortKey)
      .slice(-24)
      .map((x) => x.bucket);

    const recentEvents = [...this.memoryBuffer]
      .filter((e) => e.company_id === companyId)
      .sort((a, b) => b.ts.localeCompare(a.ts))
      .slice(0, 15);

    const hookInjections = hookEvents.filter((e) => e.decision === "inject_context").length;

    return {
      companyId,
      windowHours,
      storageMode: "memory-fallback",
      queryMs: Math.max(1, Math.round(performance.now() - start)),
      lastError: this.lastError,
      summary: {
        totalEvents: companyEvents.length,
        hookCalls: hookEvents.length,
        mcpCalls: mcpEvents.length,
        driftViolations: driftEvents.length,
        injectionRatePct:
          hookEvents.length > 0 ? Math.round((hookInjections / hookEvents.length) * 100) : 0,
        hookP95Ms: percentile(
          hookEvents.map((e) => e.latency_ms),
          0.95
        ),
      },
      decisions,
      clients,
      driftRules,
      hourly,
      recentEvents,
    };
  }

  async simulateBurst(companyIdRaw: string, countRaw = 12): Promise<TelemetryEventRow[]> {
    const companyId = String(companyIdRaw || "finn").trim().slice(0, 64) || "finn";
    const count = Math.max(1, Math.min(50, Math.round(Number(countRaw) || 12)));
    const clients = ["claude-code", "cursor", "codex"];
    const rules = ["button-border-radius", "brand-primary-hex", "heading-font-family", "logo-dark-variant"];
    const tools = ["get_design_tokens", "get_logo_assets", "get_component_template"];
    const now = Date.now();

    const burst: TelemetryEventInput[] = [];
    for (let i = 0; i < count; i++) {
      const ts = new Date(now - i * 850);
      const client = clients[Math.floor(Math.random() * clients.length)];
      const r = Math.random();

      if (r < 0.55) {
        const decision: TelemetryDecision =
          r < 0.36 ? "inject_context" : r < 0.48 ? "allow" : "block";
        burst.push({
          ts,
          company_id: companyId,
          event_type: "hook_classify",
          agent_client: client,
          decision,
          latency_ms: 28 + Math.floor(Math.random() * 68),
          token_matches: decision === "allow" ? 0 : 4 + Math.floor(Math.random() * 12),
        });
      } else if (r < 0.8) {
        burst.push({
          ts,
          company_id: companyId,
          event_type: "mcp_tool_call",
          agent_client: client,
          decision: "ok",
          tool_name: tools[Math.floor(Math.random() * tools.length)],
          latency_ms: 12 + Math.floor(Math.random() * 24),
          token_matches: 8 + Math.floor(Math.random() * 14),
        });
      } else {
        burst.push({
          ts,
          company_id: companyId,
          event_type: "drift_detected",
          agent_client: client,
          decision: Math.random() < 0.4 ? "block" : "inject_context",
          rule_key: rules[Math.floor(Math.random() * rules.length)],
          latency_ms: 35 + Math.floor(Math.random() * 40),
          token_matches: 3 + Math.floor(Math.random() * 5),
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
