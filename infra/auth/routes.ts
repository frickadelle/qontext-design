/**
 * Auth, Team Directory, Personal MCP Token, Scoped API Keys, and MCP OAuth 2.1 routes (v2).
 */
import type { BrandStore } from "../brands/store";
import { resolvePublicOrigin } from "../brands/sources";
import {
  authenticateRequest,
  buildApiUnauthorizedResponse,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  extractClientIp,
  isAuthEnforced,
} from "./middleware";
import { renderOAuthConsentHtml } from "./oauthPage";
import type { AuthScope, AuthStore } from "./store";
import { normalizeE164, VonageAuthError, type VonageChannel, type VonageVerifyClient } from "./vonage";

export interface AuthRouteDeps {
  authStore: AuthStore;
  vonage: VonageVerifyClient;
  brandStore: BrandStore;
  jsonHeaders: (extra?: Record<string, string>) => Record<string, string>;
  securityHeaders: Record<string, string>;
}

const OAUTH_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization",
};

const ALLOWED_CUSTOM_SCHEMES = new Set([
  "cursor:",
  "vscode:",
  "vscode-insiders:",
  "claude:",
  "windsurf:",
  "antigravity:",
]);

export function isValidRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]")
    ) {
      return true;
    }
    return ALLOWED_CUSTOM_SCHEMES.has(parsed.protocol);
  } catch {
    return false;
  }
}

function redirectUriMatches(registered: string[], requested: string): boolean {
  if (registered.includes(requested)) return true;
  try {
    const reqUrl = new URL(requested);
    const isLoopback =
      reqUrl.protocol === "http:" &&
      (reqUrl.hostname === "localhost" || reqUrl.hostname === "127.0.0.1" || reqUrl.hostname === "[::1]");
    if (!isLoopback) return false;
    return registered.some((reg) => {
      try {
        const regUrl = new URL(reg);
        return (
          regUrl.protocol === "http:" &&
          regUrl.hostname === reqUrl.hostname &&
          regUrl.pathname === reqUrl.pathname
        );
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

async function parseTokenBody(req: Request): Promise<Record<string, string>> {
  const ct = (req.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(body)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  }
  const params = new URLSearchParams(await req.text());
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

function parseScopes(raw: unknown): AuthScope[] {
  const valid: AuthScope[] = ["mcp", "read", "write", "admin"];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\s,]+/)
      : [];
  const filtered = list.filter((s): s is AuthScope => typeof s === "string" && valid.includes(s as AuthScope));
  return filtered.length ? filtered : ["mcp", "read"];
}

function errorResponse(err: unknown, jsonHeaders: AuthRouteDeps["jsonHeaders"]): Response {
  if (err instanceof VonageAuthError) {
    return Response.json(
      { error: { code: err.code, message: err.message } },
      { status: err.status, headers: jsonHeaders() }
    );
  }
  const message = err instanceof Error ? err.message : "Authentication error.";
  return Response.json({ error: { code: "auth_error", message } }, { status: 400, headers: jsonHeaders() });
}

export async function handleAuthAndOAuthRoute(
  req: Request,
  url: URL,
  deps: AuthRouteDeps
): Promise<Response | null> {
  const { authStore, vonage, brandStore, jsonHeaders, securityHeaders } = deps;
  const origin = resolvePublicOrigin(req, url).replace(/\/+$/, "");
  const enforced = isAuthEnforced(vonage);
  const seedEntries = vonage.getSeedAllowedEntries();

  // --- RFC 9728 Protected Resource Metadata ---
  if (
    enforced &&
    (url.pathname === "/.well-known/oauth-protected-resource" ||
      url.pathname.startsWith("/.well-known/oauth-protected-resource/"))
  ) {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...securityHeaders, ...OAUTH_CORS_HEADERS } });
    }
    if (req.method !== "GET") return null;
    const suffix = url.pathname.slice("/.well-known/oauth-protected-resource".length) || "/mcp";
    const resource = `${origin}${suffix.startsWith("/") ? suffix : `/${suffix}`}`;
    return Response.json(
      {
        resource,
        authorization_servers: [origin],
        bearer_methods_supported: ["header"],
        scopes_supported: ["mcp", "read", "write"],
        resource_name: "Qontext Design MCP",
      },
      { headers: jsonHeaders(OAUTH_CORS_HEADERS) }
    );
  }

  // --- RFC 8414 Authorization Server Metadata ---
  if (enforced && url.pathname === "/.well-known/oauth-authorization-server") {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...securityHeaders, ...OAUTH_CORS_HEADERS } });
    }
    if (req.method !== "GET") return null;
    return Response.json(
      {
        issuer: origin,
        authorization_endpoint: `${origin}/oauth/authorize`,
        token_endpoint: `${origin}/oauth/token`,
        registration_endpoint: `${origin}/oauth/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        scopes_supported: ["mcp", "read", "write"],
      },
      { headers: jsonHeaders(OAUTH_CORS_HEADERS) }
    );
  }

  // --- RFC 7591 Dynamic Client Registration ---
  if (url.pathname === "/oauth/register") {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...securityHeaders, ...OAUTH_CORS_HEADERS } });
    }
    if (req.method !== "POST") return null;
    try {
      const body = (await req.json()) as { client_name?: string; redirect_uris?: unknown };
      const uris = Array.isArray(body.redirect_uris)
        ? body.redirect_uris.filter((u): u is string => typeof u === "string" && isValidRedirectUri(u))
        : [];
      if (uris.length === 0) {
        return Response.json(
          { error: "invalid_redirect_uri", error_description: "At least one valid redirect_uri is required." },
          { status: 400, headers: jsonHeaders(OAUTH_CORS_HEADERS) }
        );
      }
      const client = await authStore.registerOAuthClient({
        clientName: typeof body.client_name === "string" ? body.client_name : "MCP Client",
        redirectUris: uris,
      });
      return Response.json(
        {
          client_id: client.clientId,
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          grant_types: ["authorization_code"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        },
        { status: 201, headers: jsonHeaders(OAUTH_CORS_HEADERS) }
      );
    } catch {
      return Response.json(
        { error: "invalid_client_metadata", error_description: "Invalid JSON body." },
        { status: 400, headers: jsonHeaders(OAUTH_CORS_HEADERS) }
      );
    }
  }

  // --- OAuth 2.1 Consent Page (1-click if already signed in!) ---
  if (url.pathname === "/oauth/authorize" && req.method === "GET") {
    const clientId = url.searchParams.get("client_id")?.trim() || "";
    const redirectUri = url.searchParams.get("redirect_uri")?.trim() || "";
    const responseType = url.searchParams.get("response_type")?.trim() || "";
    const codeChallenge = url.searchParams.get("code_challenge")?.trim() || "";
    const codeChallengeMethod = (url.searchParams.get("code_challenge_method")?.trim() || "S256").toUpperCase();
    const state = url.searchParams.get("state") || "";
    const resource = url.searchParams.get("resource") || "";
    const resourceBrandMatch = /\/mcp\/([^/?#]+)/.exec(resource);
    const requestedBrandId =
      url.searchParams.get("brand")?.trim() ||
      (resourceBrandMatch ? decodeURIComponent(resourceBrandMatch[1]) : undefined);

    if (responseType !== "code" || !clientId || !redirectUri || !codeChallenge || codeChallengeMethod !== "S256") {
      return new Response("Invalid OAuth 2.1 request.", {
        status: 400,
        headers: { ...securityHeaders, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    const client = await authStore.getOAuthClient(clientId);
    if (!client || !redirectUriMatches(client.redirectUris, redirectUri)) {
      return new Response("Unknown OAuth client_id or unregistered redirect_uri.", {
        status: 400,
        headers: { ...securityHeaders, "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const principal = await authenticateRequest(req, authStore, vonage);
    const brands = await brandStore.listBrandsAsync();
    const html = renderOAuthConsentHtml({
      clientId: client.clientId,
      clientName: client.clientName,
      redirectUri,
      state,
      codeChallenge,
      requestedBrandId,
      availableBrands: brands.map((b) => ({ id: b.id, brandName: b.brandName })),
      channels: vonage.getSupportedChannels(),
      signedInUser:
        principal?.kind === "session"
          ? {
              displayName: principal.displayName,
              initials: principal.initials,
              phoneMasked: principal.phoneMasked,
            }
          : null,
    });
    return new Response(html, {
      headers: {
        ...securityHeaders,
        "Content-Security-Policy":
          "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (url.pathname === "/oauth/authorize/start" && req.method === "POST") {
    try {
      const body = (await req.json()) as { phone?: string; channel?: VonageChannel; displayName?: string };
      const started = await vonage.startVerification({
        phone: String(body.phone || ""),
        channel: body.channel,
        displayName: typeof body.displayName === "string" ? body.displayName : undefined,
        clientIp: extractClientIp(req),
        isAllowed: (p) => authStore.isPhoneAllowed(p, seedEntries),
      });
      return Response.json(started, { headers: jsonHeaders() });
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  // 1-Click OAuth approval using existing authenticated browser session (no second SMS!)
  if (url.pathname === "/oauth/authorize/approve-session" && req.method === "POST") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (!principal || principal.kind !== "session" || !principal.userId) {
      return buildApiUnauthorizedResponse(jsonHeaders(), "Session expired. Please verify your phone number.");
    }
    try {
      const body = (await req.json()) as {
        brandId?: string;
        clientId?: string;
        redirectUri?: string;
        state?: string;
        codeChallenge?: string;
      };
      const client = await authStore.getOAuthClient(String(body.clientId || ""));
      if (!client || !body.redirectUri || !redirectUriMatches(client.redirectUris, body.redirectUri) || !body.codeChallenge) {
        return Response.json(
          { error: { code: "invalid_request", message: "Invalid OAuth client, redirect_uri, or PKCE challenge." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const authCode = authStore.createOAuthCode({
        clientId: client.clientId,
        redirectUri: body.redirectUri,
        codeChallenge: body.codeChallenge,
        brandId: typeof body.brandId === "string" && body.brandId.trim() ? body.brandId.trim() : "*",
        scopes: ["mcp", "read"],
        userId: principal.userId,
        ownerName: principal.displayName,
      });
      const target = new URL(body.redirectUri);
      target.searchParams.set("code", authCode);
      if (body.state) target.searchParams.set("state", body.state);
      return Response.json({ ok: true, redirectTo: target.toString() }, { headers: jsonHeaders() });
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  if (url.pathname === "/oauth/authorize/approve" && req.method === "POST") {
    try {
      const body = (await req.json()) as {
        requestId?: string;
        code?: string;
        brandId?: string;
        clientId?: string;
        redirectUri?: string;
        state?: string;
        codeChallenge?: string;
      };
      const client = await authStore.getOAuthClient(String(body.clientId || ""));
      if (!client || !body.redirectUri || !redirectUriMatches(client.redirectUris, body.redirectUri) || !body.codeChallenge) {
        return Response.json(
          { error: { code: "invalid_request", message: "Invalid OAuth client, redirect_uri, or PKCE challenge." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const verified = await vonage.checkVerification(String(body.requestId || ""), String(body.code || ""));
      const { user } = await authStore.upsertUserOnLogin({
        phoneNormalized: verified.phoneNormalized,
        phoneMasked: verified.phoneMasked,
        displayName: verified.displayName,
      });
      const authCode = authStore.createOAuthCode({
        clientId: client.clientId,
        redirectUri: body.redirectUri,
        codeChallenge: body.codeChallenge,
        brandId: typeof body.brandId === "string" && body.brandId.trim() ? body.brandId.trim() : "*",
        scopes: ["mcp", "read"],
        userId: user.id,
        ownerName: user.displayName,
      });
      const target = new URL(body.redirectUri);
      target.searchParams.set("code", authCode);
      if (body.state) target.searchParams.set("state", body.state);
      const sessionToken = authStore.createSessionToken(user);
      return Response.json(
        { ok: true, redirectTo: target.toString() },
        { headers: jsonHeaders({ "Set-Cookie": buildSessionCookieHeader(sessionToken, req) }) }
      );
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  if (url.pathname === "/oauth/token") {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...securityHeaders, ...OAUTH_CORS_HEADERS } });
    }
    if (req.method !== "POST") return null;
    const body = await parseTokenBody(req);
    if (body.grant_type !== "authorization_code") {
      return Response.json(
        { error: "unsupported_grant_type", error_description: "Only authorization_code is supported." },
        { status: 400, headers: jsonHeaders(OAUTH_CORS_HEADERS) }
      );
    }
    if (!body.code || !body.client_id || !body.redirect_uri || !body.code_verifier) {
      return Response.json(
        { error: "invalid_request", error_description: "code, client_id, redirect_uri, and code_verifier are required." },
        { status: 400, headers: jsonHeaders(OAUTH_CORS_HEADERS) }
      );
    }
    const consumed = authStore.consumeOAuthCode(body.code, body.client_id, body.redirect_uri, body.code_verifier);
    if (!consumed) {
      return Response.json(
        { error: "invalid_grant", error_description: "Authorization code invalid, expired, or PKCE check failed." },
        { status: 400, headers: jsonHeaders(OAUTH_CORS_HEADERS) }
      );
    }
    const client = await authStore.getOAuthClient(consumed.clientId);
    const minted = await authStore.createApiKey({
      name: `${client?.clientName || "MCP Client"} (${consumed.ownerName})`,
      brandId: consumed.brandId,
      scopes: consumed.scopes,
      ownerUserId: consumed.userId,
      ownerName: consumed.ownerName,
      expiresInDays: 30,
      tokenType: "oauth_access",
      clientName: client?.clientName || "MCP Client",
    });
    return Response.json(
      {
        access_token: minted.rawKey,
        token_type: "Bearer",
        expires_in: 30 * 24 * 60 * 60,
        scope: consumed.scopes.join(" "),
      },
      { headers: jsonHeaders(OAUTH_CORS_HEADERS) }
    );
  }

  // --- First-party Auth & Team API (/api/auth/*) ---
  if (url.pathname === "/api/auth/status" && req.method === "GET") {
    return Response.json(
      {
        enforced,
        vonageConfigured: vonage.isConfigured(),
        authMode: vonage.hasJwtAuth() ? "vonage-jwt" : vonage.hasBasicAuth() ? "vonage-basic" : "unconfigured",
        channels: vonage.getSupportedChannels(),
        oauth2Enabled: true,
      },
      { headers: jsonHeaders() }
    );
  }

  if (url.pathname === "/api/auth/me" && req.method === "GET") {
    const principal = await authenticateRequest(req, authStore, vonage);
    let personalMcpToken: string | null = null;
    if (principal?.kind === "session" && principal.user) {
      personalMcpToken = await authStore.ensurePersonalMcpToken(principal.user);
    }
    return Response.json(
      {
        authenticated: Boolean(principal),
        enforced,
        vonageConfigured: vonage.isConfigured(),
        channels: vonage.getSupportedChannels(),
        oauth2Enabled: true,
        user: principal
          ? {
              id: principal.userId || principal.id,
              displayName: principal.displayName,
              initials: principal.initials,
              phoneMasked: principal.phoneMasked,
              needsName: principal.displayName === principal.phoneMasked,
            }
          : null,
        personalMcpToken,
      },
      { headers: jsonHeaders() }
    );
  }

  if (url.pathname === "/api/auth/start" && req.method === "POST") {
    try {
      const body = (await req.json()) as { phone?: string; channel?: VonageChannel; displayName?: string };
      const started = await vonage.startVerification({
        phone: String(body.phone || ""),
        channel: body.channel,
        displayName: typeof body.displayName === "string" ? body.displayName : undefined,
        clientIp: extractClientIp(req),
        isAllowed: (p) => authStore.isPhoneAllowed(p, seedEntries),
      });
      return Response.json(started, { headers: jsonHeaders() });
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  if (url.pathname === "/api/auth/verify" && req.method === "POST") {
    try {
      const body = (await req.json()) as { requestId?: string; code?: string; displayName?: string };
      const verified = await vonage.checkVerification(String(body.requestId || ""), String(body.code || ""));
      const { user, personalMcpToken } = await authStore.upsertUserOnLogin({
        phoneNormalized: verified.phoneNormalized,
        phoneMasked: verified.phoneMasked,
        displayName: verified.displayName || (typeof body.displayName === "string" ? body.displayName : undefined),
      });
      const sessionToken = authStore.createSessionToken(user);
      return Response.json(
        {
          ok: true,
          user: authStore.toPublicUser(user),
          personalMcpToken,
        },
        { headers: jsonHeaders({ "Set-Cookie": buildSessionCookieHeader(sessionToken, req) }) }
      );
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    return Response.json(
      { ok: true },
      { headers: jsonHeaders({ "Set-Cookie": buildClearSessionCookieHeader(req) }) }
    );
  }

  if (url.pathname === "/api/auth/profile" && req.method === "PATCH") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (!principal || principal.kind !== "session" || !principal.userId) {
      return buildApiUnauthorizedResponse(jsonHeaders());
    }
    try {
      const body = (await req.json()) as { displayName?: string };
      const updated = await authStore.updateUserDisplayName(principal.userId, String(body.displayName || ""));
      if (!updated) {
        return Response.json({ error: { code: "not_found", message: "User not found." } }, { status: 404, headers: jsonHeaders() });
      }
      const sessionToken = authStore.createSessionToken(updated);
      return Response.json(
        { user: authStore.toPublicUser(updated) },
        { headers: jsonHeaders({ "Set-Cookie": buildSessionCookieHeader(sessionToken, req) }) }
      );
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  if (url.pathname === "/api/auth/personal-token/rotate" && req.method === "POST") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (!principal || principal.kind !== "session" || !principal.userId) {
      return buildApiUnauthorizedResponse(jsonHeaders());
    }
    const rotated = await authStore.rotatePersonalMcpToken(principal.userId);
    if (!rotated) {
      return Response.json({ error: { code: "not_found", message: "User not found." } }, { status: 404, headers: jsonHeaders() });
    }
    return Response.json(rotated, { headers: jsonHeaders() });
  }

  // Team allowlist management in Firestore (add/remove teammates or judges live without redeploy!)
  if (url.pathname === "/api/auth/team" && req.method === "GET") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (enforced && !principal) return buildApiUnauthorizedResponse(jsonHeaders());
    return Response.json({ members: await authStore.listTeamMembers(seedEntries) }, { headers: jsonHeaders() });
  }

  if (url.pathname === "/api/auth/team" && req.method === "POST") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (enforced && !principal) return buildApiUnauthorizedResponse(jsonHeaders());
    try {
      const body = (await req.json()) as { phone?: string; displayName?: string; role?: "admin" | "member" };
      const phoneNormalized = normalizeE164(String(body.phone || ""));
      const displayName = String(body.displayName || "").trim();
      if (!displayName) {
        return Response.json(
          { error: { code: "invalid_request", message: "Display name is required." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const member = await authStore.addTeamMember({
        phoneNormalized,
        displayName,
        role: body.role === "admin" ? "admin" : "member",
      });
      return Response.json({ member }, { status: 201, headers: jsonHeaders() });
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  const teamMatch = /^\/api\/auth\/team\/([^/]+)$/.exec(url.pathname);
  if (teamMatch && req.method === "DELETE") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (enforced && !principal) return buildApiUnauthorizedResponse(jsonHeaders());
    const member = await authStore.disableTeamMember(decodeURIComponent(teamMatch[1]));
    if (!member) {
      return Response.json({ error: { code: "not_found", message: "Member not found." } }, { status: 404, headers: jsonHeaders() });
    }
    return Response.json({ member }, { headers: jsonHeaders() });
  }

  if (url.pathname === "/api/auth/keys" && req.method === "GET") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (enforced && !principal) return buildApiUnauthorizedResponse(jsonHeaders());
    return Response.json({ keys: await authStore.listKeys() }, { headers: jsonHeaders() });
  }

  if (url.pathname === "/api/auth/keys" && req.method === "POST") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (enforced && !principal) return buildApiUnauthorizedResponse(jsonHeaders());
    try {
      const body = (await req.json()) as {
        name?: string;
        brandId?: string;
        scopes?: unknown;
        expiresInDays?: number;
      };
      const created = await authStore.createApiKey({
        name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : "MCP API Key",
        brandId: typeof body.brandId === "string" && body.brandId.trim() ? body.brandId.trim() : "*",
        scopes: parseScopes(body.scopes),
        ownerUserId: principal?.userId,
        ownerName: principal?.displayName || "Workspace Admin",
        expiresInDays:
          typeof body.expiresInDays === "number" && Number.isFinite(body.expiresInDays)
            ? Math.min(365, Math.max(1, Math.trunc(body.expiresInDays)))
            : 90,
      });
      return Response.json({ key: created.rawKey, record: created.record }, { status: 201, headers: jsonHeaders() });
    } catch (err) {
      return errorResponse(err, jsonHeaders);
    }
  }

  const keyMatch = /^\/api\/auth\/keys\/([^/]+)$/.exec(url.pathname);
  if (keyMatch && req.method === "DELETE") {
    const principal = await authenticateRequest(req, authStore, vonage);
    if (enforced && !principal) return buildApiUnauthorizedResponse(jsonHeaders());
    const revoked = await authStore.revokeKey(decodeURIComponent(keyMatch[1]));
    if (!revoked) {
      return Response.json({ error: { code: "not_found", message: "Key not found." } }, { status: 404, headers: jsonHeaders() });
    }
    return Response.json({ record: revoked }, { headers: jsonHeaders() });
  }

  return null;
}
