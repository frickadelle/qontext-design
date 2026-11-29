/**
 * MCP Resources (`resources/list`, `resources/templates/list`, `resources/read`)
 * exposing static brand files (`design.md`, `tokens.css`, `tokens.dtcg.json`)
 * directly to MCP clients such as Cursor, Claude Code, and Codex.
 */
import { serializeProfileToDesignMd } from "../brands/bridge";
import type { BrandStore } from "../brands/store";
import { renderBrandTokensCss } from "../brands/tokensCss";

export interface McpResourceDescriptor {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export const MCP_RESOURCE_TEMPLATES = [
  {
    uriTemplate: "qontext://brand/{brandId}/design.md",
    name: "Brand DESIGN.md",
    description: "Complete brand brief, tokens, voice rules, and Unslop craft guidelines.",
    mimeType: "text/markdown",
  },
  {
    uriTemplate: "qontext://brand/{brandId}/tokens.css",
    name: "Brand tokens.css",
    description: "Drop-in CSS stylesheet with @import/@font-face rules and :root brand variables.",
    mimeType: "text/css",
  },
  {
    uriTemplate: "qontext://brand/{brandId}/tokens.dtcg.json",
    name: "Brand W3C DTCG Tokens",
    description: "W3C Design Token Community Group JSON export for the brand.",
    mimeType: "application/json",
  },
];

function resourcesForBrand(brandId: string, label?: string): McpResourceDescriptor[] {
  const slug = encodeURIComponent(brandId);
  const title = label || brandId;
  return [
    {
      uri: `qontext://brand/${slug}/design.md`,
      name: `${title} — DESIGN.md`,
      description: "Complete brand brief, tokens, voice rules, and Unslop visual craft guidelines.",
      mimeType: "text/markdown",
    },
    {
      uri: `qontext://brand/${slug}/tokens.css`,
      name: `${title} — tokens.css`,
      description: "Drop-in CSS stylesheet with webfont imports and :root brand custom properties.",
      mimeType: "text/css",
    },
    {
      uri: `qontext://brand/${slug}/tokens.dtcg.json`,
      name: `${title} — tokens.dtcg.json`,
      description: "W3C DTCG JSON design tokens for the brand.",
      mimeType: "application/json",
    },
  ];
}

export async function listMcpResources(
  store: BrandStore,
  defaultBrandId?: string
): Promise<McpResourceDescriptor[]> {
  const bound = defaultBrandId?.trim();
  if (bound) {
    const profile = await store.getBrand(bound);
    return resourcesForBrand(profile?.id ?? bound, profile?.master.brandName);
  }
  const brands = await store.listBrandsAsync();
  return brands.slice(0, 12).flatMap((b) => resourcesForBrand(b.id, b.brandName));
}

export async function readMcpResource(
  uri: string,
  deps: { store: BrandStore; origin?: string }
): Promise<{ contents: { uri: string; mimeType: string; text: string }[] } | { error: string }> {
  const match = /^qontext:\/\/brand\/([^/]+)\/(design\.md|tokens\.css|tokens\.dtcg\.json)$/.exec(
    uri.trim()
  );
  if (!match) {
    return { error: `Unknown resource URI: ${uri}` };
  }
  let brandId = match[1];
  try {
    brandId = decodeURIComponent(brandId);
  } catch {
    // keep raw segment
  }
  const artifact = match[2];
  const profile = await deps.store.getBrand(brandId);
  if (!profile) {
    return { error: `Brand "${brandId}" not found.` };
  }

  if (artifact === "design.md") {
    return {
      contents: [
        {
          uri,
          mimeType: "text/markdown",
          text: serializeProfileToDesignMd(profile, { origin: deps.origin }),
        },
      ],
    };
  }
  if (artifact === "tokens.css") {
    return {
      contents: [
        {
          uri,
          mimeType: "text/css",
          text: renderBrandTokensCss(profile, deps.origin),
        },
      ],
    };
  }
  return {
    contents: [
      {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(
          profile.dtcgTokens ?? {
            $metadata: { brand: profile.master.brandName, id: profile.id },
            color: Object.fromEntries(
              profile.master.colors.map((c) => [c.name, { $type: "color", $value: c.hex, $description: c.usage }])
            ),
          },
          null,
          2
        ),
      },
    ],
  };
}
