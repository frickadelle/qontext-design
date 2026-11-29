/**
 * Incremental Map-Reduce Photo Context pipeline:
 * 1) Map pass (batches of 10 unlabeled raster photos): Gemini Vision labels each
 *    photo (role, referenceScore, goldenCandidate, anchorObjects, lighting,
 *    colorMood, composition, peopleAndPose, setting, useFor, caution).
 * 2) Reduce pass (inline for <= 10 first-time photos; separate synthesis call for
 *    multi-batch / incremental dumps): separates distinct visual worlds into
 *    `photoClusters` (each with 2-4 Golden References, art-direction DNA,
 *    Nano Banana prompt, and video directives) while preserving manual overrides.
 */
import type {
  BrandImageAsset,
  BrandPhotoCluster,
  BrandPhotoRole,
  BrandPhotoStyle,
  BrandSystemProfile,
  BrandVideoDirectives,
} from "../../apps/web/src/types/brandSystem";
import { CANONICAL_TAGS, normalizeVisionAssetTags } from "../../apps/web/src/lib/assetTaxonomy";
import type { GeminiClient } from "../ai/gemini";
import type { GcsAssetStore } from "../storage/gcs";

const ROLES: BrandPhotoRole[] = ["product", "lifestyle", "people", "environment", "texture", "ui", "other"];
const AUDIENCES = ["global", "external", "internal", "content"] as const;
const VISION_MIME = /^data:(image\/(?:png|jpe?g|webp|heic|heif));base64,(.+)$/i;
const RASTER_CONTENT_TYPE = /^image\/(png|jpe?g|webp|heic|heif)/i;
const BATCH_SIZE = 6;
const MAX_BATCHES = 12;
const MAX_FETCH_BYTES = 6 * 1024 * 1024;

export interface AnalyzeBrandPhotosOptions {
  assetStore?: GcsAssetStore;
  fetchImpl?: typeof fetch;
  batchSize?: number;
  /** Concise brand visual guideline hints from ingested notes / markdown files. */
  guidelineHints?: string[];
  /** Re-run cluster synthesis when guidelines changed even if photos are already labeled. */
  forceReduce?: boolean;
  /** Skip the secondary cross-library cluster Reduce pass for fast incremental single-asset uploads. */
  skipReduce?: boolean;
}

const CANONICAL_TAG_LIST = CANONICAL_TAGS.join("|");

const MAP_SYSTEM_INSTRUCTION = [
  "You are a senior design-system librarian, commercial photographer, and brand art director. You get numbered visual assets scraped from or uploaded to one company's design system.",
  `Return ONLY valid JSON: {"photos":[{"index":0,"role":"product|lifestyle|people|environment|texture|ui|other","offBrand":false,"referenceScore":8,"goldenCandidate":true,"duplicateOrSimilarTo":null,"subject":"...","description":"...","referencePrompt":"...","cameraAndOptics":"...","anchorObjects":["..."],"lighting":"...","colorMood":"...","composition":"...","peopleAndPose":"...","setting":"...","useFor":["..."],"caution":"","tags":["${CANONICAL_TAG_LIST}"]}],`,
  '"clusters":[{"id":"editorial-lifestyle","name":"Editorial Lifestyle","summary":"...","audience":"external|content|internal|global","channels":["web","instagram","slides"],"goldenReferenceIds":["img-1"],"productReferenceIds":["img-1"],"styleReferenceIds":["img-2"],"signaturePalette":["#112233","#F5F4F0"],"mediumAndOptics":"35mm natural daylight documentary photography, honest grain","antiSlopDonts":["no studio flash","no CGI glow"],"lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"nanoBananaPrompt":"...","videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}],',
  '"style":{"summary":"...","lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"generationPrompt":"...","recurringSimilarities":[{"pattern":"...","evidence":"..."}],"anchorSubjects":["..."],"videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}}',
  `- REVERSE-ENGINEERED REFERENCE PROMPT (CRITICAL): For EVERY photo, write "referencePrompt" (2-3 dense, self-contained sentences, 35-85 words) that reverse-engineers this exact image so ANY image or video generator (Nano Banana, Flux, Midjourney, Higgsfield, Veo) can recreate its exact visual look. Specify: shot type & camera angle, focal length/depth of field, concrete subject & materials/surfaces/colors, lighting direction & quality, color grading & contrast, and environment/background. Keep it grounded and photographic — NEVER use AI-slop buzzwords ("epic", "cinematic", "ultra-detailed", "hyperrealistic", "HDR", "masterpiece", "8k").`,
  `- Fill "cameraAndOptics" with concise camera/lens/medium specs (e.g. "Low-angle 35mm commercial DSLR, f/4 crisp depth of field, subtle natural grain").`,
  `- STRICT DESIGN-SYSTEM TAG VOCABULARY: For each asset's "tags", pick 1-2 tags ONLY from [${CANONICAL_TAGS.map((t) => `"${t}"`).join(", ")}]. NEVER invent freeform descriptive hashtags (no "candid", "night", "film grain", "celebration", "flashy photography", "team", "car", "lake", etc.).`,
  '- Ask where this asset genuinely fits in the company website / design system: wide landing-page key visual -> "Hero"; physical product/vehicle/hardware reference -> "Product"; brand lifestyle/mood photography -> "Editorial"; social ad/post creative -> "Social"; brand wordmark/mark -> "Logo"; square browser/app icon -> "Favicon"; UI glyph/pictogram -> "Icon"; custom vector/3D graphic -> "Illustration"; surface texture/pattern/gradient -> "Background"; app/web screen capture -> "UI"; button/CTA/pill component specimen -> "Button".',
  '- OFF-BRAND GATE: If an uploaded image clearly does NOT belong in a company design system (e.g. casual personal night-out photo, party snapshot, random selfie, unrelated meme, low-res snapshot), set "offBrand": true, "tags": ["Off-brand"], "referenceScore": 1, "goldenCandidate": false, and explain briefly in "caution".',
  "- Separate distinct visual worlds into distinct clusters (e.g. editorial lifestyle vs. studio product cutouts vs. B2B) so studio cutouts, UI screenshots, and low-res UGC selfies NEVER pollute lifestyle generation prompts.",
  "- Separate productReferenceIds (exact physical product/vehicle/hardware anchors — generators use max 1 to avoid blended Frankenstein geometry) from styleReferenceIds (2-3 lighting, framing, color-grading, and environment references).",
  "- Include 3-5 concrete #RRGGBB hex codes in signaturePalette, concise lens/lighting optics in mediumAndOptics, and concrete brand rules in antiSlopDonts.",
  "- Anti-AI-slop rule for nanoBananaPrompt: NEVER use buzzwords like 'epic', 'cinematic', 'dramatic storm', 'lens flare', 'ultra-detailed', 'hyperrealistic', or 'HDR'. Use grounded documentary photography terms (honest natural daylight, focal length, concrete materials, real framing).",
  "- If brand visual guidelines are provided, strictly enforce every rule and hex color in clusters, signaturePalette, and antiSlopDonts.",
  "- referenceScore: 1-10 suitability as a style reference; goldenCandidate: true only for top 2-4 photos per cluster.",
  "- Use the photo id provided in the prompt for goldenReferenceIds, productReferenceIds, styleReferenceIds, and duplicateOrSimilarTo.",
].join("\n");

/** Vision-only per-asset reverse-prompting & categorization prompt for multi-batch & incremental uploads. */
const FAST_MAP_SYSTEM_INSTRUCTION = [
  "You are a senior design-system librarian, commercial photographer, and brand art director. You get numbered visual assets scraped from or uploaded to one company's design system.",
  `Return ONLY valid JSON: {"photos":[{"index":0,"role":"product|lifestyle|people|environment|texture|ui|other","offBrand":false,"referenceScore":8,"goldenCandidate":true,"subject":"Concise 4-8 word title","description":"1 short sentence","referencePrompt":"2-3 dense sentences reverse-engineering this image as a reusable recreation prompt for any image/video model (shot type, camera angle, lens/DOF, subject & materials, lighting direction, color grading, setting)","cameraAndOptics":"e.g. 35mm commercial daylight, f/4 sharp focus","anchorObjects":["key product/object"],"lighting":"concise lighting","colorMood":"concise color palette/grade","composition":"framing & angle","setting":"environment","caution":"","tags":["${CANONICAL_TAG_LIST}"]}]}`,
  `- REVERSE-ENGINEERED REFERENCE PROMPT (CRITICAL): Make "referencePrompt" concrete, model-agnostic, and reusable across Nano Banana, Flux, Midjourney, Higgsfield, and Veo. NEVER use AI-slop buzzwords ("epic", "cinematic", "hyperrealistic", "HDR", "ultra-detailed", "8k").`,
  `- STRICT DESIGN-SYSTEM TAG VOCABULARY: For each asset's "tags", pick 1-2 tags ONLY from [${CANONICAL_TAGS.map((t) => `"${t}"`).join(", ")}]. NEVER invent freeform descriptive hashtags (no "candid", "night", "film grain", "celebration", "flashy photography", "team", "car", "lake", etc.).`,
  '- Ask where this asset genuinely fits in the company website / design system: wide landing-page key visual -> "Hero"; physical product/vehicle/hardware reference -> "Product"; brand lifestyle/mood photography -> "Editorial"; social ad/post creative -> "Social"; brand wordmark/mark -> "Logo"; square browser/app icon -> "Favicon"; UI glyph/pictogram -> "Icon"; custom vector/3D graphic -> "Illustration"; surface texture/pattern/gradient -> "Background"; app/web screen capture -> "UI"; button/CTA/pill component specimen -> "Button".',
  '- OFF-BRAND GATE: If an uploaded image clearly does NOT belong in a company design system (e.g. casual personal night-out photo, party snapshot, random vertical selfie, unrelated meme, low-res snapshot), set "offBrand": true, "tags": ["Off-brand"], "referenceScore": 1, "goldenCandidate": false, and explain briefly in "caution".',
].join("\n");

const REDUCE_SYSTEM_INSTRUCTION = [
  "You are a senior brand art director synthesizing visual clusters across a brand's full labeled photo library.",
  'Return ONLY valid JSON: {"clusters":[{"id":"...","name":"...","summary":"...","audience":"external|content|internal|global","channels":["web","instagram"],"goldenReferenceIds":["id-1","id-2"],"productReferenceIds":["id-1"],"styleReferenceIds":["id-2"],"signaturePalette":["#112233","#F5F4F0"],"mediumAndOptics":"35mm documentary daylight, tactile natural grain","antiSlopDonts":["no studio flash"],"lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"nanoBananaPrompt":"...","videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}],',
  '"assignments":[{"id":"img-1","clusterId":"editorial-lifestyle","goldenCandidate":true,"excluded":false}],',
  '"style":{"summary":"...","lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"generationPrompt":"...","recurringSimilarities":[{"pattern":"...","evidence":"..."}],"anchorSubjects":["..."],"videoDirectives":{"cameraMotion":"...","pacing":"...","transitions":"...","avoid":"..."}}}',
  "- Separate productReferenceIds (exact product/object geometry anchors) from styleReferenceIds (lighting/mood/environment refs). Pick only 2-4 diverse Golden Reference IDs per cluster.",
  "- Include 3-5 concrete #RRGGBB hex codes in signaturePalette, concise lens/optics in mediumAndOptics, and specific rules in antiSlopDonts.",
  "- Anti-AI-slop rule: NEVER use 'epic', 'cinematic', 'dramatic storm', 'lens flare', 'HDR', or 'hyperrealistic' in nanoBananaPrompt. Enforce grounded natural daylight and concrete photographic specs.",
  "- If brand visual guidelines are provided, strictly reflect them in signaturePalette, antiSlopDonts, avoid, and nanoBananaPrompt.",
  "- Mark UI screenshots, low-res UGC selfies, and near-duplicates as excluded=true or goldenCandidate=false.",
].join("\n");

export function isSafePublicImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^\[?(fe80|fc|fd)/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isSvgImage(img: BrandImageAsset): boolean {
  return Boolean(img.dataUri?.toLowerCase().startsWith("data:image/svg")) || /\.svg(?:\?.*)?$/i.test(img.url || "");
}

async function resolveImageInlineData(
  img: BrandImageAsset,
  opts: AnalyzeBrandPhotosOptions
): Promise<{ mimeType: string; data: string } | null> {
  const inline = img.dataUri?.match(VISION_MIME);
  if (inline) return { mimeType: inline[1].toLowerCase(), data: inline[2] };

  if (img.gcsUri && opts.assetStore) {
    const stored = await opts.assetStore.getObject(img.gcsUri);
    if (stored && RASTER_CONTENT_TYPE.test(stored.contentType) && stored.data.byteLength <= MAX_FETCH_BYTES) {
      return {
        mimeType: stored.contentType.split(";")[0].trim().toLowerCase(),
        data: Buffer.from(stored.data).toString("base64"),
      };
    }
  }

  if (img.url && isSafePublicImageUrl(img.url)) {
    const fetchFn = opts.fetchImpl ?? fetch;
    try {
      const res = await fetchFn(img.url, {
        headers: { Accept: "image/webp,image/jpeg,image/png,image/*;q=0.8" },
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) return null;
      const contentType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (!RASTER_CONTENT_TYPE.test(contentType)) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_FETCH_BYTES) return null;
      return { mimeType: contentType, data: Buffer.from(buf).toString("base64") };
    } catch {
      return null;
    }
  }

  return null;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function str(value: unknown, max = 400): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function strList(value: unknown, maxItems = 8, maxLen = 80): string[] {
  return Array.isArray(value) ? value.map((v) => str(v, maxLen)).filter(Boolean).slice(0, maxItems) : [];
}

function slugId(raw: string, fallback: string): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  return s || fallback;
}

function parseVideoDirectives(raw: unknown): BrandVideoDirectives | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const vd: BrandVideoDirectives = {
    cameraMotion: str(r.cameraMotion, 240),
    pacing: str(r.pacing, 200),
    transitions: str(r.transitions, 200),
    avoid: str(r.avoid, 240),
  };
  return vd.cameraMotion || vd.pacing ? vd : undefined;
}

function parseStyle(raw: unknown): BrandPhotoStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const sims = Array.isArray(r.recurringSimilarities)
    ? r.recurringSimilarities
        .map((s) => {
          const row = s as Record<string, unknown>;
          const pattern = str(row?.pattern, 120);
          const evidence = str(row?.evidence, 240);
          return pattern ? { pattern, evidence } : null;
        })
        .filter((x): x is { pattern: string; evidence: string } => Boolean(x))
        .slice(0, 8)
    : undefined;
  const style: BrandPhotoStyle = {
    summary: str(r.summary),
    lighting: str(r.lighting),
    color: str(r.color),
    composition: str(r.composition),
    people: str(r.people),
    settings: str(r.settings),
    mood: str(r.mood),
    avoid: strList(r.avoid, 8, 120),
    generationPrompt: str(r.generationPrompt, 1200),
    ...(sims?.length ? { recurringSimilarities: sims } : {}),
    ...(Array.isArray(r.anchorSubjects) && r.anchorSubjects.length ? { anchorSubjects: strList(r.anchorSubjects, 8, 80) } : {}),
    ...(parseVideoDirectives(r.videoDirectives) ? { videoDirectives: parseVideoDirectives(r.videoDirectives) } : {}),
  };
  return style.summary || style.generationPrompt ? style : undefined;
}

function parseHexList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const m = item.trim().match(/^#?[0-9a-fA-F]{6}$/);
    if (m) out.push(`#${item.trim().replace(/^#/, "").toUpperCase()}`);
  }
  return Array.from(new Set(out)).slice(0, 6);
}

function parseClusters(raw: unknown, validIds: Set<string>, excludedIds: Set<string>): BrandPhotoCluster[] {
  if (!Array.isArray(raw)) return [];
  const out: BrandPhotoCluster[] = [];
  for (let idx = 0; idx < raw.length && out.length < 6; idx++) {
    const r = raw[idx] as Record<string, unknown>;
    if (!r || typeof r !== "object") continue;
    const name = str(r.name, 80);
    const id = slugId(str(r.id, 60) || name, `cluster-${idx + 1}`);
    const golden = strList(r.goldenReferenceIds, 6, 80).filter(
      (gid) => (!validIds.size || validIds.has(gid)) && !excludedIds.has(gid)
    );
    const productRefs = strList(r.productReferenceIds, 4, 80).filter(
      (gid) => (!validIds.size || validIds.has(gid)) && !excludedIds.has(gid)
    );
    const styleRefs = strList(r.styleReferenceIds, 4, 80).filter(
      (gid) => (!validIds.size || validIds.has(gid)) && !excludedIds.has(gid)
    );
    const signaturePalette = parseHexList(r.signaturePalette);
    const mediumAndOptics = str(r.mediumAndOptics, 240);
    const avoid = strList(r.avoid, 8, 120);
    const antiSlopDonts = strList(r.antiSlopDonts, 8, 120);
    const cluster: BrandPhotoCluster = {
      id,
      name: name || id,
      summary: str(r.summary),
      audience: pick(r.audience, AUDIENCES, "content"),
      channels: strList(r.channels, 6, 30),
      goldenReferenceIds: golden,
      ...(productRefs.length ? { productReferenceIds: productRefs } : {}),
      ...(styleRefs.length ? { styleReferenceIds: styleRefs } : {}),
      ...(signaturePalette.length ? { signaturePalette } : {}),
      ...(mediumAndOptics ? { mediumAndOptics } : {}),
      ...(antiSlopDonts.length ? { antiSlopDonts } : avoid.length ? { antiSlopDonts: avoid } : {}),
      lighting: str(r.lighting),
      color: str(r.color),
      composition: str(r.composition),
      people: str(r.people),
      settings: str(r.settings),
      mood: str(r.mood),
      avoid: avoid.length ? avoid : antiSlopDonts,
      nanoBananaPrompt: str(r.nanoBananaPrompt || r.generationPrompt, 1200),
      ...(parseVideoDirectives(r.videoDirectives) ? { videoDirectives: parseVideoDirectives(r.videoDirectives) } : {}),
    };
    if (cluster.summary || cluster.nanoBananaPrompt) out.push(cluster);
  }
  return out;
}

function applyPhotoRow(base: BrandImageAsset, row: Record<string, unknown>): BrandImageAsset {
  const scoreRaw = Number(row.referenceScore);
  const referenceScore = Number.isFinite(scoreRaw) ? Math.min(10, Math.max(1, Math.round(scoreRaw))) : base.referenceScore;
  const role = pick(row.role, ROLES, "other");
  const anchorObjects = strList(row.anchorObjects, 8, 60);
  const useFor = strList(row.useFor, 6, 60);
  const dup = str(row.duplicateOrSimilarTo, 80);
  const isOffBrand = row.offBrand === true;
  const canonicalTags = normalizeVisionAssetTags({
    rawTags: Array.isArray(row.tags) ? row.tags : [],
    role,
    kind: base.kind,
    alt: base.alt,
    offBrand: isOffBrand,
    referenceScore,
  });
  const autoExcluded = canonicalTags.includes("Off-brand") && !base.refRole;

  return {
    ...base,
    role,
    subject: str(row.subject, 160),
    description: str(row.description),
    tags: canonicalTags,
    ...(referenceScore !== undefined ? { referenceScore } : {}),
    ...(autoExcluded
      ? { excluded: true, goldenCandidate: false }
      : typeof row.goldenCandidate === "boolean"
        ? { goldenCandidate: row.goldenCandidate }
        : {}),
    ...(dup ? { duplicateOrSimilarTo: dup } : {}),
    ...(anchorObjects.length ? { anchorObjects } : {}),
    ...(str(row.referencePrompt, 700) ? { referencePrompt: str(row.referencePrompt, 700) } : {}),
    ...(str(row.cameraAndOptics, 200) ? { cameraAndOptics: str(row.cameraAndOptics, 200) } : {}),
    ...(str(row.lighting, 200) ? { lighting: str(row.lighting, 200) } : {}),
    ...(str(row.colorMood, 200) ? { colorMood: str(row.colorMood, 200) } : {}),
    ...(str(row.composition, 200) ? { composition: str(row.composition, 200) } : {}),
    ...(str(row.peopleAndPose, 200) ? { peopleAndPose: str(row.peopleAndPose, 200) } : {}),
    ...(str(row.setting, 200) ? { setting: str(row.setting, 200) } : {}),
    ...(useFor.length ? { useFor } : {}),
    ...(str(row.caution, 200) ? { caution: str(row.caution, 200) } : {}),
  };
}

function synthesizeFallbackClusters(
  labeled: BrandImageAsset[],
  profile: BrandSystemProfile
): { clusters: BrandPhotoCluster[]; style?: BrandPhotoStyle } {
  const brandName = profile.master.brandName;
  const brandPalette = parseHexList((profile.master.colors ?? []).map((c) => c.hex)).slice(0, 4);
  const usable = labeled.filter((img) => !img.excluded && img.role !== "ui" && (img.referenceScore ?? 6) >= 5);
  if (usable.length === 0) return { clusters: [] };

  const byScore = (a: BrandImageAsset, b: BrandImageAsset) =>
    (b.referenceScore ?? 5) - (a.referenceScore ?? 5);

  const lifestyle = usable.filter((i) => i.refRole !== "product" && (i.role === "lifestyle" || i.role === "environment")).sort(byScore);
  const products = usable.filter((i) => i.refRole === "product" || i.role === "product").sort(byScore);
  const people = usable.filter((i) => i.refRole !== "product" && i.role === "people").sort(byScore);

  const clusters: BrandPhotoCluster[] = [];
  if (lifestyle.length > 0) {
    const styleRefs = lifestyle.slice(0, 3).map((i) => i.id);
    const prodRefs = products.slice(0, 1).map((i) => i.id);
    const lights = lifestyle.map((i) => i.lighting).filter(Boolean).slice(0, 2).join("; ");
    const colors = lifestyle.map((i) => i.colorMood).filter(Boolean).slice(0, 2).join("; ");
    const settings = lifestyle.map((i) => i.setting).filter(Boolean).slice(0, 2).join(", ");
    clusters.push({
      id: "editorial-lifestyle",
      name: "Editorial Lifestyle",
      summary: `Natural outdoor and real-life ${brandName} scenes with grounded daylight and approachable people.`,
      audience: "content",
      channels: ["web", "instagram", "slides"],
      goldenReferenceIds: styleRefs,
      ...(prodRefs.length ? { productReferenceIds: prodRefs } : {}),
      styleReferenceIds: styleRefs,
      ...(brandPalette.length ? { signaturePalette: brandPalette } : {}),
      mediumAndOptics: "35mm–50mm documentary daylight editorial photography, natural depth of field",
      antiSlopDonts: ["isolated studio cutouts", "low-res UGC selfies", "artificial HDR glow"],
      lighting: lights || "Natural outdoor daylight with soft directional shadows",
      color: colors || "Warm neutral earth tones and natural skin tones",
      composition: "Grounded 35mm–50mm editorial framing with negative space for headlines",
      people: lifestyle.map((i) => i.peopleAndPose).find(Boolean) || "Authentic, approachable adults in everyday clothing",
      settings: settings || "Real-world roads, architecture, and nature",
      mood: "Effortless, trustworthy, authentic",
      avoid: ["isolated studio cutouts", "low-res UGC selfies", "artificial HDR glow"],
      nanoBananaPrompt: `Documentary editorial photograph for ${brandName}. ${lights || "Honest natural daylight"}, ${colors || "warm neutral palette"}, shot on 50mm lens in ${settings || "real-world surroundings"}, authentic candid posture, zero CGI gloss.`,
    });
  }

  if (products.length > 0) {
    const prodRefs = products.slice(0, 2).map((i) => i.id);
    clusters.push({
      id: "product-catalog",
      name: "Product & Hardware Catalog",
      summary: `Clean isolated ${brandName} product views preserving exact geometry and surface finish.`,
      audience: "external",
      channels: ["web", "slides"],
      goldenReferenceIds: prodRefs,
      productReferenceIds: prodRefs.slice(0, 1),
      styleReferenceIds: prodRefs,
      ...(brandPalette.length ? { signaturePalette: brandPalette } : {}),
      mediumAndOptics: "85mm commercial product optics, crisp surface detail, even neutral lighting",
      antiSlopDonts: ["blended product geometry", "cluttered backgrounds", "exaggerated lens flares"],
      lighting: products[0].lighting || "Even neutral commercial lighting",
      color: products[0].colorMood || "True-to-life product finish on neutral background",
      composition: products[0].composition || "Clean three-quarter or side profile view",
      people: "None",
      settings: products[0].setting || "Clean neutral studio or minimal backdrop",
      mood: "Clear, precise, reliable",
      avoid: ["blended product geometry", "cluttered backgrounds", "exaggerated lens flares"],
      nanoBananaPrompt: `Clean commercial product photograph for ${brandName}, true-to-life geometry matching the single product reference, even neutral lighting, sharp material detail, uncluttered background.`,
    });
  }

  if (people.length > 0) {
    const peopleRefs = people.slice(0, 3).map((i) => i.id);
    clusters.push({
      id: "people-portraits",
      name: "People & Stories",
      summary: `Candid ${brandName} portraits and human interactions in natural light.`,
      audience: "content",
      channels: ["instagram", "linkedin", "web"],
      goldenReferenceIds: peopleRefs,
      styleReferenceIds: peopleRefs,
      ...(brandPalette.length ? { signaturePalette: brandPalette } : {}),
      mediumAndOptics: "50mm portrait optics, shallow natural depth of field, honest skin texture",
      antiSlopDonts: ["stiff stock poses", "harsh on-camera flash"],
      lighting: people[0].lighting || "Soft natural daylight",
      color: people[0].colorMood || "Warm, natural skin tones",
      composition: people[0].composition || "Medium close-up with natural depth of field",
      people: people[0].peopleAndPose || "Genuine smiles and relaxed posture",
      settings: people[0].setting || "Real-world interior or outdoor setting",
      mood: "Warm, human, unscripted",
      avoid: ["stiff stock poses", "harsh on-camera flash"],
      nanoBananaPrompt: `Authentic candid portrait for ${brandName} in natural daylight, natural skin tones, relaxed genuine expression, 50mm shallow depth of field.`,
    });
  }

  const lead = clusters[0];
  const style: BrandPhotoStyle | undefined = lead
    ? {
        summary: lead.summary,
        lighting: lead.lighting,
        color: lead.color,
        composition: lead.composition,
        people: lead.people,
        settings: lead.settings,
        mood: lead.mood,
        avoid: lead.avoid,
        generationPrompt: lead.nanoBananaPrompt,
      }
    : undefined;

  return { clusters, style };
}

function formatGuidelineBlock(hints: string[]): string {
  if (hints.length === 0) return "";
  return `\nBrand visual guidelines (MUST enforce in clusters, signaturePalette, and antiSlopDonts):\n${hints
    .slice(0, 10)
    .map((h) => `- ${h.slice(0, 300)}`)
    .join("\n")}`;
}

/**
 * Incrementally labels unlabeled raster photos in batches and synthesizes separated
 * visual style clusters + photoStyle. Never throws; routine PUT saves cost zero calls.
 */
export async function analyzeBrandPhotos(
  profile: BrandSystemProfile,
  gemini: GeminiClient | undefined,
  overrideKey?: string,
  opts: AnalyzeBrandPhotosOptions = {}
): Promise<BrandSystemProfile> {
  if (!gemini || (!gemini.isConfigured() && !overrideKey?.trim())) return profile;
  const images = profile.images ?? [];
  const batchSize = Math.max(1, Math.min(12, opts.batchSize ?? BATCH_SIZE));
  const guidelineHints = (opts.guidelineHints ?? profile.visualGuidelines ?? []).filter(Boolean);
  const guidelineBlock = formatGuidelineBlock(guidelineHints);

  const unlabeledIndices = images
    .map((img, i) => ({ img, i }))
    .filter(({ img }) => !img.excluded && !isSvgImage(img) && !img.role);

  const alreadyLabeledCount = images.filter((img) => !img.excluded && !isSvgImage(img) && Boolean(img.role)).length;
  if (unlabeledIndices.length === 0 && !(opts.forceReduce && alreadyLabeledCount > 0)) return profile;

  const maxNew = batchSize * MAX_BATCHES;
  const candidateSlots = unlabeledIndices.slice(0, maxNew);
  const fetchedSlots = await Promise.all(
    candidateSlots.map(async ({ img, i }) => {
      const inline = await resolveImageInlineData(img, opts);
      return inline ? { i, id: img.id, inline } : null;
    })
  );
  const resolved = fetchedSlots.filter(
    (slot): slot is { i: number; id: string; inline: { mimeType: string; data: string } } => slot !== null
  );
  if (resolved.length === 0 && !(opts.forceReduce && alreadyLabeledCount > 0)) return profile;

  const nextImages = [...images];
  const batches: typeof resolved[] = [];
  for (let start = 0; start < resolved.length; start += batchSize) {
    batches.push(resolved.slice(start, start + batchSize));
  }

  let latestStyle = profile.photoStyle;
  let latestClusters = profile.photoClusters ?? [];
  let anyMapSucceeded = false;

  // Run up to 3 Map vision batches in parallel to cut multi-batch latency ~3x without spiking quota.
  const MAP_CONCURRENCY = 3;
  for (let start = 0; start < batches.length; start += MAP_CONCURRENCY) {
    const chunk = batches.slice(start, start + MAP_CONCURRENCY);
    await Promise.all(
      chunk.map(async (batch) => {
        const manifest = batch.map((slot, idx) => `index ${idx} = id "${slot.id}"`).join(", ");
        const userParts: Record<string, unknown>[] = [
          {
            text: `Brand: ${profile.master.brandName}. ${batch.length} photos follow in order (${manifest}).${guidelineBlock}`,
          },
          ...batch.map(({ inline }) => ({ inlineData: inline })),
        ];
        const useCompactPrompt = batches.length > 1 || alreadyLabeledCount > 0 || Boolean(opts.skipReduce);
        try {
          const { data } = await gemini.generateStructuredJson(
            {
              systemInstruction: useCompactPrompt ? FAST_MAP_SYSTEM_INSTRUCTION : MAP_SYSTEM_INSTRUCTION,
              userParts,
              temperature: 0.2,
              maxOutputTokens: useCompactPrompt ? 4096 : 8192,
              thinkingBudget: 0,
            },
            overrideKey
          );
          anyMapSucceeded = true;
          for (const p of Array.isArray(data.photos) ? data.photos : []) {
            const row = p as Record<string, unknown>;
            const slot = batch[Number(row.index)];
            if (!slot) continue;
            nextImages[slot.i] = applyPhotoRow(nextImages[slot.i], row);
          }
          if (batches.length === 1 && alreadyLabeledCount === 0) {
            latestStyle = parseStyle(data.style) ?? latestStyle;
            const validIds = new Set(nextImages.map((img) => img.id));
            const excludedIds = new Set(nextImages.filter((img) => img.excluded).map((img) => img.id));
            const parsedClusters = parseClusters(data.clusters, validIds, excludedIds);
            if (parsedClusters.length > 0) {
              latestClusters = parsedClusters;
              for (const cluster of parsedClusters) {
                for (const gid of cluster.goldenReferenceIds) {
                  const found = nextImages.find((img) => img.id === gid);
                  if (found && !found.excluded) {
                    found.clusterId = cluster.id;
                    found.goldenCandidate = true;
                  }
                }
              }
            }
          }
        } catch {
          // Continue with remaining batches; non-fatal.
        }
      })
    );
  }

  if (!anyMapSucceeded && !(opts.forceReduce && alreadyLabeledCount > 0)) return profile;

  // Multi-batch or incremental update: synthesize cohesive clusters across ALL labeled photos in 1 text Reduce call.
  // Skip Reduce when `opts.skipReduce` is set (fast incremental single-asset uploads to an already clustered brand).
  const needsReduce =
    !opts.skipReduce &&
    (batches.length > 1 || alreadyLabeledCount > 0 || (Boolean(opts.forceReduce) && batches.length === 0));
  if (needsReduce) {
    const labeled = nextImages.filter((img) => !img.excluded && !isSvgImage(img) && Boolean(img.role));
    const digest = labeled.map((img) => ({
      id: img.id,
      role: img.role,
      ...(img.refRole ? { curatedRefRole: img.refRole } : {}),
      score: img.referenceScore,
      golden: img.goldenCandidate,
      subject: img.subject,
      ...(img.referencePrompt ? { referencePrompt: img.referencePrompt.slice(0, 220) } : {}),
      ...(img.cameraAndOptics ? { cameraAndOptics: img.cameraAndOptics.slice(0, 90) } : {}),
      anchorObjects: img.anchorObjects?.slice(0, 3),
      lighting: img.lighting?.slice(0, 90),
      colorMood: img.colorMood?.slice(0, 90),
      setting: img.setting?.slice(0, 80),
      caution: img.caution?.slice(0, 80),
    }));
    const validIds = new Set(nextImages.map((img) => img.id));
    const manuallyExcluded = new Set(images.filter((img) => img.excluded).map((img) => img.id));
    let reducedClusters: BrandPhotoCluster[] = [];
    try {
      const { data } = await gemini.generateStructuredJson(
        {
          systemInstruction: REDUCE_SYSTEM_INSTRUCTION,
          userParts: [
            {
              text: `Brand: ${profile.master.brandName}. Labeled photos (${digest.length}):\n${JSON.stringify(digest)}${guidelineBlock}`,
            },
          ],
          temperature: 0.2,
          maxOutputTokens: 8192,
          thinkingBudget: 0,
        },
        overrideKey
      );
      reducedClusters = parseClusters(data.clusters, validIds, manuallyExcluded);
      if (reducedClusters.length > 0) latestClusters = reducedClusters;
      latestStyle = parseStyle(data.style) ?? latestStyle;

      for (const a of Array.isArray(data.assignments) ? data.assignments : []) {
        const row = a as Record<string, unknown>;
        const target = nextImages.find((img) => img.id === str(row.id, 80));
        if (!target || manuallyExcluded.has(target.id)) continue;
        const cid = str(row.clusterId, 60);
        if (cid) target.clusterId = cid;
        if (typeof row.goldenCandidate === "boolean" && !target.refRole) target.goldenCandidate = row.goldenCandidate;
        if (row.excluded === true && !target.refRole) {
          target.excluded = true;
          target.goldenCandidate = false;
        }
      }
    } catch {
      // Fall through to deterministic cluster synthesis below.
    }

    if (reducedClusters.length === 0 && latestClusters.length === 0) {
      const fb = synthesizeFallbackClusters(labeled, profile);
      if (fb.clusters.length > 0) {
        latestClusters = fb.clusters;
        for (const c of fb.clusters) {
          for (const gid of c.goldenReferenceIds) {
            const target = nextImages.find((img) => img.id === gid);
            if (target && !manuallyExcluded.has(target.id)) {
              target.clusterId = c.id;
              target.goldenCandidate = true;
            }
          }
        }
      }
      latestStyle = latestStyle ?? fb.style;
    }
  }

  return {
    ...profile,
    images: nextImages,
    photoStyle: latestStyle,
    ...(latestClusters.length ? { photoClusters: latestClusters } : {}),
  };
}
