import { describe, expect, test } from "bun:test";
import {
  ESPRESSO_DEFAULT_BASE_URL,
  ESPRESSO_MODEL,
  F13ApiError,
  F13EspressoClient,
  sanitizeSvgDocument,
} from "./f13";

describe("F13EspressoClient", () => {
  test("sends OpenAI-compatible chat completion request with Espresso fields and returns SVG + photo", async () => {
    const calls: { url: string; auth: string | null; body: Record<string, unknown> }[] = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      calls.push({ url, auth: headers.get("Authorization"), body });

      return Response.json({
        id: "chatcmpl-test",
        object: "chat.completion",
        created: 1795795176,
        model: "espresso",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>',
              refusal: null,
            },
            finish_reason: "stop",
          },
        ],
        generated_image: {
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>',
          image: {
            format: "png",
            width: 1024,
            height: 1024,
            b64_json: "iVBORw0KGgoAAAANSUhEUg==",
          },
        },
      });
    }) as typeof fetch;

    const client = new F13EspressoClient({
      apiKey: "test-espresso-key",
      fetchImpl: mockFetch,
    });

    const result = await client.draw({
      prompt: "an acoustic guitar",
      labels: true,
      language: "de",
      photo: true,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${ESPRESSO_DEFAULT_BASE_URL}/chat/completions`);
    expect(calls[0].auth).toBe("Bearer test-espresso-key");
    expect(calls[0].body).toEqual({
      model: ESPRESSO_MODEL,
      messages: [{ role: "user", content: "an acoustic guitar" }],
      labels: true,
      language: "de",
      photo: true,
    });
    expect(result.model).toBe("espresso");
    expect(result.svg).toContain("<svg");
    expect(result.photoDataUrl).toBe("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==");
    expect(result.bytes).toBeGreaterThan(20);
  });

  test("maps 422 unsupported_request and 429 rate_limit_exceeded cleanly", async () => {
    const mock422 = (async () =>
      Response.json(
        {
          error: {
            message: "This request can't be drawn.",
            type: "invalid_request_error",
            param: "messages",
            code: "unsupported_request",
          },
        },
        { status: 422 }
      )) as typeof fetch;

    const client422 = new F13EspressoClient({ apiKey: "k", fetchImpl: mock422 });
    let err422: unknown;
    try {
      await client422.draw({ prompt: "hello, how are you today?" });
    } catch (err) {
      err422 = err;
    }
    expect(err422).toBeInstanceOf(F13ApiError);
    expect((err422 as F13ApiError).status).toBe(422);
    expect((err422 as F13ApiError).code).toBe("unsupported_request");

    const mock429 = (async () =>
      Response.json(
        { error: { message: "Too many requests", code: "rate_limit_exceeded" } },
        { status: 429, headers: { "Retry-After": "2" } }
      )) as typeof fetch;

    const client429 = new F13EspressoClient({ apiKey: "k", fetchImpl: mock429 });
    let err429: unknown;
    try {
      await client429.draw({ prompt: "a red bicycle" });
    } catch (err) {
      err429 = err;
    }
    expect(err429).toBeInstanceOf(F13ApiError);
    expect((err429 as F13ApiError).status).toBe(429);
    expect((err429 as F13ApiError).retryAfter).toBe(2);
  });

  test("validates prompt length, language code, and missing API key before network call", async () => {
    let called = false;
    const mockFetch = (async () => {
      called = true;
      return new Response("", { status: 200 });
    }) as typeof fetch;

    const client = new F13EspressoClient({ apiKey: "", fetchImpl: mockFetch });

    await expect(client.draw({ prompt: "   " })).rejects.toThrow("Provide a text prompt or a reference image");
    await expect(client.draw({ prompt: "a".repeat(8001) })).rejects.toThrow("exceeds 8000");
    await expect(client.draw({ prompt: "a bicycle", language: "xx-invalid" })).rejects.toThrow(
      'Unsupported language code "xx-invalid"'
    );
    await expect(
      client.draw({ referenceImage: "https://example.com/car.png" })
    ).rejects.toThrow("base64 data URL");
    await expect(
      client.draw({ referenceImage: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" })
    ).rejects.toThrow("base64 data URL");
    await expect(client.draw({ prompt: "a bicycle" })).rejects.toThrow("ESPRESSO_API_KEY");
    expect(called).toBe(false);
  });

  test("sends multimodal content parts for reference image with or without prompt", async () => {
    const bodies: Record<string, unknown>[] = [];
    const mockFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body || "{}")) as Record<string, unknown>);
      return Response.json({
        choices: [
          {
            message: {
              content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
            },
          },
        ],
      });
    }) as typeof fetch;

    const client = new F13EspressoClient({ apiKey: "test-key", fetchImpl: mockFetch });
    const pngDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";

    await client.draw({
      prompt: "my watering can",
      referenceImage: pngDataUrl,
      labels: true,
      language: "de",
    });

    await client.draw({
      referenceImage: pngDataUrl,
    });

    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toEqual({
      model: ESPRESSO_MODEL,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "my watering can" },
            { type: "image_url", image_url: { url: pngDataUrl } },
          ],
        },
      ],
      labels: true,
      language: "de",
    });
    expect(bodies[1]).toEqual({
      model: ESPRESSO_MODEL,
      messages: [
        {
          role: "user",
          content: [{ type: "image_url", image_url: { url: pngDataUrl } }],
        },
      ],
    });
  });

  test("verifies API key against GET /models and sanitizes SVG scripts", async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toBe(`${ESPRESSO_DEFAULT_BASE_URL}/models`);
      return Response.json({ data: [{ id: "espresso", object: "model" }] });
    }) as typeof fetch;

    const client = new F13EspressoClient({ apiKey: "", fetchImpl: mockFetch });
    const check = await client.verifyKey("override-key");
    expect(check).toEqual({ ok: true, status: 200, models: ["espresso"] });

    const clean = sanitizeSvgDocument(
      'preamble <svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10"/></svg>'
    );
    expect(clean).toBe('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
  });
});
