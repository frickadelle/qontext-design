/**
 * Zero-dependency stateless JSON-RPC 2.0 MCP endpoint (`POST /mcp`) for qontext-core.
 * Exposes live BrandStore + BrandRagService + compliance checks + agent proposals
 * to any MCP-capable agent (Cursor, Claude Desktop, Codex, Windsurf).
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { serializeProfileToDesignMd, slugifyBrandId } from "../brands/bridge";
import { indexBrandProfileInRag } from "../brands/ragIndexer";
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
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
        },
        limit: { type: "number" },
      },
      required: ["brandId", "query"],
    },
  },
  {
    name: "get_brand_photos",
    description:
      "Brand photo references and visual style clusters for image/video generation (e.g. Nano Banana, Veo): supports semantic RAG query, cluster filter, role filter, and golden-only mode, returning style prompts, video directives, logo URLs, and curated reference photo URLs.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        query: { type: "string", description: "Optional semantic intent, e.g. 'business man with electric car'" },
        cluster: { type: "string", description: "Optional visual style cluster id or name" },
        role: { type: "string", enum: ["product", "lifestyle", "people", "environment", "texture", "ui", "other"] },
        goldenOnly: { type: "boolean", description: "When true, return only curated Golden Reference photos" },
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

function buildToolsForBrand(defaultBrandId?: string) {
  const bound = defaultBrandId?.trim();
  if (!bound) return MCP_TOOLS;
  return MCP_TOOLS.map((tool) => ({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: {
        ...tool.inputSchema.properties,
        brandId: {
          ...tool.inputSchema.properties.brandId,
          description: `Optional brand slug (defaults to '${bound}' for this endpoint).`,
        },
      },
      required: tool.inputSchema.required.filter((field) => field !== "brandId"),
    },
  }));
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
    defaultBrandId?: string;
    allowedBrandId?: string;
    origin?: string;
    assetSig?: (brandId: string) => string;
  }
): Promise<Record<string, unknown> | null> {
  const { id, method, params = {} } = reqBody;
  const scopedBrand = deps.allowedBrandId && deps.allowedBrandId !== "*" ? slugifyBrandId(deps.allowedBrandId) : undefined;
  const effectiveDefaultBrand = scopedBrand || deps.defaultBrandId;
  const fallbackBrand = (effectiveDefaultBrand || "finn").trim() || "finn";

  const checkAllowedBrand = (requested: string): string | null => {
    if (!scopedBrand) return null;
    if (slugifyBrandId(requested) !== scopedBrand) {
      return `Access denied: this Vonage-verified MCP token is scoped to brand "${scopedBrand}".`;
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
    const bound = effectiveDefaultBrand?.trim();
    return ok(id, {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: "qontext-design", version: "0.4.0" },
      instructions: bound
        ? `Connected to Qontext Design for brand "${bound}". Before designing or writing UI/copy, call get_brand_brief (no arguments required), retrieve_brand_assets for components/tokens, get_brand_photos for reference imagery, and check_brand_compliance before finishing. Follow the Unslop craft rules in get_brand_brief and NEVER print Qontext, extracted CI metadata, hex codes, or token specs in end-user copy or footers.`
        : "Connected to Qontext Design. Call get_brand_brief with a brandId before designing or writing UI/copy, retrieve_brand_assets for components/tokens, and check_brand_compliance before finishing. Follow the Unslop craft rules in get_brand_brief and NEVER print Qontext, extracted CI metadata, hex codes, or token specs in end-user copy or footers.",
    });
  }

  if (method === "ping" || method === "logging/setLevel") {
    return ok(id, {});
  }

  if (method === "resources/list") {
    return ok(id, { resources: [] });
  }

  if (method === "prompts/list") {
    return ok(id, { prompts: [] });
  }

  if (method === "tools/list") {
    return ok(id, { tools: buildToolsForBrand(effectiveDefaultBrand) });
  }

  if (method === "tools/call") {
    const name = typeof params.name === "string" ? params.name : "";
    const args = (params.arguments && typeof params.arguments === "object"
      ? params.arguments
      : {}) as Record<string, unknown>;

    if (name === "get_brand_brief") {
      const brandId = String(args.brandId || fallbackBrand);
      const denied = checkAllowedBrand(brandId);
      if (denied) return fail(id, -32003, denied);
      const treePath = String(args.treePath || "/");
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(`Brand "${brandId}" not found.`, true));
      return ok(id, textResult(formatScopedBrief(profile, treePath, deps.origin)));
    }

    if (name === "retrieve_brand_assets") {
      const brandId = String(args.brandId || fallbackBrand);
      const denied = checkAllowedBrand(brandId);
      if (denied) return fail(id, -32003, denied);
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
      return ok(id, textResult(JSON.stringify(res, null, 2)));
    }

    if (name === "get_brand_photos") {
      const brandId = String(args.brandId || fallbackBrand);
      const denied = checkAllowedBrand(brandId);
      if (denied) return fail(id, -32003, denied);
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(`Brand "${brandId}" not found.`, true));
      const query = typeof args.query === "string" ? args.query.trim() : "";
      const clusterFilter = typeof args.cluster === "string" ? args.cluster.trim().toLowerCase() : "";
      const role = typeof args.role === "string" ? args.role : undefined;
      const goldenOnly = args.goldenOnly === true;
      const limit = typeof args.limit === "number" ? Math.min(20, Math.max(1, args.limit)) : 6;

      const clusters = profile.photoClusters ?? [];
      let activeCluster = clusterFilter
        ? clusters.find(
            (c) => c.id.toLowerCase() === clusterFilter || c.name.toLowerCase().includes(clusterFilter)
          ) ?? null
        : null;

      let rankedIds: string[] | null = null;
      if (query) {
        if (!deps.rag.hasIndexedCompany(profile.id)) {
          await indexBrandProfileInRag(deps.rag, profile);
        }
        const ragRes = await deps.rag.retrieve({
          companyId: profile.id,
          query,
          category: "imagery",
          limit: Math.max(limit * 2, 10),
        });
        rankedIds = [];
        for (const hit of ragRes.results) {
          if (hit.asset.id.startsWith("photo-cluster-") && !activeCluster) {
            const cid = hit.asset.id.slice("photo-cluster-".length);
            activeCluster = clusters.find((c) => c.id === cid) ?? activeCluster;
          } else if (hit.asset.id.startsWith("photo-")) {
            rankedIds.push(hit.asset.id.slice("photo-".length));
          }
        }
      }

      if (!activeCluster && clusters.length > 0) activeCluster = clusters[0];

      // URLs only: inline data URIs would blow up the agent's context window.
      let pool = (profile.images ?? []).filter((img) => !img.excluded);
      if (role) pool = pool.filter((img) => img.role === role);
      if (clusterFilter && activeCluster) {
        pool = pool.filter(
          (img) =>
            img.clusterId === activeCluster!.id || activeCluster!.goldenReferenceIds.includes(img.id)
        );
      }
      if (goldenOnly) {
        const goldenSet = new Set(clusters.flatMap((c) => c.goldenReferenceIds));
        pool = pool.filter((img) => img.goldenCandidate || goldenSet.has(img.id));
      }
      if (rankedIds && rankedIds.length > 0) {
        const rankMap = new Map(rankedIds.map((pid, idx) => [pid, idx]));
        pool = [...pool].sort((a, b) => {
          const ra = rankMap.get(a.id) ?? 999;
          const rb = rankMap.get(b.id) ?? 999;
          if (ra !== rb) return ra - rb;
          return (b.referenceScore ?? 0) - (a.referenceScore ?? 0);
        });
      }

      const origin = (deps.origin || "").replace(/\/+$/, "");
      const slug = encodeURIComponent(profile.id);
      const sigSuffix = deps.assetSig ? `?sig=${encodeURIComponent(deps.assetSig(profile.id))}` : "";
      const logoUrls = {
        ...(profile.logos?.onDark
          ? { onDark: profile.logos.onDark.imageUrl || `${origin}/api/brands/${slug}/logos/dark.svg${sigSuffix}` }
          : {}),
        ...(profile.logos?.onLight
          ? { onLight: profile.logos.onLight.imageUrl || `${origin}/api/brands/${slug}/logos/light.svg${sigSuffix}` }
          : {}),
        ...(profile.logos?.mark
          ? { mark: profile.logos.mark.imageUrl || `${origin}/api/brands/${slug}/logos/mark.svg${sigSuffix}` }
          : {}),
      };

      const photos = pool.slice(0, limit).map((img) => ({
        id: img.id,
        url: img.url,
        ...(img.gcsUri ? { gcsUri: img.gcsUri } : {}),
        role: img.role ?? img.kind,
        ...(img.refRole ? { refRole: img.refRole } : {}),
        ...(img.clusterId ? { clusterId: img.clusterId } : {}),
        ...(img.referenceScore !== undefined ? { referenceScore: img.referenceScore } : {}),
        ...(img.goldenCandidate !== undefined ? { goldenCandidate: img.goldenCandidate } : {}),
        subject: img.subject,
        description: img.description,
        ...(img.anchorObjects?.length ? { anchorObjects: img.anchorObjects } : {}),
        ...(img.lighting ? { lighting: img.lighting } : {}),
        ...(img.colorMood ? { colorMood: img.colorMood } : {}),
        ...(img.useFor?.length ? { useFor: img.useFor } : {}),
        tags: img.tags,
        width: img.width,
        height: img.height,
      }));

      // Split exact product anchors (max 1 recommended per generation) vs. style/lighting refs (2-3).
      // Explicit user-curated `refRole` overrides automated cluster/role defaults.
      const productIdSet = new Set(activeCluster?.productReferenceIds ?? []);
      const styleIdSet = new Set(activeCluster?.styleReferenceIds ?? []);
      const productRefs = photos
        .filter((p) =>
          p.refRole
            ? p.refRole === "product"
            : productIdSet.size
              ? productIdSet.has(p.id)
              : p.role === "product"
        )
        .slice(0, 2);
      const styleRefs = photos
        .filter((p) =>
          p.refRole
            ? p.refRole === "style"
            : styleIdSet.size
              ? styleIdSet.has(p.id)
              : p.role !== "product" && !productRefs.some((pr) => pr.id === p.id)
        )
        .slice(0, 3);

      return ok(
        id,
        textResult(
          JSON.stringify(
            {
              brandId,
              clusters,
              activeCluster,
              style: profile.photoStyle ?? null,
              guidelines: profile.visualGuidelines ?? [],
              nanoBananaPrompt: activeCluster?.nanoBananaPrompt || profile.photoStyle?.generationPrompt || null,
              videoDirectives: activeCluster?.videoDirectives || profile.photoStyle?.videoDirectives || null,
              generationGuidance:
                "Attach at most 1 productRef (exact geometry) + 2-3 styleRefs (lighting/mood/framing) to avoid blended product geometry.",
              productRefs,
              styleRefs,
              logoUrls,
              photos,
            },
            null,
            2
          )
        )
      );
    }

    if (name === "check_brand_compliance") {
      const brandId = String(args.brandId || fallbackBrand);
      const denied = checkAllowedBrand(brandId);
      if (denied) return fail(id, -32003, denied);
      const content = String(args.content || "");
      const treePath = String(args.treePath || "/");
      const profile = await deps.store.getBrand(brandId);
      if (!profile) return ok(id, textResult(`Brand "${brandId}" not found.`, true));
      const report = checkText(content, profile, treePath);
      return ok(id, textResult(JSON.stringify(report, null, 2), !report.ok));
    }

    if (name === "propose_brand_update") {
      const brandId = String(args.brandId || fallbackBrand);
      const denied = checkAllowedBrand(brandId);
      if (denied) return fail(id, -32003, denied);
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
