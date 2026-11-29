import type { ExtractedBrandData } from "../../packages/schema/src/index";
import { resolveAssetDisplayTags } from "../../apps/web/src/lib/assetTaxonomy";
import type {
  BrandSystemProfile,
  BrandTreeNode,
  OnboardingTrack,
  TaggedBrandAsset,
} from "../../apps/web/src/types/brandSystem";

export function slugifyBrandId(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "brand"
  );
}

function isSaturatedBrandColor(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const sat = max === 0 ? 0 : chroma / max;
  return chroma >= 0.14 && sat >= 0.28;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isCleanSingleRadius(raw: string | undefined): raw is string {
  return Boolean(raw && /^\d+(?:\.\d+)?(?:px|rem|em|%)$/i.test(raw.trim()));
}

function isCardRadius(raw: string): boolean {
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)px$/i);
  if (!m?.[1]) return false;
  const px = Number(m[1]);
  return Number.isFinite(px) && px >= 2 && px <= 32;
}

function electPrimaryButton(buttons: ExtractedBrandData["buttons"]) {
  const filledPrimary = buttons
    .filter((b) => b.variant === "primary" && b.backgroundHex && b.backgroundHex !== "transparent")
    .sort((a, b) => b.count - a.count)[0];
  if (filledPrimary) return filledPrimary;
  const filledAny = buttons
    .filter((b) => b.backgroundHex && b.backgroundHex !== "transparent")
    .sort((a, b) => b.count - a.count)[0];
  return filledAny ?? buttons[0];
}

function electColors(extracted: ExtractedBrandData, primaryBtn: ExtractedBrandData["buttons"][number] | undefined) {
  const colors = extracted.colors.slice(0, 8).map((c) => ({ ...c }));
  const btnHex = primaryBtn?.backgroundHex?.startsWith("#") ? primaryBtn.backgroundHex.toUpperCase() : undefined;

  // Elect primary: prefer saturated explicit primary, else filled primary CTA color, else highest-priority saturated accent.
  const explicitPrimary = colors.find((c) => c.role === "primary");
  let primaryColor = explicitPrimary && isSaturatedBrandColor(explicitPrimary.hex) ? explicitPrimary : undefined;

  if (!primaryColor && btnHex && isSaturatedBrandColor(btnHex)) {
    primaryColor = colors.find((c) => c.hex.toUpperCase() === btnHex);
  }
  if (!primaryColor) {
    primaryColor =
      colors.find((c) => c.role === "accent" && isSaturatedBrandColor(c.hex)) ??
      colors.find((c) => isSaturatedBrandColor(c.hex)) ??
      explicitPrimary ??
      colors[0];
  }

  if (primaryColor && explicitPrimary && primaryColor.hex !== explicitPrimary.hex) {
    explicitPrimary.role = hexLuminance(explicitPrimary.hex) < 0.35 ? "foreground" : "secondary";
    primaryColor.role = "primary";
  } else if (primaryColor) {
    primaryColor.role = "primary";
  }

  // Elect background: never fall back blindly to colors[1] (often dark text on a white site).
  let bgColor = colors.find((c) => c.role === "background");
  if (!bgColor) {
    bgColor = colors
      .filter((c) => c.role === "surface" || hexLuminance(c.hex) >= 0.85)
      .sort((a, b) => hexLuminance(b.hex) - hexLuminance(a.hex))[0];
  }

  return { colors, primaryColor, bgColor };
}

function deriveVoiceSignals(extracted: ExtractedBrandData, ctaVerbs: string[]) {
  const headingSamples = extracted.typography
    .filter((t) => t.role === "display" || t.role === "heading")
    .map((t) => (t.sample || "").trim())
    .filter((s) => s.length >= 3);
  const copySamples = [extracted.tagline || "", ...headingSamples, ...extracted.buttons.map((b) => b.label || "")].filter(Boolean);

  const hasExclamation = copySamples.some((s) => s.includes("!"));
  const uppercaseHeadings = headingSamples.filter((s) => /[A-ZÄÖÜ]/.test(s) && s === s.toUpperCase()).length;
  const headingCase =
    headingSamples.length > 0 && uppercaseHeadings / headingSamples.length >= 0.5
      ? "Uppercase display"
      : "Sentence case";

  const toneKeywords = hasExclamation
    ? ["Expressive", "Direct", "Energetic"]
    : ["Direct", "Confident", "Clear"];

  const voiceRules: string[] = [
    ...(headingCase === "Uppercase display"
      ? ["Match the brand's bold uppercase display headlines where appropriate"]
      : ["Use clean, scannable heading hierarchy matching the extracted typography"]),
    ...(hasExclamation
      ? ["Preserve energetic promotional punctuation when fitting the brand's campaign tone"]
      : ["Lead with concrete product facts and concise labels"]),
  ];

  return {
    toneKeywords,
    headingCase,
    avoid: ["Generic off-brand placeholder copy", "Unrelated foreign color palettes"],
    voiceRules,
    ctaVerbs: ctaVerbs.length > 0 ? ctaVerbs : ["Start", "Explore", "Compare", "Continue"],
  };
}

/**
 * Converts services/extractor's ExtractedBrandData directly into the unified
 * BrandSystemProfile consumed by apps/web, infra/rag, and packages/agent-kit.
 */
export function extractedToBrandProfile(
  extracted: ExtractedBrandData,
  opts: { id?: string; track?: OnboardingTrack; brandName?: string; sourceChannel?: "web" | "social" | "figma" } = {}
): BrandSystemProfile {
  const sourceChannel = opts.sourceChannel ?? "web";
  const brandName = (opts.brandName?.trim() || extracted.brandName || extracted.domain || "Brand").trim();
  const id = slugifyBrandId(opts.id || brandName || extracted.domain);
  const primaryBtn = electPrimaryButton(extracted.buttons);
  const cleanRadii = extracted.spacing.borderRadii.filter(isCleanSingleRadius);
  const controlRadius =
    (isCleanSingleRadius(primaryBtn?.borderRadius) ? primaryBtn.borderRadius.trim() : undefined) ??
    cleanRadii[0] ??
    (extracted.constraints?.controlRadius ? `${extracted.constraints.controlRadius.min}px` : "8px");
  const cardRadius = cleanRadii.find((r) => r !== controlRadius && isCardRadius(r));
  const baseUnit = extracted.spacing.baseUnitPx || 4;
  const { colors: normalizedColors, primaryColor, bgColor } = electColors(extracted, primaryBtn);

  const contextTree: BrandTreeNode[] = [
    {
      id: "node-root",
      label: `${brandName} (Master)`,
      path: "/",
      kind: "root",
      contextHint: `Extracted from ${extracted.domain} (${sourceChannel})`,
      children: [
        {
          id: "node-customer",
          label: "Customer Web",
          path: "/customer-web",
          kind: "domain",
          contextHint:
            sourceChannel === "web"
              ? `Live site: ${extracted.domain}`
              : `Web landing pages & product surfaces derived from ${sourceChannel} master tokens`,
        },
        {
          id: "node-social",
          label: "Social & Instagram",
          path: "/social",
          kind: "domain",
          contextHint: "Instagram 4:5 posts, carousels, stories & LinkedIn campaigns",
        },
        {
          id: "node-internal",
          label: "Internal Tooling",
          path: "/internal-tooling",
          kind: "domain",
          contextHint: "Compact dashboards and ops workflows",
        },
      ],
    },
  ];

  const assets: TaggedBrandAsset[] = [];

  if (extracted.logos.onDark || extracted.logos.onLight) {
    assets.push({
      id: `asset-${id}-logos`,
      title: `${brandName} logos (light and dark surfaces)`,
      category: "imagery",
      treePath: "/",
      contextLabel: `${brandName} (Master)`,
      tags: ["logo", "svg", "dark", "light", id],
      description: `Verified logo variants extracted from ${extracted.domain}. Use on-dark logo for dark surfaces and on-light logo for light surfaces.`,
      specCode: extracted.logos.onDark?.svgMarkup ?? extracted.logos.onLight?.svgMarkup,
      sourceFile: extracted.url,
    });
  }

  if (primaryBtn) {
    assets.push({
      id: `asset-${id}-primary-button`,
      title: `${brandName} primary button`,
      category: "component",
      treePath: "/customer-web",
      contextLabel: "Customer Web",
      tags: ["button", "cta", "primary", id],
      description: `Primary button measured on ${extracted.domain}: ${primaryBtn.backgroundHex} fill, ${primaryBtn.textHex} label, ${primaryBtn.borderRadius} radius.`,
      specCode: `.btn-primary {\n  background: ${primaryBtn.backgroundHex};\n  color: ${primaryBtn.textHex};\n  border-radius: ${primaryBtn.borderRadius};\n  padding: ${primaryBtn.padding};\n  font-size: ${primaryBtn.fontSize};\n  font-weight: ${primaryBtn.fontWeight};\n}`,
      swatches: [primaryBtn.backgroundHex, primaryBtn.textHex],
      sourceFile: extracted.url,
    });
  }

  if (extracted.icons?.length && extracted.iconStyle) {
    const libLabel = extracted.iconStyle.library
      ? `${extracted.iconStyle.library}${extracted.iconStyle.libraryPackage ? ` (${extracted.iconStyle.libraryPackage})` : ""}`
      : null;
    assets.push({
      id: `asset-${id}-icons`,
      title: `${brandName} UI icons (${[extracted.iconStyle.library, extracted.iconStyle.style, extracted.iconStyle.dominantColorHex].filter(Boolean).join(" · ")})`,
      category: "component",
      treePath: "/",
      contextLabel: `${brandName} (Master)`,
      tags: ["icon", "svg", extracted.iconStyle.style, ...(extracted.iconStyle.libraryPackage ? [extracted.iconStyle.libraryPackage] : []), id],
      description: libLabel
        ? `Live UI icons come from ${libLabel} in a ${extracted.iconStyle.style} style${extracted.iconStyle.dominantColorHex ? ` (${extracted.iconStyle.dominantColorHex})` : ""} (${extracted.iconStyle.count} sampled). Reuse icons directly from ${libLabel} to stay 100% consistent.`
        : `Live UI icons use a ${extracted.iconStyle.style} style${extracted.iconStyle.dominantColorHex ? ` in ${extracted.iconStyle.dominantColorHex}` : ""} (${extracted.iconStyle.count} sampled). Match this icon weight and color instead of generic thin outline icons.`,
      specCode: extracted.icons.slice(0, 3).map((ic) => `<!-- ${ic.name} -->\n${ic.svgMarkup}`).join("\n"),
      swatches: extracted.iconStyle.dominantColorHex ? [extracted.iconStyle.dominantColorHex] : undefined,
      sourceFile: extracted.url,
    });
  }

  if (extracted.patternComponents?.length) {
    for (const pat of extracted.patternComponents.slice(0, 36)) {
      const variantSummary = pat.variants.length
        ? `Variants (${pat.variants.length}): ${pat.variants.slice(0, 6).join(" · ")}`
        : "Reusable design-system pattern component";
      assets.push({
        id: pat.id,
        title: pat.name,
        category: "component",
        treePath: pat.category === "navigation" || pat.category === "hero" || pat.category === "card" ? "/customer-web" : "/",
        contextLabel: pat.category === "navigation" || pat.category === "hero" || pat.category === "card" ? "Customer Web" : `${brandName} (Master)`,
        tags: ["pattern", "component", pat.category, id],
        description: pat.description ? `${pat.description} — ${variantSummary}` : variantSummary,
        specCode: pat.variants.length
          ? `// ${pat.name} (${pat.category})\n// Variants:\n${pat.variants.map((v) => `// - ${v}`).join("\n")}`
          : undefined,
        sourceFile: pat.sourceUrl ?? extracted.url,
      });
    }
  }

  assets.push({
    id: `asset-${id}-tokens`,
    title: `${brandName} core color and type tokens`,
    category: "token",
    treePath: "/",
    contextLabel: `${brandName} (Master)`,
    tags: ["tokens", "colors", "typography", id],
    description: `Extracted ${extracted.colors.length} palette tokens and ${extracted.typography.length} typography roles (${extracted.extractorEngine ?? "playwright"}).`,
    swatches: extracted.colors.slice(0, 6).map((c) => c.hex),
    sourceFile: extracted.url,
  });

  const gaps = extracted.questions.map((q) => ({
    id: `gap-${q.id}`,
    title: q.question,
    severity: (q.field === "dark_logo" || q.field === "primary_accent" ? "high" : "medium") as
      | "high"
      | "medium",
    targetPath: q.field === "internal_tooling_theme" ? "/internal-tooling" : "/",
    suggestion: q.reason,
  }));

  const ctaVerbs = Array.from(
    new Set(
      extracted.buttons
        .map((b) => (b.label || "").trim().split(/\s+/)[0] || "")
        .map((w) => w.replace(/[^a-zA-ZäöüÄÖÜß-]/g, ""))
        .filter((w) => w.length >= 2 && w.length <= 16)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    )
  ).slice(0, 6);

  const voice = deriveVoiceSignals(extracted, ctaVerbs);

  const profile: BrandSystemProfile = {
    id,
    updatedAt: extracted.extractedAt || new Date().toISOString(),
    track: opts.track ?? "existing-brand",
    sourceSummary: `${extracted.domain} (${extracted.pagesCrawled.length} pages, ${extracted.extractorEngine ?? "playwright"})`,
    sourceUrl: extracted.url,
    contextTree,
    master: {
      brandName,
      tagline: extracted.tagline || `Design system extracted from ${extracted.domain}`,
      completenessScore: Math.round(Math.min(100, Math.max(35, extracted.confidence * 100))),
      intent: {
        targetAudience: `Visitors and customers of ${brandName}`,
        brandValues: ["Clarity", "Consistency", "Craft"],
        toneKeywords: voice.toneKeywords,
        signals: {
          pronoun: "You-focused",
          headingCase: voice.headingCase,
          ctaVerbs: voice.ctaVerbs,
          avoid: voice.avoid,
        },
        voiceRules: voice.voiceRules,
      },
      colors: normalizedColors.map((c, idx) => ({
        name: c.role.charAt(0).toUpperCase() + c.role.slice(1) + (idx > 0 && normalizedColors.slice(0, idx).some((x) => x.role === c.role) ? ` ${idx + 1}` : ""),
        role: c.role,
        hex: c.hex,
        usage:
          typeof c.coveragePct === "number" && c.coveragePct > 0 && !(c.sampleUsage || "").includes("%")
            ? `${c.sampleUsage || c.role} (~${Math.round(c.coveragePct)}% rendered viewport)`
            : c.sampleUsage || `${c.role} (${c.occurrences} occurrences)`,
      })),
      typography: extracted.typography.slice(0, 5).map((t) => ({
        role: t.role.charAt(0).toUpperCase() + t.role.slice(1),
        family: t.family,
        weight: t.weight,
        size: t.size,
        lineHeight: t.lineHeight,
        sample: t.sample || brandName,
      })),
      spacing: [
        { token: "base-unit", value: `${baseUnit}px`, usage: "Base layout grid step" },
        { token: "control-radius", value: controlRadius, usage: "Buttons and inputs" },
        ...(cardRadius ? [{ token: "card-radius", value: cardRadius, usage: "Cards and panels" }] : []),
      ],
      gaps,
    },
    subLayers: [
      {
        id: "customer-web",
        name: "Customer Web",
        treePath: "/customer-web",
        contextHint: `Live site: ${extracted.domain}`,
        goal: "Match the live customer-facing visual language measured from production pages",
        formats: ["Desktop", "Mobile"],
        inheritedFromMaster: ["Colors", "Typography", "Logos", "Voice rules"],
        overrides: [
          ...(primaryColor
            ? [{ property: "Primary accent", masterValue: primaryColor.hex, layerValue: primaryColor.hex, reason: "Verified primary CTA color" }]
            : []),
          ...(extracted.constraints?.controlHeight
            ? [{
                property: "Control height",
                masterValue: "36–44px",
                layerValue: `${extracted.constraints.controlHeight.min}–${extracted.constraints.controlHeight.max}px controls`,
                reason: "Measured from live interactive controls",
              }]
            : []),
          ...(extracted.constraints?.controlRadius
            ? [{
                property: "Control radius",
                masterValue: controlRadius,
                layerValue: `${extracted.constraints.controlRadius.min}–${extracted.constraints.controlRadius.max}px radius`,
                reason: "Measured from live interactive controls",
              }]
            : []),
        ],
        rules: [
          `Use ${primaryColor?.hex ?? "brand primary"} as the signature brand color and primary highlight`,
          ...(bgColor ? [`Anchor page canvas around ${bgColor.hex} with clean neutral contrast`] : []),
          ...(extracted.visualCoverage && extracted.visualCoverage.lightPct >= 45
            ? [`Light-mode brand (${extracted.visualCoverage.lightPct}% light viewport) — do NOT build a dark-mode or black SaaS hero`]
            : []),
          ...(extracted.iconStyle
            ? [
                extracted.iconStyle.library
                  ? `Icons: reuse ${extracted.iconStyle.library}${extracted.iconStyle.libraryPackage ? ` (${extracted.iconStyle.libraryPackage})` : ""} in ${extracted.iconStyle.style} style${extracted.iconStyle.dominantColorHex ? ` (${extracted.iconStyle.dominantColorHex})` : ""}`
                  : `Icons: match the site's ${extracted.iconStyle.style} icon style${extracted.iconStyle.dominantColorHex ? ` in ${extracted.iconStyle.dominantColorHex}` : ""} instead of generic thin outline icons`,
              ]
            : []),
        ],
        constraints: extracted.constraints,
      },
      {
        id: "social",
        name: "Social & Instagram",
        treePath: "/social",
        contextHint: "Instagram 4:5 posts, carousels, stories & LinkedIn campaigns",
        goal:
          sourceChannel === "social"
            ? `Match the live ${brandName} social visual language across carousels, reels, and stories`
            : `Adapt ${brandName}'s master palette, typography, logo, and imagery into thumb-stopping social formats with zero web chrome`,
        formats: ["Instagram 4:5 (1080×1350)", "Instagram Square 1:1 (1080×1080)", "Story 9:16", "LinkedIn Carousel"],
        inheritedFromMaster: ["Colors", "Typography", "Logos", "Imagery", "Voice rules"],
        overrides: [
          ...(primaryColor
            ? [{ property: "Focal brand accent", masterValue: primaryColor.hex, layerValue: primaryColor.hex, reason: "High-recognition feed anchor color" }]
            : []),
          { property: "Display headline scale", masterValue: "32–44px", layerValue: "44–64px bold mobile-first (max 6–8 words per slide)", reason: "Instant legibility on mobile feeds" },
          { property: "Chrome & navigation", masterValue: "Header + footer", layerValue: "None (zero web navbar, links, or form inputs)", reason: "Native social visual composition" },
          { property: "Safe margin", masterValue: "20–24px", layerValue: "≥ 56px outer safe zone", reason: "Prevents Instagram UI overlay clipping" },
        ],
        rules: [
          `Anchor feed slides with ${primaryColor?.hex ?? "brand primary"} and ${bgColor?.hex ?? "#FFFFFF"} for unmistakable brand recognition`,
          "Zero web navigation bars, footers, or form inputs — compose pure visual campaign slides",
          "Keep copy punchy (one clear hook + one focal visual per slide) and place the real logo cleanly in a corner safe zone",
        ],
      },
      {
        id: "internal-tooling",
        name: "Internal Tooling",
        treePath: "/internal-tooling",
        contextHint: "Compact ops dashboards & internal tools",
        goal: "Higher information density for internal operators while keeping brand palette and typography",
        formats: ["Desktop 1440px+"],
        inheritedFromMaster: ["Colors", "Typography", "Voice rules"],
        overrides: [
          { property: "Control height", masterValue: "40–48px", layerValue: "28–32px controls", reason: "Compact density for data tables and forms" },
          { property: "Control radius", masterValue: controlRadius, layerValue: "6–8px radius", reason: "Crisp operator controls" },
        ],
        rules: ["Keep tables scannable with tabular numerals", "Use one accent for primary actions"],
        constraints: {
          controlHeight: { min: 28, max: 32 },
          controlRadius: { min: 6, max: 8 },
        },
      },
    ],
    assets,
    logos: {
      onDark: extracted.logos.onDark,
      onLight: extracted.logos.onLight,
      mark: extracted.logos.mark,
      verification: extracted.logos.verification,
    },
    images: extracted.images.slice(0, 48).map((img) => ({
      id: img.id,
      url: img.url,
      dataUri: img.dataUri,
      kind: img.kind,
      alt: img.alt,
      width: img.width,
      height: img.height,
    })),
    ...(extracted.favicons?.length
      ? {
          favicons: extracted.favicons.slice(0, 12).map((fav) => ({
            id: fav.id,
            url: fav.url,
            rel: fav.rel,
            ...(fav.sizes ? { sizes: fav.sizes } : {}),
            ...(fav.mimeType ? { mimeType: fav.mimeType } : {}),
            ...(fav.dataUri ? { dataUri: fav.dataUri } : {}),
            ...(fav.svgMarkup ? { svgMarkup: fav.svgMarkup } : {}),
          })),
        }
      : {}),
    ...(extracted.icons?.length
      ? {
          icons: extracted.icons.slice(0, 32).map((ic) => ({
            id: ic.id,
            name: ic.name,
            svgMarkup: ic.svgMarkup,
            style: ic.style,
            ...(ic.colorHex ? { colorHex: ic.colorHex } : {}),
            width: ic.width,
            height: ic.height,
          })),
        }
      : {}),
    ...(extracted.iconStyle ? { iconStyle: extracted.iconStyle } : {}),
    questions: extracted.questions.map((q) => ({ ...q })),
    constraints: extracted.constraints,
    ...(extracted.fontStylesheetUrls?.length ? { fontStylesheetUrls: extracted.fontStylesheetUrls } : {}),
    designMd: extracted.designMd,
    dtcgTokens: extracted.dtcgTokens,
  };

  if (!profile.designMd || !profile.designMd.includes("## Scoped Surfaces")) {
    profile.designMd = serializeProfileToDesignMd(profile);
  }
  return profile;
}

function isDirectAssetUrl(raw?: string): boolean {
  if (!raw) return false;
  return /\.(?:svg|png|webp|jpe?g|avif|gif)(?:[?#].*)?$/i.test(raw) || raw.startsWith("/api/brands/");
}

function formatLogoLine(
  label: string,
  logo: { surface: string; imageUrl?: string; sourceUrl?: string; svgMarkup?: string; dataUri?: string } | undefined,
  apiAssetUrl?: string
): string | null {
  if (!logo || (!logo.imageUrl && !logo.sourceUrl && !logo.svgMarkup && !logo.dataUri)) return null;
  const polarity =
    logo.surface === "dark"
      ? "for dark or saturated brand backgrounds — place directly on dark/brand surface, never inside a white box"
      : logo.surface === "light"
        ? "for light/white backgrounds — place on light surface with clear contrast"
        : "verify contrast against the target background before placing";
  const directUrl = isDirectAssetUrl(logo.imageUrl)
    ? logo.imageUrl
    : isDirectAssetUrl(logo.sourceUrl)
      ? logo.sourceUrl
      : undefined;
  const ref =
    directUrl ||
    (logo.svgMarkup || logo.dataUri ? apiAssetUrl : undefined) ||
    logo.imageUrl ||
    logo.sourceUrl ||
    "inline SVG available in the brand profile JSON";
  return `- **${label}** (${polarity}): ${ref}`;
}

function photoStyleLines(
  style: BrandSystemProfile["photoStyle"],
  clusters?: BrandSystemProfile["photoClusters"],
  guidelines?: BrandSystemProfile["visualGuidelines"]
): string[] {
  const lines: string[] = [];
  if (style) {
    if (style.summary) lines.push(style.summary, ``);
    for (const [k, v] of [
      ["Lighting", style.lighting],
      ["Color", style.color],
      ["Composition", style.composition],
      ["People", style.people],
      ["Settings", style.settings],
      ["Mood", style.mood],
    ] as const) {
      if (v) lines.push(`- **${k}:** ${v}`);
    }
    if (style.avoid.length) lines.push(`- **Avoid:** ${style.avoid.join(" · ")}`);
    if (style.generationPrompt) lines.push(`- **Image generation prompt:** ${style.generationPrompt}`);
  }
  if (guidelines?.length) {
    lines.push(``, `### Visual Guidelines (Ingested Notes & Markdown)`);
    for (const g of guidelines.slice(0, 10)) lines.push(`- ${g}`);
  }
  if (clusters?.length) {
    lines.push(``, `### Visual Style Clusters`);
    for (const c of clusters) {
      lines.push(`- **${c.name}** (\`${c.id}\`): ${c.summary}`);
      if (c.signaturePalette?.length) lines.push(`  - Signature Palette: ${c.signaturePalette.join(" · ")}`);
      if (c.mediumAndOptics) lines.push(`  - Optics & Medium: ${c.mediumAndOptics}`);
      if (c.nanoBananaPrompt) lines.push(`  - Prompt: ${c.nanoBananaPrompt}`);
      if (c.goldenReferenceIds.length) lines.push(`  - Golden References: ${c.goldenReferenceIds.join(", ")}`);
      const donts = c.antiSlopDonts?.length ? c.antiSlopDonts : c.avoid;
      if (donts.length) lines.push(`  - Avoid: ${donts.join(" · ")}`);
    }
  }
  if (lines.length) lines.push(``, `References:`);
  return lines;
}

export function serializeProfileToDesignMd(
  profile: BrandSystemProfile,
  opts: { origin?: string } = {}
): string {
  const { master, subLayers } = profile;
  const signals = master.intent.signals;
  const baseUrl = (opts.origin || "").replace(/\/+$/, "");
  const slug = encodeURIComponent(profile.id || slugifyBrandId(master.brandName));
  const logoApi = (variant: "dark" | "light" | "mark") =>
    `${baseUrl}/api/brands/${slug}/logos/${variant}.svg`;
  const primaryHex =
    master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
    master.colors[0]?.hex ??
    "";
  const headingFont = master.typography[0]?.family ?? "";
  const patternAssets = (profile.assets ?? []).filter(
    (a) => a.category === "component" && a.tags.includes("pattern")
  );
  const logoLines = [
    formatLogoLine("On-dark / brand-bar logo", profile.logos?.onDark, logoApi("dark")),
    formatLogoLine("On-light logo", profile.logos?.onLight, logoApi("light")),
    formatLogoLine("Brand mark", profile.logos?.mark, logoApi("mark")),
  ].filter((line): line is string => Boolean(line));
  const axesLine =
    signals?.axes && signals.axes.length > 0
      ? signals.axes.map((a) => `${a.left}↔${a.right} ${a.value}/5`).join(" · ")
      : "";

  const lines: string[] = [
    `---`,
    `brand: "${master.brandName.replace(/"/g, '\\"')}"`,
    `id: "${profile.id}"`,
    ...(profile.sourceUrl ? [`source: "${profile.sourceUrl}"`] : []),
    `updated_at: "${profile.updatedAt}"`,
    `generator: "qontext-design"`,
    `tokens:`,
    ...(primaryHex ? [`  primary: "${primaryHex}"`] : []),
    ...(headingFont ? [`  font_heading: "${headingFont}"`] : []),
    `  voice_tone: "${master.intent.toneKeywords.join(", ")}"`,
    ...(signals?.pronoun ? [`  pronoun: "${signals.pronoun}"`] : []),
    ...(signals?.headingCase ? [`  heading_case: "${signals.headingCase}"`] : []),
    ...(axesLine ? [`  voice_spectrum: "${axesLine}"`] : []),
    `---`,
    ``,
    `# ${master.brandName} — DESIGN.md`,
    ``,
    `> ${master.tagline}`,
    ``,
    `## Colors`,
    ...master.colors.map((c) => `- **${c.name}** (${c.role}): \`${c.hex}\` — ${c.usage}`),
    ``,
    `## Typography`,
    ...master.typography.map((t) => `- **${t.role}**: ${t.family} ${t.weight} · ${t.size}/${t.lineHeight}`),
    `- **Loadable CSS & Brand Fonts:** \`${baseUrl}/api/brands/${slug}/tokens.css\``,
    ...(profile.fontStylesheetUrls?.length
      ? profile.fontStylesheetUrls.map((href) => `- **Font stylesheet:** ${href}`)
      : []),
    ...(profile.fontAssets?.length
      ? profile.fontAssets.map((f) => `- **Self-hosted font:** \`${f.family}\` (${f.weight} ${f.style}, ${f.format}) — ${f.mediaUrl}`)
      : []),
    ``,
    `## Spacing & Radii`,
    ...master.spacing.map((s) => `- **${s.token}**: \`${s.value}\` — ${s.usage}`),
    ...(patternAssets.length
      ? [
          ``,
          `## Component & Pattern Library (${patternAssets.length})`,
          ...patternAssets.slice(0, 36).map((p) => `- **${p.title}**: ${p.description}`),
        ]
      : []),
    ...(logoLines.length ? [``, `## Brand Logo`, ...logoLines] : []),
    ...(profile.images?.length || profile.visualGuidelines?.length
      ? [
          ``,
          `## Brand Imagery`,
          ...photoStyleLines(profile.photoStyle, profile.photoClusters, profile.visualGuidelines),
          ...(profile.images ?? [])
            .filter((img) => !img.excluded && !resolveAssetDisplayTags(img, profile).includes("Off-brand"))
            .slice(0, 12)
            .map((img) => {
              const tags = resolveAssetDisplayTags(img, profile);
              const tagLabel = tags.length ? `[${tags.join(", ")}]` : `[${img.role ?? img.kind}]`;
              return `- **${tagLabel}**${img.refRole ? ` (${img.refRole} ref)` : ""}${img.goldenCandidate ? " ★" : ""}${img.subject ? ` — ${img.subject}` : img.alt ? ` — ${img.alt}` : ""}${img.width && img.height ? ` (${img.width}×${img.height})` : ""}: ${img.url}${img.referencePrompt ? `\n  - Reference prompt: ${img.referencePrompt}` : ""}`;
            }),
        ]
      : []),
    ``,
    `## Voice & Copy`,
    `- **Tone:** ${master.intent.toneKeywords.join(" · ")}`,
    ...(axesLine ? [`- **Voice spectrum:** ${axesLine}`] : []),
    ...(signals?.pronoun ? [`- **Pronoun:** ${signals.pronoun}`] : []),
    ...(signals?.headingCase ? [`- **Headings:** ${signals.headingCase}`] : []),
    ...(signals?.ctaVerbs?.length ? [`- **Top CTA verbs:** ${signals.ctaVerbs.join(" · ")}`] : []),
    ...(signals?.avoid?.length ? [`- **Avoid:** ${signals.avoid.join(" · ")}`] : []),
    ...master.intent.voiceRules.map((r) => `- ${r}`),
    ...(signals?.channelVoice && Object.keys(signals.channelVoice).length > 0
      ? [
          ``,
          `### Channel Voice Adaptations`,
          ...Object.entries(signals.channelVoice).map(
            ([ch, v]) =>
              `- **${ch}:** ${v.tone}${v.wording?.length ? ` · Wording: ${v.wording.join("; ")}` : ""}${v.avoid?.length ? ` · Avoid: ${v.avoid.join("; ")}` : ""}`
          ),
        ]
      : []),
    ...(signals?.examples?.length
      ? [
          ``,
          `### Copy Calibration (Do / Don't)`,
          ...signals.examples.slice(0, 4).map((ex) => `- **${ex.context}** — Say: "${ex.say}" · Avoid: "${ex.avoid}"`),
        ]
      : []),
    ``,
    `## Visual Craft & Anti-Slop Guidelines (Unslop, CC BY 4.0 · @heydamir)`,
    `- **Zero internal metadata leakage (critical):** NEVER print "Qontext", "Qontext CI", "Extracted CI", raw hex codes (e.g. \`#0078D6\`), border-radius specs, or font names in end-user copy, footers, badges, or disclaimers. Output must look 100% indistinguishable from the real brand's production experience.`,
    `- **Quiet chrome, one bright moment:** Keep navigation, raised surfaces, quiet hairline borders (6–10% opacity), and controls calm on the brand's neutral ramp; put visual richness into one focal moment (hero scene, product preview, or chart). Preserve the brand's actual light/dark canvas polarity.`,
    `- **4px spacing rhythm & real proportions:** Keep margins, paddings, and gaps on a 4px grid, equal sizing for equal cards, aligned columns, \`tabular-nums\` for prices/metrics, and no dead empty bands or narrow centered SaaS templates.`,
    `- **Zero AI tells:** No hue gradients on surfaces, no gradient text, no neon glows/colored shadows, no glossy blobs, no emojis as UI icons, no invented 3-column KPI strips or \`New ✨\`/\`PRO\` badges, no \`animate-pulse\` on static elements, no hype words ("supercharge", "seamless", "revolutionize", "AI-powered"), and NEVER draw clickable UI buttons onto static print, billboard, or cinema posters.`,
    `- **Layout polish:** Render wide panoramic hero banners full-width; never hide a white logo inside a white container.`,
    ``,
    `## Scoped Surfaces`,
    ...subLayers.flatMap((s) => [
      `### ${s.name} (\`${s.treePath}\`)`,
      `${s.goal}`,
      ...(s.formats?.length ? [`- Formats: ${s.formats.join(", ")}`] : []),
      ...s.overrides.map((o) => `- Override ${o.property}: ${o.layerValue} (${o.reason})`),
      ...s.rules.map((r) => `- ${r}`),
      ``,
    ]),
    `## Post-Generation Self-Check`,
    `After generating UI or visual media, visually inspect the rendered output against the tokens and reference assets above (using a VLM or screenshot check when available) before delivering:`,
    `- **Logo fidelity:** Verify the rendered logo matches the provided reference asset and surface polarity — never approximate or hallucinate logos from memory.`,
    `- **Spec fidelity:** Verify colors, corner radii, shadows, typography, and casing match the extracted tokens with no unrequested visual effects (such as extra rounding or text drop-shadows) that contradict the spec.`,
    `- **Audience & zero-leak check:** Confirm zero internal tooling names ("Qontext"), raw hex codes, radius specs, or font names appear in visible end-user text or footers, and that every word belongs exclusively to the target brand.`,
    `- **Targeted revision:** If any mismatch is detected, run one focused revision pass to fix the specific deviations before returning the final output.`,
  ];
  return lines.join("\n").trim() + "\n";
}
