/**
 * MCP tool definitions and agent-routing instructions for qontext-core.
 * Each tool description states both what it returns and WHEN a coding/design agent
 * should pick it over sibling tools, keeping selection accuracy high across Claude,
 * Cursor, Codex, and Windsurf.
 */

export interface McpToolSchema {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, Record<string, unknown>>;
    required: string[];
  };
}

export const MCP_TOOLS: McpToolSchema[] = [
  {
    name: "get_brand_brief",
    description:
      "Fetch the brand's complete DESIGN.md overview, Unslop visual craft rules, and active treePath surface overrides. Use as the starting overview for a brand task; prefer the dedicated tools (get_brand_tokens, get_brand_components, get_brand_voice, get_brand_assets, get_brand_photos) when you need targeted machine-readable specs without loading the full document.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        treePath: { type: "string", description: "Brand context path, e.g. '/customer-web' or '/internal-tooling'" },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_tokens",
    description:
      "Fetch exact design tokens: hex color palette, typography scale, spacing/radii, control constraints (controlHeight, controlRadius), drop-in tokens.css (@import/@font-face + :root CSS variables), and optional W3C DTCG JSON. Call this whenever styling UI, CSS, Tailwind, HTML, or slides.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        treePath: { type: "string", description: "Optional surface scope, e.g. '/customer-web' or '/internal-tooling'" },
        format: {
          type: "string",
          enum: ["css+json", "css", "json", "dtcg"],
          description: "Output format (default 'css+json' returns structured tokens plus ready-to-paste tokens.css).",
        },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_components",
    description:
      "Fetch button styling (CSS specCode, fill/text hex, border-radius, padding, height), measured control constraints, UI pattern components with variants, and UI icon style/SVG samples. Call this whenever building buttons, CTAs, inputs, cards, navbars, or selecting icons.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        kind: {
          type: "string",
          enum: ["all", "button", "icon", "pattern", "motion"],
          description: "Filter component slice (default 'all').",
        },
        treePath: { type: "string", description: "Optional surface scope, e.g. '/customer-web' or '/internal-tooling'" },
        includeSvgMarkup: {
          type: "boolean",
          description: "When true, include raw SVG markup for sampled UI icons (default false to keep context compact).",
        },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_voice",
    description:
      "Fetch Tone of Voice and copywriting rules: tone keywords, pronoun stance (e.g. Du/Sie), heading casing, approved CTA verbs, banned words/habits, 1-5 voice spectrum axes, Do/Don't copy examples, and scoped surface copy rules. Call this before writing headlines, button labels, microcopy, emails, or social posts.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        treePath: { type: "string", description: "Optional surface scope, e.g. '/social' or '/customer-web'" },
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
          description: "Optional target channel hint.",
        },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_assets",
    description:
      "Fetch official brand logos (onDark, onLight, mark with strict surface-polarity placement rules), favicons, and loadable brand font stylesheets or self-hosted font URLs. Call this whenever placing a logo, setting up web fonts, or embedding brand marks.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        types: {
          type: "array",
          items: { type: "string", enum: ["logos", "icons", "favicons", "fonts"] },
          description: "Asset types to include (default ['logos', 'favicons', 'fonts']).",
        },
        includeSvgMarkup: {
          type: "boolean",
          description: "When true, include inline SVG markup for logos/icons (default false; URLs are always returned).",
        },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_photos",
    description:
      "Fetch the brand's descriptive media visual identity (brandMediaContext), Higgsfield-style reverse-engineered per-asset referencePrompts, visual style clusters, reference photography, motion guidelines, and ready-to-use Nano Banana (image) + Veo (video) generation prompts. Call this whenever generating brand images or videos in any model (Nano Banana, Flux, Midjourney, Higgsfield, Veo) or picking authentic photography. Pass 'subject' (and optional 'aspectRatio', 'durationSeconds', 'mediaType') to compose scene-specific composedNanoBananaPrompt and composedVeoPrompt paired with curated productRefs (attach max 1), styleRefs (attach 2-3), videoDirectives, and logoUrls.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        subject: {
          type: "string",
          description: "Scene or subject to generate (e.g. 'Woman picking up an electric SUV in Munich'); composes tailored Nano Banana and Veo prompts.",
        },
        mediaType: {
          type: "string",
          enum: ["both", "image", "video"],
          description: "Target media type (default 'both' returns both Nano Banana image and Veo video prompts).",
        },
        durationSeconds: {
          type: "number",
          description: "Optional target video clip length in seconds for Veo (2-60, e.g. 5 or 8).",
        },
        query: { type: "string", description: "Optional semantic intent to rank matching reference photos and clusters" },
        tag: { type: "string", description: "Optional Asset Library tag filter (e.g. 'Product', 'Hero', 'Style', 'Banner')." },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of Asset Library tags to filter photos by (matches any listed tag).",
        },
        cluster: { type: "string", description: "Optional visual style cluster id or name" },
        role: { type: "string", enum: ["product", "lifestyle", "people", "environment", "texture", "ui", "other"] },
        aspectRatio: { type: "string", description: "Optional target framing/aspect ratio, e.g. '4:5', '16:9', '9:16'" },
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
          description: "Optional target channel to prefer matching visual clusters.",
        },
        goldenOnly: { type: "boolean", description: "When true, return only curated Golden Reference photos" },
        limit: { type: "number", description: "Max reference photos to return (1-20, default 6)" },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_image",
    description:
      "Default tool when you need an image for a deliverable (social post, banner, email hero). Pass 'context' describing what you are building (e.g. 'Black Friday offer, Instagram 4:5'). Returns decision 'reused' with an existing Asset Library photo when one fits, otherwise decision 'generated' with a new Nano Banana image built from the brand's references that is also added to the Asset Library. Always includes 'reason' and 'promptUsed'.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        context: { type: "string", description: "What you are building and why, e.g. 'Black Friday offer, 20% off, Instagram feed post'." },
        subject: { type: "string", description: "Optional concrete scene to render if a new image is needed." },
        aspectRatio: { type: "string", description: "Aspect ratio for a generated image, e.g. '1:1', '4:5', '16:9', '9:16'. Pass it here; a ratio written only in 'context' is ignored." },
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
          description: "Optional target channel to select matching visual style cluster.",
        },
        includeImageContent: {
          type: "boolean",
          description: "When true (default), a generated image is also returned as an inline MCP image block.",
        },
      },
      required: ["brandId", "context"],
    },
  },
  {
    name: "generate_brand_image",
    description:
      "Generate a real on-brand PNG/JPEG image via Nano Banana (Gemini Image API) using the brand's matched visual style cluster, composed prompt, and curated productRef + styleRefs. Stores the image in Cloud Storage and returns a permanent HTTPS imageUrl plus an inline MCP image block. Call this ONLY when you want a rendered image back (use get_brand_photos if you only need prompts or existing reference photos).",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        subject: { type: "string", description: "Concrete scene or subject to render, e.g. 'Electric SUV parked in front of modern Munich architecture'" },
        cluster: { type: "string", description: "Optional visual style cluster id or name" },
        aspectRatio: { type: "string", description: "Optional aspect ratio, e.g. '1:1', '4:5', '16:9', '9:16'" },
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
          description: "Optional target channel to select matching visual style cluster.",
        },
        includeImageContent: {
          type: "boolean",
          description: "When true (default), also return an inline MCP image content block alongside imageUrl.",
        },
      },
      required: ["brandId", "subject"],
    },
  },
  {
    name: "generate_brand_video",
    description:
      "Generate a real on-brand MP4 video via Veo using the brand's composedVeoPrompt, videoDirectives, and lead reference frame. Because video rendering takes ~45-120s, first call with 'subject' to start the job (returns status 'pending' + operationName), then call again with 'operationName' to collect the permanent Cloud Storage videoUrl once ready.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        subject: { type: "string", description: "Scene/action to render when starting a new Veo video job." },
        operationName: { type: "string", description: "Operation name returned by a previous call to check status and retrieve the finished MP4 videoUrl." },
        cluster: { type: "string", description: "Optional visual style cluster id or name" },
        aspectRatio: { type: "string", description: "Optional aspect ratio, e.g. '16:9' or '9:16'" },
        durationSeconds: { type: "number", description: "Optional clip length in seconds (2-60, e.g. 5 or 8)." },
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
          description: "Optional target channel.",
        },
      },
      required: ["brandId"],
    },
  },
  {
    name: "get_brand_deliverable",
    description:
      "Fetch a ready-to-use channel deliverable kit for slides, email, instagram, linkedin, tv, web, or internal-app: includes resolved hex palette, typography + fallback stack, layout/safe-zone rules, channel-adapted tone & wording, logo URLs, and a drop-in starter snippet. Call this when creating a presentation deck, email, social post, video spot, or app screen.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string", description: "Brand slug, e.g. 'finn'" },
        channel: {
          type: "string",
          enum: ["slides", "email", "instagram", "linkedin", "tv", "web", "internal-app"],
          description: "Target deliverable channel.",
        },
        format: {
          type: "string",
          enum: ["json", "markdown"],
          description: "Output format (default 'json').",
        },
      },
      required: ["brandId", "channel"],
    },
  },
  {
    name: "retrieve_brand_assets",
    description:
      "Semantic + scoped RAG search across all indexed brand rules, guidelines, sub-layers, and assets. Use for open-ended or channel-specific questions not covered by the structured fetch tools above.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        query: { type: "string" },
        treePath: { type: "string" },
        audience: { type: "string", enum: ["global", "external", "internal", "content"] },
        channel: {
          type: "string",
          enum: ["all", "web", "internal-app", "instagram", "linkedin", "tv", "slides", "email"],
        },
        limit: { type: "number" },
      },
      required: ["brandId", "query"],
    },
  },
  {
    name: "check_brand_compliance",
    description:
      "Deterministically check generated HTML, CSS, TSX, or marketing copy against the brand's allowed hex palette, fonts, and voice rules. Always call before finishing UI or copy output.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        content: { type: "string" },
        treePath: { type: "string" },
      },
      required: ["brandId", "content"],
    },
  },
  {
    name: "propose_brand_update",
    description:
      "Escalate an ambiguous visual/taste decision to a human designer or propose a new reusable brand token or rule.",
    inputSchema: {
      type: "object",
      properties: {
        brandId: { type: "string" },
        kind: { type: "string", enum: ["escalation", "proposal"] },
        title: { type: "string" },
        summary: { type: "string" },
        treePath: { type: "string" },
        proposedRule: { type: "string" },
      },
      required: ["brandId", "title", "summary"],
    },
  },
];

export function buildToolsForBrand(defaultBrandId?: string): McpToolSchema[] {
  const bound = defaultBrandId?.trim();
  if (!bound) return MCP_TOOLS;
  return MCP_TOOLS.map((tool) => ({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: {
        ...tool.inputSchema.properties,
        brandId: {
          ...tool.inputSchema.properties.brandId,
          description: `Optional brand slug (defaults to '${bound}' for this endpoint).`,
        },
      },
      required: tool.inputSchema.required.filter((field) => field !== "brandId"),
    },
  }));
}

export function buildMcpInstructions(defaultBrandId?: string): string {
  const bound = defaultBrandId?.trim();
  const header = bound
    ? `Connected to Qontext Design for brand "${bound}" (brandId is optional; no arguments required for get_brand_brief).`
    : `Connected to Qontext Design. Pass brandId to each tool (start with get_brand_brief with a brandId if you need the full overview).`;

  return [
    header,
    `Tool routing (pick the focused tool for your task):`,
    `- Full overview / surface rules: get_brand_brief`,
    `- Colors, typography, spacing, tokens.css, DTCG: get_brand_tokens`,
    `- Button CSS, UI patterns, control constraints, icons: get_brand_components`,
    `- Tone of voice, pronoun (Du/Sie), CTA verbs, channel wording, Do/Don't copy: get_brand_voice`,
    `- Ready-to-use channel kits (slides, email, instagram, linkedin, tv, web, internal-app): get_brand_deliverable`,
    `- Official logos (onDark/onLight/mark), favicons, font URLs: get_brand_assets`,
    `- Image/video prompts & existing reference photos (read-only): get_brand_photos (pass subject)`,
    `- Image for a deliverable (reuse a fitting asset, else generate + add to Asset Library): get_brand_image (pass context)`,
    `- Force a brand-new PNG image (Nano Banana): generate_brand_image (pass subject)`,
    `- Generate a real on-brand MP4 video (Veo): generate_brand_video (start with subject, poll with operationName)`,
    `- Open-ended / niche guideline search: retrieve_brand_assets`,
    `- Final verification before finishing: check_brand_compliance`,
    `Static files and channel kits are also exposed as MCP resources (qontext://brand/{id}/design.md, tokens.css, tokens.dtcg.json, channel/{channel}).`,
    `Follow the Unslop craft rules in get_brand_brief and NEVER print Qontext, extracted CI metadata, hex codes, or token specs in end-user copy or footers.`,
  ].join("\n");
}
