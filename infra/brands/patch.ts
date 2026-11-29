/**
 * Structured partial patcher for BrandSystemProfile.
 * Used by both `PATCH /api/brands/:id` and the Brand Assistant chat tool.
 */
import type {
  BrandSystemProfile,
  BrandVoiceAxis,
  BrandVoiceExample,
  BrandVoiceSignals,
} from "../../apps/web/src/types/brandSystem";

export interface BrandPatchAxisInput {
  id: string;
  left?: string;
  right?: string;
  value: number;
}

export interface BrandPatchPayload {
  brandName?: string;
  tagline?: string;
  targetAudience?: string;
  brandValues?: string[];
  toneKeywords?: string[];
  voiceRules?: string[];
  visualGuidelines?: string[];
  signals?: {
    pronoun?: string;
    headingCase?: string;
    ctaVerbs?: string[];
    avoid?: string[];
    axes?: BrandPatchAxisInput[];
    examples?: BrandVoiceExample[];
  };
}

export interface BrandPatchResult {
  profile: BrandSystemProfile;
  appliedFields: string[];
}

function cleanStringList(input: unknown, max = 20): string[] | undefined {
  if (!Array.isArray(input)) return undefined;
  return input
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0)
    .slice(0, max);
}

function clampAxisValue(value: number): number {
  if (!Number.isFinite(value)) return 3;
  return Math.max(1, Math.min(5, Math.round(value)));
}

function mergeVoiceAxes(
  existing: BrandVoiceAxis[] | undefined,
  updates: BrandPatchAxisInput[]
): BrandVoiceAxis[] {
  const next = (existing ?? []).map((axis) => ({ ...axis }));
  for (const patch of updates) {
    if (!patch || typeof patch.id !== "string" || !patch.id.trim()) continue;
    const id = patch.id.trim();
    const clamped = clampAxisValue(Number(patch.value));
    const idx = next.findIndex((a) => a.id.toLowerCase() === id.toLowerCase());
    if (idx >= 0) {
      next[idx] = {
        ...next[idx],
        ...(typeof patch.left === "string" && patch.left.trim() ? { left: patch.left.trim() } : {}),
        ...(typeof patch.right === "string" && patch.right.trim() ? { right: patch.right.trim() } : {}),
        value: clamped,
      };
    } else if (patch.left?.trim() && patch.right?.trim()) {
      next.push({
        id,
        left: patch.left.trim(),
        right: patch.right.trim(),
        value: clamped,
      });
    }
  }
  return next;
}

function cleanExamples(input: unknown): BrandVoiceExample[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const result: BrandVoiceExample[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const context = typeof rec.context === "string" ? rec.context.trim() : "";
    const say = typeof rec.say === "string" ? rec.say.trim() : "";
    const avoid = typeof rec.avoid === "string" ? rec.avoid.trim() : "";
    if (say || avoid) {
      result.push({ context: context || "General", say, avoid });
    }
  }
  return result.slice(0, 10);
}

export function applyBrandPatch(
  existing: BrandSystemProfile,
  patch: BrandPatchPayload
): BrandPatchResult {
  const appliedFields: string[] = [];
  let nextMaster = { ...existing.master };
  let nextIntent = { ...existing.master.intent };
  let nextSignals: BrandVoiceSignals = { ...(existing.master.intent.signals ?? {}) };
  let intentTouched = false;
  let signalsTouched = false;
  let nextVisualGuidelines = existing.visualGuidelines;

  if (typeof patch.brandName === "string" && patch.brandName.trim()) {
    nextMaster.brandName = patch.brandName.trim();
    appliedFields.push("brandName");
  }

  if (typeof patch.tagline === "string" && patch.tagline.trim()) {
    nextMaster.tagline = patch.tagline.trim();
    appliedFields.push("tagline");
  }

  if (typeof patch.targetAudience === "string" && patch.targetAudience.trim()) {
    nextIntent.targetAudience = patch.targetAudience.trim();
    intentTouched = true;
    appliedFields.push("targetAudience");
  }

  const brandValues = cleanStringList(patch.brandValues);
  if (brandValues) {
    nextIntent.brandValues = brandValues;
    intentTouched = true;
    appliedFields.push("brandValues");
  }

  const toneKeywords = cleanStringList(patch.toneKeywords);
  if (toneKeywords) {
    nextIntent.toneKeywords = toneKeywords;
    intentTouched = true;
    appliedFields.push("toneKeywords");
  }

  const voiceRules = cleanStringList(patch.voiceRules);
  if (voiceRules) {
    nextIntent.voiceRules = voiceRules;
    intentTouched = true;
    appliedFields.push("voiceRules");
  }

  const visualGuidelines = cleanStringList(patch.visualGuidelines);
  if (visualGuidelines) {
    nextVisualGuidelines = visualGuidelines;
    appliedFields.push("visualGuidelines");
  }

  if (patch.signals && typeof patch.signals === "object") {
    if (typeof patch.signals.pronoun === "string" && patch.signals.pronoun.trim()) {
      nextSignals.pronoun = patch.signals.pronoun.trim();
      signalsTouched = true;
      appliedFields.push("signals.pronoun");
    }
    if (typeof patch.signals.headingCase === "string" && patch.signals.headingCase.trim()) {
      nextSignals.headingCase = patch.signals.headingCase.trim();
      signalsTouched = true;
      appliedFields.push("signals.headingCase");
    }
    const ctaVerbs = cleanStringList(patch.signals.ctaVerbs);
    if (ctaVerbs) {
      nextSignals.ctaVerbs = ctaVerbs;
      signalsTouched = true;
      appliedFields.push("signals.ctaVerbs");
    }
    const avoid = cleanStringList(patch.signals.avoid);
    if (avoid) {
      nextSignals.avoid = avoid;
      signalsTouched = true;
      appliedFields.push("signals.avoid");
    }
    if (Array.isArray(patch.signals.axes) && patch.signals.axes.length > 0) {
      nextSignals.axes = mergeVoiceAxes(nextSignals.axes, patch.signals.axes);
      signalsTouched = true;
      appliedFields.push("signals.axes");
    }
    const examples = cleanExamples(patch.signals.examples);
    if (examples) {
      nextSignals.examples = examples;
      signalsTouched = true;
      appliedFields.push("signals.examples");
    }
  }

  if (signalsTouched) {
    nextIntent.signals = nextSignals;
    intentTouched = true;
  }

  if (intentTouched) {
    nextIntent.toneSource = "manual";
    nextIntent.toneStatus = "ready";
    nextMaster = { ...nextMaster, intent: nextIntent };
  }

  const profile: BrandSystemProfile = {
    ...existing,
    updatedAt: new Date().toISOString(),
    master: nextMaster,
    ...(nextVisualGuidelines !== undefined ? { visualGuidelines: nextVisualGuidelines } : {}),
  };

  return { profile, appliedFields };
}
