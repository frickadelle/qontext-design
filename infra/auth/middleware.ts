/**
 * Fail-closed authentication & authorization middleware for qontext-core.
 * Supports Vonage-verified HttpOnly session cookies, scoped Bearer API keys (Option A),
 * and RFC 9728 / OAuth 2.1 Bearer tokens (Option B).
 */
import type { AuthScope, AuthStore, SessionPayload } from "./store";
import type { VonageVerifyClient } from "./vonage";

export const SESSION_COOKIE_NAME = "qtx_session";

export interface AuthPrincipal {
  kind: "session" | "api_key" | "oauth_access";
  id: string;
  name: string;
  phoneMasked: string;
  brandId: string; // "*" or specific brand slug
  scopes: AuthScope[];
  session?: SessionPayload;
}

export function isAuthEnforced(vonage: VonageVerifyClient): boolean {
  const flag = (process.env.QONTEXT_AUTH_REQUIRED ?? "").trim().toLowerCase();
  if (flag === "false" || flag === "0") return false;
  if (flag === "true" || flag === "1") return true;
  return vonage.isConfigured();
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

export function extractClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function buildSessionCookieHeader(token: string, req: Request, maxAgeSec = 7 * 24 * 60 * 60): string {
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(/:$/, "");
  const isHttps = proto === "https";
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(req: Request): string {
  return buildSessionCookieHeader("", req, 0);
}

export async function authenticateRequest(
  req: Request,
  store: AuthStore
): Promise<AuthPrincipal | null> {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const keyRec = await store.verifyBearerToken(bearer);
    if (!keyRec) return null;
    return {
      kind: keyRec.tokenType,
      id: keyRec.id,
      name: keyRec.name,
      phoneMasked: keyRec.verifiedPhoneMasked,
      brandId: keyRec.brandId,
      scopes: keyRec.scopes,
    };
  }

  const cookies = parseCookies(req.headers.get("cookie"));
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  if (sessionToken) {
    const session = store.verifySessionToken(sessionToken);
    if (!session) return null;
    return {
      kind: "session",
      id: session.sub,
      name: `Vonage 2FA (${session.phoneMasked})`,
      phoneMasked: session.phoneMasked,
      brandId: "*",
      scopes: ["mcp", "read", "write", "admin"],
      session,
    };
  }

  return null;
}

export function hasScope(principal: AuthPrincipal, required: AuthScope): boolean {
  return principal.scopes.includes("admin") || principal.scopes.includes(required);
}

export function canAccessBrand(principal: AuthPrincipal, targetBrandId: string | undefined): boolean {
  if (!targetBrandId || principal.brandId === "*") return true;
  return principal.brandId.toLowerCase() === targetBrandId.trim().toLowerCase();
}

export function buildMcpUnauthorizedResponse(
  origin: string,
  mcpPathname: string,
  extraHeaders: Record<string, string>
): Response {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const cleanPath = mcpPathname.replace(/\/+$/, "") || "/mcp";
  const resourceMetadataUrl = `${cleanOrigin}/.well-known/oauth-protected-resource${cleanPath}`;
  return Response.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32001,
        message:
          "Authentication required. Authenticate via MCP OAuth 2.1 (Vonage 2FA) or pass Authorization: Bearer <qontext-api-key>.",
      },
    },
    {
      status: 401,
      headers: {
        ...extraHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "WWW-Authenticate": `Bearer realm="qontext-design", resource_metadata="${resourceMetadataUrl}"`,
      },
    }
  );
}

export function buildApiUnauthorizedResponse(
  extraHeaders: Record<string, string>,
  message = "Vonage 2FA login or Bearer API key required."
): Response {
  return Response.json(
    { error: { code: "unauthorized", message } },
    {
      status: 401,
      headers: {
        ...extraHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "WWW-Authenticate": 'Bearer realm="qontext-design"',
      },
    }
  );
}
