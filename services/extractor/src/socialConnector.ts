import type { ExtractedBrandData, ExtractedImage, SocialExtractRequest } from "@qontext/schema";

interface InstagramMediaItem {
  id: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
}

interface InstagramProfileResponse {
  id?: string;
  username?: string;
  name?: string;
}

/**
 * Official Meta / Instagram Graph API connector (OAuth access token via x-instagram-token).
 * Never uses password scraping or captcha bypasses.
 */
export async function runInstagramGraphExtraction(
  req: SocialExtractRequest,
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<ExtractedBrandData> {
  const startedAt = Date.now();
  const token = accessToken.trim();
  if (!token) {
    throw new Error("Instagram OAuth access token is required (pass x-instagram-token header).");
  }
  const limit = Math.max(1, Math.min(12, Math.trunc(req.limit ?? 6)));

  const meRes = await fetchImpl(
    `https://graph.instagram.com/me?fields=id,username,name&access_token=${encodeURIComponent(token)}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  if (!meRes.ok) {
    throw new Error(`Instagram Graph API auth error (${meRes.status}): reconnect your Instagram Business/Creator OAuth token.`);
  }
  const me = (await meRes.json()) as InstagramProfileResponse;
  const username = (req.handle || me.username || "brand").replace(/^@/, "");
  const brandName = req.brandName?.trim() || me.name?.trim() || username;

  const mediaRes = await fetchImpl(
    `https://graph.instagram.com/me/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink&limit=${limit}&access_token=${encodeURIComponent(token)}`,
    { signal: AbortSignal.timeout(12_000) }
  );
  if (!mediaRes.ok) {
    throw new Error(`Instagram media fetch error (${mediaRes.status}).`);
  }
  const mediaJson = (await mediaRes.json()) as { data?: InstagramMediaItem[] };
  const items = Array.isArray(mediaJson.data) ? mediaJson.data : [];

  const images: ExtractedImage[] = items
    .map((item, idx) => {
      const url = item.media_type === "VIDEO" ? item.thumbnail_url || item.media_url : item.media_url;
      if (!url) return null;
      return {
        id: `ig-${idx + 1}`,
        url,
        pageUrl: item.permalink || `https://instagram.com/${username}`,
        kind: (idx === 0 ? "hero" : "editorial") as ExtractedImage["kind"],
        alt: (item.caption || `${brandName} Instagram post ${idx + 1}`).trim().slice(0, 100),
        width: 1080,
        height: 1350,
        aboveFold: idx < 3,
      };
    })
    .filter((x): x is ExtractedImage => Boolean(x));

  const sampleCaption = items.find((i) => i.caption?.trim())?.caption?.trim().slice(0, 140) || "";
  const profileUrl = `https://instagram.com/${username}`;

  return {
    url: profileUrl,
    domain: `instagram.com/${username}`,
    brandName,
    tagline: sampleCaption || `Social brand context connected from @${username}`,
    extractedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    pagesCrawled: [
      {
        url: profileUrl,
        archetype: "landing",
        title: `@${username}`,
        status: "ok",
        durationMs: Date.now() - startedAt,
        colorCount: 2,
        logoCount: 0,
        imageCount: images.length,
      },
    ],
    logos: { all: [] },
    colors: [
      { hex: "#FFFFFF", role: "background", occurrences: 1, areaWeight: 500_000, sampleUsage: "Default light canvas" },
      { hex: "#111111", role: "foreground", occurrences: 1, areaWeight: 100_000, sampleUsage: "Primary text" },
    ],
    typography: [
      {
        role: "display",
        family: "Inter",
        weight: "700",
        size: "48px",
        lineHeight: "52px",
        letterSpacing: "-0.02em",
        sample: sampleCaption.slice(0, 48) || brandName,
      },
    ],
    buttons: [],
    spacing: { baseUnitPx: 8, borderRadii: ["12px", "9999px"] },
    images,
    confidence: images.length >= 2 ? 0.78 : 0.55,
    questions: [
      {
        id: "q-missing-logos",
        field: "dark_logo",
        question: "Upload your brand SVG logo to pair with your Instagram campaign visuals?",
        reason: "Instagram Graph API returns post imagery and captions, not vector logo files.",
        options: [
          { label: "Upload SVG logo(s)", value: "upload" },
          { label: "Use wordmark text fallback for now", value: "text-fallback" },
        ],
      },
    ],
    extractorEngine: "instagram-graph",
  };
}
