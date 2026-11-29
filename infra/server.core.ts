/**
 * Core HTTP server for qontext-core until services/api/src/index.ts is added.
 * Serves the built Vite SPA from apps/web/dist, health probes, and ClickHouse
 * agent telemetry / analytics endpoints.
 */
import { existsSync, statSync } from "node:fs";
import { join, normalize, resolve, sep } from "node:path";
import type { ExtractedBrandData } from "../packages/schema/src/index";
import { GeminiApiError, getGeminiClient, type GeminiChatRequest } from "./ai/gemini";
import {
  authenticateRequest,
  buildApiUnauthorizedResponse,
  buildMcpUnauthorizedResponse,
  canAccessBrand,
  hasScope,
  isAuthEnforced,
} from "./auth/middleware";
import { handleAuthAndOAuthRoute } from "./auth/routes";
import { getAuthStore } from "./auth/store";
import { getVonageVerifyClient } from "./auth/vonage";
import { extractedToBrandProfile } from "./brands/bridge";
import { applyBrandPatch } from "./brands/patch";
import { mergeDeepCrawlIntoProfile } from "./brands/deepCrawl";
import { analyzeBrandPhotos } from "./brands/photoContext";
import { handleBrandRoute, saveAndEnrichBrand } from "./brands/routes";
import { indexBrandProfileInRag } from "./brands/ragIndexer";
import { resolvePublicOrigin } from "./brands/sources";
import { getBrandStore } from "./brands/store";
import { buildCopyContextFromExtracted } from "./brands/toneContext";
import { runFigmaExtraction } from "../services/extractor/src/figmaConnector";
import { extractBrandFromPdf, pdfExtractionToBrandData } from "../services/extractor/src/pdfExtract";
import { runInstagramGraphExtraction } from "../services/extractor/src/socialConnector";
import { parseTokensJsonToBrandData } from "../services/extractor/src/tokensConnector";
import { handleMcpRequest, parseMcpRoute } from "./mcp/handler";
import {
  getBrandRagService,
  RagValidationError,
  type RagIndexRequest,
  type RagRetrieveRequest,
} from "./rag/service";
import { getTelemetry, type TelemetryEventInput } from "./telemetry/clickhouse";
import { getGcsAssetStore } from "./storage/gcs";

const PORT = Number(process.env.PORT || 8080);
const DIST_DIR = resolve(process.cwd(), "apps/web/dist");
const INDEX_FILE = join(DIST_DIR, "index.html");

const telemetry = getTelemetry();
const gemini = getGeminiClient();
const rag = getBrandRagService();
const brandStore = getBrandStore();
const assetStore = getGcsAssetStore();
const authStore = getAuthStore();
const vonage = getVonageVerifyClient();
const EXTRACTOR_URL = (process.env.EXTRACTOR_URL || "").replace(/\/+$/, "");
const EXTRACT_CACHE_TTL_MS = 30 * 60 * 1000;
const EXTRACT_CACHE_MAX_ENTRIES = 50;
const EXTRACT_CACHE_MAX_BYTES = 24 * 1024 * 1024;
const extractCache = new Map<string, { body: string; bytes: number; expiresAt: number }>();
let extractCacheBytes = 0;

function setExtractCache(key: string, body: string): void {
  const now = Date.now();
  for (const [k, v] of extractCache) {
    if (v.expiresAt <= now) {
      extractCacheBytes -= v.bytes;
      extractCache.delete(k);
    }
  }
  const existing = extractCache.get(key);
  if (existing) {
    extractCacheBytes -= existing.bytes;
    extractCache.delete(key);
  }
  const bytes = Buffer.byteLength(body, "utf8");
  if (bytes > EXTRACT_CACHE_MAX_BYTES / 2) return;
  while (
    extractCache.size >= EXTRACT_CACHE_MAX_ENTRIES ||
    extractCacheBytes + bytes > EXTRACT_CACHE_MAX_BYTES
  ) {
    const oldestKey = extractCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = extractCache.get(oldestKey);
    if (oldest) extractCacheBytes -= oldest.bytes;
    extractCache.delete(oldestKey);
  }
  extractCache.set(key, { body, bytes, expiresAt: now + EXTRACT_CACHE_TTL_MS });
  extractCacheBytes += bytes;
}

async function getCloudRunIdToken(audience: string): Promise<string | null> {
  try {
    const res = await fetch(
      `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`,
      { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(2500) }
    );
    if (!res.ok) return null;
    return (await res.text()).trim() || null;
  } catch {
    return null;
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://generativelanguage.googleapis.com",
    "frame-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const MCP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, X-Qontext-Brand, X-Qontext-Client",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

const AGENT_KIT_FILES = [
  "brief.mjs",
  "check.mjs",
  "cli.mjs",
  "init.mjs",
  "measure.mjs",
  "render.mjs",
  "scope.mjs",
  "source.mjs",
  "verify.mjs",
] as const;

const AGENT_KIT_DIR = resolve(process.cwd(), "packages/agent-kit/src");

const SAFE_ORIGIN_RE = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i;

function buildAgentKitInstallScript(origin: string): string {
  const safeOrigin = SAFE_ORIGIN_RE.test(origin)
    ? origin
    : "https://qontext-core-333429242603.europe-west3.run.app";
  const fileList = AGENT_KIT_FILES.join(" ");
  return `#!/usr/bin/env sh
set -eu
ORIGIN="${safeOrigin}"
KIT_DIR=".qontext/kit"
mkdir -p "$KIT_DIR"
for f in ${fileList}; do
  curl -fsSL "$ORIGIN/api/agent-kit/files/$f" -o "$KIT_DIR/$f"
done
chmod +x "$KIT_DIR/cli.mjs"
if command -v node >/dev/null 2>&1; then
  node "$KIT_DIR/cli.mjs" init "$@"
elif command -v bun >/dev/null 2>&1; then
  bun "$KIT_DIR/cli.mjs" init "$@"
else
  echo "qontext: Node.js (>=18) or Bun is required." >&2
  exit 1
fi
`;
}

// Non-blocking startup warm-up: hydrate persisted brands/reviews from Firestore and index RAG.
void (async () => {
  try {
    await Promise.all([
      brandStore.hydrateBrands(),
      brandStore.hydrateReviews(),
      brandStore.hydrateSources(),
      authStore.hydrate(vonage.getSeedAllowedEntries()),
    ]);
    for (const profile of brandStore.getAllProfiles()) {
      await indexBrandProfileInRag(rag, profile);
    }
  } catch {
    // Non-fatal: startup continues cleanly in memory mode when offline.
  }
})();

function slugifyCompany(raw: string | undefined, fallback = "onboarding"): string {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned || fallback;
}

function deriveCompanyFromUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return "onboarding";
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, "");
    const firstLabel = host.split(".")[0] || host;
    return slugifyCompany(firstLabel, "onboarding");
  } catch {
    return "onboarding";
  }
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

const inFlightDeepCrawlBrands = new Set<string>();

function scheduleBackgroundDeepCrawl(
  brandId: string,
  targetUrl: string,
  opts: { brandName?: string; overrideGeminiKey?: string }
): void {
  if (!EXTRACTOR_URL || !targetUrl || inFlightDeepCrawlBrands.has(brandId)) return;
  inFlightDeepCrawlBrands.add(brandId);

  void (async () => {
    try {
      const idToken = await getCloudRunIdToken(EXTRACTOR_URL);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      if (opts.overrideGeminiKey) headers["x-gemini-api-key"] = opts.overrideGeminiKey;

      const res = await fetch(`${EXTRACTOR_URL}/extract`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          url: targetUrl,
          maxPages: 8,
          maxDepth: 5,
          includeDesignMd: true,
          includeDtcg: true,
          includeImageDataUris: true,
        }),
        signal: AbortSignal.timeout(115_000),
      });
      if (!res.ok) throw new Error(`Deep crawl HTTP ${res.status}`);
      const deepExtracted = (await res.json()) as ExtractedBrandData;
      if (deepExtracted.blockedByBotProtection?.detected) {
        throw new Error("Deep crawl blocked by bot protection");
      }

      const deepProfile = extractedToBrandProfile(deepExtracted, { brandId, brandName: opts.brandName });
      const latest = await brandStore.getBrand(brandId);
      if (!latest) return;

      let merged = mergeDeepCrawlIntoProfile(latest, deepProfile);
      merged = await analyzeBrandPhotos(merged, gemini, opts.overrideGeminiKey, { assetStore }).catch(() => merged);
      const saved = await brandStore.saveBrand(brandId, merged);
      await indexBrandProfileInRag(rag, saved.profile, opts.overrideGeminiKey);
    } catch {
      const latest = await brandStore.getBrand(brandId).catch(() => null);
      if (latest && latest.deepCrawlStatus === "crawling") {
        await brandStore.saveBrand(brandId, { ...latest, deepCrawlStatus: "failed" }).catch(() => undefined);
      }
    } finally {
      inFlightDeepCrawlBrands.delete(brandId);
    }
  })();
}

async function attachSavedProfile(
  req: Request,
  extracted: ExtractedBrandData,
  opts: { brandId?: string; brandName?: string; deepCrawlStatus?: "crawling" } = {}
) {
  const baseMapped = extractedToBrandProfile(extracted, opts);
  const mapped = opts.deepCrawlStatus ? { ...baseMapped, deepCrawlStatus: opts.deepCrawlStatus } : baseMapped;
  const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
  const saved = await saveAndEnrichBrand(
    mapped.id,
    mapped,
    {
      store: brandStore,
      rag,
      gemini,
      assetStore,
      extractorUrl: EXTRACTOR_URL || undefined,
      telemetry,
      jsonHeaders,
      securityHeaders: SECURITY_HEADERS,
    },
    overrideKey,
    {
      copyContext: buildCopyContextFromExtracted(extracted),
      triggerToneExtraction: true,
    }
  );
  return { ...extracted, profile: saved.profile, mode: saved.mode };
}

function jsonHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...SECURITY_HEADERS,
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
  // Allow long-running extraction and multi-image Gemini requests (Bun max idleTimeout is 255s).
  idleTimeout: 255,
  async fetch(req) {
    const url = new URL(req.url);

    const authEnforced = isAuthEnforced(vonage);

    if (url.pathname === "/api/health" || url.pathname === "/health") {
      const principal = authEnforced ? await authenticateRequest(req, authStore, vonage) : null;
      if (authEnforced && !principal) {
        return Response.json(
          { ok: true, service: "qontext-core", auth: { enforced: true, oauth2: true } },
          { headers: jsonHeaders() }
        );
      }
      return Response.json(
        {
          ok: true,
          service: "qontext-core",
          mode: "web-and-telemetry",
          auth: { enforced: authEnforced, vonageConfigured: vonage.isConfigured(), ...authStore.getStatus() },
          telemetry: telemetry.getHealth(),
          gemini: {
            configured: gemini.isConfigured(),
            model: gemini.model,
          },
          rag: rag.getStatus(),
          brands: brandStore.getStatus(),
          mcp: { endpoint: "/mcp" },
          extractor: {
            configured: Boolean(EXTRACTOR_URL),
          },
        },
        { headers: jsonHeaders() }
      );
    }

    const authRouteRes = await handleAuthAndOAuthRoute(req, url, {
      authStore,
      vonage,
      brandStore,
      jsonHeaders,
      securityHeaders: SECURITY_HEADERS,
    });
    if (authRouteRes) return authRouteRes;

    if (url.pathname === "/api/agent-kit/install.sh" && req.method === "GET") {
      return new Response(buildAgentKitInstallScript(resolvePublicOrigin(req, url)), {
        headers: {
          ...SECURITY_HEADERS,
          "Content-Type": "text/x-shellscript; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (url.pathname.startsWith("/api/agent-kit/files/") && req.method === "GET") {
      const requested = url.pathname.slice("/api/agent-kit/files/".length);
      if (!(AGENT_KIT_FILES as readonly string[]).includes(requested)) {
        return new Response("Not Found", { status: 404, headers: SECURITY_HEADERS });
      }
      const target = resolve(AGENT_KIT_DIR, requested);
      if (!target.startsWith(`${AGENT_KIT_DIR}${sep}`) || !existsSync(target)) {
        return new Response("Not Found", { status: 404, headers: SECURITY_HEADERS });
      }
      return new Response(Bun.file(target), {
        headers: {
          ...SECURITY_HEADERS,
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    const mcpRoute = parseMcpRoute(url.pathname);
    if (mcpRoute.matched) {
      if (req.method === "OPTIONS" || req.method === "DELETE") {
        return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...MCP_CORS_HEADERS } });
      }

      if (req.method !== "POST") {
        return Response.json(
          {
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32600,
              message: "Use POST /mcp or POST /mcp/:brandId with application/json (JSON-RPC 2.0).",
            },
          },
          { status: 405, headers: jsonHeaders({ ...MCP_CORS_HEADERS, Allow: "POST, DELETE, OPTIONS" }) }
        );
      }

      const mcpPrincipal = await authenticateRequest(req, authStore, vonage);
      if (authEnforced && !mcpPrincipal) {
        return buildMcpUnauthorizedResponse(resolvePublicOrigin(req, url), url.pathname, {
          ...SECURITY_HEADERS,
          ...MCP_CORS_HEADERS,
        });
      }
      if (authEnforced && mcpPrincipal && !hasScope(mcpPrincipal, "mcp")) {
        return Response.json(
          { jsonrpc: "2.0", id: null, error: { code: -32003, message: "Token lacks required 'mcp' scope." } },
          { status: 403, headers: jsonHeaders(MCP_CORS_HEADERS) }
        );
      }
      if (authEnforced && mcpPrincipal && mcpRoute.brandId && !canAccessBrand(mcpPrincipal, mcpRoute.brandId)) {
        return Response.json(
          {
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32003,
              message: `Token is scoped to brand "${mcpPrincipal.brandId}" and cannot access "${mcpRoute.brandId}".`,
            },
          },
          { status: 403, headers: jsonHeaders(MCP_CORS_HEADERS) }
        );
      }

      const startedAt = Date.now();
      try {
        const parsedPayload = (await req.json()) as unknown;
        const headerBrand = req.headers.get("x-qontext-brand")?.trim() || undefined;
        const defaultBrandId = mcpRoute.brandId || headerBrand;
        const mcpDeps = {
          store: brandStore,
          rag,
          assetStore,
          defaultBrandId,
          allowedBrandId:
            authEnforced && mcpPrincipal && mcpPrincipal.brandId !== "*"
              ? mcpPrincipal.brandId
              : undefined,
          origin: resolvePublicOrigin(req, url),
          geminiApiKey: req.headers.get("x-gemini-api-key")?.trim() || undefined,
        };

        // Handle JSON-RPC batch payloads per Streamable HTTP spec.
        if (Array.isArray(parsedPayload)) {
          const responses: Record<string, unknown>[] = [];
          let initSessionId: string | undefined;
          for (const item of parsedPayload) {
            if (!item || typeof item !== "object") continue;
            const rpcReq = item as Record<string, unknown>;
            const res = await handleMcpRequest(rpcReq, mcpDeps);
            if (res !== null) {
              if (rpcReq.method === "initialize" && !res.error) {
                initSessionId = crypto.randomUUID();
              }
              responses.push(res);
            }
          }
          const sessionId = req.headers.get("mcp-session-id")?.trim() || initSessionId;
          const responseHeaders = sessionId
            ? { ...MCP_CORS_HEADERS, "Mcp-Session-Id": sessionId }
            : MCP_CORS_HEADERS;
          if (responses.length === 0) {
            return new Response(null, {
              status: 202,
              headers: { ...SECURITY_HEADERS, ...responseHeaders, "Cache-Control": "no-store" },
            });
          }
          return Response.json(responses, { headers: jsonHeaders(responseHeaders) });
        }

        const body = parsedPayload as Record<string, unknown>;
        const result = await handleMcpRequest(body, mcpDeps);
        const sessionId =
          req.headers.get("mcp-session-id")?.trim() ||
          (body.method === "initialize" && result && !result.error ? crypto.randomUUID() : undefined);
        const responseHeaders = sessionId
          ? { ...MCP_CORS_HEADERS, "Mcp-Session-Id": sessionId }
          : MCP_CORS_HEADERS;

        // Per MCP Streamable HTTP spec, notifications MUST receive HTTP 202 Accepted with no body.
        if (result === null) {
          return new Response(null, {
            status: 202,
            headers: { ...SECURITY_HEADERS, ...responseHeaders, "Cache-Control": "no-store" },
          });
        }
        if (body.method === "tools/call") {
          const params = (
            body.params && typeof body.params === "object" ? body.params : {}
          ) as Record<string, unknown>;
          const toolName = typeof params.name === "string" ? params.name : "mcp_tool";
          const args = (
            params.arguments && typeof params.arguments === "object" ? params.arguments : {}
          ) as Record<string, unknown>;
          const companyId =
            typeof args.brandId === "string" && args.brandId.trim()
              ? args.brandId.trim()
              : defaultBrandId || "finn";
          const agentClient = req.headers.get("x-qontext-client") || "mcp-client";
          const sessionId = req.headers.get("mcp-session-id") || "";
          const treePath = typeof args.treePath === "string" && args.treePath.trim() ? args.treePath.trim() : "/";
          const latencyMs = Math.max(1, Date.now() - startedAt);
          const rpcResult = (
            result.result && typeof result.result === "object" ? result.result : null
          ) as { isError?: boolean; content?: { text?: string }[] } | null;

          let complianceReport: {
            ok?: boolean;
            total?: number;
            violations?: {
              line?: number;
              kind?: string;
              value?: string;
              fix?: string;
              rule?: string;
              type?: string;
            }[];
          } | null = null;
          if (toolName === "check_brand_compliance" && rpcResult?.content?.[0]?.text) {
            try {
              const parsed = JSON.parse(rpcResult.content[0].text) as Record<string, unknown>;
              if (Array.isArray(parsed.violations)) {
                complianceReport = parsed as NonNullable<typeof complianceReport>;
              }
            } catch {
              // Non-JSON compliance error response.
            }
          }

          const isComplianceBlock = Boolean(complianceReport && complianceReport.ok === false);
          const isError = Boolean(result.error || (rpcResult?.isError && !isComplianceBlock));
          const errorMessage = isError
            ? String(
                (result.error && typeof result.error === "object" && "message" in result.error
                  ? (result.error as { message?: string }).message
                  : undefined) ||
                  rpcResult?.content?.[0]?.text ||
                  "MCP tool call failed"
              ).slice(0, 260)
            : "";

          telemetry.track({
            company_id: companyId,
            event_type: "mcp_tool_call",
            agent_client: agentClient,
            decision: isError ? "error" : isComplianceBlock ? "block" : "ok",
            tool_name: toolName,
            tree_path: treePath,
            error_message: errorMessage,
            session_id: sessionId,
            latency_ms: latencyMs,
          });

          if (complianceReport) {
            const violations = Array.isArray(complianceReport.violations) ? complianceReport.violations : [];
            for (const v of violations.slice(0, 10)) {
              const ruleKey =
                v.kind === "color"
                  ? "brand-palette-color"
                  : v.kind === "font"
                    ? "brand-font-family"
                    : v.kind === "voice"
                      ? "brand-voice-rule"
                      : String(v.rule || v.type || v.kind || "brand-compliance");
              const offending = String(v.value || "").trim();
              const expected = String(v.fix || "").trim();
              telemetry.track({
                company_id: companyId,
                event_type: "drift_detected",
                agent_client: agentClient,
                decision: "block",
                tool_name: toolName,
                rule_key: ruleKey,
                offending_value: offending,
                expected_value: expected,
                file_path: typeof v.line === "number" ? `line:${v.line}` : "",
                tree_path: treePath,
                error_message: offending
                  ? `${ruleKey}: ${offending}${expected ? ` -> ${expected}` : ""}`
                  : "",
                session_id: sessionId,
                latency_ms: latencyMs,
              });
            }
          }
        }
        return Response.json(result, { headers: jsonHeaders(responseHeaders) });
      } catch {
        return Response.json(
          { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
          { status: 400, headers: jsonHeaders(MCP_CORS_HEADERS) }
        );
      }
    }

    if (url.pathname.startsWith("/api/") && authEnforced) {
      const signedAssetMatch =
        req.method === "GET"
          ? /^\/api\/brands\/([^/]+)\/(?:tokens\.css|logos\/[^/]+|media\/[^/]+)$/.exec(url.pathname)
          : null;
      let assetSigValid = false;
      if (signedAssetMatch) {
        try {
          assetSigValid = authStore.verifyAssetToken(
            decodeURIComponent(signedAssetMatch[1]),
            url.searchParams.get("sig")
          );
        } catch {
          assetSigValid = false;
        }
      }

      if (!assetSigValid) {
        const apiPrincipal = await authenticateRequest(req, authStore, vonage);
        if (!apiPrincipal) return buildApiUnauthorizedResponse(jsonHeaders());
        const brandPathMatch = /^\/api\/brands\/([^/]+)/.exec(url.pathname);
        if (brandPathMatch && brandPathMatch[1] !== "from-extract") {
          let requestedBrand = brandPathMatch[1];
          try {
            requestedBrand = decodeURIComponent(requestedBrand);
          } catch {
            // keep raw segment
          }
          if (!canAccessBrand(apiPrincipal, requestedBrand)) {
            return Response.json(
              { error: { code: "forbidden", message: `API key is scoped to brand "${apiPrincipal.brandId}".` } },
              { status: 403, headers: jsonHeaders() }
            );
          }
        }
        const isHookAllowedPost =
          req.method === "POST" &&
          (url.pathname === "/api/telemetry/events" ||
            url.pathname === "/api/rag/retrieve" ||
            /^\/api\/brands\/[^/]+\/reviews$/.test(url.pathname));
        const isWriteMethod = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
        if (isWriteMethod && !isHookAllowedPost && !hasScope(apiPrincipal, "write")) {
          return Response.json(
            { error: { code: "forbidden", message: "This key is read-only." } },
            { status: 403, headers: jsonHeaders() }
          );
        }
      }
    }

    if (url.pathname.startsWith("/api/brands")) {
      const brandRes = await handleBrandRoute(req, url, {
        store: brandStore,
        rag,
        gemini,
        assetStore,
        extractorUrl: EXTRACTOR_URL || undefined,
        telemetry,
        jsonHeaders,
        securityHeaders: SECURITY_HEADERS,
      });
      if (brandRes) return brandRes;
    }

    if (url.pathname === "/api/gemini/structured" && req.method === "POST") {
      try {
        const body = (await req.json()) as {
          systemInstruction?: string;
          userParts?: Record<string, unknown>[];
          temperature?: number;
        };
        const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
        const result = await gemini.generateStructuredJson(
          {
            systemInstruction: body.systemInstruction ?? "",
            userParts: Array.isArray(body.userParts) ? body.userParts : [],
            temperature: typeof body.temperature === "number" ? body.temperature : undefined,
          },
          overrideKey
        );
        return Response.json(result, { headers: jsonHeaders() });
      } catch (err) {
        if (err instanceof GeminiApiError) {
          return Response.json(
            { error: { code: err.code, message: err.message } },
            { status: err.status, headers: jsonHeaders() }
          );
        }
        return Response.json(
          { error: { code: "invalid_json", message: "Invalid JSON payload." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
    }

    if (url.pathname === "/api/rag/status" && req.method === "GET") {
      return Response.json(rag.getStatus(), { headers: jsonHeaders() });
    }

    if (url.pathname === "/api/rag/index" && req.method === "POST") {
      const startedAt = Date.now();
      let companyId = "finn";
      try {
        const body = (await req.json()) as Record<string, unknown>;
        const profile =
          body.profile && typeof body.profile === "object"
            ? (body.profile as Record<string, unknown>)
            : null;
        const resolvedCompanyId =
          typeof body.companyId === "string" && body.companyId.trim()
            ? body.companyId.trim()
            : typeof body.workspaceId === "string" && body.workspaceId.trim()
              ? body.workspaceId.trim()
              : typeof profile?.id === "string" && profile.id.trim()
                ? profile.id.trim()
                : typeof body.id === "string" && body.id.trim()
                  ? body.id.trim()
                  : "";
        if (resolvedCompanyId) companyId = resolvedCompanyId;
        const assets = Array.isArray(body.assets)
          ? body.assets
          : Array.isArray(profile?.assets)
            ? profile.assets
            : [];
        const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
        const result = await rag.index(
          { companyId: resolvedCompanyId, assets } as RagIndexRequest,
          overrideKey
        );
        telemetry.track({
          company_id: result.companyId,
          event_type: "web_action",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "rag_index",
          latency_ms: result.durationMs,
        });
        return Response.json(result, { headers: jsonHeaders() });
      } catch (err) {
        const latencyMs = Math.max(1, Date.now() - startedAt);
        if (err instanceof RagValidationError) {
          telemetry.track({
            company_id: companyId,
            event_type: "web_action",
            agent_client: "qontext-web",
            decision: "error",
            tool_name: "rag_index",
            rule_key: err.code,
            error_message: err.message,
            latency_ms: latencyMs,
          });
          return Response.json(
            { error: { code: err.code, message: err.message } },
            { status: err.status, headers: jsonHeaders() }
          );
        }
        return Response.json(
          { error: { code: "invalid_json", message: "Invalid JSON payload." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
    }

    if (url.pathname === "/api/rag/retrieve" && req.method === "POST") {
      const startedAt = Date.now();
      let companyId = "finn";
      try {
        const body = (await req.json()) as Record<string, unknown>;
        const resolvedCompanyId =
          typeof body.companyId === "string" && body.companyId.trim()
            ? body.companyId.trim()
            : typeof body.workspaceId === "string" && body.workspaceId.trim()
              ? body.workspaceId.trim()
              : "";
        if (resolvedCompanyId) companyId = resolvedCompanyId;
        const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
        const retrieveReq: RagRetrieveRequest = {
          companyId: resolvedCompanyId,
          query: typeof body.query === "string" ? body.query : "",
          treePath: typeof body.treePath === "string" ? body.treePath : undefined,
          audience: typeof body.audience === "string" ? (body.audience as RagRetrieveRequest["audience"]) : undefined,
          category: typeof body.category === "string" ? (body.category as RagRetrieveRequest["category"]) : undefined,
          channel: typeof body.channel === "string" ? (body.channel as RagRetrieveRequest["channel"]) : undefined,
          format: typeof body.format === "string" ? body.format : undefined,
          limit: typeof body.limit === "number" ? body.limit : undefined,
        };
        const result = await rag.retrieve(retrieveReq, overrideKey);
        telemetry.track({
          company_id: result.companyId,
          event_type: "web_action",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "rag_retrieve",
          latency_ms: result.durationMs,
        });
        return Response.json(result, { headers: jsonHeaders() });
      } catch (err) {
        const latencyMs = Math.max(1, Date.now() - startedAt);
        if (err instanceof RagValidationError) {
          telemetry.track({
            company_id: companyId,
            event_type: "web_action",
            agent_client: "qontext-web",
            decision: "error",
            tool_name: "rag_retrieve",
            rule_key: err.code,
            error_message: err.message,
            latency_ms: latencyMs,
          });
          return Response.json(
            { error: { code: err.code, message: err.message } },
            { status: err.status, headers: jsonHeaders() }
          );
        }
        return Response.json(
          { error: { code: "invalid_json", message: "Invalid JSON payload." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
    }

    if (url.pathname === "/api/gemini/status" && req.method === "GET") {
      const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
      const shouldVerify = url.searchParams.get("verify") === "1";
      const configured = gemini.isConfigured();
      if (shouldVerify) {
        const verification = await gemini.verifyKey(overrideKey);
        return Response.json(
          {
            configured,
            source: configured ? "server-env" : overrideKey ? "request-header" : "none",
            model: gemini.model,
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
          model: gemini.model,
        },
        { headers: jsonHeaders() }
      );
    }

    if (url.pathname === "/api/gemini/chat" && req.method === "POST") {
      const startedAt = Date.now();
      let workspaceId = "finn";
      try {
        const body = (await req.json()) as Record<string, unknown>;
        if (typeof body.workspaceId === "string" && body.workspaceId.trim()) {
          workspaceId = body.workspaceId.trim();
        }
        const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
        const activeBrand = await brandStore.getBrand(workspaceId);
        const chatReq: GeminiChatRequest = {
          mode: body.mode === "design" ? "design" : "context",
          prompt: typeof body.prompt === "string" ? body.prompt : "",
          history: Array.isArray(body.history)
            ? (body.history as GeminiChatRequest["history"])
            : undefined,
          contextTree: Array.isArray(body.contextTree)
            ? (body.contextTree as GeminiChatRequest["contextTree"])
            : undefined,
          activeBoard:
            body.activeBoard && typeof body.activeBoard === "object"
              ? (body.activeBoard as GeminiChatRequest["activeBoard"])
              : undefined,
          brandProfile: activeBrand ?? undefined,
          onApplyBrandPatch: activeBrand
            ? async (patch) => {
                const latest = (await brandStore.getBrand(workspaceId)) ?? activeBrand;
                const { profile: patched, appliedFields } = applyBrandPatch(latest, patch);
                if (appliedFields.length > 0) {
                  await saveAndEnrichBrand(
                    workspaceId,
                    patched,
                    {
                      store: brandStore,
                      rag,
                      gemini,
                      assetStore,
                      extractorUrl: EXTRACTOR_URL,
                      telemetry,
                      jsonHeaders,
                      securityHeaders: SECURITY_HEADERS,
                    },
                    overrideKey
                  );
                }
                return { appliedFields };
              }
            : undefined,
        };
        const result = await gemini.chat(chatReq, overrideKey);
        telemetry.track({
          company_id: workspaceId,
          event_type: "web_action",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "gemini_chat",
          latency_ms: result.durationMs,
        });
        return Response.json(result, { headers: jsonHeaders() });
      } catch (err) {
        const latencyMs = Math.max(1, Date.now() - startedAt);
        if (err instanceof GeminiApiError) {
          telemetry.track({
            company_id: workspaceId,
            event_type: "web_action",
            agent_client: "qontext-web",
            decision: "error",
            tool_name: "gemini_chat",
            rule_key: err.code,
            error_message: err.message,
            latency_ms: latencyMs,
          });
          return Response.json(
            { error: { code: err.code, message: err.message } },
            { status: err.status, headers: jsonHeaders() }
          );
        }
        return Response.json(
          { error: { code: "invalid_json", message: "Invalid JSON payload." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
    }

    if (url.pathname === "/api/connectors/status" && req.method === "GET") {
      return Response.json(
        {
          connectors: [
            { id: "web", name: "Live Website (Playwright + Dembrandt)", authRequired: false, configured: Boolean(EXTRACTOR_URL) },
            { id: "authenticated_web", name: "Private Web Tool (Bearer / Session Cookie)", authRequired: true, configured: Boolean(EXTRACTOR_URL) },
            { id: "figma", name: "Figma File (REST API + Variables)", authRequired: true, serverTokenConfigured: Boolean(process.env.FIGMA_ACCESS_TOKEN) },
            { id: "tokens_json", name: "Tokens Studio / W3C DTCG JSON", authRequired: false, configured: true },
            { id: "pdf_brandbook", name: "Brandbook PDF (unpdf + embedded PNGs)", authRequired: false, configured: true },
            { id: "instagram", name: "Instagram Business (Meta Graph OAuth)", authRequired: true, serverTokenConfigured: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN) },
          ],
        },
        { headers: jsonHeaders() }
      );
    }

    if (url.pathname === "/api/extract/figma" && req.method === "POST") {
      const startedAt = Date.now();
      let companyId = "onboarding";
      let target = "";
      try {
        const body = (await req.json()) as {
          fileUrlOrKey?: string;
          brandName?: string;
          brandId?: string;
          save?: boolean;
          companyId?: string;
          workspaceId?: string;
        };
        target = String(body.fileUrlOrKey ?? "").trim();
        companyId =
          body.brandId?.trim() ||
          body.companyId?.trim() ||
          body.workspaceId?.trim() ||
          slugifyCompany(body.brandName, "onboarding");
        const token = req.headers.get("x-figma-token") || process.env.FIGMA_ACCESS_TOKEN || "";
        const data = await runFigmaExtraction(
          { fileUrlOrKey: target, brandName: body.brandName },
          token
        );
        const shouldSave = body.save === true || url.searchParams.get("save") === "1";
        const payload = shouldSave
          ? await attachSavedProfile(req, data, { brandId: body.brandId, brandName: body.brandName })
          : data;
        const resolvedId = "profile" in payload && payload.profile?.id ? payload.profile.id : companyId;
        telemetry.track({
          company_id: resolvedId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "extract_figma",
          file_path: target,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json(payload, { headers: jsonHeaders() });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Figma extraction failed.";
        const status = /required|invalid/i.test(message) ? 400 : /401|403/i.test(message) ? 401 : 502;
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "error",
          tool_name: "extract_figma",
          rule_key: `http_${status}`,
          file_path: target,
          error_message: message,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json({ error: { code: "figma_extract_failed", message } }, { status, headers: jsonHeaders() });
      }
    }

    if (url.pathname === "/api/extract/social" && req.method === "POST") {
      const startedAt = Date.now();
      let companyId = "onboarding";
      let target = "";
      try {
        const body = (await req.json()) as {
          handle?: string;
          brandName?: string;
          limit?: number;
          companyId?: string;
          workspaceId?: string;
        };
        target = String(body.handle ?? "").trim();
        companyId =
          body.companyId?.trim() ||
          body.workspaceId?.trim() ||
          slugifyCompany(body.brandName || target, "onboarding");
        const token = req.headers.get("x-instagram-token") || process.env.INSTAGRAM_ACCESS_TOKEN || "";
        const data = await runInstagramGraphExtraction(
          { platform: "instagram", handle: body.handle, brandName: body.brandName, limit: body.limit },
          token
        );
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "extract_social",
          file_path: target,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json(data, { headers: jsonHeaders() });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Instagram extraction failed.";
        const status = /required|invalid/i.test(message) ? 400 : /401|403/i.test(message) ? 401 : 502;
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "error",
          tool_name: "extract_social",
          rule_key: `http_${status}`,
          file_path: target,
          error_message: message,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json({ error: { code: "social_extract_failed", message } }, { status, headers: jsonHeaders() });
      }
    }

    if (url.pathname === "/api/extract/tokens" && req.method === "POST") {
      const startedAt = Date.now();
      let companyId = "onboarding";
      let target = "";
      try {
        const body = (await req.json()) as {
          tokens?: Record<string, unknown>;
          brandName?: string;
          brandId?: string;
          sourceName?: string;
          save?: boolean;
          companyId?: string;
          workspaceId?: string;
        };
        target = String(body.sourceName || "tokens.json").trim();
        companyId =
          body.brandId?.trim() ||
          body.companyId?.trim() ||
          body.workspaceId?.trim() ||
          slugifyCompany(body.brandName || target, "onboarding");
        const tokensObj = body.tokens ?? (body as unknown as Record<string, unknown>);
        const data = parseTokensJsonToBrandData(tokensObj, { brandName: body.brandName, sourceName: body.sourceName });
        const shouldSave = body.save === true || url.searchParams.get("save") === "1";
        const payload = shouldSave
          ? await attachSavedProfile(req, data, { brandId: body.brandId, brandName: body.brandName })
          : data;
        const resolvedId = "profile" in payload && payload.profile?.id ? payload.profile.id : companyId;
        telemetry.track({
          company_id: resolvedId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "extract_tokens",
          file_path: target,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json(payload, { headers: jsonHeaders() });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tokens JSON extraction failed.";
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "error",
          tool_name: "extract_tokens",
          rule_key: "tokens_extract_failed",
          file_path: target,
          error_message: message,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json({ error: { code: "tokens_extract_failed", message } }, { status: 400, headers: jsonHeaders() });
      }
    }

    if (url.pathname === "/api/extract/pdf" && req.method === "POST") {
      const startedAt = Date.now();
      let companyId = "onboarding";
      let target = "brandbook.pdf";
      try {
        const contentType = req.headers.get("content-type") ?? "";
        let pdfBytes: Uint8Array;
        let brandName: string | undefined;
        let brandId: string | undefined;
        let sourceName: string | undefined;
        let maxPages: number | undefined;
        let maxImages: number | undefined;
        let shouldSave = url.searchParams.get("save") === "1";

        if (contentType.includes("application/pdf")) {
          pdfBytes = new Uint8Array(await req.arrayBuffer());
          brandName = url.searchParams.get("brandName") ?? undefined;
          brandId = url.searchParams.get("brandId") ?? undefined;
          sourceName = url.searchParams.get("sourceName") ?? undefined;
        } else {
          const body = (await req.json()) as {
            pdfBase64?: string;
            brandName?: string;
            brandId?: string;
            sourceName?: string;
            maxPages?: number;
            maxImages?: number;
            save?: boolean;
            companyId?: string;
            workspaceId?: string;
          };
          if (body.companyId?.trim()) companyId = body.companyId.trim();
          else if (body.workspaceId?.trim()) companyId = body.workspaceId.trim();
          const rawB64 = (body?.pdfBase64 ?? "").replace(/^data:application\/pdf;base64,/i, "").trim();
          if (!rawB64) {
            return Response.json(
              { error: { code: "invalid_request", message: "Field 'pdfBase64' or raw application/pdf body is required." } },
              { status: 400, headers: jsonHeaders() }
            );
          }
          pdfBytes = new Uint8Array(Buffer.from(rawB64, "base64"));
          brandName = body.brandName;
          brandId = body.brandId;
          sourceName = body.sourceName;
          maxPages = body.maxPages;
          maxImages = body.maxImages;
          if (body.save === true) shouldSave = true;
        }

        target = sourceName?.trim() || "brandbook.pdf";
        if (companyId === "onboarding") {
          companyId = slugifyCompany(brandName || target.replace(/\.pdf$/i, ""), "onboarding");
        }

        if (pdfBytes.byteLength === 0 || pdfBytes.byteLength > 15 * 1024 * 1024) {
          return Response.json(
            { error: { code: "invalid_request", message: "PDF must be between 1 byte and 15 MB." } },
            { status: 400, headers: jsonHeaders() }
          );
        }

        const pdfResult = await extractBrandFromPdf(pdfBytes, { brandName, maxPages, maxImages });
        const data = pdfExtractionToBrandData(pdfResult, { sourceName });
        const payload = shouldSave ? await attachSavedProfile(req, data, { brandId, brandName }) : data;
        const resolvedId = "profile" in payload && payload.profile?.id ? payload.profile.id : companyId;
        telemetry.track({
          company_id: resolvedId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "ok",
          tool_name: "extract_pdf",
          file_path: target,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json(payload, { headers: jsonHeaders() });
      } catch (err) {
        const message = err instanceof Error ? err.message : "PDF extraction failed.";
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "error",
          tool_name: "extract_pdf",
          rule_key: "pdf_extract_failed",
          file_path: target,
          error_message: message,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json({ error: { code: "pdf_extract_failed", message } }, { status: 422, headers: jsonHeaders() });
      }
    }

    if (url.pathname === "/api/extract" && req.method === "POST") {
      const startedAt = Date.now();
      if (!EXTRACTOR_URL) {
        return Response.json(
          { error: { code: "extractor_unconfigured", message: "EXTRACTOR_URL is not configured." } },
          { status: 503, headers: jsonHeaders() }
        );
      }
      let companyId = "onboarding";
      let targetUrl = "";
      try {
        const rawBody = await req.text();
        let cacheKey = "";
        let forceRefresh = url.searchParams.get("refresh") === "1";
        let shouldSave = url.searchParams.get("save") === "1";
        let brandId: string | undefined;
        let brandName: string | undefined;
        let requestedMaxPages: number | undefined;
        let requestedMaxDepth: number | undefined;
        let hasAuth = false;
        try {
          const parsed = JSON.parse(rawBody) as {
            url?: string;
            maxPages?: number;
            maxDepth?: number;
            forceRefresh?: boolean;
            auth?: unknown;
            workspaceId?: string;
            companyId?: string;
            save?: boolean;
            brandId?: string;
            brandName?: string;
          };
          if (typeof parsed.url === "string" && parsed.url.trim()) {
            targetUrl = parsed.url.trim();
          }
          if (typeof parsed.maxPages === "number") requestedMaxPages = parsed.maxPages;
          if (typeof parsed.maxDepth === "number") requestedMaxDepth = parsed.maxDepth;
          if (parsed.auth) hasAuth = true;
          if (typeof parsed.companyId === "string" && parsed.companyId.trim()) {
            companyId = parsed.companyId.trim();
          } else if (typeof parsed.workspaceId === "string" && parsed.workspaceId.trim()) {
            companyId = parsed.workspaceId.trim();
          } else if (targetUrl) {
            companyId = deriveCompanyFromUrl(targetUrl);
          }
          if (parsed.forceRefresh || parsed.auth) forceRefresh = true;
          if (parsed.save === true) shouldSave = true;
          if (typeof parsed.brandId === "string" && parsed.brandId.trim()) {
            brandId = parsed.brandId.trim();
            companyId = brandId;
          }
          if (typeof parsed.brandName === "string" && parsed.brandName.trim()) brandName = parsed.brandName.trim();
          if (!parsed.auth && targetUrl) {
            cacheKey = `${targetUrl.toLowerCase().replace(/\/+$/, "")}|${parsed.maxPages ?? 8}`;
          }
        } catch {
          // Let upstream validate malformed JSON.
        }
        if (cacheKey && !forceRefresh) {
          const cached = extractCache.get(cacheKey);
          if (cached && cached.expiresAt > Date.now()) {
            telemetry.track({
              company_id: companyId,
              event_type: "extract_job",
              agent_client: "qontext-web",
              decision: "ok",
              tool_name: "extract_web_cache",
              file_path: targetUrl,
              latency_ms: Math.max(1, Date.now() - startedAt),
            });
            if (shouldSave) {
              const extracted = JSON.parse(cached.body) as ExtractedBrandData;
              const payload = await attachSavedProfile(req, extracted, { brandId, brandName });
              return Response.json(payload, { headers: jsonHeaders({ "X-Qontext-Cache": "HIT" }) });
            }
            return new Response(cached.body, {
              status: 200,
              headers: jsonHeaders({ "X-Qontext-Cache": "HIT" }),
            });
          }
        }
        const idToken = await getCloudRunIdToken(EXTRACTOR_URL);
        const upstreamHeaders: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (idToken) upstreamHeaders.Authorization = `Bearer ${idToken}`;
        const overrideGeminiKey = req.headers.get("x-gemini-api-key");
        if (overrideGeminiKey) upstreamHeaders["x-gemini-api-key"] = overrideGeminiKey;
        const callExtractor = () =>
          fetch(`${EXTRACTOR_URL}/extract`, {
            method: "POST",
            headers: upstreamHeaders,
            body: rawBody,
            signal: AbortSignal.timeout(115_000),
          });
        let upstream = await callExtractor();
        // Cloud Run extractor runs with concurrency=1; retry once on transient 502/503/504 cold-start/queue errors.
        if ((upstream.status === 502 || upstream.status === 503 || upstream.status === 504) && Date.now() - startedAt < 30_000) {
          await upstream.text().catch(() => "");
          await new Promise((resolve) => setTimeout(resolve, 1500));
          upstream = await callExtractor();
        }
        const text = await upstream.text();
        let parsedExtracted: ExtractedBrandData | null = null;
        if (upstream.ok) {
          try {
            parsedExtracted = JSON.parse(text) as ExtractedBrandData;
          } catch {
            parsedExtracted = null;
          }
        }
        const isBotBlocked = Boolean(parsedExtracted?.blockedByBotProtection?.detected);
        if (upstream.ok && cacheKey && !isBotBlocked) {
          setExtractCache(cacheKey, text);
        }
        let upstreamErrorMsg = "";
        if (!upstream.ok) {
          try {
            const errJson = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
            upstreamErrorMsg =
              (typeof errJson.error === "object" ? errJson.error?.message : errJson.error) ||
              errJson.message ||
              `Extractor HTTP ${upstream.status}`;
          } catch {
            upstreamErrorMsg = `Extractor HTTP ${upstream.status}: ${text.slice(0, 180)}`;
          }
        } else if (isBotBlocked) {
          upstreamErrorMsg = parsedExtracted?.blockedByBotProtection?.reason || "Blocked by bot protection";
        }
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: !upstream.ok || isBotBlocked ? "error" : "ok",
          tool_name: "extract_web",
          rule_key: !upstream.ok
            ? upstream.status === 400
              ? "bad_url"
              : `http_${upstream.status}`
            : isBotBlocked
              ? "bot_protection_blocked"
              : "",
          file_path: targetUrl,
          error_message: upstreamErrorMsg,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        if (upstream.ok && isBotBlocked && parsedExtracted) {
          return Response.json(parsedExtracted, {
            status: 200,
            headers: jsonHeaders({ "X-Qontext-Cache": "MISS" }),
          });
        }
        if (upstream.ok && shouldSave && parsedExtracted) {
          const shouldDeepCrawl =
            Boolean(targetUrl) &&
            !hasAuth &&
            ((requestedMaxDepth ?? 2) < 5 || (requestedMaxPages ?? 3) < 8);
          const payload = await attachSavedProfile(req, parsedExtracted, {
            brandId,
            brandName,
            ...(shouldDeepCrawl ? { deepCrawlStatus: "crawling" as const } : {}),
          });
          if (shouldDeepCrawl && payload.profile?.id) {
            scheduleBackgroundDeepCrawl(payload.profile.id, targetUrl, {
              brandName,
              overrideGeminiKey: overrideGeminiKey || undefined,
            });
          }
          return Response.json(payload, { headers: jsonHeaders({ "X-Qontext-Cache": "MISS" }) });
        }
        return new Response(text, {
          status: upstream.status,
          headers: jsonHeaders({ "X-Qontext-Cache": "MISS" }),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Extractor request failed.";
        const isTimeout = /timeout|abort/i.test(message);
        telemetry.track({
          company_id: companyId,
          event_type: "extract_job",
          agent_client: "qontext-web",
          decision: "error",
          tool_name: "extract_web",
          rule_key: isTimeout ? "extract_timeout" : "extractor_upstream_error",
          file_path: targetUrl,
          error_message: message,
          latency_ms: Math.max(1, Date.now() - startedAt),
        });
        return Response.json(
          {
            error: {
              code: "extractor_upstream_error",
              message,
            },
          },
          { status: 502, headers: jsonHeaders() }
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
      let count = clampInt(url.searchParams.get("count"), 12, 1, 200);
      let hours = clampInt(url.searchParams.get("hours"), 24, 1, 720);
      try {
        const body = (await req.json()) as Record<string, unknown>;
        if (typeof body.companyId === "string" && body.companyId.trim()) {
          companyId = body.companyId.trim();
        }
        if (typeof body.count === "number") count = clampInt(body.count, count, 1, 200);
        if (typeof body.hours === "number") hours = clampInt(body.hours, hours, 1, 720);
      } catch {
        // Optional body — query params/defaults are fine.
      }
      const generated = await telemetry.simulateBurst(companyId, count);
      const analytics = await telemetry.getAnalytics(companyId, hours, { includeSimulated: true });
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
      let pathCompany = "";
      if (url.pathname.startsWith("/api/analytics/")) {
        try {
          pathCompany = decodeURIComponent(url.pathname.slice("/api/analytics/".length));
        } catch {
          return Response.json({ error: "Invalid company identifier." }, { status: 400, headers: jsonHeaders() });
        }
      }
      const companyId = pathCompany || url.searchParams.get("companyId") || "all";
      const hours = clampInt(url.searchParams.get("hours"), 168, 1, 720);
      const includeSimulated =
        url.searchParams.get("includeSimulated") === "1" ||
        url.searchParams.get("includeSimulated") === "true";
      const analytics = await telemetry.getAnalytics(companyId, hours, { includeSimulated });
      return Response.json(analytics, { headers: jsonHeaders() });
    }

    let decodedPathname: string;
    try {
      decodedPathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response("Bad Request", { status: 400, headers: SECURITY_HEADERS });
    }
    const rel = normalize(decodedPathname).replace(/^(\.\.(\/|\\|$))+/, "");
    const candidate = resolve(DIST_DIR, rel === "/" ? "index.html" : rel.replace(/^\/+/, ""));
    const withinDist = candidate === DIST_DIR || candidate.startsWith(`${DIST_DIR}${sep}`);

    if (withinDist && existsSync(candidate) && statSync(candidate).isFile()) {
      const isHashedAsset = url.pathname.startsWith("/assets/") || url.pathname.startsWith("/fonts/");
      return new Response(Bun.file(candidate), {
        headers: {
          ...SECURITY_HEADERS,
          "Cache-Control": isHashedAsset
            ? "public, max-age=31536000, immutable"
            : "public, max-age=0, must-revalidate",
        },
      });
    }

    const isNonSpaResource =
      url.pathname.startsWith("/assets/") ||
      url.pathname.startsWith("/fonts/") ||
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/.well-known/") ||
      /\.[a-z0-9]{1,8}$/i.test(url.pathname);

    if (isNonSpaResource) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          ...SECURITY_HEADERS,
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (existsSync(INDEX_FILE)) {
      return new Response(Bun.file(INDEX_FILE), {
        headers: {
          ...SECURITY_HEADERS,
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=0, must-revalidate",
        },
      });
    }

    return new Response("Not Found", { status: 404, headers: SECURITY_HEADERS });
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
