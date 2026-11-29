import type { ExtractRequest, FigmaExtractRequest, SocialExtractRequest } from "@qontext/schema";
import { runBrandExtraction } from "./crawler";
import { runFigmaExtraction } from "./figmaConnector";
import { extractBrandFromPdf, pdfExtractionToBrandData } from "./pdfExtract";
import { runInstagramGraphExtraction } from "./socialConnector";
import { parseTokensJsonToBrandData } from "./tokensConnector";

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

        const geminiApiKey = req.headers.get("x-gemini-api-key") || undefined;
        const data = await runBrandExtraction(
          {
            url: body.url,
            maxPages: typeof body.maxPages === "number" ? body.maxPages : 8,
            maxDepth: typeof body.maxDepth === "number" ? body.maxDepth : 5,
            includeImageDataUris: body.includeImageDataUris !== false,
            includeDesignMd: body.includeDesignMd !== false,
            includeDtcg: body.includeDtcg !== false,
            includeDarkMode: Boolean(body.includeDarkMode),
            auth: body.auth,
          },
          { geminiApiKey }
        );
        return Response.json(data, { headers: HEADERS });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Extraction failed";
        const isClientErr = /invalid url|blocked|required|only http|could not resolve|enotfound|eai_noname|eai_again/i.test(
          message
        );
        return Response.json(
          { error: { code: isClientErr ? "bad_url" : "extract_failed", message } },
          { status: isClientErr ? 400 : 500, headers: HEADERS }
        );
      }
    }

    if ((url.pathname === "/extract/figma" || url.pathname === "/api/extract/figma") && req.method === "POST") {
      try {
        const body = (await req.json()) as Partial<FigmaExtractRequest>;
        const token = req.headers.get("x-figma-token") || process.env.FIGMA_ACCESS_TOKEN || "";
        const data = await runFigmaExtraction({ fileUrlOrKey: body.fileUrlOrKey ?? "", brandName: body.brandName }, token);
        return Response.json(data, { headers: HEADERS });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Figma extraction failed";
        const status = /required|invalid/i.test(message) ? 400 : /401|403/i.test(message) ? 401 : 502;
        return Response.json({ error: { code: "figma_extract_failed", message } }, { status, headers: HEADERS });
      }
    }

    if ((url.pathname === "/extract/social" || url.pathname === "/api/extract/social") && req.method === "POST") {
      try {
        const body = (await req.json()) as Partial<SocialExtractRequest>;
        const token = req.headers.get("x-instagram-token") || process.env.INSTAGRAM_ACCESS_TOKEN || "";
        const data = await runInstagramGraphExtraction(
          { platform: "instagram", handle: body.handle, brandName: body.brandName, limit: body.limit },
          token
        );
        return Response.json(data, { headers: HEADERS });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Social extraction failed";
        const status = /required|invalid/i.test(message) ? 400 : /401|403/i.test(message) ? 401 : 502;
        return Response.json({ error: { code: "social_extract_failed", message } }, { status, headers: HEADERS });
      }
    }

    if ((url.pathname === "/extract/tokens" || url.pathname === "/api/extract/tokens") && req.method === "POST") {
      try {
        const body = (await req.json()) as { tokens?: Record<string, unknown>; brandName?: string; sourceName?: string };
        const tokensObj = body.tokens ?? (body as unknown as Record<string, unknown>);
        const data = parseTokensJsonToBrandData(tokensObj, { brandName: body.brandName, sourceName: body.sourceName });
        return Response.json(data, { headers: HEADERS });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tokens JSON extraction failed";
        return Response.json({ error: { code: "tokens_extract_failed", message } }, { status: 400, headers: HEADERS });
      }
    }

    if ((url.pathname === "/extract/pdf" || url.pathname === "/api/extract/pdf") && req.method === "POST") {
      try {
        const contentType = req.headers.get("content-type") ?? "";
        let pdfBytes: Uint8Array;
        let brandName: string | undefined;
        let maxPages: number | undefined;
        let maxImages: number | undefined;

        let sourceName: string | undefined;
        if (contentType.includes("application/pdf")) {
          pdfBytes = new Uint8Array(await req.arrayBuffer());
          brandName = url.searchParams.get("brandName") ?? undefined;
          sourceName = url.searchParams.get("sourceName") ?? undefined;
        } else {
          const body = (await req.json()) as {
            pdfBase64?: string;
            brandName?: string;
            sourceName?: string;
            maxPages?: number;
            maxImages?: number;
          };
          const rawB64 = (body?.pdfBase64 ?? "").replace(/^data:application\/pdf;base64,/i, "").trim();
          if (!rawB64) {
            return Response.json(
              { error: { code: "invalid_request", message: "Field 'pdfBase64' or raw application/pdf body is required." } },
              { status: 400, headers: HEADERS }
            );
          }
          pdfBytes = new Uint8Array(Buffer.from(rawB64, "base64"));
          brandName = body.brandName;
          sourceName = body.sourceName;
          maxPages = body.maxPages;
          maxImages = body.maxImages;
        }

        if (pdfBytes.byteLength === 0 || pdfBytes.byteLength > 15 * 1024 * 1024) {
          return Response.json(
            { error: { code: "invalid_request", message: "PDF must be between 1 byte and 15 MB." } },
            { status: 400, headers: HEADERS }
          );
        }

        const pdfResult = await extractBrandFromPdf(pdfBytes, { brandName, maxPages, maxImages });
        const data =
          url.searchParams.get("format") === "raw"
            ? pdfResult
            : pdfExtractionToBrandData(pdfResult, { sourceName });
        return Response.json(data, { headers: HEADERS });
      } catch (err) {
        const message = err instanceof Error ? err.message : "PDF extraction failed";
        return Response.json(
          { error: { code: "pdf_extract_failed", message } },
          { status: 422, headers: HEADERS }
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
