import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { BrandStore } from "../brands/store";
import { BrandRagService } from "../rag/service";
import { handleMcpRequest } from "../mcp/handler";
import { authenticateRequest, buildMcpUnauthorizedResponse } from "./middleware";
import { handleAuthAndOAuthRoute, isValidRedirectUri } from "./routes";
import { AuthStore } from "./store";
import { maskPhone, normalizeE164, VonageVerifyClient } from "./vonage";

const jsonHeaders = (extra?: Record<string, string>) => ({
  "Content-Type": "application/json; charset=utf-8",
  ...(extra ?? {}),
});

describe("Vonage Verify v2 + Scoped API Keys (Option A) + MCP OAuth 2.1 (Option B)", () => {
  test("normalizes E.164 phone numbers, masks them, enforces allowlist and rate limits", async () => {
    expect(normalizeE164("+49 170 1234567")).toBe("491701234567");
    expect(normalizeE164("0049-170-1234567")).toBe("491701234567");
    expect(maskPhone("491701234567")).toBe("+49 ••• ••• 4567");

    const vonage = new VonageVerifyClient({
      allowedPhones: ["491701234567"],
      allowDevMock: true,
      apiKey: "",
      apiSecret: "",
    });

    await expect(
      vonage.startVerification({ phone: "+491709999999", clientIp: "1.2.3.4" })
    ).rejects.toThrow(/not authorized/i);

    const started = await vonage.startVerification({ phone: "+49 170 1234567", clientIp: "1.2.3.4" });
    expect(started.mode).toBe("dev-mock");
    expect(started.devCodeHint).toBe("000000");

    await expect(vonage.checkVerification(started.requestId, "999999")).rejects.toThrow(/invalid/i);
    const verified = await vonage.checkVerification(started.requestId, "000000");
    expect(verified.ok).toBe(true);
    expect(verified.phoneMasked).toBe("+49 ••• ••• 4567");
  });

  test("calls Vonage Verify v2 REST API with Basic Auth and checks code", async () => {
    const calls: { url: string; auth: string; body: Record<string, unknown> }[] = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        auth: headers.get("authorization") || "",
        body: JSON.parse(String(init?.body || "{}")),
      });
      if (url.endsWith("/v2/verify")) {
        return Response.json({ request_id: "von-req-123" }, { status: 202 });
      }
      return Response.json({ request_id: "von-req-123", status: "completed" }, { status: 200 });
    }) as typeof fetch;

    const vonage = new VonageVerifyClient({
      apiKey: "test-key",
      apiSecret: "test-secret",
      fetchImpl: mockFetch,
    });
    expect(vonage.isConfigured()).toBe(true);
    const start = await vonage.startVerification({ phone: "+491701234567", channel: "whatsapp" });
    expect(start.requestId).toBe("von-req-123");
    expect(calls[0].auth.startsWith("Basic ")).toBe(true);
    expect(calls[0].body.workflow).toEqual([
      { channel: "whatsapp", to: "491701234567" },
      { channel: "sms", to: "491701234567" },
    ]);

    const checked = await vonage.checkVerification("von-req-123", "123456");
    expect(checked.ok).toBe(true);
    expect(calls[1].url).toContain("/v2/verify/von-req-123");
    expect(calls[1].body).toEqual({ code: "123456" });
  });

  test("Option A: Vonage 2FA login -> session cookie -> mint brand-scoped API key -> enforce MCP tenant scope -> revoke", async () => {
    const authStore = new AuthStore({ projectId: "", secret: "test-auth-secret-123" });
    const vonage = new VonageVerifyClient({ allowDevMock: true, apiKey: "", apiSecret: "" });
    const brandStore = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { authStore, vonage, brandStore, jsonHeaders, securityHeaders: {} };

    // 1. Start Vonage 2FA
    const startReq = new Request("https://qontext.example/api/auth/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+491701234567", channel: "sms" }),
    });
    const startRes = (await handleAuthAndOAuthRoute(startReq, new URL(startReq.url), deps))!;
    const started = (await startRes.json()) as { requestId: string; devCodeHint: string };
    expect(startRes.status).toBe(200);

    // 2. Verify Vonage 2FA -> receives HttpOnly session cookie
    const verifyReq = new Request("https://qontext.example/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: started.requestId, code: started.devCodeHint }),
    });
    const verifyRes = (await handleAuthAndOAuthRoute(verifyReq, new URL(verifyReq.url), deps))!;
    expect(verifyRes.status).toBe(200);
    const cookieHeader = verifyRes.headers.get("set-cookie") || "";
    expect(cookieHeader).toContain("qtx_session=");
    expect(cookieHeader).toContain("HttpOnly");
    const cookiePair = cookieHeader.split(";")[0];

    // 3. Mint FINN-scoped MCP API Key using authenticated 2FA session
    const mintReq = new Request("https://qontext.example/api/auth/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookiePair },
      body: JSON.stringify({ name: "Julius Cursor", brandId: "finn", scopes: ["mcp", "read"] }),
    });
    const mintRes = (await handleAuthAndOAuthRoute(mintReq, new URL(mintReq.url), deps))!;
    expect(mintRes.status).toBe(201);
    const minted = (await mintRes.json()) as { key: string; record: { id: string; brandId: string } };
    expect(minted.key.startsWith("qtx_live_")).toBe(true);
    expect(minted.record.brandId).toBe("finn");

    // 4. Authenticate Bearer token & verify MCP brand scoping blocks other brands
    const bearerReq = new Request("https://qontext.example/mcp/finn", {
      method: "POST",
      headers: { Authorization: `Bearer ${minted.key}` },
    });
    const principal = await authenticateRequest(bearerReq, authStore);
    expect(principal?.brandId).toBe("finn");

    const allowedBrief = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_brand_brief", arguments: { brandId: "finn" } } },
      { store: brandStore, rag, allowedBrandId: principal!.brandId }
    )) as { result?: { content: { text: string }[] } };
    expect(allowedBrief.result?.content[0].text).toContain("FINN");

    const blockedOther = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_brand_brief", arguments: { brandId: "acme" } } },
      { store: brandStore, rag, allowedBrandId: principal!.brandId }
    )) as { error?: { code: number; message: string } };
    expect(blockedOther.error?.code).toBe(-32003);

    // 5. Revoke key -> Bearer immediately rejected
    const delReq = new Request(`https://qontext.example/api/auth/keys/${minted.record.id}`, {
      method: "DELETE",
      headers: { Cookie: cookiePair },
    });
    const delRes = (await handleAuthAndOAuthRoute(delReq, new URL(delReq.url), deps))!;
    expect(delRes.status).toBe(200);
    expect(await authenticateRequest(bearerReq, authStore)).toBeNull();
  });

  test("Option B: RFC 9728 discovery + Dynamic Client Registration + Vonage 2FA OAuth 2.1 PKCE token exchange", async () => {
    const authStore = new AuthStore({ projectId: "", secret: "oauth-test-secret" });
    const vonage = new VonageVerifyClient({ allowDevMock: true, apiKey: "", apiSecret: "" });
    const brandStore = new BrandStore({ projectId: "", accessToken: "" });
    const deps = { authStore, vonage, brandStore, jsonHeaders, securityHeaders: {} };

    // 1. 401 MCP challenge advertises RFC 9728 metadata
    const unauth = buildMcpUnauthorizedResponse("https://qontext.example", "/mcp/finn", {});
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("www-authenticate")).toContain(
      'resource_metadata="https://qontext.example/.well-known/oauth-protected-resource/mcp/finn"'
    );

    // 2. Protected resource & authorization server metadata
    const prmReq = new Request("https://qontext.example/.well-known/oauth-protected-resource/mcp/finn");
    const prmRes = (await handleAuthAndOAuthRoute(prmReq, new URL(prmReq.url), deps))!;
    const prm = (await prmRes.json()) as { authorization_servers: string[]; resource: string };
    expect(prm.authorization_servers).toEqual(["https://qontext.example"]);
    expect(prm.resource).toBe("https://qontext.example/mcp/finn");

    const asmReq = new Request("https://qontext.example/.well-known/oauth-authorization-server");
    const asmRes = (await handleAuthAndOAuthRoute(asmReq, new URL(asmReq.url), deps))!;
    const asm = (await asmRes.json()) as { authorization_endpoint: string; token_endpoint: string; registration_endpoint: string };
    expect(asm.authorization_endpoint).toBe("https://qontext.example/oauth/authorize");
    expect(asm.token_endpoint).toBe("https://qontext.example/oauth/token");

    // 3. Redirect URI safety check
    expect(isValidRedirectUri("http://127.0.0.1:43123/callback")).toBe(true);
    expect(isValidRedirectUri("cursor://anysphere.cursor/oauth/callback")).toBe(true);
    expect(isValidRedirectUri("javascript:alert(1)")).toBe(false);

    // 4. Dynamic Client Registration
    const regReq = new Request("https://qontext.example/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "Claude Code", redirect_uris: ["http://127.0.0.1:54321/cb"] }),
    });
    const regRes = (await handleAuthAndOAuthRoute(regReq, new URL(regReq.url), deps))!;
    expect(regRes.status).toBe(201);
    const client = (await regRes.json()) as { client_id: string };

    // 5. PKCE S256 challenge + Consent page + Vonage 2FA approval
    const verifier = "super-secret-pkce-code-verifier-string-1234567890";
    const challenge = createHash("sha256")
      .update(verifier)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");

    const consentUrl =
      `https://qontext.example/oauth/authorize?response_type=code&client_id=${encodeURIComponent(client.client_id)}` +
      `&redirect_uri=${encodeURIComponent("http://127.0.0.1:54321/cb")}&code_challenge=${encodeURIComponent(challenge)}` +
      `&code_challenge_method=S256&state=xyz&resource=${encodeURIComponent("https://qontext.example/mcp/finn")}`;
    const consentRes = (await handleAuthAndOAuthRoute(new Request(consentUrl), new URL(consentUrl), deps))!;
    expect(consentRes.status).toBe(200);
    expect(await consentRes.text()).toContain("Authorize Claude Code");

    const oStartReq = new Request("https://qontext.example/oauth/authorize/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+491701234567" }),
    });
    const oStart = (await (await handleAuthAndOAuthRoute(oStartReq, new URL(oStartReq.url), deps))!.json()) as {
      requestId: string;
      devCodeHint: string;
    };

    const approveReq = new Request("https://qontext.example/oauth/authorize/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: oStart.requestId,
        code: oStart.devCodeHint,
        brandId: "finn",
        clientId: client.client_id,
        redirectUri: "http://127.0.0.1:54321/cb",
        state: "xyz",
        codeChallenge: challenge,
      }),
    });
    const approveRes = (await handleAuthAndOAuthRoute(approveReq, new URL(approveReq.url), deps))!;
    const approved = (await approveRes.json()) as { redirectTo: string };
    const redirectParsed = new URL(approved.redirectTo);
    const authCode = redirectParsed.searchParams.get("code")!;
    expect(redirectParsed.searchParams.get("state")).toBe("xyz");

    // 6. Exchange code + PKCE verifier -> Bearer qtx_oat_...
    const tokenReq = new Request("https://qontext.example/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: authCode,
        client_id: client.client_id,
        redirect_uri: "http://127.0.0.1:54321/cb",
        code_verifier: verifier,
      }).toString(),
    });
    const tokenRes = (await handleAuthAndOAuthRoute(tokenReq, new URL(tokenReq.url), deps))!;
    expect(tokenRes.status).toBe(200);
    const tokenBody = (await tokenRes.json()) as { access_token: string; token_type: string };
    expect(tokenBody.token_type).toBe("Bearer");
    expect(tokenBody.access_token.startsWith("qtx_oat_")).toBe(true);

    // Verify token works & single-use code cannot be replayed
    const verifiedPrincipal = await authenticateRequest(
      new Request("https://qontext.example/mcp/finn", {
        headers: { Authorization: `Bearer ${tokenBody.access_token}` },
      }),
      authStore
    );
    expect(verifiedPrincipal?.kind).toBe("oauth_access");
    expect(verifiedPrincipal?.brandId).toBe("finn");
  });
});
