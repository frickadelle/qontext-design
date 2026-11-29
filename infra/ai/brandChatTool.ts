/**
 * Brand-context summary & Gemini function-calling declaration for the Brand Assistant.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import type { BrandPatchPayload } from "../brands/patch";

export const UPDATE_BRAND_CONTEXT_TOOL_NAME = "update_brand_context";

export function summarizeBrandProfileForChat(profile: BrandSystemProfile): string {
  const { master } = profile;
  const { intent } = master;
  const signals = intent.signals;
  const lines: string[] = [
    `Brand: ${master.brandName} (id: ${profile.id})`,
    `Tagline / Value Proposition: ${master.tagline || "(not set)"}`,
    `Target Audience: ${intent.targetAudience || "(not set)"}`,
    `Brand Values: ${intent.brandValues.join(", ") || "(none)"}`,
    `Tone Keywords: ${intent.toneKeywords.join(", ") || "(none)"}`,
    `Voice Rules (Do's & Don'ts): ${intent.voiceRules.join(" | ") || "(none)"}`,
  ];

  if (signals) {
    if (signals.pronoun) lines.push(`Pronoun Stance: ${signals.pronoun}`);
    if (signals.headingCase) lines.push(`Heading Case: ${signals.headingCase}`);
    if (signals.ctaVerbs?.length) lines.push(`CTA Verbs: ${signals.ctaVerbs.join(", ")}`);
    if (signals.avoid?.length) lines.push(`Avoid / Don'ts: ${signals.avoid.join(", ")}`);
    if (signals.axes?.length) {
      const axesStr = signals.axes
        .map((a) => `${a.id} (${a.left} 1 ↔ 5 ${a.right}): ${a.value}`)
        .join("; ");
      lines.push(`Voice Sliders (1-5): ${axesStr}`);
    }
    if (signals.examples?.length) {
      const exStr = signals.examples
        .slice(0, 4)
        .map((e) => `[${e.context}] Say: "${e.say}" / Avoid: "${e.avoid}"`)
        .join("; ");
      lines.push(`Copy Examples: ${exStr}`);
    }
  }

  if (master.colors.length) {
    lines.push(
      `Colors: ${master.colors
        .slice(0, 6)
        .map((c) => `${c.name} (${c.hex}, ${c.role})`)
        .join(", ")}`
    );
  }
  if (master.typography.length) {
    lines.push(
      `Typography: ${master.typography
        .slice(0, 4)
        .map((t) => `${t.role}: ${t.family} ${t.weight} ${t.size}`)
        .join(", ")}`
    );
  }
  if (profile.visualGuidelines?.length) {
    lines.push(`Visual Guidelines: ${profile.visualGuidelines.join(" | ")}`);
  }

  return lines.join("\n");
}

export const UPDATE_BRAND_CONTEXT_DECLARATION = {
  name: UPDATE_BRAND_CONTEXT_TOOL_NAME,
  description:
    "Update and persist fields of the active brand context (including Tone of Voice sliders/axes, tone keywords, voice rules, CTA verbs, avoid list, copy examples, pronoun stance, heading case, tagline/value proposition, target audience, brand values, or visual guidelines). Only include fields that the user asked to change.",
  parameters: {
    type: "OBJECT",
    properties: {
      brandName: { type: "STRING", description: "Updated brand name." },
      tagline: { type: "STRING", description: "Updated brand tagline or value proposition." },
      targetAudience: { type: "STRING", description: "Updated target audience description." },
      brandValues: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "Full updated list of brand values.",
      },
      toneKeywords: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "Full updated list of tone-of-voice keywords.",
      },
      voiceRules: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "Full updated list of voice rules (Do's and Don'ts).",
      },
      visualGuidelines: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "Full updated list of visual art-direction guidelines.",
      },
      signals: {
        type: "OBJECT",
        description: "Structured Tone of Voice signals to update.",
        properties: {
          pronoun: { type: "STRING", description: "Pronoun stance, e.g. 'You-focused' or 'Du (informal)'." },
          headingCase: { type: "STRING", description: "Heading capitalization, e.g. 'Sentence case' or 'Title Case'." },
          ctaVerbs: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "Full updated list of preferred CTA action verbs.",
          },
          avoid: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "Full updated list of words, phrases, or habits to avoid.",
          },
          axes: {
            type: "ARRAY",
            description: "Voice spectrum slider updates (value from 1 to 5).",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING", description: "Axis id, e.g. formality, warmth, seriousness, directness." },
                left: { type: "STRING", description: "Left pole label (value 1)." },
                right: { type: "STRING", description: "Right pole label (value 5)." },
                value: { type: "INTEGER", description: "Slider value from 1 to 5." },
              },
              required: ["id", "value"],
            },
          },
          examples: {
            type: "ARRAY",
            description: "Full updated list of on-brand vs off-brand copy examples.",
            items: {
              type: "OBJECT",
              properties: {
                context: { type: "STRING" },
                say: { type: "STRING" },
                avoid: { type: "STRING" },
              },
              required: ["say", "avoid"],
            },
          },
        },
      },
    },
  },
};

export function coerceBrandPatchArgs(raw: unknown): BrandPatchPayload {
  if (!raw || typeof raw !== "object") return {};
  return raw as BrandPatchPayload;
}
