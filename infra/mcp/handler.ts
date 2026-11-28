/**
 * Zero-dependency stateless JSON-RPC 2.0 MCP endpoint (`POST /mcp`) for qontext-core.
 * Exposes live BrandStore + BrandRagService + compliance checks + agent proposals
 * to any MCP-capable agent (Cursor, Claude Desktop, Codex, Windsurf).
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { serializeProfileToDesignMd } from "../brands/bridge";
import type { BrandStore } from "../brands/store";
import type { BrandRagService } from "../rag/service";
import type { RagAudience, RagChannel } from "../rag/taxonomy";
import { checkText } from "../../packages/agent-kit/src/check.mjs";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const MCP_TOOLS = [
  {
    name: "get_brand_brief",
    description: "Fetch a company's scoped brand brief, DESIGN.md, tokens, voice rules, and surface overrides.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        treePath: { type: "string", description: "Brand context path, e.g. '/portal' or '/internal-tooling'" },
      },
      required: ["brandId"],
    },
  },
  {
    name: "retrieve_brand_assets",
    description: "Semantic + scoped RAG retrieval of brand components, logos, tokens, and rules.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        query: { type: "string" },
        treePath: { type: "string" },
        audience: { type: "string", enum: ["global", "external", "internal", "content"] },
        channel: { type: "string", enum: ["all", "web", "app", "social", "video", "print"] },
        limit: { type: "number" },
      },
      required: ["brandId", "query"],
    },
  },
  {
    name: "get_brand_photos",
    description:
      "Brand photo references for image generation (e.g. Nano Banana): photo style guide, ready-to-prepend generation prompt, and labeled reference photos filtered by role.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        role: { type: "string", enum: ["product", "lifestyle", "people", "environment", "texture", "ui", "other"] },
        limit: { type: "number" },
      },
      required: ["brandId"],
    },
  },
  {
    name: "check_brand_compliance",
    description: "Deterministically check HTML/CSS/TSX/copy against brand palette, fonts, and voice rules.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        content: { type: "string" },
        treePath: { type: "string" },
      },
      required: ["brandId", "content"],
    },
  },
  {
    name: "propose_brand_update",
    description: "Escalate a taste/visual review to a human designer or propose a new brand rule/token.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        kind: { type: "string", enum: ["escalation", "proposal"] },
        title: { type: "string" },
        summary: { type: "string" },
        treePath: { type: "string" },
        proposedRule: { type: "string" },
      },
      required: ["brandId", "title", "summary"],
    },
  },
];

function ok(id: string | number | null | undefined, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function fail(id: string | number | null | undefined, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function textResult(text: string, isError = false) {
  return { content: [{ type: "text", text }], isError };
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
  deps: { store: BrandStore; rag: BrandRagService; defaultBrandId?: string; origin?: string }
): Promise<Record<string, unknown>> {
  const { id, method, params = {} } = reqBody;
  const fallbackBrand = (deps.defaultBrandId || "finn").trim() || "finn";

  if (method === "initialize") {
    return ok(id, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "qontext-design", version: "0.3.0" },
    });
  }

  if (method === "notifications/initialized" || method === "ping") {
    return ok(id, {});
  }

  if (method === "tools/list") {
    return ok(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const name = typeof params.name === "string" ? params.name : "";
    const args = (params.arguments && typeof params.arguments === "object"
      ? params.arguments
      : {}) as Record<string, unknown>;

    if (name === "get_brand_brief") {
      const brandId = String(args.brandId || fallbackBrand);
      const treePath = String(args.treePath || "/");
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(`Brand "${brandId}" not found.`, true));
      return ok(id, textResult(formatScopedBrief(profile, treePath, deps.origin)));
    }

    if (name === "retrieve_brand_assets") {
      const brandId = String(args.brandId || fallbackBrand);
      const profile = await deps.store.getBrand(brandId);
      if (profile && profile.assets.length > 0 && deps.rag.getStatus().memoryIndexedCount === 0) {
        await deps.rag.index({ companyId: profile.id, assets: profile.assets });
      }
      const res = await deps.rag.retrieve({
        companyId: brandId,
        query: String(args.query || ""),
        treePath: typeof args.treePath === "string" ? args.treePath : "/",
        audience: typeof args.audience === "string" ? (args.audience as RagAudience) : undefined,
        channel: typeof args.channel === "string" ? (args.channel as RagChannel) : undefined,
        limit: typeof args.limit === "number" ? args.limit : 6,
      });
      return ok(id, textResult(JSON.stringify(res, null, 2)));
    }

    if (name === "get_brand_photos") {
      const brandId = String(args.brandId || fallbackBrand);
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(`Brand "${brandId}" not found.`, true));
      const role = typeof args.role === "string" ? args.role : undefined;
      const limit = typeof args.limit === "number" ? args.limit : 6;
      // URLs only: inline data URIs would blow up the agent's context window.
      const photos = (profile.images ?? [])
        .filter((img) => !role || img.role === role)
        .slice(0, limit)
        .map(({ id: photoId, url, role: r, kind, subject, description, tags, width, height }) => ({
          id: photoId, url, role: r ?? kind, subject, description, tags, width, height,
        }));
      return ok(id, textResult(JSON.stringify({ brandId, style: profile.photoStyle ?? null, photos }, null, 2)));
    }

    if (name === "check_brand_compliance") {
      const brandId = String(args.brandId || fallbackBrand);
      const content = String(args.content || "");
      const treePath = String(args.treePath || "/");
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(`Brand "${brandId}" not found.`, true));
      const report = checkText(content, profile, treePath);
      return ok(id, textResult(JSON.stringify(report, null, 2), !report.ok));
    }

    if (name === "propose_brand_update") {
      const brandId = String(args.brandId || fallbackBrand);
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
      return ok(id, textResult(JSON.stringify(review, null, 2)));
    }

    return fail(id, -32601, `Unknown tool: ${name}`);
  }

  return fail(id, -32601, `Method not found: ${String(method)}`);
}
