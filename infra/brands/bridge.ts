import type { ExtractedBrandData } from "../../packages/schema/src/index";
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

/**
 * Converts services/extractor's ExtractedBrandData directly into the unified
 * BrandSystemProfile consumed by apps/web, infra/rag, and packages/agent-kit.
 */
export function extractedToBrandProfile(
  extracted: ExtractedBrandData,
  opts: { id?: string; track?: OnboardingTrack; brandName?: string } = {}
): BrandSystemProfile {
  const brandName = (opts.brandName?.trim() || extracted.brandName || extracted.domain || "Brand").trim();
  const id = slugifyBrandId(opts.id || brandName || extracted.domain);
  const radii = extracted.spacing.borderRadii.length ? extracted.spacing.borderRadii : ["8px"];
  const baseUnit = extracted.spacing.baseUnitPx || 4;
  const primaryColor = extracted.colors.find((c) => c.role === "primary") ?? extracted.colors[0];
  const bgColor = extracted.colors.find((c) => c.role === "background") ?? extracted.colors[1];
  const primaryBtn = extracted.buttons[0];

  const contextTree: BrandTreeNode[] = [
    {
      id: "node-root",
      label: `${brandName} (Master)`,
      path: "/",
      kind: "root",
      contextHint: `Extracted from ${extracted.domain}`,
      children: [
        {
          id: "node-customer",
          label: "Customer Web",
          path: "/customer-web",
          kind: "domain",
          contextHint: `Live site: ${extracted.domain}`,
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
        toneKeywords: ["Direct", "Confident", "Clear"],
        signals: {
          pronoun: "You-focused",
          headingCase: "Sentence case",
          ctaVerbs: ctaVerbs.length > 0 ? ctaVerbs : ["Start", "Explore", "Compare", "Continue"],
          avoid: ["Exclamation marks", "Generic filler", "Off-palette hexes"],
        },
        voiceRules: [
          "Avoid exclamation marks in interface labels and buttons",
          "Use sentence case for headings, tabs, and actions",
          "Lead with concrete product facts instead of filler adjectives",
        ],
      },
      colors: extracted.colors.slice(0, 8).map((c, idx) => ({
        name: c.role.charAt(0).toUpperCase() + c.role.slice(1) + (idx > 0 && extracted.colors.slice(0, idx).some((x) => x.role === c.role) ? ` ${idx + 1}` : ""),
        role: c.role,
        hex: c.hex,
        usage: c.sampleUsage || `${c.role} (${c.occurrences} occurrences)`,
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
        { token: "control-radius", value: radii[0], usage: "Buttons and inputs" },
        ...(radii[1] ? [{ token: "card-radius", value: radii[1], usage: "Cards and panels" }] : []),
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
                masterValue: radii[0],
                layerValue: `${extracted.constraints.controlRadius.min}–${extracted.constraints.controlRadius.max}px radius`,
                reason: "Measured from live interactive controls",
              }]
            : []),
        ],
        rules: [
          `Preserve ${primaryColor?.hex ?? "brand primary"} for primary actions only`,
          `Keep surfaces aligned with ${bgColor?.hex ?? "extracted background"}`,
        ],
        constraints: extracted.constraints,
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
          { property: "Control radius", masterValue: radii[0], layerValue: "6–8px radius", reason: "Crisp operator controls" },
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
    },
    images: extracted.images.slice(0, 8).map((img) => ({
      id: img.id,
      url: img.url,
      dataUri: img.dataUri,
      kind: img.kind,
      alt: img.alt,
    })),
    questions: extracted.questions.map((q) => ({ ...q })),
    constraints: extracted.constraints,
    designMd: extracted.designMd,
    dtcgTokens: extracted.dtcgTokens,
  };

  if (!profile.designMd) {
    profile.designMd = serializeProfileToDesignMd(profile);
  }
  return profile;
}

export function serializeProfileToDesignMd(profile: BrandSystemProfile): string {
  const { master, subLayers } = profile;
  const signals = master.intent.signals;
  const primaryHex =
    master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
    master.colors[0]?.hex ??
    "";
  const headingFont = master.typography[0]?.family ?? "";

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
    ``,
    `## Spacing & Radii`,
    ...master.spacing.map((s) => `- **${s.token}**: \`${s.value}\` — ${s.usage}`),
    ``,
    `## Voice & Copy`,
    `- **Tone:** ${master.intent.toneKeywords.join(" · ")}`,
    ...(signals?.pronoun ? [`- **Pronoun:** ${signals.pronoun}`] : []),
    ...(signals?.headingCase ? [`- **Headings:** ${signals.headingCase}`] : []),
    ...(signals?.ctaVerbs?.length ? [`- **Top CTA verbs:** ${signals.ctaVerbs.join(" · ")}`] : []),
    ...(signals?.avoid?.length ? [`- **Avoid:** ${signals.avoid.join(" · ")}`] : []),
    ...master.intent.voiceRules.map((r) => `- ${r}`),
    ``,
    `## Scoped Surfaces`,
    ...subLayers.flatMap((s) => [
      `### ${s.name} (\`${s.treePath}\`)`,
      `${s.goal}`,
      ...s.overrides.map((o) => `- Override ${o.property}: ${o.layerValue} (${o.reason})`),
      ...s.rules.map((r) => `- ${r}`),
      ``,
    ]),
  ];
  return lines.join("\n").trim() + "\n";
}
