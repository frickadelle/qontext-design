import type { BrandSystemProfile } from '../types/brandSystem';
import { resolveVoiceSignals } from './brandExports';
import { getGeminiApiKey } from './gemini';
import {
  buildTemplateEmailDraft,
  type CustomerEmailDraft,
  type EmailDetailRow,
  type EmailOnboardingConfig,
  type EmailTemplateKind,
} from './emailSystem';

export interface GenerateEmailResult {
  draft: CustomerEmailDraft;
  usedAi: boolean;
  notice?: string;
}

function stripForbiddenPatterns(raw: string, avoid: string[]): string {
  let out = raw.trim();
  const avoidLower = avoid.join(' ').toLowerCase();
  if (avoidLower.includes('emoji')) {
    out = out.replace(/\p{Extended_Pictographic}/gu, '').replace(/\s{2,}/g, ' ').trim();
  }
  if (avoidLower.includes('exclamation')) {
    out = out.replace(/!+/g, '.');
  }
  return out;
}

function normalizeGeneratedDraft(
  raw: Record<string, unknown>,
  fallback: CustomerEmailDraft,
  avoid: string[]
): CustomerEmailDraft {
  const str = (key: string, fb: string) => {
    const val = raw[key];
    return typeof val === 'string' && val.trim() ? stripForbiddenPatterns(val, avoid) : fb;
  };

  const rawParagraphs = Array.isArray(raw.paragraphs)
    ? raw.paragraphs
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .slice(0, 3)
        .map((p) => stripForbiddenPatterns(p, avoid))
    : [];

  const rawDetails: EmailDetailRow[] = Array.isArray(raw.details)
    ? raw.details
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const label = typeof rec.label === 'string' ? rec.label.trim() : '';
          const value = typeof rec.value === 'string' ? rec.value.trim() : '';
          return label && value ? { label, value } : null;
        })
        .filter((r): r is EmailDetailRow => r !== null)
        .slice(0, 4)
    : [];

  return {
    templateKind: fallback.templateKind,
    subject: str('subject', fallback.subject).slice(0, 80),
    preheader: str('preheader', fallback.preheader).slice(0, 110),
    eyebrow: str('eyebrow', fallback.eyebrow).slice(0, 36),
    headline: str('headline', fallback.headline).slice(0, 90),
    greeting: str('greeting', fallback.greeting).slice(0, 60),
    paragraphs: rawParagraphs.length > 0 ? rawParagraphs : fallback.paragraphs,
    details: rawDetails.length > 0 ? rawDetails : fallback.details,
    ctaLabel: str('ctaLabel', fallback.ctaLabel).slice(0, 36),
    ctaUrl: fallback.ctaUrl,
    footnote: str('footnote', fallback.footnote).slice(0, 180),
    generatedBy: 'gemini',
  };
}

export async function generateCustomerEmailWithGemini(params: {
  profile: BrandSystemProfile;
  config: EmailOnboardingConfig;
  kind: EmailTemplateKind;
  brief: string;
}): Promise<GenerateEmailResult> {
  const { profile, config, kind, brief } = params;
  const fallback = buildTemplateEmailDraft(profile, kind);
  const trimmedBrief = brief.trim();
  if (!trimmedBrief) {
    return { draft: fallback, usedAi: false };
  }

  const signals = resolveVoiceSignals(profile);
  const systemInstruction = `You are Qontext Design's Customer Email Copywriter.
Write a crisp, high-trust customer email strictly following the company's Brand Design System and Voice Rules.
Return ONLY valid JSON matching:
{
  "subject": "Max 65 chars, clear and specific",
  "preheader": "Max 95 chars inbox preview text",
  "eyebrow": "Short 1-3 word category label",
  "headline": "Clear main heading matching headingCase",
  "greeting": "Short greeting matching pronoun stance",
  "paragraphs": ["1-2 concise body paragraphs"],
  "details": [{"label": "Short key", "value": "Short value"}],
  "ctaLabel": "2-4 word button label using brand CTA verbs",
  "footnote": "1 short closing help note"
}
Rules:
- Match the brand's language and pronoun stance (${signals.pronoun}). If the user brief is in German or pronoun is Du/Sie, write in German; otherwise match the brief language.
- Respect heading case: ${signals.headingCase}.
- Strictly avoid: ${signals.avoid.join(', ')}.
- Keep copy scannable, warm, and completely free of generic AI marketing fluff.`;

  const userText = [
    `Brand: ${profile.master.brandName}`,
    `Tagline: ${profile.master.tagline}`,
    `Target audience: ${profile.master.intent.targetAudience}`,
    `Tone: ${profile.master.intent.toneKeywords.join(', ')}`,
    `Pronoun stance: ${signals.pronoun}`,
    `Preferred CTA verbs: ${signals.ctaVerbs.join(', ')}`,
    `Voice rules: ${profile.master.intent.voiceRules.join(' | ')}`,
    `Sender: ${config.senderName} <${config.senderEmail}>`,
    `Template type: ${kind}`,
    `Customer email request: ${trimmedBrief}`,
  ].join('\n');

  const apiKey = getGeminiApiKey();

  try {
    const res = await fetch('/api/gemini/structured', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
      },
      body: JSON.stringify({
        systemInstruction,
        userParts: [{ text: userText }],
        temperature: 0.4,
        maxOutputTokens: 1400,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (res.ok) {
      const payload = (await res.json()) as { data?: Record<string, unknown> };
      if (payload.data && typeof payload.data === 'object') {
        return {
          draft: normalizeGeneratedDraft(payload.data, fallback, signals.avoid),
          usedAi: true,
        };
      }
    }
  } catch {
    // Fall through cleanly to offline brand-system customization below.
  }

  // Deterministic offline fallback incorporating the user's topic cleanly.
  const topicClean = stripForbiddenPatterns(trimmedBrief, signals.avoid);
  return {
    draft: {
      ...fallback,
      subject: `${profile.master.brandName}: ${topicClean}`.slice(0, 65),
      headline: topicClean.length <= 64 ? topicClean : fallback.headline,
      paragraphs: [topicClean, ...fallback.paragraphs.slice(0, 1)],
      generatedBy: 'design-system',
    },
    usedAi: false,
    notice: 'Generated locally from your design system (Gemini API unavailable offline).',
  };
}
