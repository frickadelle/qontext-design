/**
 * Ready-to-use channel deliverables for every channel in the RAG taxonomy
 * (`slides`, `email`, `instagram`, `linkedin`, `tv`, `web`, `internal-app`).
 *
 * Bridges static brand tokens (`tokens.css`, `DESIGN.md`, `tokens.dtcg.json`)
 * into actionable, channel-native specs, starter snippets, and adapted wording
 * for HTTP routes, MCP resources, and MCP tools.
 */
import type { BrandChannelVoice, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import type { RagAudience, RagChannel } from "../rag/taxonomy";
import { renderBrandTokensCss } from "./tokensCss";
import { buildLogoUrls } from "../mcp/fetchers";
import { isSafePublicImageUrl } from "./photoContext";

export const DELIVERABLE_CHANNELS = [
  "slides",
  "email",
  "instagram",
  "linkedin",
  "tv",
  "web",
  "internal-app",
] as const;

export type DeliverableChannel = (typeof DELIVERABLE_CHANNELS)[number];

const DELIVERABLE_CHANNEL_SET = new Set<string>(DELIVERABLE_CHANNELS);

export function isDeliverableChannel(value: string): value is DeliverableChannel {
  return DELIVERABLE_CHANNEL_SET.has(value.trim().toLowerCase());
}

export interface BrandChannelDeliverable {
  channel: DeliverableChannel;
  brandId: string;
  brandName: string;
  audience: RagAudience;
  treePath: string;
  format: string;
  aspectRatios: string[];
  tokensCssUrl: string;
  logoUrls: { onDark?: string; onLight?: string; mark?: string };
  palette: {
    primary: string;
    secondary: string;
    background: string;
    surface: string;
    foreground: string;
  };
  typography: {
    heading: string;
    body: string;
    fallbackStack: string;
    scale: { role: string; size: string; weight: string }[];
  };
  layout: {
    controlRadiusPx: number;
    controlHeightPx: number;
    rules: string[];
  };
  voice: {
    pronoun: string;
    headingCase: string;
    tone: string;
    wording: string[];
    ctaVerbs: string[];
    avoid: string[];
  };
  starter: {
    kind: string;
    code: string;
  };
}

function pickColor(profile: BrandSystemProfile, re: RegExp, fallback: string): string {
  const hit = profile.master.colors.find((c) => re.test(`${c.role} ${c.name}`));
  return hit?.hex ?? fallback;
}

function resolveRadiusPx(profile: BrandSystemProfile, channel: DeliverableChannel): number {
  const base = profile.constraints?.controlRadius?.min ?? 8;
  if (channel === "internal-app") return Math.min(base, 6);
  if (channel === "email") return Math.min(base, 8);
  return base;
}

function resolveHeightPx(profile: BrandSystemProfile, channel: DeliverableChannel): number {
  const base = profile.constraints?.controlHeight?.min ?? 40;
  if (channel === "internal-app") return Math.min(base, 34);
  return base;
}

function defaultChannelVoice(channel: DeliverableChannel, profile: BrandSystemProfile): BrandChannelVoice {
  const keywords = profile.master.intent.toneKeywords.join(", ") || "clear, direct";
  switch (channel) {
    case "slides":
      return {
        tone: `${keywords} — scannable executive headline + 1 key takeaway per slide`,
        wording: ["Lead with the conclusion in <= 8 words", "Max 3 bullets per slide, <= 12 words each", "Prefer concrete numbers over adjectives"],
        avoid: ["Dense paragraphs on slides", "Generic filler agendas"],
      };
    case "email":
      return {
        tone: `${keywords} — ultra-concise 1-1-1 product launch dispatch (scannable in 5 seconds, Apple/Linear restraint)`,
        wording: [
          "Subject line <= 5 words (<= 40 chars), zero clickbait",
          "Strict 1-1-1 layout: 1 crisp headline (<= 8 words) + 1 focal hero photo + 1 short paragraph (<= 55 words total body copy) + 1 primary CTA",
          "Never turn an email into a mini-website: no spec tables, no 2-column photo grids, no multi-paragraph essays",
        ],
        avoid: ["All-caps urgency or exclamation chains", "Mini-website spec tables or multi-column grids", "Long body copy over 60 words"],
      };
    case "instagram":
      return {
        tone: `${keywords} — standalone post-ready 4:5 Instagram feed visual + short separate caption`,
        wording: [
          "Output actual post-ready 4:5 (1080x1350) feed frames or a realistic mobile Instagram post preview — NEVER a pitch-deck presentation board with page titles",
          "Keep on-image text <= 5 words over clean edge-to-edge brand photography",
          "Separate caption <= 35 words, first line hooks in <= 80 chars, 0-2 hashtags max",
        ],
        avoid: ["Pitch-deck presentation headers or slide framing", "Corporate jargon", "Emoji clutter or hashtag walls"],
      };
    case "linkedin":
      return {
        tone: `${keywords} — credible, insight-led, grounded in proof`,
        wording: ["Open with a concrete observation or metric", "Use short 1-2 sentence paragraphs for mobile feed readability", "Close with a calm, specific invitation"],
        avoid: ["Engagement-bait openers", "Hype adjectives without evidence"],
      };
    case "tv":
      return {
        tone: `${keywords} — spoken-word clarity, rhythm synced to visual cuts`,
        wording: ["Write for ear, not eye (short spoken clauses)", "Hold end-card tagline + logo cleanly for 2.5s", "Never crowd frame with fine print"],
        avoid: ["Dense on-screen text blocks", "Rushed voiceover cadence"],
      };
    case "internal-app":
      return {
        tone: `${keywords} — terse, unambiguous, operational`,
        wording: ["Action-first button labels (verb + noun)", "Exact status labels and tabular numbers", "Zero marketing slogans in product chrome"],
        avoid: ["Playful jokes in error states", "Verbose helper paragraphs"],
      };
    case "web":
    default:
      return {
        tone: `${keywords} — confident, clear, conversion-focused`,
        wording: ["Specific headline stating value in <= 10 words", "One primary CTA paired with at most one secondary action", "Concrete proof over vague claims"],
        avoid: ["Generic AI hype words", "Competing hero CTAs"],
      };
  }
}

// These are candidates. The sender still needs to verify public access and usage rights.
function emailImage(url?: string): url is string {
  if (!url || !isSafePublicImageUrl(url)) return false;
  const { protocol, hostname, username, password, pathname } = new URL(url);
  return protocol === "https:" && hostname.includes(".") && !username && !password &&
    !/\.svgz?$/i.test(pathname) && !/[\s<>"]/.test(url);
}

function imageRow(url: string, alt: string, width: number) {
  return `      <tr><td style="padding-bottom:20px"><img src="${Bun.escapeHTML(url)}" alt="${Bun.escapeHTML(alt)}" width="${width}" style="display:block;max-width:100%;height:auto"></td></tr>`;
}

export function buildBrandChannelDeliverable(
  profile: BrandSystemProfile,
  channel: DeliverableChannel,
  origin?: string
): BrandChannelDeliverable {
  const base = (origin || "").replace(/\/+$/, "");
  const slug = encodeURIComponent(profile.id);
  const tokensCssUrl = `${base}/api/brands/${slug}/tokens.css`;
  const logoUrls = buildLogoUrls(profile, origin);
  const logo = channel === "email" && emailImage(logoUrls.onLight) ? logoUrls.onLight : undefined;
  const hero = channel === "email" ? profile.images?.find(
    (img) => !img.excluded && img.kind === "hero" && emailImage(img.url)
  ) : undefined;

  const primary = pickColor(profile, /primary|accent|action/i, profile.master.colors[0]?.hex ?? "#111114");
  const secondary = pickColor(profile, /secondary/i, profile.master.colors[1]?.hex ?? "#27272A");
  const background = pickColor(profile, /background|canvas/i, "#FFFFFF");
  const surface = pickColor(profile, /surface|card/i, "#F4F4F6");
  const foreground = pickColor(profile, /text|ink|foreground/i, "#111114");

  const headingFont = profile.master.typography[0]?.family ?? "Inter";
  const bodyFont =
    profile.master.typography.find((t) => /body/i.test(t.role))?.family ?? headingFont;
  const emailFallback = `"${bodyFont}", -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`;
  const webFallback = `"${bodyFont}", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

  const radius = resolveRadiusPx(profile, channel);
  const height = resolveHeightPx(profile, channel);
  const sig = profile.master.intent.signals;
  const customVoice = sig?.channelVoice?.[channel];
  const fallbackVoice = defaultChannelVoice(channel, profile);

  const voice = {
    pronoun: sig?.pronoun || "You-focused",
    headingCase: sig?.headingCase || "Sentence case",
    tone: customVoice?.tone || fallbackVoice.tone,
    wording: customVoice?.wording?.length ? customVoice.wording : fallbackVoice.wording,
    ctaVerbs: sig?.ctaVerbs?.length ? sig.ctaVerbs : ["Explore", "Start"],
    avoid: Array.from(new Set([...(customVoice?.avoid ?? fallbackVoice.avoid ?? []), ...(sig?.avoid ?? [])])).slice(0, 6),
  };

  const metaByChannel: Record<
    DeliverableChannel,
    { audience: RagAudience; treePath: string; format: string; aspectRatios: string[]; rules: string[]; starter: { kind: string; code: string } }
  > = {
    slides: {
      audience: "content",
      treePath: "/slides",
      format: "16:9 Presentation Deck (HTML / Marp / PPTX)",
      aspectRatios: ["16:9"],
      rules: [
        "Use 16:9 (1920x1080) with >= 64px outer safe margin.",
        "One core message per slide; pair heading font with large tabular metrics.",
        "Keep logo in one consistent corner using the surface-matched variant (onLight/onDark).",
      ],
      starter: {
        kind: "css",
        code: [
          `/* ${profile.master.brandName} 16:9 Slide Theme (Marp / HTML Deck) */`,
          `@import url("${tokensCssUrl}");`,
          `section { width: 1280px; height: 720px; padding: 56px 64px; background: ${background}; color: ${foreground}; font-family: ${webFallback}; }`,
          `section h1, section h2 { font-family: "${headingFont}", sans-serif; letter-spacing: -0.02em; }`,
          `section .accent { color: ${primary}; }`,
        ].join("\n"),
      },
    },
    email: {
      audience: "external",
      treePath: "/email",
      format: "HTML Email (Inline-CSS safe, 600px max width)",
      aspectRatios: ["600px fluid"],
      rules: [
        "Follow the Apple/Linear 1-1-1 launch email structure: Logo -> 1 short headline (<= 8 words) -> 1 focal hero image -> 1 concise paragraph (<= 55 words) -> 1 primary CTA -> minimal 2-line footer.",
        "NEVER build a mini-website inside an email: no multi-column photo grids, no spec tables, no secondary feature cards, no long copy.",
        "Inline all hex colors and font stacks (email clients strip CSS custom properties); keep container width <= 600px with generous breathing room.",
        "Keep subject line <= 5 words (<= 40 chars). Verify image rights and public access before sending. Never invent URLs.",
        ...(!logo ? ["Missing header logo. Request an approved HTTPS raster logo for light backgrounds."] : []),
        ...(!hero ? ["Missing hero. Request an approved HTTPS photo or omit the image."] : []),
      ],
      starter: {
        kind: "html",
        code: [
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${surface};padding:32px 16px;font-family:${Bun.escapeHTML(emailFallback).replaceAll("&quot;", "'")};">`,
          `  <tr><td align="center">`,
          `    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${background};border-radius:${radius}px;padding:32px;color:${foreground};">`,
          ...(logo ? [imageRow(logo, profile.master.brandName, 120)] : []),
          ...(hero ? [imageRow(hero.url, hero.alt || "", 536)] : []),
          `      <tr><td><a href="#" style="display:inline-block;background:${primary};color:#FFFFFF;text-decoration:none;padding:12px 20px;border-radius:${radius}px;font-weight:500;">${Bun.escapeHTML(voice.ctaVerbs[0] ?? "Get started")}</a></td></tr>`,
          `    </table>`,
          `  </td></tr>`,
          `</table>`,
        ].join("\n"),
      },
    },
    instagram: {
      audience: "content",
      treePath: "/social",
      format: "Instagram Feed (4:5) & Reels/Stories (9:16)",
      aspectRatios: ["4:5", "9:16", "1:1"],
      rules: [
        "Produce standalone post-ready 4:5 (1080x1350) Instagram feed visuals or a native Instagram feed post mockup — NEVER wrap posts inside a presentation deck or campaign slide board.",
        "Call get_brand_image with context (e.g. 'Black Friday offer') and channel='instagram'; it reuses a fitting library photo or generates one.",
        "Keep on-image overlay <= 5 words with >= 4.5:1 contrast over calm negative space; never draw fake clickable UI buttons on photos; keep separate caption <= 35 words.",
        "Leave top 14% and bottom 20% clear of text/logos on 9:16 Reels/Stories.",
      ],
      starter: {
        kind: "json",
        code: JSON.stringify(
          {
            aspectRatio: "4:5",
            canvasPx: { width: 1080, height: 1350 },
            safePaddingPx: 72,
            accentHex: primary,
            headingFont,
            logoUrl: logoUrls.onDark ?? logoUrls.onLight ?? null,
          },
          null,
          2
        ),
      },
    },
    linkedin: {
      audience: "content",
      treePath: "/social",
      format: "LinkedIn Post, Carousel (4:5) & Link Card (1200x627)",
      aspectRatios: ["4:5", "1:1", "1200x627"],
      rules: [
        "Prefer crisp editorial typography + single data point or real product frame.",
        "Keep carousel slides under 15 words per card with 64px outer margins.",
        "Match surface-polarity logo variant in top-left or bottom-right lockup.",
      ],
      starter: {
        kind: "json",
        code: JSON.stringify(
          {
            aspectRatio: "4:5",
            carouselPx: { width: 1080, height: 1350 },
            linkCardPx: { width: 1200, height: 627 },
            primaryHex: primary,
            backgroundHex: background,
            headingFont,
            bodyFont,
          },
          null,
          2
        ),
      },
    },
    tv: {
      audience: "content",
      treePath: "/tv",
      format: "16:9 Brand Film / CTV / Veo Motion Spot",
      aspectRatios: ["16:9", "9:16"],
      rules: [
        "Respect 10% title-safe and 5% action-safe broadcast margins.",
        "Use generate_brand_video with channel='tv' and natural camera movement.",
        "Close with a 2.5s uncluttered end-card holding the official wordmark.",
      ],
      starter: {
        kind: "json",
        code: JSON.stringify(
          {
            aspectRatio: "16:9",
            resolution: "1920x1080",
            titleSafeMarginPct: 10,
            endCardDurationSec: 2.5,
            endCardBackground: background,
            accentHex: primary,
            logoUrl: logoUrls.onDark ?? logoUrls.onLight ?? null,
          },
          null,
          2
        ),
      },
    },
    web: {
      audience: "external",
      treePath: "/customer-web",
      format: "Customer-Facing Web UI (HTML / CSS / React)",
      aspectRatios: ["1440px desktop", "390px mobile"],
      rules: [
        `Load <link rel="stylesheet" href="${tokensCssUrl}"> for real brand fonts and :root tokens.`,
        `Match control radius (${radius}px) and control height (${height}px).`,
        "Keep chrome quiet; reserve primary accent for the main CTA and key focus states.",
      ],
      starter: {
        kind: "css",
        code: renderBrandTokensCss(profile, { origin }),
      },
    },
    "internal-app": {
      audience: "internal",
      treePath: "/internal-tooling",
      format: "Internal Tooling & Operations UI",
      aspectRatios: ["1440px desktop"],
      rules: [
        `Use compact control geometry (radius <= ${radius}px, height <= ${height}px).`,
        "Prioritize dense tables, tabular-nums alignment, and neutral surfaces over marketing hero visuals.",
        "Never leak customer-marketing slogans into operational UI.",
      ],
      starter: {
        kind: "css",
        code: [
          `/* ${profile.master.brandName} Internal App Density Overrides */`,
          `@import url("${tokensCssUrl}");`,
          `:root { --brand-control-radius: ${radius}px; --brand-control-height: ${height}px; }`,
        ].join("\n"),
      },
    },
  };

  const meta = metaByChannel[channel];
  return {
    channel,
    brandId: profile.id,
    brandName: profile.master.brandName,
    audience: meta.audience,
    treePath: meta.treePath,
    format: meta.format,
    aspectRatios: meta.aspectRatios,
    tokensCssUrl,
    logoUrls,
    palette: { primary, secondary, background, surface, foreground },
    typography: {
      heading: headingFont,
      body: bodyFont,
      fallbackStack: channel === "email" ? emailFallback : webFallback,
      scale: profile.master.typography.slice(0, 5).map((t) => ({
        role: t.role,
        size: t.size,
        weight: t.weight,
      })),
    },
    layout: {
      controlRadiusPx: radius,
      controlHeightPx: height,
      rules: meta.rules,
    },
    voice,
    starter: meta.starter,
  };
}

export function renderChannelDeliverableMarkdown(d: BrandChannelDeliverable): string {
  const lines = [
    `# ${d.brandName} — ${d.channel} Deliverable`,
    ``,
    `- **Format:** ${d.format}`,
    `- **Aspect ratios:** ${d.aspectRatios.join(", ")}`,
    `- **Audience / Scope:** ${d.audience} (${d.treePath})`,
    `- **Tokens stylesheet:** ${d.tokensCssUrl}`,
    ``,
    `## Palette & Typography`,
    `- Primary: \`${d.palette.primary}\` · Secondary: \`${d.palette.secondary}\` · Background: \`${d.palette.background}\` · Surface: \`${d.palette.surface}\` · Foreground: \`${d.palette.foreground}\``,
    `- Heading font: ${d.typography.heading} · Body font: ${d.typography.body}`,
    `- Control radius: ${d.layout.controlRadiusPx}px · Control height: ${d.layout.controlHeightPx}px`,
    ``,
    `## Layout Rules`,
    ...d.layout.rules.map((r) => `- ${r}`),
    ``,
    `## Channel Voice (${d.channel})`,
    `- **Tone:** ${d.voice.tone}`,
    `- **Address:** ${d.voice.pronoun} · **Headings:** ${d.voice.headingCase}`,
    `- **CTA verbs:** ${d.voice.ctaVerbs.join(", ")}`,
    ...d.voice.wording.map((w) => `- ${w}`),
    ...(d.voice.avoid.length ? [`- **Avoid:** ${d.voice.avoid.join("; ")}`] : []),
    ``,
    `## Drop-In Starter (${d.starter.kind})`,
    `\`\`\`${d.starter.kind}`,
    d.starter.code,
    `\`\`\``,
  ];
  return lines.join("\n");
}
