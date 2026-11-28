/**
 * Core HTTP server for qontext-core until services/api/src/index.ts is added.
 * Serves the built Vite SPA from apps/web/dist, health probes, and ClickHouse
 * agent telemetry / analytics endpoints.
 */
import { existsSync, statSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { ESPRESSO_MODEL, F13ApiError, getF13Client } from "./ai/f13";
import { getTelemetry, type TelemetryEventInput } from "./telemetry/clickhouse";

const PORT = Number(process.env.PORT || 8080);
const DIST_DIR = resolve(process.cwd(), "apps/web/dist");
const INDEX_FILE = join(DIST_DIR, "index.html");

const telemetry = getTelemetry();
const f13 = getF13Client();

function jsonHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extra,
  };
}

function parseEventsBody(payload: unknown): TelemetryEventInput[] {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is TelemetryEventInput => Boolean(item && typeof item === "object"));
  }
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.events)) {
      return record.events.filter(
        (item): item is TelemetryEventInput => Boolean(item && typeof item === "object")
      );
    }
    return [record as unknown as TelemetryEventInput];
  }
  return [];
}

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  // F13 Espresso SVG drawings can take up to 300s; raise idleTimeout to Bun's max (255s).
  idleTimeout: 255,
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/api/health" || url.pathname === "/health") {
      return Response.json(
        {
          ok: true,
          service: "qontext-core",
          mode: "web-and-telemetry",
          telemetry: telemetry.getHealth(),
          f13: {
            configured: f13.isConfigured(),
            model: ESPRESSO_MODEL,
          },
        },
        { headers: jsonHeaders() }
      );
    }

    if (url.pathname === "/api/f13/status" && req.method === "GET") {
      const overrideKey = req.headers.get("x-espresso-api-key") || undefined;
      const shouldVerify = url.searchParams.get("verify") === "1";
      const configured = f13.isConfigured();
      if (shouldVerify) {
        const verification = await f13.verifyKey(overrideKey);
        return Response.json(
          {
            configured,
            source: configured ? "server-env" : overrideKey ? "request-header" : "none",
            model: ESPRESSO_MODEL,
            verified: verification.ok,
            models: verification.models,
            error: verification.error ?? null,
          },
          { status: verification.ok ? 200 : verification.status, headers: jsonHeaders() }
        );
      }
      return Response.json(
        {
          configured,
          source: configured ? "server-env" : "none",
          model: ESPRESSO_MODEL,
        },
        { headers: jsonHeaders() }
      );
    }

    if (url.pathname === "/api/f13/draw" && req.method === "POST") {
      const startedAt = Date.now();
      let workspaceId = "finn";
      try {
        const body = (await req.json()) as Record<string, unknown>;
        if (typeof body.workspaceId === "string" && body.workspaceId.trim()) {
          workspaceId = body.workspaceId.trim();
        }
        const overrideKey = req.headers.get("x-espresso-api-key") || undefined;
        const result = await f13.draw(
          {
            prompt: typeof body.prompt === "string" ? body.prompt : "",
            labels: body.labels === true,
            language:
              typeof body.language === "string" && body.language.trim()
                ? body.language.trim()
                : undefined,
            photo: body.photo === true,
          },
          overrideKey
        );

        telemetry.track({
          company_id: workspaceId,
          event_type: "mcp_tool_call",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "f13_espresso_draw",
          latency_ms: result.durationMs,
        });

        return Response.json(result, { headers: jsonHeaders() });
      } catch (err) {
        const latencyMs = Math.max(1, Date.now() - startedAt);
        if (err instanceof F13ApiError) {
          telemetry.track({
            company_id: workspaceId,
            event_type: "mcp_tool_call",
            agent_client: "qontext-web",
            decision: "error",
            tool_name: "f13_espresso_draw",
            rule_key: err.code,
            latency_ms: latencyMs,
          });
          return Response.json(
            {
              error: {
                code: err.code,
                message: err.message,
                retryAfter: err.retryAfter,
              },
            },
            { status: err.status, headers: jsonHeaders() }
          );
        }
        return Response.json(
          { error: { code: "invalid_json", message: "Invalid JSON payload." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
    }

    if (url.pathname === "/api/telemetry/events" && req.method === "POST") {
      try {
        const body = await req.json();
        const events = parseEventsBody(body);
        if (events.length === 0) {
          return Response.json(
            { error: "Expected an event object or non-empty events array." },
            { status: 400, headers: jsonHeaders() }
          );
        }
        const accepted = telemetry.trackBatch(events);
        return Response.json(
          {
            accepted: accepted.length,
            telemetry: telemetry.getHealth(),
          },
          { status: 202, headers: jsonHeaders() }
        );
      } catch {
        return Response.json(
          { error: "Invalid JSON payload." },
          { status: 400, headers: jsonHeaders() }
        );
      }
    }

    if (url.pathname === "/api/telemetry/simulate" && req.method === "POST") {
      let companyId = url.searchParams.get("companyId") || "finn";
      let count = Number(url.searchParams.get("count") || 12);
      let hours = Number(url.searchParams.get("hours") || 24);
      try {
        const body = (await req.json()) as Record<string, unknown>;
        if (typeof body.companyId === "string" && body.companyId.trim()) {
          companyId = body.companyId.trim();
        }
        if (typeof body.count === "number") count = body.count;
        if (typeof body.hours === "number") hours = body.hours;
      } catch {
        // Optional body — query params/defaults are fine.
      }
      const generated = await telemetry.simulateBurst(companyId, count);
      const analytics = await telemetry.getAnalytics(companyId, hours);
      return Response.json(
        {
          generated: generated.length,
          analytics,
        },
        { headers: jsonHeaders() }
      );
    }

    if (url.pathname === "/api/telemetry/flush" && req.method === "POST") {
      const flushed = await telemetry.flush();
      return Response.json(
        { flushed, telemetry: telemetry.getHealth() },
        { headers: jsonHeaders() }
      );
    }

    if (
      (url.pathname === "/api/analytics" || url.pathname.startsWith("/api/analytics/")) &&
      req.method === "GET"
    ) {
      const pathCompany = url.pathname.startsWith("/api/analytics/")
        ? decodeURIComponent(url.pathname.slice("/api/analytics/".length))
        : "";
      const companyId = pathCompany || url.searchParams.get("companyId") || "finn";
      const hours = Number(url.searchParams.get("hours") || 24);
      const analytics = await telemetry.getAnalytics(companyId, hours);
      return Response.json(analytics, { headers: jsonHeaders() });
    }

    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
    const candidate = join(DIST_DIR, rel === "/" ? "index.html" : rel);

    if (candidate.startsWith(DIST_DIR) && existsSync(candidate) && statSync(candidate).isFile()) {
      const isHashedAsset = url.pathname.startsWith("/assets/");
      return new Response(Bun.file(candidate), {
        headers: {
          "Cache-Control": isHashedAsset
            ? "public, max-age=31536000, immutable"
            : "public, max-age=0, must-revalidate",
        },
      });
    }

    if (existsSync(INDEX_FILE)) {
      return new Response(Bun.file(INDEX_FILE), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=0, must-revalidate",
        },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
});

async function shutdown(signal: string) {
  console.log(`qontext-core received ${signal}, flushing telemetry...`);
  await telemetry.flush();
  server.stop();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

console.log(
  `qontext-core listening on http://${server.hostname}:${server.port} (telemetry=${telemetry.getHealth().mode})`
);
