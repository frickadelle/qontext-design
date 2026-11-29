import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { BrandStore } from "../brands/store";
import { BrandRagService } from "../rag/service";
import { handleMcpRequest } from "../mcp/handler";
import { authenticateRequest, buildMcpUnauthorizedResponse } from "./middleware";
import { handleAuthAndOAuthRoute, isValidRedirectUri } from "./routes";
import { AuthStore, computeInitials } from "./store";
import { maskPhone, normalizeE164, parseAllowedPhoneEntries, VonageVerifyClient } from "./vonage";

const jsonHeaders = (extra?: Record<string, string>) => ({
  "Content-Type": "application/json; charset=utf-8",
  ...(extra ?? {}),
});

describe("Auth v2: named users, personal MCP tokens, dynamic team allowlist & 1-click OAuth 2.1", () => {
  test("parses named allowlist entries, computes initials, and blocks unauthorized numbers", async () => {
    expect(normalizeE164("+49 160 2465291")).toBe("491602465291");
    expect(maskPhone("491602465291")).toBe("+49 ••• 5291");
    expect(computeInitials("Julius Frick")).toBe("JF");
    expect(computeInitials("Luca Buss")).toBe("LB");

    const parsed = parseAllowedPhoneEntries("491602465291:Julius Frick,4915734819500,4917640483739:Jan Heiselbetz");
    expect(parsed).toEqual([
      { phone: "491602465291", displayName: "Julius Frick" },
      { phone: "4915734819500" },
      { phone: "4917640483739", displayName: "Jan Heiselbetz" },
    ]);

    const authStore = new AuthStore({ projectId: "", secret: "v2-test-secret" });
    const vonage = new VonageVerifyClient({
      allowedPhones: ["491602465291:Julius Frick"],
      allowDevMock: true,
      apiKey: "",
      apiSecret: "",
    });
    const brandStore = new BrandStore({ projectId: "", accessToken: "" });
    const deps = { authStore, vonage, brandStore, jsonHeaders, securityHeaders: {} };

    const deniedReq = new Request("https://qontext.example/api/auth/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+491709999999" }),
    });
    const deniedRes = (await handleAuthAndOAuthRoute(deniedReq, new URL(deniedReq.url), deps))!;
    expect(deniedRes.status).toBe(403);
  });

  test("Vonage login returns real name + stable personal MCP token across /me calls and supports live team invite + rotation", async () => {
    const authStore = new AuthStore({ projectId: "", secret: "v2-test-secret" });
    const vonage = new VonageVerifyClient({
      allowedPhones: ["491602465291:Julius Frick", "4915734819500"],
      allowDevMock: true,
      apiKey: "",
      apiSecret: "",
    });
    const brandStore = new BrandStore({ projectId: "", accessToken: "" });
    const rag = new BrandRagService({ projectId: "", geminiApiKey: "" });
    const deps = { authStore, vonage, brandStore, jsonHeaders, securityHeaders: {} };

    // 1. Login as Julius Frick -> auto-recognized name & stable personal MCP token
    const startRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/api/auth/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "+49 160 2465291" }),
      }),
      new URL("https://qontext.example/api/auth/start"),
      deps
    ))!;
    const started = (await startRes.json()) as { requestId: string; devCodeHint: string; displayName: string };
    expect(started.displayName).toBe("Julius Frick");

    const verifyRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: started.requestId, code: started.devCodeHint }),
      }),
      new URL("https://qontext.example/api/auth/verify"),
      deps
    ))!;
    expect(verifyRes.status).toBe(200);
    const verified = (await verifyRes.json()) as { user: { displayName: string; initials: string }; personalMcpToken: string };
    expect(verified.user.displayName).toBe("Julius Frick");
    expect(verified.user.initials).toBe("JF");
    expect(verified.personalMcpToken.startsWith("qtx_live_")).toBe(true);

    const cookiePair = (verifyRes.headers.get("set-cookie") || "").split(";")[0];

    // 2. Subsequent /api/auth/me returns the EXACT SAME personalMcpToken (no re-generation!)
    const meRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/api/auth/me", { headers: { Cookie: cookiePair } }),
      new URL("https://qontext.example/api/auth/me"),
      deps
    ))!;
    const me = (await meRes.json()) as { user: { displayName: string; initials: string }; personalMcpToken: string };
    expect(me.user.displayName).toBe("Julius Frick");
    expect(me.user.initials).toBe("JF");
    expect(me.personalMcpToken).toBe(verified.personalMcpToken);

    // 3. Personal token works directly as MCP Bearer token
    const bearerPrincipal = await authenticateRequest(
      new Request("https://qontext.example/mcp/finn", {
        headers: { Authorization: `Bearer ${verified.personalMcpToken}` },
      }),
      authStore,
      vonage
    );
    expect(bearerPrincipal?.displayName).toBe("Julius Frick");

    // 4. Add Luca Buss live into team directory -> Luca can immediately sign in and see "Luca Buss" / "LB"
    const addRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/api/auth/team", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookiePair },
        body: JSON.stringify({ phone: "+49 1573 4819500", displayName: "Luca Buss" }),
      }),
      new URL("https://qontext.example/api/auth/team"),
      deps
    ))!;
    expect(addRes.status).toBe(201);

    const lucaStart = (await (
      await handleAuthAndOAuthRoute(
        new Request("https://qontext.example/api/auth/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: "+49 1573 4819500" }),
        }),
        new URL("https://qontext.example/api/auth/start"),
        deps
      )
    )!.json()) as { requestId: string; devCodeHint: string; displayName: string };
    expect(lucaStart.displayName).toBe("Luca Buss");

    // 5. Rotating Julius's personal token immediately revokes the old one
    const rotRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/api/auth/personal-token/rotate", {
        method: "POST",
        headers: { Cookie: cookiePair },
      }),
      new URL("https://qontext.example/api/auth/personal-token/rotate"),
      deps
    ))!;
    const rotated = (await rotRes.json()) as { personalMcpToken: string };
    expect(rotated.personalMcpToken).not.toBe(verified.personalMcpToken);
    expect(
      await authenticateRequest(
        new Request("https://qontext.example/mcp/finn", {
          headers: { Authorization: `Bearer ${verified.personalMcpToken}` },
        }),
        authStore,
        vonage
      )
    ).toBeNull();

    // 6. Brand-scoped custom API key blocks cross-brand MCP access
    const scopedRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/api/auth/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookiePair },
        body: JSON.stringify({ name: "FINN only", brandId: "finn", scopes: ["mcp", "read"] }),
      }),
      new URL("https://qontext.example/api/auth/keys"),
      deps
    ))!;
    const scoped = (await scopedRes.json()) as { key: string };
    const scopedPrincipal = await authenticateRequest(
      new Request("https://qontext.example/mcp/finn", { headers: { Authorization: `Bearer ${scoped.key}` } }),
      authStore,
      vonage
    );
    const blocked = (await handleMcpRequest(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_brand_brief", arguments: { brandId: "other" } } },
      { store: brandStore, rag, allowedBrandId: scopedPrincipal!.brandId }
    )) as { error?: { code: number } };
    expect(blocked.error?.code).toBe(-32003);
  });

  test("OAuth 2.1: 1-click consent for already-logged-in user (zero second SMS) + PKCE S256 token exchange", async () => {
    const authStore = new AuthStore({ projectId: "", secret: "oauth-v2-secret" });
    const vonage = new VonageVerifyClient({
      allowedPhones: ["491602465291:Julius Frick"],
      allowDevMock: true,
      apiKey: "",
      apiSecret: "",
    });
    const brandStore = new BrandStore({ projectId: "", accessToken: "" });
    const deps = { authStore, vonage, brandStore, jsonHeaders, securityHeaders: {} };

    expect(isValidRedirectUri("http://127.0.0.1:43123/cb")).toBe(true);
    expect(isValidRedirectUri("javascript:alert(1)")).toBe(false);

    const unauth = buildMcpUnauthorizedResponse("https://qontext.example", "/mcp/finn", {});
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource/mcp/finn");

    const prevAuthFlag = process.env.QONTEXT_AUTH_REQUIRED;
    try {
      process.env.QONTEXT_AUTH_REQUIRED = "false";
      expect(
        await handleAuthAndOAuthRoute(
          new Request("https://qontext.example/.well-known/oauth-protected-resource/mcp/finn"),
          new URL("https://qontext.example/.well-known/oauth-protected-resource/mcp/finn"),
          deps
        )
      ).toBeNull();
      expect(
        await handleAuthAndOAuthRoute(
          new Request("https://qontext.example/.well-known/oauth-authorization-server"),
          new URL("https://qontext.example/.well-known/oauth-authorization-server"),
          deps
        )
      ).toBeNull();

      process.env.QONTEXT_AUTH_REQUIRED = "true";
      const prMetaRes = (await handleAuthAndOAuthRoute(
        new Request("https://qontext.example/.well-known/oauth-protected-resource/mcp/finn"),
        new URL("https://qontext.example/.well-known/oauth-protected-resource/mcp/finn"),
        deps
      ))!;
      expect(prMetaRes.status).toBe(200);
      const asMetaRes = (await handleAuthAndOAuthRoute(
        new Request("https://qontext.example/.well-known/oauth-authorization-server"),
        new URL("https://qontext.example/.well-known/oauth-authorization-server"),
        deps
      ))!;
      expect(asMetaRes.status).toBe(200);
    } finally {
      if (prevAuthFlag === undefined) delete process.env.QONTEXT_AUTH_REQUIRED;
      else process.env.QONTEXT_AUTH_REQUIRED = prevAuthFlag;
    }

    // Pre-login Julius in browser
    const { user } = await authStore.upsertUserOnLogin({
      phoneNormalized: "491602465291",
      phoneMasked: "+49 ••• 5291",
      displayName: "Julius Frick",
    });
    const cookie = `qtx_session=${authStore.createSessionToken(user)}`;

    // Dynamic client registration
    const reg = (await (
      await handleAuthAndOAuthRoute(
        new Request("https://qontext.example/oauth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ client_name: "Cursor", redirect_uris: ["http://127.0.0.1:51234/cb"] }),
        }),
        new URL("https://qontext.example/oauth/register"),
        deps
      )
    )!.json()) as { client_id: string };

    const verifier = "pkce-verifier-string-abcdefghijklmnopqrstuvwxyz";
    const challenge = createHash("sha256")
      .update(verifier)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");

    // Consent HTML recognizes Julius Frick immediately for 1-click approval!
    const consentUrl =
      `https://qontext.example/oauth/authorize?response_type=code&client_id=${encodeURIComponent(reg.client_id)}` +
      `&redirect_uri=${encodeURIComponent("http://127.0.0.1:51234/cb")}&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256&state=s1`;
    const consentHtml = await (
      await handleAuthAndOAuthRoute(
        new Request(consentUrl, { headers: { Cookie: cookie } }),
        new URL(consentUrl),
        deps
      )
    )!.text();
    expect(consentHtml).toContain("Allow as Julius Frick");

    // 1-click approve-session -> auth code -> PKCE token
    const approved = (await (
      await handleAuthAndOAuthRoute(
        new Request("https://qontext.example/oauth/authorize/approve-session", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookie },
          body: JSON.stringify({
            brandId: "finn",
            clientId: reg.client_id,
            redirectUri: "http://127.0.0.1:51234/cb",
            state: "s1",
            codeChallenge: challenge,
          }),
        }),
        new URL("https://qontext.example/oauth/authorize/approve-session"),
        deps
      )
    )!.json()) as { redirectTo: string };

    const code = new URL(approved.redirectTo).searchParams.get("code")!;
    const tokenRes = (await handleAuthAndOAuthRoute(
      new Request("https://qontext.example/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: reg.client_id,
          redirect_uri: "http://127.0.0.1:51234/cb",
          code_verifier: verifier,
        }).toString(),
      }),
      new URL("https://qontext.example/oauth/token"),
      deps
    ))!;
    expect(tokenRes.status).toBe(200);
    const tokenBody = (await tokenRes.json()) as { access_token: string };
    expect(tokenBody.access_token.startsWith("qtx_oat_")).toBe(true);
  });
});
