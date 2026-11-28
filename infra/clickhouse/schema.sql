-- Canonical ClickHouse schema for Qontext Design agent telemetry & enforcement analytics.
-- Applied automatically on startup by infra/telemetry/clickhouse.ts (CREATE TABLE IF NOT EXISTS).
-- Run manually in ClickHouse Cloud SQL Console if you want to pre-provision before first deploy.

CREATE TABLE IF NOT EXISTS qontext_events (
  ts            DateTime64(3, 'UTC') DEFAULT now64(3),
  company_id    LowCardinality(String),
  event_type    LowCardinality(String), -- 'hook_classify' | 'mcp_tool_call' | 'drift_detected' | 'extract_job'
  agent_client  LowCardinality(String), -- 'claude-code' | 'cursor' | 'codex' | 'web-ui'
  decision      LowCardinality(String), -- 'allow' | 'inject_context' | 'block' | 'ok' | 'error'
  tool_name     LowCardinality(String) DEFAULT '',
  rule_key      LowCardinality(String) DEFAULT '',
  latency_ms    UInt16 DEFAULT 0,
  token_matches UInt16 DEFAULT 0
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (company_id, event_type, ts);

-- Reference analytics queries used by GET /api/analytics:

-- 1) Hook decision breakdown + p95 latency
-- SELECT decision, count() AS calls, round(quantile(0.5)(latency_ms)) AS p50_ms, round(quantile(0.95)(latency_ms)) AS p95_ms
-- FROM qontext_events
-- WHERE company_id = 'finn' AND event_type = 'hook_classify' AND ts >= now64(3) - INTERVAL 24 HOUR
-- GROUP BY decision ORDER BY calls DESC;

-- 2) Agent client volume
-- SELECT agent_client, count() AS calls
-- FROM qontext_events
-- WHERE company_id = 'finn' AND ts >= now64(3) - INTERVAL 24 HOUR
-- GROUP BY agent_client ORDER BY calls DESC;

-- 3) Top design-drift rules caught
-- SELECT rule_key, count() AS violations
-- FROM qontext_events
-- WHERE company_id = 'finn' AND event_type = 'drift_detected' AND rule_key != '' AND ts >= now64(3) - INTERVAL 24 HOUR
-- GROUP BY rule_key ORDER BY violations DESC LIMIT 8;
