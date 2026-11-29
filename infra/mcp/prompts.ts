/**
 * MCP Prompts (`prompts/list`, `prompts/get`) providing ready-to-run task
 * playbooks across web, slides, social, email, and copywriting.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { buildBrandChannelDeliverable, renderChannelDeliverableMarkdown } from "../brands/deliverables";

export interface McpPromptDescriptor {
  name: string;
  description: string;
  arguments?: { name: string; description: string; required?: boolean }[];
}

export const MCP_PROMPTS: McpPromptDescriptor[] = [
  {
    name: "landing-page",
    description: "Build an on-brand customer-facing landing page or hero section using real brand tokens, logos, and voice.",
    arguments: [
      { name: "brandId", description: "Brand slug (optional on brand-scoped /mcp/:brandId endpoints)" },
      { name: "goal", description: "Page or section goal (e.g. 'Product launch hero with pricing')" },
    ],
  },
  {
    name: "pitch-deck",
    description: "Create a 16:9 on-brand presentation deck using locked slide typography, palette, safe margins, and concise copy.",
    arguments: [
      { name: "brandId", description: "Brand slug (optional on brand-scoped endpoints)" },
      { name: "topic", description: "Deck topic and audience (e.g. 'Series A investor update, 6 slides')" },
    ],
  },
  {
    name: "social-post",
    description: "Draft an on-brand LinkedIn or Instagram post paired with channel-adapted wording and visual direction.",
    arguments: [
      { name: "brandId", description: "Brand slug (optional on brand-scoped endpoints)" },
      { name: "channel", description: "Target social channel: 'linkedin' or 'instagram'" },
      { name: "topic", description: "Campaign or announcement topic" },
    ],
  },
  {
    name: "email-campaign",
    description: "Build an inline-CSS safe HTML email with brand palette, header logo, and channel-matched copy.",
    arguments: [
      { name: "brandId", description: "Brand slug (optional on brand-scoped endpoints)" },
      { name: "goal", description: "Email purpose (e.g. 'Customer onboarding welcome email')" },
    ],
  },
  {
    name: "brand-copy",
    description: "Write or rewrite headlines, UI microcopy, or announcements strictly following the brand's Tone of Voice.",
    arguments: [
      { name: "brandId", description: "Brand slug (optional on brand-scoped endpoints)" },
      { name: "channel", description: "Target channel (web, email, linkedin, instagram, slides, internal-app, tv)" },
      { name: "brief", description: "What to write or rewrite" },
    ],
  },
];

export function buildMcpPromptMessages(
  promptName: string,
  profile: BrandSystemProfile,
  args: Record<string, string>,
  origin?: string
): { description: string; messages: { role: "user"; content: { type: "text"; text: string } }[] } | null {
  const brand = profile.master.brandName;
  if (promptName === "landing-page") {
    const d = buildBrandChannelDeliverable(profile, "web", origin);
    const goal = args.goal || "Create a focused customer-facing landing page";
    return {
      description: `Build an on-brand web page for ${brand}`,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Task: ${goal}`,
              ``,
              renderChannelDeliverableMarkdown(d),
              ``,
              `Before finishing, call check_brand_compliance on the generated markup.`,
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (promptName === "pitch-deck") {
    const d = buildBrandChannelDeliverable(profile, "slides", origin);
    const topic = args.topic || "Create a concise 6-slide company presentation";
    return {
      description: `Create a 16:9 slide deck for ${brand}`,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Task: ${topic}`,
              ``,
              renderChannelDeliverableMarkdown(d),
              ``,
              `Keep every slide crisp (1 takeaway, <= 3 bullets) and verify colors/fonts with check_brand_compliance.`,
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (promptName === "social-post") {
    const ch = args.channel?.toLowerCase() === "instagram" ? "instagram" : "linkedin";
    const d = buildBrandChannelDeliverable(profile, ch, origin);
    const topic = args.topic || "Draft an on-brand social post";
    return {
      description: `Create a ${ch} post for ${brand}`,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Task: ${topic}`,
              ``,
              renderChannelDeliverableMarkdown(d),
              ``,
              `Call get_brand_image with context and channel="${ch}" for visual assets. Render post-ready native ${ch} creatives (NOT a presentation deck wrapper), keep on-image text <= 5 words and caption <= 35 words, then run check_brand_compliance on the final output.`,
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (promptName === "email-campaign") {
    const d = buildBrandChannelDeliverable(profile, "email", origin);
    const goal = args.goal || "Create a crisp customer email";
    return {
      description: `Create an HTML email for ${brand}`,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Task: ${goal}`,
              ``,
              renderChannelDeliverableMarkdown(d),
              ``,
              `Follow the 1-1-1 launch email structure (Logo -> <= 8 word headline -> 1 focal hero image -> 1 concise paragraph <= 55 words -> 1 primary CTA -> minimal 2-line footer). Never build a mini-website, spec table, or multi-column grid inside an email. Use inline hex styles only (no CSS variables) and verify with check_brand_compliance.`,
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (promptName === "brand-copy") {
    const chRaw = (args.channel || "web").toLowerCase();
    const ch = (["slides", "email", "instagram", "linkedin", "tv", "web", "internal-app"].includes(chRaw)
      ? chRaw
      : "web") as "slides" | "email" | "instagram" | "linkedin" | "tv" | "web" | "internal-app";
    const d = buildBrandChannelDeliverable(profile, ch, origin);
    const brief = args.brief || "Write crisp on-brand copy";
    return {
      description: `Write ${ch} copy in ${brand}'s voice`,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Task: ${brief}`,
              ``,
              renderChannelDeliverableMarkdown(d),
              ``,
              `Return ready-to-publish copy only (no internal metadata or explanations).`,
            ].join("\n"),
          },
        },
      ],
    };
  }

  return null;
}
