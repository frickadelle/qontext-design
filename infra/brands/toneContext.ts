/**
 * Asynchronous LLM Tone-of-Voice extractor.
 *
 * Keeps onboarding fast by letting deterministic tokens (colors, typography,
 * logos, spacing, radii) return immediately while Gemini distills a structured
 * Tone & Voice profile in the background from the brand's actual extracted copy.
 */
import type { ExtractedBrandData } from "../../packages/schema/src/index";
import type {
  BrandChannelVoice,
  BrandMasterLayer,
  BrandSystemProfile,
  BrandVoiceAxis,
  BrandVoiceExample,
} from "../../apps/web/src/types/brandSystem";
import type { GeminiClient } from "../ai/gemini";
import { researchBrandVoiceWithTavily } from "../ai/tavily";

const VALID_VOICE_CHANNELS = new Set([
  "web",
  "internal-app",
  "instagram",
  "linkedin",
  "slides",
  "email",
  "tv",
]);

const TONE_SYSTEM_INSTRUCTION = [
  "You are a senior brand strategist and UX copywriter analyzing real extracted website copy, social media snippets, and visual signals for a single company.",
  "Distill a crisp, grounded Tone of Voice specification — never invent generic marketing buzzwords when concrete copy evidence is available.",
  "Match the brand's actual language (e.g., if the copy is German with informal 'Du', set pronoun to 'Du (informal)'; if English, use 'You-focused' or 'We / Direct').",
  "Include concise channelVoice adaptations for web, linkedin, instagram, email, slides, internal-app, and tv so wording shifts naturally per channel while staying unmistakably the same brand.",
  'Return ONLY valid JSON with this exact shape:',
  '{"targetAudience":"1 concise sentence","brandValues":["3-4 crisp values"],"toneKeywords":["3-5 concrete tone adjectives"],"voiceRules":["3-5 actionable copywriting rules grounded in the brand"],"signals":{"pronoun":"e.g. You-focused | Du (informal) | Sie (formal)","headingCase":"Sentence case | Title Case | Uppercase display","ctaVerbs":["3-5 short CTA verbs"],"avoid":["3-4 concrete anti-patterns to avoid"],"axes":[{"id":"formality","left":"Formal","right":"Casual","value":3},{"id":"seriousness","left":"Serious","right":"Playful","value":2},{"id":"directness","left":"Reserved","right":"Bold","value":4},{"id":"warmth","left":"Technical","right":"Warm","value":3}],"examples":[{"context":"Hero headline","say":"Concise on-brand line","avoid":"Generic off-brand line"}],"channelVoice":{"web":{"tone":"Short channel tone","wording":["2-3 concrete phrasing cues"],"avoid":["1-2 anti-patterns"]},"linkedin":{"tone":"...","wording":["..."]},"instagram":{"tone":"...","wording":["..."]},"email":{"tone":"...","wording":["..."]},"slides":{"tone":"...","wording":["..."]},"internal-app":{"tone":"...","wording":["..."]},"tv":{"tone":"...","wording":["..."]}}}}',
  "Keep every axis value an integer from 1 (left pole) to 5 (right pole), and provide 1-2 short examples.",
].join("\n");

function uniqueTrimmed(input: unknown, max: number, maxLen = 120): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== "string") continue;
    const cleaned = item.replace(/\s+/g, " ").trim().slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= max) break;
  }
  return out;
}

function sanitizeAxes(input: unknown): BrandVoiceAxis[] {
  if (!Array.isArray(input)) return [];
  const out: BrandVoiceAxis[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const left = typeof rec.left === "string" ? rec.left.trim().slice(0, 28) : "";
    const right = typeof rec.right === "string" ? rec.right.trim().slice(0, 28) : "";
    const num = Number(rec.value);
    if (!left || !right || !Number.isFinite(num)) continue;
    const id =
      typeof rec.id === "string" && rec.id.trim()
        ? rec.id.trim().toLowerCase().slice(0, 24)
        : `${left.toLowerCase()}-${right.toLowerCase()}`;
    out.push({
      id,
      left,
      right,
      value: Math.max(1, Math.min(5, Math.round(num))),
    });
    if (out.length >= 4) break;
  }
  return out;
}

function sanitizeExamples(input: unknown): BrandVoiceExample[] {
  if (!Array.isArray(input)) return [];
  const out: BrandVoiceExample[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const context = typeof rec.context === "string" ? rec.context.trim().slice(0, 48) : "";
    const say = typeof rec.say === "string" ? rec.say.trim().slice(0, 140) : "";
    const avoid = typeof rec.avoid === "string" ? rec.avoid.trim().slice(0, 140) : "";
    if (!context || !say || !avoid) continue;
    out.push({ context, say, avoid });
    if (out.length >= 2) break;
  }
  return out;
}

function sanitizeChannelVoice(input: unknown): Record<string, BrandChannelVoice> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: Record<string, BrandChannelVoice> = {};
  for (const [rawKey, rawVal] of Object.entries(input as Record<string, unknown>)) {
    const key = rawKey.trim().toLowerCase();
    if (!VALID_VOICE_CHANNELS.has(key) || !rawVal || typeof rawVal !== "object") continue;
    const rec = rawVal as Record<string, unknown>;
    const tone = typeof rec.tone === "string" ? rec.tone.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    const wording = uniqueTrimmed(rec.wording, 4, 120);
    const avoid = uniqueTrimmed(rec.avoid, 3, 100);
    if (!tone && wording.length === 0) continue;
    out[key] = {
      tone: tone || wording[0] || "",
      wording,
      ...(avoid.length > 0 ? { avoid } : {}),
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Builds a compact copy brief from raw ExtractedBrandData for the background
 * tone-of-voice LLM call (capped to keep latency low).
 */
export function buildCopyContextFromExtracted(extracted: ExtractedBrandData): string {
  const lines: string[] = [];
  if (extracted.brandName) lines.push(`Brand: ${extracted.brandName}`);
  if (extracted.domain) lines.push(`Domain: ${extracted.domain}`);
  if (extracted.tagline) lines.push(`Meta tagline: ${extracted.tagline}`);

  const pageTitles = Array.from(
    new Set((extracted.pagesCrawled ?? []).map((p) => (p.title || "").trim()).filter(Boolean))
  ).slice(0, 5);
  if (pageTitles.length > 0) lines.push(`Page titles: ${pageTitles.join(" | ")}`);

  const typoSamples = Array.from(
    new Set(
      (extracted.typography ?? [])
        .map((t) => `${t.role}: "${(t.sample || "").trim()}"`)
        .filter((s) => !s.endsWith('""'))
    )
  ).slice(0, 6);
  if (typoSamples.length > 0) lines.push(`Extracted copy samples:\n- ${typoSamples.join("\n- ")}`);

  const ctaLabels = Array.from(
    new Set((extracted.buttons ?? []).map((b) => (b.label || "").trim()).filter(Boolean))
  ).slice(0, 12);
  if (ctaLabels.length > 0) lines.push(`Button & CTA labels: ${ctaLabels.join(" · ")}`);

  if (extracted.visualCoverage) {
    lines.push(
      `Visual surface polarity: ${extracted.visualCoverage.lightPct}% light / ${extracted.visualCoverage.darkPct}% dark`
    );
  }
  if (extracted.iconStyle) {
    const lib = extracted.iconStyle.library ? ` (${extracted.iconStyle.library})` : "";
    lines.push(`Icon style: ${extracted.iconStyle.style}${lib}`);
  }

  return lines.join("\n").slice(0, 2400);
}

function buildCopyContextFromProfile(profile: BrandSystemProfile, extraCopyContext?: string): string {
  if (extraCopyContext && extraCopyContext.trim()) {
    const guidelines = (profile.visualGuidelines ?? []).slice(0, 4);
    if (guidelines.length > 0) {
      return `${extraCopyContext.trim()}\nGuidelines:\n- ${guidelines.join("\n- ")}`.slice(0, 2800);
    }
    return extraCopyContext.trim().slice(0, 2800);
  }

  const lines: string[] = [
    `Brand: ${profile.master.brandName}`,
    ...(profile.sourceUrl ? [`Website: ${profile.sourceUrl}`] : []),
    ...(profile.master.tagline ? [`Tagline: ${profile.master.tagline}`] : []),
  ];

  const typoSamples = profile.master.typography
    .map((t) => `${t.role} (${t.family}): "${(t.sample || "").trim()}"`)
    .filter((s) => !s.endsWith('""'))
    .slice(0, 6);
  if (typoSamples.length > 0) lines.push(`Copy samples:\n- ${typoSamples.join("\n- ")}`);

  const ctas = profile.master.intent.signals?.ctaVerbs ?? [];
  if (ctas.length > 0) lines.push(`Observed CTA verbs: ${ctas.join(", ")}`);

  const palette = profile.master.colors
    .slice(0, 5)
    .map((c) => `${c.role}: ${c.hex}`)
    .join(", ");
  if (palette) lines.push(`Palette mood: ${palette}`);

  const guidelines = (profile.visualGuidelines ?? []).slice(0, 4);
  if (guidelines.length > 0) lines.push(`Guidelines:\n- ${guidelines.join("\n- ")}`);

  return lines.join("\n").slice(0, 2800);
}

/**
 * Uses Gemini structured JSON output (zero thinking budget for low latency) to
 * synthesize Tone of Voice, voice spectrum axes, and concrete copy rules.
 * Returns null when Gemini is not configured so offline/CI tests stay deterministic.
 */
export async function extractBrandToneWithLlm(
  profile: BrandSystemProfile,
  gemini?: GeminiClient,
  overrideKey?: string,
  extraCopyContext?: string,
  opts?: { tavilyApiKey?: string; fetchImpl?: typeof fetch }
): Promise<BrandMasterLayer["intent"] | null> {
  if (!gemini || (!gemini.isConfigured() && !overrideKey)) {
    return null;
  }

  const basePromptText = buildCopyContextFromProfile(profile, extraCopyContext);
  const tavilyDigest = await researchBrandVoiceWithTavily(
    profile.master.brandName,
    profile.sourceUrl,
    { apiKey: opts?.tavilyApiKey, fetchImpl: opts?.fetchImpl }
  );
  const promptText = tavilyDigest ? `${basePromptText}\n\n${tavilyDigest}`.slice(0, 4400) : basePromptText;

  const { data } = await gemini.generateStructuredJson(
    {
      systemInstruction: TONE_SYSTEM_INSTRUCTION,
      userParts: [{ text: `Extract the brand Tone of Voice from these measured signals:\n\n${promptText}` }],
      temperature: 0.25,
      maxOutputTokens: 2000,
      thinkingBudget: 0,
    },
    overrideKey
  );

  const fallback = profile.master.intent;
  const rawSignals =
    data.signals && typeof data.signals === "object"
      ? (data.signals as Record<string, unknown>)
      : {};

  const targetAudience =
    typeof data.targetAudience === "string" && data.targetAudience.trim()
      ? data.targetAudience.trim().slice(0, 220)
      : fallback.targetAudience;
  const brandValues = uniqueTrimmed(data.brandValues, 5, 48);
  const toneKeywords = uniqueTrimmed(data.toneKeywords, 5, 36);
  const voiceRules = uniqueTrimmed(data.voiceRules, 5, 160);
  const ctaVerbs = uniqueTrimmed(rawSignals.ctaVerbs, 6, 28);
  const avoid = uniqueTrimmed(rawSignals.avoid, 5, 100);
  const axes = sanitizeAxes(rawSignals.axes);
  const examples = sanitizeExamples(rawSignals.examples);
  const channelVoice = sanitizeChannelVoice(rawSignals.channelVoice);

  const pronoun =
    typeof rawSignals.pronoun === "string" && rawSignals.pronoun.trim()
      ? rawSignals.pronoun.trim().slice(0, 48)
      : fallback.signals?.pronoun;
  const headingCase =
    typeof rawSignals.headingCase === "string" && rawSignals.headingCase.trim()
      ? rawSignals.headingCase.trim().slice(0, 48)
      : fallback.signals?.headingCase;

  return {
    targetAudience,
    brandValues: brandValues.length > 0 ? brandValues : fallback.brandValues,
    toneKeywords: toneKeywords.length > 0 ? toneKeywords : fallback.toneKeywords,
    voiceRules: voiceRules.length > 0 ? voiceRules : fallback.voiceRules,
    signals: {
      ...(fallback.signals ?? {}),
      ...(pronoun ? { pronoun } : {}),
      ...(headingCase ? { headingCase } : {}),
      ctaVerbs: ctaVerbs.length > 0 ? ctaVerbs : fallback.signals?.ctaVerbs,
      avoid: avoid.length > 0 ? avoid : fallback.signals?.avoid,
      ...(axes.length > 0 ? { axes } : {}),
      ...(examples.length > 0 ? { examples } : {}),
      ...(channelVoice ? { channelVoice } : {}),
    },
    toneStatus: "ready",
    toneSource: "llm",
  };
}
