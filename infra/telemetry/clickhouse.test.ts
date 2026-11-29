import { describe, expect, test } from "bun:test";
import { ClickHouseTelemetry, formatClickHouseTimestamp } from "./clickhouse";

describe("ClickHouseTelemetry", () => {
  test("formats timestamps in ClickHouse DateTime64 UTC format", () => {
    const formatted = formatClickHouseTimestamp("2026-11-28T14:20:05.123Z");
    expect(formatted).toBe("2026-11-28 14:20:05.123");
  });

  test("aggregates root-cause drift, failures, self-heal rate, and excludes simulated rows by default", async () => {
    const telemetry = new ClickHouseTelemetry({
      url: "",
      seedDemoData: false,
    });

    telemetry.trackBatch([
      {
        company_id: "meiller",
        event_type: "hook_classify",
        agent_client: "claude-code",
        decision: "inject_context",
        tool_name: "prompt_hook",
        tree_path: "/portal",
        session_id: "sess-1",
        latency_ms: 60,
        token_matches: 10,
      },
      {
        company_id: "meiller",
        event_type: "drift_detected",
        agent_client: "claude-code",
        decision: "block",
        tool_name: "post_edit_check",
        rule_key: "brand-palette-color",
        offending_value: "#7C3AED",
        expected_value: "use #003B71",
        file_path: "Hero.tsx:42",
        tree_path: "/portal",
        error_message: "brand-palette-color: #7C3AED -> use #003B71",
        session_id: "sess-1",
        latency_ms: 48,
      },
      {
        company_id: "meiller",
        event_type: "stop_gate",
        agent_client: "claude-code",
        decision: "allow",
        tool_name: "stop_gate",
        file_path: "Hero.tsx",
        tree_path: "/portal",
        session_id: "sess-1",
        latency_ms: 95,
      },
      {
        company_id: "meiller",
        event_type: "extract_job",
        agent_client: "qontext-web",
        decision: "error",
        tool_name: "extract_web",
        rule_key: "extract_timeout",
        file_path: "https://meiller.com",
        error_message: "Request timed out after 60s",
        latency_ms: 60000,
      },
      {
        company_id: "meiller",
        event_type: "drift_detected",
        agent_client: "cursor",
        decision: "block",
        rule_key: "brand-palette-color",
        offending_value: "#FF00FF",
        is_simulated: 1,
        latency_ms: 30,
      },
      {
        company_id: "finn",
        event_type: "mcp_tool_call",
        agent_client: "cursor",
        decision: "ok",
        tool_name: "get_brand_brief",
        latency_ms: 15,
      },
    ]);

    const meiller = await telemetry.getAnalytics("meiller", 24);
    expect(meiller.storageMode).toBe("memory-fallback");
    expect(meiller.simulatedExcluded).toBe(1);
    expect(meiller.summary.totalEvents).toBe(4);
    expect(meiller.summary.hookCalls).toBe(1);
    expect(meiller.summary.stopGateCalls).toBe(1);
    expect(meiller.summary.driftViolations).toBe(1);
    expect(meiller.summary.extractJobs).toBe(1);
    expect(meiller.summary.extractErrors).toBe(1);
    expect(meiller.summary.totalErrors).toBe(1);
    expect(meiller.summary.injectionRatePct).toBe(100);
    expect(meiller.summary.selfHealRatePct).toBe(100);
    expect(meiller.topOffenders).toHaveLength(1);
    expect(meiller.topOffenders[0].offendingValue).toBe("#7C3AED");
    expect(meiller.topOffenders[0].expectedValue).toBe("use #003B71");
    expect(meiller.topOffenders[0].sampleFile).toBe("Hero.tsx:42");
    expect(meiller.failureHotspots).toHaveLength(1);
    expect(meiller.failureHotspots[0].errorMessage).toBe("Request timed out after 60s");
    expect(meiller.failureHotspots[0].sampleTarget).toBe("https://meiller.com");
    expect(meiller.recentEvents.every((e) => e.company_id === "meiller" && e.is_simulated === 0)).toBe(true);

    // Multi-brand "all" view returns both brands and hides simulated rows
    const all = await telemetry.getAnalytics("all", 24);
    expect(all.companyId).toBe("all");
    expect(all.summary.totalEvents).toBe(5);
    expect(all.brands.map((b) => b.companyId)).toEqual(["meiller", "finn"]);

    // Opt-in includeSimulated reveals the simulated row
    const withSim = await telemetry.getAnalytics("meiller", 24, { includeSimulated: true });
    expect(withSim.simulatedExcluded).toBe(0);
    expect(withSim.summary.driftViolations).toBe(2);
  });

  test("sends DDL, ALTER migration, JSONEachRow inserts, and parameterized SQL to ClickHouse HTTP API", async () => {
    const calls: { url: string; body: string; auth: string | null }[] = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const body = typeof init?.body === "string" ? init.body : "";
      const headers = new Headers(init?.headers);
      calls.push({ url, body, auth: headers.get("Authorization") });

      if (body.includes("CREATE TABLE IF NOT EXISTS") || body.includes("ALTER TABLE")) {
        return new Response("", { status: 200 });
      }
      if (url.includes("INSERT+INTO+qontext_events+FORMAT+JSONEachRow")) {
        return new Response("", { status: 200 });
      }
      if (body.includes("AS total_events")) {
        return new Response(
          JSON.stringify({
            total_events: 12,
            simulated_excluded: 2,
            hook_calls: 8,
            stop_gate_calls: 2,
            mcp_calls: 3,
            web_actions: 0,
            extract_jobs: 1,
            extract_errors: 0,
            total_errors: 0,
            drift_violations: 1,
            escalations: 0,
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
      if (body.includes("GROUP BY rule_key, offending_value")) {
        return new Response(
          JSON.stringify({
            rule_key: "brand-palette-color",
            offending_value: "#9333EA",
            expected_value: "use #0072EA",
            violations: 1,
            last_seen: "2026-11-29 09:00:00.000",
            sample_file: "Card.tsx:12",
            sample_company: "finn",
          }) + "\n",
          { status: 200 }
        );
      }
      if (body.includes("GROUP BY rule_key")) {
        return new Response(
          JSON.stringify({ rule_key: "brand-palette-color", violations: 1 }) + "\n",
          { status: 200 }
        );
      }
      if (body.includes("AS drifted_sessions")) {
        return new Response(
          JSON.stringify({ drifted_sessions: 2, healed_sessions: 2 }) + "\n",
          { status: 200 }
        );
      }
      if (body.includes("toStartOfHour")) {
        return new Response(
          JSON.stringify({ hour: "14:00", events: 12, injections: 6, blocks: 1, errors: 0 }) + "\n",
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
    expect(analytics.simulatedExcluded).toBe(2);
    expect(analytics.summary.injectionRatePct).toBe(75);
    expect(analytics.summary.selfHealRatePct).toBe(100);
    expect(analytics.summary.hookP95Ms).toBe(71);
    expect(analytics.topOffenders[0].offendingValue).toBe("#9333EA");

    // Verify Basic Auth, schema migration DDL, and parameterized query strings
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("qontext:secret-password").toString("base64")}`);
    expect(calls.some((c) => c.body.includes("CREATE TABLE IF NOT EXISTS qontext_events"))).toBe(true);
    expect(calls.some((c) => c.body.includes("ALTER TABLE qontext_events ADD COLUMN IF NOT EXISTS offending_value"))).toBe(true);
    const queryCalls = calls.filter((c) => c.body.includes("FORMAT JSONEachRow"));
    expect(queryCalls.length).toBe(11);
    for (const q of queryCalls) {
      expect(q.body).not.toContain("DROP TABLE");
    }
    const scopedQueries = queryCalls.filter((q) => q.body.includes("{company_id:String}"));
    expect(scopedQueries.length).toBe(10);
    for (const q of scopedQueries) {
      expect(q.url).toContain("param_company_id=");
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
      tool_name: "get_brand_brief",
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
      if (body.includes("CREATE TABLE IF NOT EXISTS") || body.includes("ALTER TABLE")) {
        return new Response("", { status: 200 });
      }
      if (body.includes("AS total_events")) {
        return new Response(
          JSON.stringify({
            total_events: 4,
            simulated_excluded: 0,
            hook_calls: 2,
            stop_gate_calls: 0,
            mcp_calls: 2,
            web_actions: 0,
            extract_jobs: 0,
            extract_errors: 0,
            total_errors: 0,
            drift_violations: 0,
            escalations: 0,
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

  test("omits legacy empty-value drift/errors from hotspots, reclassifies legacy compliance blocks, and excludes drift rows from toolBreakdown", async () => {
    const telemetry = new ClickHouseTelemetry({ url: "", seedDemoData: false });

    telemetry.trackBatch([
      // Legacy drift row without offending_value
      {
        company_id: "meiller",
        event_type: "drift_detected",
        agent_client: "mcp-client",
        decision: "block",
        tool_name: "check_brand_compliance",
        rule_key: "brand-palette-color",
        latency_ms: 40,
      },
      // Real drift row with offending_value
      {
        company_id: "meiller",
        event_type: "drift_detected",
        agent_client: "mcp-client",
        decision: "block",
        tool_name: "check_brand_compliance",
        rule_key: "brand-palette-color",
        offending_value: "#4C1D95",
        expected_value: "use #050505",
        latency_ms: 42,
      },
      // Legacy check_brand_compliance violation mistakenly recorded as decision=error with empty error_message
      {
        company_id: "meiller",
        event_type: "mcp_tool_call",
        agent_client: "mcp-client",
        decision: "error",
        tool_name: "check_brand_compliance",
        latency_ms: 50,
      },
      // Legacy extract error with empty error_message
      {
        company_id: "meiller",
        event_type: "extract_job",
        agent_client: "qontext-web",
        decision: "error",
        tool_name: "extract_web",
        latency_ms: 900,
      },
      // Diagnostic MCP error with real error_message
      {
        company_id: "meiller",
        event_type: "mcp_tool_call",
        agent_client: "mcp-client",
        decision: "error",
        tool_name: "generate_brand_image",
        error_message: "Model timeout",
        latency_ms: 1200,
      },
    ]);

    const res = await telemetry.getAnalytics("meiller", 24);
    expect(res.summary.driftViolations).toBe(2);
    expect(res.summary.legacyDriftOmitted).toBe(1);
    expect(res.topOffenders).toHaveLength(1);
    expect(res.topOffenders[0].offendingValue).toBe("#4C1D95");

    // Legacy compliance block is NOT counted as an error (1 extract + 1 mcp = 2 real errors)
    expect(res.summary.totalErrors).toBe(2);
    expect(res.summary.mcpErrors).toBe(1);
    expect(res.summary.legacyErrorsOmitted).toBe(1);
    expect(res.failureHotspots).toHaveLength(1);
    expect(res.failureHotspots[0].toolName).toBe("generate_brand_image");

    // toolBreakdown must not duplicate check_brand_compliance as drift_detected, and its legacy block has 0 errors
    expect(res.toolBreakdown.some((r) => r.eventType === "drift_detected")).toBe(false);
    const complianceRow = res.toolBreakdown.find((r) => r.toolName === "check_brand_compliance");
    expect(complianceRow?.calls).toBe(1);
    expect(complianceRow?.errors).toBe(0);

    // Recent events reclassify legacy compliance block to "block"
    const complianceEvent = res.recentEvents.find(
      (e) => e.event_type === "mcp_tool_call" && e.tool_name === "check_brand_compliance"
    );
    expect(complianceEvent?.decision).toBe("block");
  });
});
