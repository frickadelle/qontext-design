-- Canonical ClickHouse schema for Qontext Design agent telemetry & diagnostic analytics.
-- Applied automatically on startup by infra/telemetry/clickhouse.ts (CREATE TABLE IF NOT EXISTS
-- plus idempotent ALTER TABLE ADD COLUMN IF NOT EXISTS migrations for existing deployments).

CREATE TABLE IF NOT EXISTS qontext_events (
  ts              DateTime64(3, 'UTC') DEFAULT now64(3),
  company_id      LowCardinality(String),
  event_type      LowCardinality(String), -- 'hook_classify' | 'stop_gate' | 'mcp_tool_call' | 'drift_detected' | 'extract_job' | 'web_action'
  agent_client    LowCardinality(String), -- 'claude-code' | 'cursor' | 'codex' | 'mcp-client' | 'qontext-web' | 'brand-playground'
  decision        LowCardinality(String), -- 'allow' | 'inject_context' | 'block' | 'ok' | 'error'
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
ORDER BY (company_id, event_type, ts);
