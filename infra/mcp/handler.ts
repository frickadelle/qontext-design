/**
 * Zero-dependency stateless JSON-RPC 2.0 MCP endpoint (`POST /mcp` & `POST /mcp/:brandId`)
 * for qontext-core. Exposes focused BrandStore fetchers, BrandRagService, MCP resources,
 * deterministic compliance checks, and agent proposals to any MCP-capable client.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { checkText } from "../../packages/agent-kit/src/check.mjs";
import { serializeProfileToDesignMd, slugifyBrandId } from "../brands/bridge";
import {
  buildBrandChannelDeliverable,
  DELIVERABLE_CHANNELS,
  isDeliverableChannel,
  renderChannelDeliverableMarkdown,
} from "../brands/deliverables";
import { indexBrandProfileInRag } from "../brands/ragIndexer";
import type { BrandStore } from "../brands/store";
import type { BrandRagService } from "../rag/service";
import type { RagAudience, RagChannel } from "../rag/taxonomy";
import type { GcsAssetStore } from "../storage/gcs";
import {
  fetchBrandAssets,
  fetchBrandComponents,
  fetchBrandTokens,
  fetchBrandVoice,
} from "./fetchers";
import { handleGetBrandImage } from "./brandImageTool";
import { handleGenerateBrandImage, handleGenerateBrandVideo } from "./mediaTools";
import { fetchBrandPhotos } from "./photoFetcher";
import { buildMcpPromptMessages, MCP_PROMPTS } from "./prompts";
import { listMcpResources, MCP_RESOURCE_TEMPLATES, readMcpResource } from "./resources";
import { buildMcpInstructions, buildToolsForBrand } from "./tools";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const SUPPORTED_PROTOCOL_VERSIONS = new Set(["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]);

export function isMcpNotification(reqBody: JsonRpcRequest): boolean {
  const hasId = reqBody.id !== undefined && reqBody.id !== null;
  if (typeof reqBody.method === "string" && reqBody.method.startsWith("notifications/")) {
    return true;
  }
  return !hasId && typeof reqBody.method === "string";
}

export function parseMcpRoute(pathname: string): { matched: boolean; brandId?: string } {
  const match = /^\/mcp(?:\/([^/]+))?\/?$/.exec(pathname);
  if (!match) return { matched: false };
  if (!match[1]) return { matched: true };
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded ? { matched: true, brandId: decoded } : { matched: true };
  } catch {
    return { matched: true, brandId: match[1].trim() || undefined };
  }
}

function ok(id: string | number | null | undefined, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function fail(id: string | number | null | undefined, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function textResult(text: string, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

function jsonResult(data: unknown, isError = false) {
  return textResult(JSON.stringify(data, null, 2), isError);
}

function normalizeMcpChannel(raw: unknown): RagChannel | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const clean = raw.trim().toLowerCase();
  const aliases: Record<string, RagChannel> = {
    app: "internal-app",
    social: "instagram",
    video: "tv",
    print: "slides",
  };
  return (aliases[clean] ?? clean) as RagChannel;
}

async function brandNotFoundText(store: BrandStore, brandId: string): Promise<string> {
  const brands = await store.listBrandsAsync().catch(() => store.listBrands());
  const ids = brands.map((b) => b.id).slice(0, 12);
  return ids.length > 0
    ? `Brand "${brandId}" not found. Available brands: ${ids.join(", ")}.`
    : `Brand "${brandId}" not found.`;
}

function formatScopedBrief(profile: BrandSystemProfile, treePath: string, origin?: string): string {
  const sub = profile.subLayers.find(
    (s) => s.treePath === treePath || treePath.startsWith(`${s.treePath}/`)
  );
  const designMd = serializeProfileToDesignMd(profile, { origin });
  if (!sub) return designMd;
  return [
    designMd,
    `## Active Scope: ${sub.name} (\`${sub.treePath}\`)`,
    `Goal: ${sub.goal}`,
    ...sub.overrides.map((o) => `- ${o.property}: ${o.layerValue} (${o.reason})`),
    ...sub.rules.map((r) => `- ${r}`),
  ].join("\n");
}

export async function handleMcpRequest(
  reqBody: JsonRpcRequest,
  deps: {
    store: BrandStore;
    rag: BrandRagService;
    assetStore?: GcsAssetStore;
    defaultBrandId?: string;
    allowedBrandId?: string;
    origin?: string;
    geminiApiKey?: string;
    mediaFetch?: typeof fetch;
  }
): Promise<Record<string, unknown> | null> {
  const { id, method, params = {} } = reqBody;
  const scopedBrand =
    deps.allowedBrandId && deps.allowedBrandId !== "*"
      ? slugifyBrandId(deps.allowedBrandId)
      : undefined;
  const effectiveDefaultBrand = scopedBrand || deps.defaultBrandId;
  const fallbackBrand = (effectiveDefaultBrand || "finn").trim() || "finn";

  const checkAllowedBrand = (requested: string): string | null => {
    if (!scopedBrand) return null;
    if (slugifyBrandId(requested) !== scopedBrand) {
      return `Access denied: this MCP token is scoped to brand "${scopedBrand}".`;
    }
    return null;
  };

  // Per MCP Streamable HTTP spec, JSON-RPC notifications (no id) must receive HTTP 202 with no body.
  if (isMcpNotification(reqBody)) {
    return null;
  }

  if (method === "initialize") {
    const requestedVersion = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
      ? requestedVersion
      : "2025-03-26";
    return ok(id, {
      protocolVersion,
      capabilities: { tools: {}, resources: {}, prompts: {} },
      serverInfo: { name: "qontext-design", version: "0.6.0" },
      instructions: buildMcpInstructions(effectiveDefaultBrand),
    });
  }

  if (method === "ping" || method === "logging/setLevel") {
    return ok(id, {});
  }

  if (method === "resources/list") {
    return ok(id, { resources: await listMcpResources(deps.store, effectiveDefaultBrand) });
  }

  if (method === "resources/templates/list") {
    return ok(id, { resourceTemplates: MCP_RESOURCE_TEMPLATES });
  }

  if (method === "resources/read") {
    const uri = typeof params.uri === "string" ? params.uri : "";
    const uriMatch = /^qontext:\/\/brand\/([^/]+)\//.exec(uri.trim());
    if (uriMatch) {
      let uriBrand = uriMatch[1];
      try {
        uriBrand = decodeURIComponent(uriBrand);
      } catch {
        // keep raw segment
      }
      const denied = checkAllowedBrand(uriBrand);
      if (denied) return fail(id, -32003, denied);
    }
    const res = await readMcpResource(uri, { store: deps.store, origin: deps.origin });
    if ("error" in res) return fail(id, -32602, res.error);
    return ok(id, res);
  }

  if (method === "prompts/list") {
    return ok(id, { prompts: MCP_PROMPTS });
  }

  if (method === "prompts/get") {
    const promptName = typeof params.name === "string" ? params.name.trim() : "";
    const rawArgs =
      params.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};
    const promptArgs: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawArgs)) {
      if (typeof v === "string") promptArgs[k] = v;
    }
    const brandId = String(promptArgs.brandId || fallbackBrand);
    const denied = checkAllowedBrand(brandId);
    if (denied) return fail(id, -32003, denied);
    const profile = await deps.store.getBrand(brandId);
    if (!profile) return fail(id, -32602, `Brand "${brandId}" not found.`);
    const built = buildMcpPromptMessages(promptName, profile, promptArgs, deps.origin);
    if (!built) return fail(id, -32602, `Unknown prompt: ${promptName}`);
    return ok(id, built);
  }

  if (method === "tools/list") {
    return ok(id, { tools: buildToolsForBrand(effectiveDefaultBrand) });
  }

  if (method === "tools/call") {
    const name = typeof params.name === "string" ? params.name : "";
    const args = (params.arguments && typeof params.arguments === "object"
      ? params.arguments
      : {}) as Record<string, unknown>;
    const brandId = String(args.brandId || fallbackBrand);
    const denied = checkAllowedBrand(brandId);
    if (denied) return fail(id, -32003, denied);

    if (name === "get_brand_brief") {
      const treePath = String(args.treePath || "/");
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      return ok(id, textResult(formatScopedBrief(profile, treePath, deps.origin)));
    }

    if (name === "get_brand_tokens") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      return ok(id, jsonResult(fetchBrandTokens(profile, args, deps.origin)));
    }

    if (name === "get_brand_components") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      return ok(id, jsonResult(fetchBrandComponents(profile, args)));
    }

    if (name === "get_brand_voice") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      return ok(id, jsonResult(fetchBrandVoice(profile, args)));
    }

    if (name === "get_brand_deliverable") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      const ch = String(args.channel || "").trim().toLowerCase();
      if (!isDeliverableChannel(ch)) {
        return ok(
          id,
          textResult(`Invalid channel "${ch}". Expected one of: ${DELIVERABLE_CHANNELS.join(", ")}.`, true)
        );
      }
      const deliverable = buildBrandChannelDeliverable(profile, ch, deps.origin);
      if (args.format === "markdown") {
        return ok(id, textResult(renderChannelDeliverableMarkdown(deliverable)));
      }
      return ok(id, jsonResult(deliverable));
    }

    if (name === "get_brand_assets") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      return ok(id, jsonResult(fetchBrandAssets(profile, args, deps.origin)));
    }

    if (name === "get_brand_photos") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      const payload = await fetchBrandPhotos(profile, args, {
        rag: deps.rag,
        origin: deps.origin,
        normalizeChannel: normalizeMcpChannel,
      });
      return ok(id, jsonResult(payload));
    }

    if (name === "generate_brand_image" || name === "get_brand_image") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      const handle = name === "get_brand_image" ? handleGetBrandImage : handleGenerateBrandImage;
      const res = await handle(profile, args, {
        store: deps.store,
        rag: deps.rag,
        assetStore: deps.assetStore,
        origin: deps.origin,
        geminiApiKey: deps.geminiApiKey,
        fetchImpl: deps.mediaFetch,
        normalizeChannel: normalizeMcpChannel,
      });
      return ok(id, res);
    }

    if (name === "generate_brand_video") {
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      const res = await handleGenerateBrandVideo(profile, args, {
        store: deps.store,
        rag: deps.rag,
        assetStore: deps.assetStore,
        origin: deps.origin,
        geminiApiKey: deps.geminiApiKey,
        fetchImpl: deps.mediaFetch,
        normalizeChannel: normalizeMcpChannel,
      });
      return ok(id, res);
    }

    if (name === "retrieve_brand_assets") {
      const profile = await deps.store.getBrand(brandId);
      if (profile && !deps.rag.hasIndexedCompany(profile.id)) {
        await indexBrandProfileInRag(deps.rag, profile);
      }
      const res = await deps.rag.retrieve({
        companyId: profile?.id ?? brandId,
        query: String(args.query || ""),
        treePath: typeof args.treePath === "string" ? args.treePath : "/",
        audience: typeof args.audience === "string" ? (args.audience as RagAudience) : undefined,
        channel: normalizeMcpChannel(args.channel),
        limit: typeof args.limit === "number" ? args.limit : 6,
      });
      return ok(id, jsonResult(res));
    }

    if (name === "check_brand_compliance") {
      const content = String(args.content || "");
      const treePath = String(args.treePath || "/");
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(await brandNotFoundText(deps.store, brandId), true));
      const report = checkText(content, profile, treePath);
      return ok(id, jsonResult(report, !report.ok));
    }

    if (name === "propose_brand_update") {
      const title = String(args.title || "").trim();
      const summary = String(args.summary || "").trim();
      if (!title || !summary) {
        return ok(id, textResult("Both title and summary are required.", true));
      }
      const review = await deps.store.addReview({
        brandId,
        treePath: String(args.treePath || "/"),
        kind: args.kind === "escalation" ? "escalation" : "proposal",
        title,
        summary,
        sourceAgent: "mcp-agent",
        proposedRule: typeof args.proposedRule === "string" ? args.proposedRule : undefined,
      });
      return ok(id, jsonResult(review));
    }

    return fail(id, -32601, `Unknown tool: ${name}`);
  }

  return fail(id, -32601, `Method not found: ${String(method)}`);
}
