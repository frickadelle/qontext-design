/**
 * Lightweight fallback HTTP server for qontext-core until services/api/src/index.ts
 * is added. Serves the built Vite SPA from apps/web/dist with immutable asset
 * caching and a /healthz probe for Cloud Run.
 */
import { existsSync, statSync } from "node:fs";
import { join, normalize, resolve } from "node:path";

const PORT = Number(process.env.PORT || 8080);
const DIST_DIR = resolve(process.cwd(), "apps/web/dist");
const INDEX_FILE = join(DIST_DIR, "index.html");

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/api/health" || url.pathname === "/health") {
      return Response.json({
        ok: true,
        service: "qontext-core",
        mode: "static-web",
      });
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

console.log(`qontext-core listening on http://${server.hostname}:${server.port}`);
