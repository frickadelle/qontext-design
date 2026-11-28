import { describe, expect, test } from "bun:test";
import { ClickHouseTelemetry, formatClickHouseTimestamp } from "./clickhouse";

describe("ClickHouseTelemetry", () => {
  test("formats timestamps in ClickHouse DateTime64 UTC format", () => {
    const formatted = formatClickHouseTimestamp("2026-11-28T14:20:05.123Z");
    expect(formatted).toBe("2026-11-28 14:20:05.123");
  });

  test("aggregates events per company in memory fallback mode", async () => {
    const telemetry = new ClickHouseTelemetry({
      url: "",
      seedDemoData: false,
    });

    telemetry.trackBatch([
      {
        company_id: "finn",
        event_type: "hook_classify",
        agent_client: "claude-code",
        decision: "inject_context",
        latency_ms: 60,
        token_matches: 10,
      },
      {
        company_id: "finn",
        event_type: "hook_classify",
        agent_client: "cursor",
        decision: "allow",
        latency_ms: 30,
      },
      {
        company_id: "finn",
        event_type: "drift_detected",
        agent_client: "codex",
        decision: "block",
        rule_key: "button-border-radius",
        latency_ms: 82,
      },
      {
        company_id: "other-co",
        event_type: "mcp_tool_call",
        agent_client: "cursor",
        decision: "ok",
        tool_name: "get_design_tokens",
        latency_ms: 15,
      },
    ]);

    const res = await telemetry.getAnalytics("finn", 24);
    expect(res.storageMode).toBe("memory-fallback");
    expect(res.summary.totalEvents).toBe(3);
    expect(res.summary.hookCalls).toBe(2);
    expect(res.summary.driftViolations).toBe(1);
    expect(res.summary.injectionRatePct).toBe(50);
    expect(res.summary.hookP95Ms).toBe(60);
    expect(res.driftRules).toEqual([{ ruleKey: "button-border-radius", violations: 1 }]);
    expect(res.recentEvents.every((e) => e.company_id === "finn")).toBe(true);
  });

  test("sends DDL, JSONEachRow inserts, and parameterized SQL to ClickHouse HTTP API", async () => {
    const calls: { url: string; body: string; auth: string | null }[] = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const body = typeof init?.body === "string" ? init.body : "";
      const headers = new Headers(init?.headers);
      calls.push({ url, body, auth: headers.get("Authorization") });

      if (body.includes("CREATE TABLE IF NOT EXISTS")) {
        return new Response("", { status: 200 });
      }
      if (url.includes("INSERT+INTO+qontext_events+FORMAT+JSONEachRow")) {
        return new Response("", { status: 200 });
      }
      if (body.includes("AS total_events")) {
        return new Response(
          JSON.stringify({
            total_events: 12,
            hook_calls: 8,
            mcp_calls: 3,
            drift_violations: 1,
            hook_injections: 6,
            hook_p95_ms: 71,
          }) + "\n",
          { status: 200 }
        );
      }
      if (body.includes("GROUP BY decision")) {
        return new Response(
          JSON.stringify({ decision: "inject_context", calls: 6, p50_ms: 52, p95_ms: 71 }) + "\n",
          { status: 200 }
        );
      }
      if (body.includes("GROUP BY agent_client")) {
        return new Response(JSON.stringify({ agent_client: "claude-code", calls: 9 }) + "\n", {
          status: 200,
        });
      }
      if (body.includes("GROUP BY rule_key")) {
        return new Response(
          JSON.stringify({ rule_key: "brand-primary-hex", violations: 1 }) + "\n",
          { status: 200 }
        );
      }
      if (body.includes("toStartOfHour")) {
        return new Response(
          JSON.stringify({ hour: "14:00", events: 12, injections: 6, blocks: 1 }) + "\n",
          { status: 200 }
        );
      }
      return new Response("", { status: 200 });
    }) as typeof fetch;

    const telemetry = new ClickHouseTelemetry({
      url: "https://example.clickhouse.cloud:8443/",
      user: "qontext",
      password: "secret-password",
      database: "analytics",
      seedDemoData: false,
      fetchImpl: mockFetch,
    });

    telemetry.track({
      company_id: "finn",
      event_type: "hook_classify",
      agent_client: "claude-code",
      decision: "inject_context",
      latency_ms: 64,
    });

    const flushed = await telemetry.flush();
    expect(flushed).toBe(1);

    const analytics = await telemetry.getAnalytics("finn'; DROP TABLE qontext_events; --", 24);
    expect(analytics.storageMode).toBe("clickhouse");
    expect(analytics.summary.totalEvents).toBe(12);
    expect(analytics.summary.injectionRatePct).toBe(75);
    expect(analytics.summary.hookP95Ms).toBe(71);

    // Verify Basic Auth & parameterized query strings (no SQL interpolation)
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("qontext:secret-password").toString("base64")}`);
    expect(calls.some((c) => c.body.includes("CREATE TABLE IF NOT EXISTS qontext_events"))).toBe(true);
    const queryCalls = calls.filter((c) => c.body.includes("FORMAT JSONEachRow"));
    expect(queryCalls.length).toBe(6);
    for (const q of queryCalls) {
      expect(q.url).toContain("param_company_id=");
      expect(q.body).not.toContain("DROP TABLE");
    }
  });

  test("degrades gracefully to memory fallback if ClickHouse returns 500", async () => {
    const failingFetch = (async () => new Response("Internal Error", { status: 500 })) as typeof fetch;
    const telemetry = new ClickHouseTelemetry({
      url: "https://broken.clickhouse.cloud:8443",
      seedDemoData: false,
      fetchImpl: failingFetch,
    });

    telemetry.track({
      company_id: "finn",
      event_type: "mcp_tool_call",
      agent_client: "cursor",
      decision: "ok",
      tool_name: "get_logo_assets",
      latency_ms: 19,
    });

    const res = await telemetry.getAnalytics("finn", 24);
    expect(res.storageMode).toBe("memory-fallback");
    expect(res.lastError).toContain("500");
    expect(res.summary.mcpCalls).toBe(1);
  });

  test("recovers ensureSchema after a thrown network error", async () => {
    let attempts = 0;
    const flakyFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      attempts += 1;
      const body = typeof init?.body === "string" ? init.body : "";
      if (attempts === 1) {
        throw new Error("ECONNRESET");
      }
      if (body.includes("CREATE TABLE IF NOT EXISTS")) {
        return new Response("", { status: 200 });
      }
      if (body.includes("AS total_events")) {
        return new Response(
          JSON.stringify({
            total_events: 4,
            hook_calls: 2,
            mcp_calls: 2,
            drift_violations: 0,
            hook_injections: 1,
            hook_p95_ms: 40,
          }) + "\n",
          { status: 200 }
        );
      }
      return new Response("", { status: 200 });
    }) as typeof fetch;

    const telemetry = new ClickHouseTelemetry({
      url: "https://flaky.clickhouse.cloud:8443",
      seedDemoData: false,
      fetchImpl: flakyFetch,
    });

    const first = await telemetry.getAnalytics("finn", 24);
    expect(first.storageMode).toBe("memory-fallback");
    expect(first.lastError).toContain("ECONNRESET");

    const second = await telemetry.getAnalytics("finn", 168);
    expect(second.storageMode).toBe("clickhouse");
    expect(second.lastError).toBeNull();
    expect(second.summary.totalEvents).toBe(4);
  });
});
