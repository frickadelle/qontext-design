/**
 * Shared Brand RAG indexer converting a BrandSystemProfile's complete Look & Feel
 * (master colors, typography/fonts, spacing/radii, logos, voice rules, scoped
 * sub-layers, structured assets, visual style clusters, labeled photos, and
 * visual guidelines) into compact `RagAssetInput` documents for Firestore Native
 * Vector Search.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { resolveAssetCategory, resolveAssetDisplayTags } from "../../apps/web/src/lib/assetTaxonomy";
import type { BrandRagService } from "../rag/service";
import type { RagAssetInput, RagChannel } from "../rag/taxonomy";

const VALID_CHANNELS = new Set<RagChannel>([
  "all",
  "web",
  "internal-app",
  "instagram",
  "linkedin",
  "tv",
  "slides",
  "email",
]);

function pickChannel(channels?: string[]): RagChannel {
  for (const ch of channels ?? []) {
    const clean = ch.toLowerCase().trim() as RagChannel;
    if (VALID_CHANNELS.has(clean)) return clean;
  }
  return "all";
}

function cssVarSlug(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "token";
}

export function buildProfileRagAssets(profile: BrandSystemProfile): RagAssetInput[] {
  const brandName = profile.master.brandName || profile.id;
  const slug = encodeURIComponent(profile.id || "brand");
  const out: RagAssetInput[] = [];

  // 1. Master Color Palette chunk (single compact doc with all hex tokens & CSS vars)
  if (profile.master.colors.length > 0) {
    const cssVars = profile.master.colors
      .map((c) => `  --brand-${cssVarSlug(c.name || c.role)}: ${c.hex}; /* ${c.role}: ${c.usage} */`)
      .join("\n");
    out.push({
      id: "master-colors",
      title: `${brandName} Brand Color Palette & Hex Tokens`,
      category: "token",
      treePath: "/",
      contextLabel: `${brandName} (Master Colors)`,
      audience: "global",
      channel: "all",
      tags: [
        "colors",
        "palette",
        "hex",
        "tokens",
        "css",
        ...profile.master.colors.map((c) => c.role.toLowerCase()),
        ...profile.master.colors.map((c) => c.hex.toLowerCase()),
      ],
      description: profile.master.colors
        .map((c) => `${c.name} (${c.role}): ${c.hex} — ${c.usage}`)
        .join("; "),
      specCode: `:root {\n${cssVars}\n}`,
    });
  }

  // 2. Master Typography & Fonts chunk (families, scale, CSS vars & loadable tokens.css path)
  if (profile.master.typography.length > 0 || profile.fontAssets?.length || profile.fontStylesheetUrls?.length) {
    const families = Array.from(
      new Set([
        ...(profile.fontAssets ?? []).map((f) => f.family),
        ...profile.master.typography.map((t) => t.family),
      ].filter(Boolean))
    );
    const headingFont = profile.fontAssets?.[0]?.family ?? profile.master.typography[0]?.family;
    const bodyFont =
      profile.master.typography.find((t) => t.role.toLowerCase().includes("body"))?.family ?? headingFont;
    out.push({
      id: "master-typography",
      title: `${brandName} Typography & Brand Fonts (${families.slice(0, 3).join(", ")})`,
      category: "token",
      treePath: "/",
      contextLabel: `${brandName} (Master Typography)`,
      audience: "global",
      channel: "all",
      tags: [
        "typography",
        "font",
        "fonts",
        "font-family",
        "type-scale",
        "css",
        ...families.map((f) => f.toLowerCase()),
      ],
      description: [
        profile.master.typography
          .map((t) => `${t.role}: ${t.family} ${t.weight} ${t.size}/${t.lineHeight}`)
          .join("; "),
        profile.fontAssets?.length
          ? `Self-hosted fonts: ${profile.fontAssets.map((f) => `${f.family} ${f.weight} (${f.format})`).join(", ")}.`
          : "",
        profile.fontStylesheetUrls?.length
          ? `Webfont stylesheets: ${profile.fontStylesheetUrls.join(", ")}.`
          : "",
        `Load exact brand fonts and tokens via /api/brands/${slug}/tokens.css.`,
      ]
        .filter(Boolean)
        .join(" "),
      specCode: [
        `/* Load fonts & brand variables: <link rel="stylesheet" href="/api/brands/${slug}/tokens.css"> */`,
        ...(profile.fontStylesheetUrls ?? []).map((href) => `@import url("${href}");`),
        `:root {`,
        ...(headingFont ? [`  --brand-font-heading: "${headingFont}", sans-serif;`] : []),
        ...(bodyFont ? [`  --brand-font-body: "${bodyFont}", sans-serif;`] : []),
        `}`,
      ].join("\n"),
    });
  }

  // 3. Master Spacing, Radii & Control Constraints chunk
  if (profile.master.spacing.length > 0 || profile.constraints) {
    const constraintNotes = [
      profile.constraints?.controlHeight
        ? `controlHeight ${profile.constraints.controlHeight.min}-${profile.constraints.controlHeight.max}px`
        : "",
      profile.constraints?.controlRadius
        ? `controlRadius ${profile.constraints.controlRadius.min}-${profile.constraints.controlRadius.max}px`
        : "",
    ].filter(Boolean);
    out.push({
      id: "master-spacing",
      title: `${brandName} Spacing, Border Radii & Geometry`,
      category: "token",
      treePath: "/",
      contextLabel: `${brandName} (Master Spacing & Radii)`,
      audience: "global",
      channel: "all",
      tags: ["spacing", "radii", "border-radius", "geometry", "layout", "constraints"],
      description: [
        ...profile.master.spacing.map((s) => `${s.token}: ${s.value} (${s.usage})`),
        ...constraintNotes,
      ].join("; "),
      specCode: `:root {\n${profile.master.spacing
        .map((s) => `  --brand-${cssVarSlug(s.token)}: ${s.value};`)
        .join("\n")}\n}`,
    });
  }

  // 4. Master Voice & Copy Rules chunk
  const intent = profile.master.intent;
  if (intent.voiceRules.length > 0 || intent.toneKeywords.length > 0) {
    const sig = intent.signals;
    out.push({
      id: "master-voice",
      title: `${brandName} Voice, Tone & Copy Guidelines`,
      category: "voice-rule",
      treePath: "/",
      contextLabel: `${brandName} (Master Voice)`,
      audience: "global",
      channel: "all",
      tags: [
        "voice",
        "tone",
        "copy",
        "writing",
        ...intent.toneKeywords.map((k) => k.toLowerCase()),
        ...(sig?.pronoun ? [sig.pronoun.toLowerCase()] : []),
      ],
      description: [
        intent.toneKeywords.length ? `Tone: ${intent.toneKeywords.join(", ")}.` : "",
        sig?.pronoun ? `Pronoun: ${sig.pronoun}.` : "",
        sig?.headingCase ? `Heading case: ${sig.headingCase}.` : "",
        sig?.ctaVerbs?.length ? `CTA verbs: ${sig.ctaVerbs.join(", ")}.` : "",
        sig?.avoid?.length ? `Avoid: ${sig.avoid.join(", ")}.` : "",
        intent.voiceRules.length ? `Rules: ${intent.voiceRules.join(" | ")}.` : "",
        sig?.channelVoice && Object.keys(sig.channelVoice).length > 0
          ? `Channel wording: ${Object.entries(sig.channelVoice)
              .map(
                ([ch, v]) =>
                  `${ch}: ${v.tone}${v.wording?.length ? ` (${v.wording.join("; ")})` : ""}${v.avoid?.length ? ` [avoid: ${v.avoid.join(", ")}]` : ""}`
              )
              .join(" | ")}.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    });
  }

  // 5. Master Logos chunk (first-class category: "logo")
  if (profile.logos?.onDark || profile.logos?.onLight || profile.logos?.mark) {
    const variants: string[] = [];
    if (profile.logos.onDark) {
      variants.push(
        `onDark (for dark/brand surfaces, never inside a white box): ${profile.logos.onDark.imageUrl || `/api/brands/${slug}/logos/dark.svg`}`
      );
    }
    if (profile.logos.onLight) {
      variants.push(
        `onLight (for light/white surfaces): ${profile.logos.onLight.imageUrl || `/api/brands/${slug}/logos/light.svg`}`
      );
    }
    if (profile.logos.mark) {
      variants.push(`mark: ${profile.logos.mark.imageUrl || `/api/brands/${slug}/logos/mark.svg`}`);
    }
    out.push({
      id: "master-logos",
      title: `${brandName} Official Logos & Surface Polarity`,
      category: "logo",
      treePath: "/",
      contextLabel: `${brandName} (Logos)`,
      audience: "global",
      channel: "all",
      tags: ["logo", "logos", "wordmark", "brand-mark", "svg", "dark", "light"],
      description: variants.join(" | "),
      specCode: variants.join("\n"),
    });
  }

  // 6. Scoped Sub-Layer Surface Rules (inherits master tokens, overrides surface rules via overrideKey)
  for (const sub of profile.subLayers ?? []) {
    out.push({
      id: `surface-${sub.id}`,
      title: `${brandName} Surface: ${sub.name}`,
      category: "layout",
      treePath: sub.treePath || "/",
      contextLabel: sub.name,
      overrideKey: "surface-rules",
      tags: ["surface", "sub-layer", sub.id, ...(sub.formats ?? [])],
      description: [
        sub.goal,
        sub.formats?.length ? `Formats: ${sub.formats.join(", ")}.` : "",
        sub.overrides.length
          ? `Overrides: ${sub.overrides.map((o) => `${o.property}=${o.layerValue} (${o.reason})`).join("; ")}.`
          : "",
        sub.rules.length ? `Rules: ${sub.rules.join(" | ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    });
  }

  // 7. Existing structured profile assets (components, patterns, etc.)
  out.push(...(profile.assets ?? []));

  const clustersById = new Map((profile.photoClusters ?? []).map((c) => [c.id, c]));

  for (const cluster of profile.photoClusters ?? []) {
    out.push({
      id: `photo-cluster-${cluster.id}`,
      title: `Visual Cluster: ${cluster.name}`,
      category: "imagery",
      treePath: "/",
      contextLabel: `Visual Style Cluster (${cluster.name})`,
      audience: cluster.audience ?? "content",
      channel: pickChannel(cluster.channels),
      tags: ["visual-cluster", "photo-style", cluster.id, ...(cluster.channels ?? [])],
      description: [
        cluster.summary,
        cluster.lighting ? `Lighting: ${cluster.lighting}.` : "",
        cluster.color ? `Color: ${cluster.color}.` : "",
        cluster.signaturePalette?.length ? `Signature palette: ${cluster.signaturePalette.join(", ")}.` : "",
        cluster.mediumAndOptics ? `Medium & optics: ${cluster.mediumAndOptics}.` : "",
        cluster.composition ? `Composition: ${cluster.composition}.` : "",
        cluster.people ? `People: ${cluster.people}.` : "",
        cluster.settings ? `Settings: ${cluster.settings}.` : "",
        cluster.mood ? `Mood: ${cluster.mood}.` : "",
        cluster.antiSlopDonts?.length || cluster.avoid.length
          ? `Avoid: ${(cluster.antiSlopDonts?.length ? cluster.antiSlopDonts : cluster.avoid).join(", ")}.`
          : "",
        cluster.goldenReferenceIds.length
          ? `Golden References: ${cluster.goldenReferenceIds.join(", ")}.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      specCode: cluster.nanoBananaPrompt || undefined,
    });
  }

  if ((!profile.photoClusters || profile.photoClusters.length === 0) && profile.photoStyle) {
    const st = profile.photoStyle;
    out.push({
      id: "photo-style-guide",
      title: `${brandName} Photo Style Guide`,
      category: "imagery",
      treePath: "/",
      contextLabel: "Brand Photo Style Guide",
      audience: "content",
      channel: "all",
      tags: ["photo-style", "imagery", ...(st.anchorSubjects ?? [])],
      description: [
        st.summary,
        st.lighting ? `Lighting: ${st.lighting}.` : "",
        st.color ? `Color: ${st.color}.` : "",
        st.composition ? `Composition: ${st.composition}.` : "",
        st.people ? `People: ${st.people}.` : "",
        st.settings ? `Settings: ${st.settings}.` : "",
        st.mood ? `Mood: ${st.mood}.` : "",
        st.avoid.length ? `Avoid: ${st.avoid.join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      specCode: st.generationPrompt || undefined,
    });
  }

  for (const img of profile.images ?? []) {
    if (img.excluded) continue;
    if (!img.subject && !img.description && !img.role && !img.alt) continue;
    const displayTags = resolveAssetDisplayTags(img, profile);
    if (displayTags.includes("Off-brand")) continue;
    const assetCategory = resolveAssetCategory(img, profile);
    const cluster = img.clusterId ? clustersById.get(img.clusterId) : undefined;
    const tags = Array.from(
      new Set(
        [
          assetCategory,
          img.role ?? img.kind,
          ...(img.refRole ? [`${img.refRole}-ref`] : []),
          ...(img.goldenCandidate ? ["golden-reference"] : []),
          ...(img.clusterId ? [img.clusterId] : []),
          ...displayTags,
          ...displayTags.map((t) => t.toLowerCase()),
          ...(img.anchorObjects ?? []),
        ].filter(Boolean)
      )
    );

    out.push({
      id: `photo-${img.id}`,
      title: img.subject || img.alt || `Brand photo ${img.id}`,
      category: "imagery",
      treePath: "/",
      contextLabel: cluster ? `Reference photo (${cluster.name})` : `Asset (${displayTags.join(", ") || img.role || img.kind})`,
      audience: cluster?.audience ?? "content",
      channel: pickChannel(cluster?.channels),
      tags,
      description: [
        img.description || img.subject || img.alt,
        displayTags.length ? `Design-system placement tags: ${displayTags.join(", ")}.` : "",
        img.referencePrompt ? `Reference prompt: ${img.referencePrompt}` : "",
        img.cameraAndOptics ? `Camera & optics: ${img.cameraAndOptics}.` : "",
        img.anchorObjects?.length ? `Anchor objects: ${img.anchorObjects.join(", ")}.` : "",
        img.lighting ? `Lighting: ${img.lighting}.` : "",
        img.colorMood ? `Color mood: ${img.colorMood}.` : "",
        img.composition ? `Composition: ${img.composition}.` : "",
        img.peopleAndPose ? `People: ${img.peopleAndPose}.` : "",
        img.setting ? `Setting: ${img.setting}.` : "",
        img.useFor?.length ? `Use for: ${img.useFor.join(", ")}.` : "",
        img.url ? `Reference URL: ${img.url}` : "",
      ]
        .filter(Boolean)
        .join(" "),
      gcsUri: img.gcsUri ?? img.url,
      specCode: img.referencePrompt || img.url || undefined,
    });
  }

  for (const [idx, note] of (profile.visualGuidelines ?? []).slice(0, 16).entries()) {
    const clean = note.trim();
    if (!clean) continue;
    out.push({
      id: `visual-guideline-${idx + 1}`,
      title: `${brandName} Visual Guideline #${idx + 1}`,
      category: "imagery",
      treePath: "/",
      contextLabel: "Brand Visual Guideline (Note/MD)",
      audience: "content",
      channel: "all",
      tags: ["guideline", "visual-guideline", "imagery", "note"],
      description: clean,
    });
  }

  return out;
}

export async function indexBrandProfileInRag(
  rag: BrandRagService,
  profile: BrandSystemProfile,
  overrideKey?: string
): Promise<void> {
  const assets = buildProfileRagAssets(profile).slice(0, 200);
  if (assets.length === 0) return;
  try {
    await rag.index({ companyId: profile.id, assets }, overrideKey);
  } catch {
    // Non-fatal: brand persistence succeeds even if embedding fails transiently.
  }
}
