import type { ExtractRequest } from "@qontext/schema";
import { runBrandExtraction } from "./crawler";

const PORT = Number(process.env.PORT || 8080);

const HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  idleTimeout: 120,
  async fetch(req) {
    const url = new URL(req.url);

    if ((url.pathname === "/health" || url.pathname === "/api/health") && req.method === "GET") {
      return Response.json(
        {
          ok: true,
          service: "qontext-extractor",
          runtime: "bun-playwright",
          engine: "dembrandt+playwright",
          standards: ["DESIGN.md@0.4", "W3C-DTCG@2025.10"],
        },
        { headers: HEADERS }
      );
    }

    if ((url.pathname === "/extract" || url.pathname === "/api/extract") && req.method === "POST") {
      try {
        const body = (await req.json()) as Partial<ExtractRequest>;
        if (!body || typeof body.url !== "string" || !body.url.trim()) {
          return Response.json(
            { error: { code: "invalid_request", message: "Field 'url' is required." } },
            { status: 400, headers: HEADERS }
          );
        }

        const data = await runBrandExtraction({
          url: body.url,
          maxPages: typeof body.maxPages === "number" ? body.maxPages : 5,
          includeImageDataUris: body.includeImageDataUris !== false,
          includeDesignMd: body.includeDesignMd !== false,
          includeDtcg: body.includeDtcg !== false,
          includeDarkMode: Boolean(body.includeDarkMode),
        });
        return Response.json(data, { headers: HEADERS });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Extraction failed";
        const isClientErr = /invalid url|blocked|required|only http/i.test(message);
        return Response.json(
          { error: { code: isClientErr ? "bad_url" : "extract_failed", message } },
          { status: isClientErr ? 400 : 500, headers: HEADERS }
        );
      }
    }

    return Response.json(
      { error: { code: "not_found", message: "Route not found." } },
      { status: 404, headers: HEADERS }
    );
  },
});

console.log(`qontext-extractor listening on http://0.0.0.0:${server.port}`);
