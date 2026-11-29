/**
 * Shared Brand RAG indexer converting a BrandSystemProfile's structured assets,
 * labeled photos, and visual style clusters into `RagAssetInput` documents so
 * MCP (`get_brand_photos`, `retrieve_brand_assets`) and CLI (`qontext retrieve`)
 * retrieve visual context from the same Firestore Native Vector Search index.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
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

export function buildProfileRagAssets(profile: BrandSystemProfile): RagAssetInput[] {
  const out: RagAssetInput[] = [...(profile.assets ?? [])];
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
      tags: [
        "visual-cluster",
        "photo-style",
        cluster.id,
        ...(cluster.channels ?? []),
      ],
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
        (cluster.antiSlopDonts?.length || cluster.avoid.length)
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
      title: `${profile.master.brandName} Photo Style Guide`,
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
    const cluster = img.clusterId ? clustersById.get(img.clusterId) : undefined;
    const tags = [
      img.role ?? img.kind,
      ...(img.refRole ? [`${img.refRole}-ref`] : []),
      ...(img.goldenCandidate ? ["golden-reference"] : []),
      ...(img.clusterId ? [img.clusterId] : []),
      ...(img.tags ?? []),
      ...(img.anchorObjects ?? []),
    ].filter(Boolean);

    out.push({
      id: `photo-${img.id}`,
      title: img.subject || img.alt || `Brand photo ${img.id}`,
      category: "imagery",
      treePath: "/",
      contextLabel: cluster ? `Reference photo (${cluster.name})` : `Reference photo (${img.role ?? img.kind})`,
      audience: cluster?.audience ?? "content",
      channel: pickChannel(cluster?.channels),
      tags,
      description: [
        img.description || img.subject || img.alt,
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
      specCode: img.url || undefined,
    });
  }

  // Index ingested visual guideline notes / markdown snippets so both get_brand_photos and retrieve_brand_assets surface them.
  for (const [idx, note] of (profile.visualGuidelines ?? []).slice(0, 16).entries()) {
    const clean = note.trim();
    if (!clean) continue;
    out.push({
      id: `visual-guideline-${idx + 1}`,
      title: `${profile.master.brandName} Visual Guideline #${idx + 1}`,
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
