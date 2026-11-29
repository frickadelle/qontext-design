import type { ExtractedBrandData, ExtractedLogo, OnboardingQuestion } from "@qontext/schema";

const GEMINI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";
const GEMINI_FALLBACK_MODEL = "gemini-flash-latest";
const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_VISION_CANDIDATES = 8;

export interface LogoCandidatePreview {
  logo: ExtractedLogo;
  previewBase64?: string;
  previewMimeType?: "image/png" | "image/jpeg" | "image/webp";
}

export interface GeminiLogoDecision {
  onLightLogoId: string | null;
  onDarkLogoId: string | null;
  markLogoId: string | null;
  rejectedIds: string[];
  confidence: number;
  reason: string;
}

export interface LogoSelectorOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fallbackModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const SYSTEM_PROMPT = `You are a brand logo verifier. Given a website's domain, brand name, an optional screenshot of the top header, and numbered candidate logo images extracted from the page, decide which candidate(s) are the genuine primary logo of that company.

Rules:
1. ONLY select candidates that genuinely belong to the target company (its wordmark, monogram, or official brand emblem/crest).
2. REJECT third-party seals, certifications, and partner marks: e.g. TÜV, DEKRA, ISO, Trusted Shops, Trustpilot, Kununu, payment badges (Visa, Mastercard, PayPal), app store badges, OEM/partner brand logos, country flags, and generic UI icons (menu, search, cart, arrows, account, close).
3. Prefer logos placed in the header over footer/meta. When two genuine company logos fit the same surface, prefer crisp vector ("svg") over raster ("image"), and prefer a full wordmark/logo over a tiny favicon.
4. Assign surface slots accurately:
   - onLightLogoId: company logo readable on a light/white background (dark ink or colorful mark).
   - onDarkLogoId: company logo readable on a dark background (white/light ink or colorful mark that reads cleanly on dark).
   - markLogoId: optional compact brand mark / icon / favicon (only if it belongs to the company).
   - If a colorful/multi-tone company logo works on both light and dark surfaces and no separate monochrome variant exists, you may assign the same ID to both slots or just its primary surface.
5. If NONE of the candidates is the genuine company logo (for example, only a TÜV certification seal or generic icons were captured), return null for onLightLogoId and onDarkLogoId and list the false positives in rejectedIds.

Return ONLY valid JSON matching:
{
  "onLightLogoId": "logo-id-or-null",
  "onDarkLogoId": "logo-id-or-null",
  "markLogoId": "logo-id-or-null",
  "rejectedIds": ["id1"],
  "confidence": 0.95,
  "reason": "One concise sentence explaining the selection."
}`;

function extractFilenameHint(url?: string): string {
  if (!url) return "";
  try {
    const pathname = new URL(url).pathname;
    const base = pathname.split("/").filter(Boolean).pop() ?? "";
    return base.slice(0, 64);
  } catch {
    return "";
  }
}

export function pickLogoCandidatesForVision(logos: ExtractedBrandData["logos"]): ExtractedLogo[] {
  const seen = new Set<string>();
  const combined: ExtractedLogo[] = [];
  const add = (l?: ExtractedLogo) => {
    if (!l || seen.has(l.id)) return;
    seen.add(l.id);
    combined.push(l);
  };
  add(logos.onLight);
  add(logos.onDark);
  for (const l of logos.all) add(l);
  add(logos.mark);

  const placementRank: Record<ExtractedLogo["placement"], number> = { header: 0, footer: 1, meta: 2 };
  const kindRank: Record<ExtractedLogo["kind"], number> = { svg: 0, image: 1, favicon: 2 };

  return combined
    .sort((a, b) => {
      const pDiff = placementRank[a.placement] - placementRank[b.placement];
      if (pDiff !== 0) return pDiff;
      return kindRank[a.kind] - kindRank[b.kind];
    })
    .slice(0, MAX_VISION_CANDIDATES);
}

export function parseDataUriForVision(
  dataUri?: string
): { base64: string; mimeType: "image/png" | "image/jpeg" | "image/webp" } | null {
  if (!dataUri) return null;
  const match = dataUri.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match?.[1] || !match[2]) return null;
  const sub = match[1].toLowerCase() === "jpg" ? "jpeg" : (match[1].toLowerCase() as "png" | "jpeg" | "webp");
  return { base64: match[2].replace(/\s+/g, ""), mimeType: `image/${sub}` };
}

function normalizeId(val: unknown, validIds: Set<string>): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return validIds.has(trimmed) ? trimmed : null;
}

export function parseGeminiLogoDecision(rawText: string, validIds: Set<string>): GeminiLogoDecision | null {
  const cleaned = rawText.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  if (!cleaned) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;

  const onLightLogoId = normalizeId(parsed.onLightLogoId, validIds);
  const onDarkLogoId = normalizeId(parsed.onDarkLogoId, validIds);
  const markLogoId = normalizeId(parsed.markLogoId, validIds);
  const rejectedIds = Array.isArray(parsed.rejectedIds)
    ? Array.from(
        new Set(
          parsed.rejectedIds
            .map((v) => (typeof v === "string" ? v.trim() : ""))
            .filter((id) => validIds.has(id) && id !== onLightLogoId && id !== onDarkLogoId && id !== markLogoId)
        )
      )
    : [];

  // Guard against completely malformed responses with hallucinated IDs and no rejections.
  const mentionedAnyRawId =
    typeof parsed.onLightLogoId === "string" ||
    typeof parsed.onDarkLogoId === "string" ||
    typeof parsed.markLogoId === "string";
  if (mentionedAnyRawId && !onLightLogoId && !onDarkLogoId && !markLogoId && rejectedIds.length === 0) {
    return null;
  }

  const rawConf = typeof parsed.confidence === "number" && Number.isFinite(parsed.confidence)
    ? parsed.confidence
    : 0.85;
  const confidence = Math.max(0, Math.min(1, rawConf > 1 ? rawConf / 100 : rawConf));
  const reason = typeof parsed.reason === "string" ? parsed.reason.trim().slice(0, 220) : "";

  return {
    onLightLogoId,
    onDarkLogoId,
    markLogoId,
    rejectedIds,
    confidence,
    reason,
  };
}

export async function selectLogosWithGemini(
  input: {
    brandName: string;
    domain: string;
    pageTitle?: string;
    candidates: LogoCandidatePreview[];
    headerScreenshotBase64?: string;
  },
  options: LogoSelectorOptions = {}
): Promise<{ decision: GeminiLogoDecision; model: string } | null> {
  if (input.candidates.length === 0) return null;
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) return null;

  const baseUrl = (options.baseUrl ?? process.env.GEMINI_BASE_URL ?? GEMINI_DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const primaryModel = (
    options.model ??
    process.env.GEMINI_LOGO_MODEL ??
    process.env.GEMINI_MODEL ??
    GEMINI_DEFAULT_MODEL
  ).trim();
  const fallbackModel = (
    options.fallbackModel ??
    process.env.GEMINI_FALLBACK_MODEL ??
    GEMINI_FALLBACK_MODEL
  ).trim();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;

  const validIds = new Set(input.candidates.map((c) => c.logo.id));
  const candidateTable = input.candidates
    .map((c) => {
      const l = c.logo;
      const file = extractFilenameHint(l.imageUrl || l.sourceUrl);
      return `- id=${l.id} | kind=${l.kind} | placement=${l.placement} | surface=${l.surface} | size=${l.width}x${l.height} | alt="${(l.alt || "").slice(0, 60)}" | file="${file}"`;
    })
    .join("\n");

  const parts: Record<string, unknown>[] = [
    {
      text: [
        `Target company: ${input.brandName}`,
        `Domain: ${input.domain}`,
        input.pageTitle ? `Page title: ${input.pageTitle.slice(0, 120)}` : "",
        "",
        "Candidates:",
        candidateTable,
      ]
        .filter(Boolean)
        .join("\n"),
    },
  ];

  if (input.headerScreenshotBase64) {
    parts.push({ text: "Reference screenshot of the website's top header:" });
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: input.headerScreenshotBase64,
      },
    });
  }

  for (const c of input.candidates) {
    if (!c.previewBase64 || !c.previewMimeType) continue;
    const l = c.logo;
    parts.push({
      text: `Candidate ${l.id} (${l.kind}, ${l.placement}, ${l.width}x${l.height}, alt="${(l.alt || "").slice(0, 40)}"):`,
    });
    parts.push({
      inlineData: {
        mimeType: c.previewMimeType,
        data: c.previewBase64,
      },
    });
  }

  const payload = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 512,
      responseMimeType: "application/json",
    },
  };

  const models = [primaryModel, fallbackModel].filter(
    (m, i, arr) => m.length > 0 && arr.indexOf(m) === i
  );

  for (const modelId of models) {
    try {
      const res = await fetchImpl(
        `${baseUrl}/models/${encodeURIComponent(modelId)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        }
      );

      if (!res.ok) {
        if (res.status === 404 || res.status === 503) continue;
        return null;
      }

      const body = (await res.json().catch(() => null)) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      } | null;
      const rawText =
        body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      const decision = parseGeminiLogoDecision(rawText, validIds);
      if (decision) {
        return { decision, model: modelId };
      }
      return null;
    } catch {
      return null;
    }
  }

  return null;
}

function syncLogoQuestions(
  questions: OnboardingQuestion[],
  onDark?: ExtractedLogo,
  onLight?: ExtractedLogo
): OnboardingQuestion[] {
  const nonLogo = questions.filter((q) => q.field !== "dark_logo" && q.field !== "light_logo");
  const next: OnboardingQuestion[] = [];
  if (!onDark && onLight) {
    next.push({
      id: "q-dark-logo",
      field: "dark_logo",
      question: "We only found a logo for light backgrounds. How should we handle dark surfaces?",
      reason: "Dark-mode apps and internal tools need a high-contrast logo variant.",
      options: [
        { label: "Auto-invert extracted logo for dark mode", value: "auto-invert" },
        { label: "Upload a custom dark-surface logo", value: "upload" },
      ],
    });
  } else if (!onLight && onDark) {
    next.push({
      id: "q-light-logo",
      field: "light_logo",
      question: "We only found a logo for dark backgrounds. How should we handle light surfaces?",
      reason: "Light-mode customer pages and documents need a dark wordmark variant.",
      options: [
        { label: "Auto-invert extracted logo for light mode", value: "auto-invert" },
        { label: "Upload a custom light-surface logo", value: "upload" },
      ],
    });
  } else if (!onDark && !onLight) {
    next.push({
      id: "q-missing-logos",
      field: "dark_logo",
      question: "No verified company logo was detected on this site. Upload your brand logo?",
      reason: "Agents need a verified company logo so they do not hallucinate placeholders or pick third-party seals.",
      options: [
        { label: "Upload brand logo (SVG or PNG)", value: "upload" },
        { label: "Use wordmark text fallback for now", value: "text-fallback" },
      ],
    });
  }
  return [...next, ...nonLogo];
}

export function applyGeminiLogoDecision(
  extracted: ExtractedBrandData,
  decision: GeminiLogoDecision,
  model: string
): ExtractedBrandData {
  const byId = new Map<string, ExtractedLogo>();
  const register = (l?: ExtractedLogo) => {
    if (l) byId.set(l.id, l);
  };
  register(extracted.logos.onDark);
  register(extracted.logos.onLight);
  register(extracted.logos.mark);
  for (const l of extracted.logos.all) register(l);

  const rejectedSet = new Set(decision.rejectedIds);
  const pickedLight = decision.onLightLogoId ? byId.get(decision.onLightLogoId) : undefined;
  const pickedDark = decision.onDarkLogoId ? byId.get(decision.onDarkLogoId) : undefined;
  const pickedMark = decision.markLogoId
    ? byId.get(decision.markLogoId)
    : extracted.logos.mark && !rejectedSet.has(extracted.logos.mark.id)
      ? extracted.logos.mark
      : undefined;

  const onLight: ExtractedLogo | undefined = pickedLight
    ? { ...pickedLight, surface: pickedLight.surface === "unknown" ? "light" : pickedLight.surface }
    : undefined;
  const onDark: ExtractedLogo | undefined = pickedDark
    ? { ...pickedDark, surface: pickedDark.surface === "unknown" ? "dark" : pickedDark.surface }
    : undefined;

  const orderedAll: ExtractedLogo[] = [];
  const seen = new Set<string>();
  const push = (l?: ExtractedLogo) => {
    if (!l || seen.has(l.id) || rejectedSet.has(l.id)) return;
    seen.add(l.id);
    orderedAll.push(l);
  };
  push(onLight);
  push(onDark);
  push(pickedMark);
  for (const l of extracted.logos.all) push(l);

  return {
    ...extracted,
    logos: {
      onDark,
      onLight,
      mark: pickedMark,
      all: orderedAll.slice(0, 12),
      verification: {
        verifiedBy: "gemini-vision",
        model,
        confidence: decision.confidence,
        reason: decision.reason || undefined,
        rejectedCount: rejectedSet.size,
      },
    },
    questions: syncLogoQuestions(extracted.questions, onDark, onLight),
  };
}
