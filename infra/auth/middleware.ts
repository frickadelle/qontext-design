/**
 * Fail-closed auth middleware for qontext-core (v2).
 * Supports 30-day HttpOnly session cookies, personal & scoped Bearer API keys,
 * and RFC 9728 / OAuth 2.1 MCP discovery challenges.
 */
import { computeInitials, type AuthScope, type AuthStore, type AuthUserRecord } from "./store";
import type { VonageVerifyClient } from "./vonage";

export const SESSION_COOKIE_NAME = "qtx_session";

export interface AuthPrincipal {
  kind: "session" | "personal" | "api_key" | "oauth_access";
  id: string;
  userId?: string;
  displayName: string;
  initials: string;
  phoneMasked: string;
  brandId: string;
  scopes: AuthScope[];
  user?: AuthUserRecord;
}

/**
 * Auth enforcement requires explicit `QONTEXT_AUTH_REQUIRED=true` (safe preview-first rollout),
 * or falls back to false when `QONTEXT_AUTH_REQUIRED=false` or unset.
 */
export function isAuthEnforced(vonage: VonageVerifyClient): boolean {
  const flag = (process.env.QONTEXT_AUTH_REQUIRED ?? "").trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  if (flag === "false" || flag === "0") return false;
  return vonage.isConfigured() && process.env.QONTEXT_AUTH_AUTO === "true";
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

export function buildSessionCookieHeader(token: string, req: Request, maxAgeSec = 30 * 24 * 60 * 60): string {
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(/:$/, "");
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (proto === "https") parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(req: Request): string {
  return buildSessionCookieHeader("", req, 0);
}

export async function authenticateRequest(
  req: Request,
  store: AuthStore,
  vonage?: VonageVerifyClient
): Promise<AuthPrincipal | null> {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const rec = await store.verifyBearerToken(bearer);
    if (!rec) return null;
    return {
      kind: rec.tokenType,
      id: rec.id,
      userId: rec.ownerUserId,
      displayName: rec.ownerName,
      initials: computeInitials(rec.ownerName),
      phoneMasked: rec.ownerName,
      brandId: rec.brandId,
      scopes: rec.scopes,
    };
  }

  const sessionToken = parseCookies(req.headers.get("cookie"))[SESSION_COOKIE_NAME];
  if (sessionToken) {
    const payload = store.verifySessionToken(sessionToken);
    if (!payload) return null;
    const liveUser = await store.getUserById(payload.userId, vonage?.getSeedAllowedEntries());
    if (liveUser?.disabled) return null;
    const displayName = liveUser?.displayName || payload.displayName || payload.phoneMasked;
    return {
      kind: "session",
      id: payload.userId,
      userId: payload.userId,
      displayName,
      initials: computeInitials(displayName),
      phoneMasked: liveUser?.phoneMasked || payload.phoneMasked,
      brandId: "*",
      scopes: ["mcp", "read", "write", "admin"],
      ...(liveUser ? { user: liveUser } : {}),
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
        message: "Sign in via Qontext Design (OAuth 2.1) or pass Authorization: Bearer <personal-mcp-token>.",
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
  message = "Sign in to Qontext Design or pass Authorization: Bearer <mcp-token>."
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
