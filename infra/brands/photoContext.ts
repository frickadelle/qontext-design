/**
 * Photo context: one Gemini vision call labels every extracted brand photo
 * (product / lifestyle / people / ...) and distills the shared photo style,
 * so image generators can pull the right reference and match the look.
 */
import type {
  BrandPhotoRole,
  BrandPhotoStyle,
  BrandSystemProfile,
} from "../../apps/web/src/types/brandSystem";
import type { GeminiClient } from "../ai/gemini";

const ROLES: BrandPhotoRole[] = ["product", "lifestyle", "people", "environment", "texture", "ui", "other"];
// Gemini vision accepts raster formats only; SVGs are logos/illustrations, not photos.
const VISION_MIME = /^data:(image\/(?:png|jpe?g|webp|heic|heif));base64,(.+)$/i;
const MAX_PHOTOS = 12;

const SYSTEM_INSTRUCTION = [
  "You are a brand photo director. You get numbered brand photos from one company.",
  'Return ONLY JSON: {"photos":[{"index":0,"role":"product|lifestyle|people|environment|texture|ui|other","subject":"...","description":"...","tags":["..."]}],',
  '"style":{"summary":"...","lighting":"...","color":"...","composition":"...","people":"...","settings":"...","mood":"...","avoid":["..."],"generationPrompt":"..."}}',
  "- role: product = the thing the company sells shown on its own; lifestyle = the product in use or in a scene; people = people are the main subject; environment = places without product; texture = abstract/background; ui = screenshots.",
  "- subject: max 12 words, concrete (e.g. 'white SUV on a forest road at dusk').",
  "- style: describe only traits shared by most photos. Be concrete (light direction, color grading, framing, casting, recurring settings).",
  "- generationPrompt: one paragraph an image model can prepend to any request to match this brand's photography.",
].join("\n");

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function str(value: unknown, max = 400): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseStyle(raw: unknown): BrandPhotoStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const style: BrandPhotoStyle = {
    summary: str(r.summary),
    lighting: str(r.lighting),
    color: str(r.color),
    composition: str(r.composition),
    people: str(r.people),
    settings: str(r.settings),
    mood: str(r.mood),
    avoid: Array.isArray(r.avoid) ? r.avoid.map((a) => str(a, 120)).filter(Boolean).slice(0, 8) : [],
    generationPrompt: str(r.generationPrompt, 1200),
  };
  return style.summary || style.generationPrompt ? style : undefined;
}

/**
 * Returns the profile with classified images and a photo style. Never throws:
 * without Gemini, usable photos, or unlabeled photos the profile comes back unchanged.
 */
export async function analyzeBrandPhotos(
  profile: BrandSystemProfile,
  gemini: GeminiClient | undefined,
  overrideKey?: string
): Promise<BrandSystemProfile> {
  if (!gemini || (!gemini.isConfigured() && !overrideKey?.trim())) return profile;
  const images = profile.images ?? [];
  const usable = images
    .map((img, i) => ({ i, match: img.dataUri?.match(VISION_MIME) }))
    .filter((x): x is { i: number; match: RegExpMatchArray } => Boolean(x.match))
    .slice(0, MAX_PHOTOS);
  // Re-run only when a photo is still unlabeled, so routine PUT saves cost no Gemini call.
  if (!usable.some(({ i }) => !images[i].role)) return profile;

  const userParts: Record<string, unknown>[] = [
    { text: `Brand: ${profile.master.brandName}. ${usable.length} photos follow, in order (index 0..${usable.length - 1}).` },
    ...usable.map(({ match }) => ({ inlineData: { mimeType: match[1].toLowerCase(), data: match[2] } })),
  ];

  try {
    const { data } = await gemini.generateStructuredJson(
      { systemInstruction: SYSTEM_INSTRUCTION, userParts, temperature: 0.2, maxOutputTokens: 4096 },
      overrideKey
    );
    const nextImages = [...images];
    for (const p of Array.isArray(data.photos) ? data.photos : []) {
      const row = p as Record<string, unknown>;
      const slot = usable[Number(row.index)];
      if (!slot) continue;
      nextImages[slot.i] = {
        ...nextImages[slot.i],
        role: pick(row.role, ROLES, "other"),
        subject: str(row.subject, 160),
        description: str(row.description),
        tags: Array.isArray(row.tags) ? row.tags.map((t) => str(t, 40)).filter(Boolean).slice(0, 8) : [],
      };
    }
    return { ...profile, images: nextImages, photoStyle: parseStyle(data.style) ?? profile.photoStyle };
  } catch {
    // Non-fatal: brand persistence must not fail because photo labeling did.
    return profile;
  }
}
