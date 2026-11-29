import { describe, expect, test } from "bun:test";
import { BrandStore } from "../brands/store";
import { BrandRagService } from "../rag/service";
import { handleMcpRequest, parseMcpRoute } from "./handler";

describe("Stateless MCP endpoint (POST /mcp)", () => {
  test("supports initialize, tools/list, get_brand_brief, retrieve_brand_assets, check_brand_compliance and propose_brand_update", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    const initRes = (await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, deps)) as {
      result: { serverInfo: { name: string } };
    };
    expect(initRes.result.serverInfo.name).toBe("qontext-design");

    const listRes = (await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, deps)) as {
      result: { tools: { name: string }[] };
    };
    expect(listRes.result.tools.map((t) => t.name)).toEqual([
      "get_brand_brief",
      "retrieve_brand_assets",
      "get_brand_photos",
      "check_brand_compliance",
      "propose_brand_update",
    ]);

    const briefRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_brand_brief", arguments: { brandId: "finn", treePath: "/internal-tooling" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(briefRes.result.content[0].text).toContain("FINN");
    expect(briefRes.result.content[0].text).toContain("/internal-tooling");
    expect(briefRes.result.content[0].text).toContain("Unslop");
    expect(briefRes.result.content[0].text).toContain("Zero internal metadata leakage");

    const ragRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "retrieve_brand_assets", arguments: { brandId: "finn", query: "compact button", treePath: "/internal-tooling" } } },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(ragRes.result.content[0].text).toContain("asset-ops-pill");

    const checkRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "check_brand_compliance",
          arguments: { brandId: "finn", content: '<button style="color:#ff00aa">Launch 🚀</button>' },
        },
      },
      deps
    )) as { result: { isError: boolean; content: { text: string }[] } };
    expect(checkRes.result.isError).toBe(true);
    expect(checkRes.result.content[0].text).toContain("#FF00AA");
    expect(checkRes.result.content[0].text).toContain("voice");

    const propRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "propose_brand_update",
          arguments: { brandId: "finn", kind: "escalation", title: "Low contrast hero", summary: "Needs designer sign-off" },
        },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(propRes.result.content[0].text).toContain("Low contrast hero");
    expect(store.listReviews("finn").length).toBe(1);

    // Honors defaultBrandId (from X-Qontext-Brand header) when brandId argument is omitted
    const headerDefaultRes = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_brand_brief", arguments: { treePath: "/" } } },
      { ...deps, defaultBrandId: "finn", origin: "https://qontext.example" }
    )) as { result: { content: { text: string }[] } };
    expect(headerDefaultRes.result.content[0].text).toContain("https://qontext.example/api/brands/finn/logos/dark.svg");
  });

  test("auto-indexes non-finn brands per companyId even after finn is indexed and supports channel aliases", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    // Index FINN first so global memoryIndexedCount > 0
    await handleMcpRequest(
      { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "retrieve_brand_assets", arguments: { brandId: "finn", query: "button" } } },
      deps
    );
    expect(rag.getStatus().memoryIndexedCount).toBeGreaterThan(0);

    // Add a second brand (acme) without pre-indexing RAG
    const finn = (await store.getBrand("finn"))!;
    await store.saveBrand("acme", {
      ...structuredClone(finn),
      id: "acme",
      master: { ...structuredClone(finn.master), brandName: "Acme Solar" },
      assets: [
        {
          id: "acme-social-card",
          title: "Acme Instagram Carousel Card",
          category: "component",
          treePath: "/social",
          contextLabel: "Social & Instagram",
          tags: ["instagram", "carousel", "solar"],
          description: "4:5 solar campaign card in warm amber.",
        },
      ],
    });

    // Legacy "social" channel alias must resolve to "instagram" and lazily index acme
    const acmeRes = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "retrieve_brand_assets",
          arguments: { brandId: "acme", query: "solar carousel card", treePath: "/social", channel: "social" },
        },
      },
      deps
    )) as { result: { content: { text: string }[] } };
    expect(rag.hasIndexedCompany("acme")).toBe(true);
    expect(acmeRes.result.content[0].text).toContain("acme-social-card");
  });

  test("parseMcpRoute extracts optional brandId from /mcp/:brandId", () => {
    expect(parseMcpRoute("/mcp")).toEqual({ matched: true });
    expect(parseMcpRoute("/mcp/")).toEqual({ matched: true });
    expect(parseMcpRoute("/mcp/finn")).toEqual({ matched: true, brandId: "finn" });
    expect(parseMcpRoute("/mcp/acme-solar/")).toEqual({ matched: true, brandId: "acme-solar" });
    expect(parseMcpRoute("/mcp/my%20brand")).toEqual({ matched: true, brandId: "my brand" });
    expect(parseMcpRoute("/mcp/a/b")).toEqual({ matched: false });
    expect(parseMcpRoute("/api/brands/finn")).toEqual({ matched: false });
  });

  test("initialize negotiates supported protocol versions and scopes instructions when defaultBrandId is bound", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    const boundInit = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 20,
        method: "initialize",
        params: { protocolVersion: "2025-06-18" },
      },
      { ...deps, defaultBrandId: "acme" }
    )) as { result: { protocolVersion: string; instructions: string } };
    expect(boundInit.result.protocolVersion).toBe("2025-06-18");
    expect(boundInit.result.instructions).toContain('brand "acme"');
    expect(boundInit.result.instructions).toContain("no arguments required");

    const fallbackInit = (await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 21,
        method: "initialize",
        params: { protocolVersion: "1999-01-01" },
      },
      deps
    )) as { result: { protocolVersion: string; instructions: string } };
    expect(fallbackInit.result.protocolVersion).toBe("2025-03-26");
    expect(fallbackInit.result.instructions).toContain("with a brandId");
  });

  test("tools/list makes brandId optional when defaultBrandId is bound and required otherwise", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag };

    const unboundList = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 30, method: "tools/list" },
      deps
    )) as { result: { tools: { name: string; inputSchema: { required: string[] } }[] } };
    const unboundBrief = unboundList.result.tools.find((t) => t.name === "get_brand_brief")!;
    expect(unboundBrief.inputSchema.required).toContain("brandId");

    const boundList = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 31, method: "tools/list" },
      { ...deps, defaultBrandId: "acme" }
    )) as {
      result: {
        tools: {
          name: string;
          inputSchema: { required: string[]; properties: { brandId: { description?: string } } };
        }[];
      };
    };
    for (const tool of boundList.result.tools) {
      expect(tool.inputSchema.required).not.toContain("brandId");
      expect(tool.inputSchema.properties.brandId.description).toContain("defaults to 'acme'");
    }
  });

  test("returns null for JSON-RPC notifications (HTTP 202 empty body) and empty arrays for resources/list and prompts/list", async () => {
    const store = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { store, rag, defaultBrandId: "finn" };

    // Streamable HTTP spec: notifications/initialized & notifications/cancelled have no id -> return null (HTTP 202)
    expect(await handleMcpRequest({ jsonrpc: "2.0", method: "notifications/initialized" }, deps)).toBeNull();
    expect(await handleMcpRequest({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } }, deps)).toBeNull();

    // Protocol version 2025-11-25 negotiation
    const init2511 = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 40, method: "initialize", params: { protocolVersion: "2025-11-25" } },
      deps
    )) as { result: { protocolVersion: string } };
    expect(init2511.result.protocolVersion).toBe("2025-11-25");

    // Empty lists instead of -32601 for optional capabilities queried by clients
    const resList = (await handleMcpRequest({ jsonrpc: "2.0", id: 41, method: "resources/list" }, deps)) as {
      result: { resources: unknown[] };
    };
    expect(resList.result.resources).toEqual([]);

    const promptList = (await handleMcpRequest({ jsonrpc: "2.0", id: 42, method: "prompts/list" }, deps)) as {
      result: { prompts: unknown[] };
    };
    expect(promptList.result.prompts).toEqual([]);
  });
});
