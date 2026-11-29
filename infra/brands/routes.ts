/**
 * Unified Brand CRUD, DESIGN.md export, Auto-RAG indexing, and Human-Review
 * escalation routes mounted on qontext-core.
 */
import type { ExtractedBrandData } from "../../packages/schema/src/index";
import type {
  BrandSystemProfile,
  BrandVoiceAxis,
  BrandVoiceExample,
} from "../../apps/web/src/types/brandSystem";
import { renderBrandBookHtml } from "../../apps/web/src/lib/brandExports";
import type { GeminiClient } from "../ai/gemini";
import type { BrandRagService } from "../rag/service";
import type { GcsAssetStore } from "../storage/gcs";
import type { ClickHouseTelemetry } from "../telemetry/clickhouse";
import { extractedToBrandProfile, serializeProfileToDesignMd } from "./bridge";
import {
  buildBrandChannelDeliverable,
  DELIVERABLE_CHANNELS,
  isDeliverableChannel,
  renderChannelDeliverableMarkdown,
} from "./deliverables";
import { analyzeBrandPhotos } from "./photoContext";
import { applyBrandPatch, type BrandPatchPayload } from "./patch";
import { runBrandPlayground } from "./playground";
import { indexBrandProfileInRag } from "./ragIndexer";
import { handleBrandSourcesRoute, resolvePublicOrigin } from "./sources";
import type { BrandStore } from "./store";
import { renderBrandTokensCss } from "./tokensCss";
import { buildCopyContextFromExtracted, extractBrandToneWithLlm } from "./toneContext";

export interface BrandRouteDeps {
  store: BrandStore;
  rag: BrandRagService;
  gemini?: GeminiClient;
  assetStore?: GcsAssetStore;
  extractorUrl?: string;
  fetchImpl?: typeof fetch;
  telemetry?: ClickHouseTelemetry;
  jsonHeaders: (extra?: Record<string, string>) => Record<string, string>;
  securityHeaders: Record<string, string>;
}

export interface SaveAndEnrichOptions {
  copyContext?: string;
  triggerToneExtraction?: boolean;
}

const SAFE_IMAGE_DATA_URI_MIME_RE = /^image\/(png|jpe?g|webp|gif|svg\+xml)$/i;
const inFlightToneBrands = new Set<string>();

function safeDecodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export interface ToneOfVoicePatch {
  tagline?: string;
  targetAudience?: string;
  brandValues?: string[];
  toneKeywords?: string[];
  voiceRules?: string[];
  avoid?: string[];
  ctaVerbs?: string[];
  pronoun?: string;
  headingCase?: string;
  axes?: BrandVoiceAxis[];
  axisUpdate?: { id: string; value: number };
  examples?: BrandVoiceExample[];
}

function sanitizeStringList(input: unknown, max: number, maxLen = 140): string[] {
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

export function applyToneOfVoicePatch(
  existing: BrandSystemProfile,
  patch: ToneOfVoicePatch
): BrandSystemProfile {
  const prevIntent = existing.master.intent;
  const prevSignals = prevIntent.signals ?? {};

  const nextTagline =
    typeof patch.tagline === "string"
      ? patch.tagline.replace(/\s+/g, " ").trim().slice(0, 220)
      : existing.master.tagline;

  const nextTargetAudience =
    typeof patch.targetAudience === "string"
      ? patch.targetAudience.replace(/\s+/g, " ").trim().slice(0, 220)
      : prevIntent.targetAudience;

  const nextBrandValues = Array.isArray(patch.brandValues)
    ? sanitizeStringList(patch.brandValues, 8, 80)
    : prevIntent.brandValues;

  const nextToneKeywords = Array.isArray(patch.toneKeywords)
    ? sanitizeStringList(patch.toneKeywords, 8, 60)
    : prevIntent.toneKeywords;

  const nextVoiceRules = Array.isArray(patch.voiceRules)
    ? sanitizeStringList(patch.voiceRules, 10, 160)
    : prevIntent.voiceRules;

  const nextAvoid = Array.isArray(patch.avoid)
    ? sanitizeStringList(patch.avoid, 10, 160)
    : prevSignals.avoid;

  const nextCtaVerbs = Array.isArray(patch.ctaVerbs)
    ? sanitizeStringList(patch.ctaVerbs, 12, 48)
    : prevSignals.ctaVerbs;

  const nextPronoun =
    typeof patch.pronoun === "string"
      ? patch.pronoun.replace(/\s+/g, " ").trim().slice(0, 60)
      : prevSignals.pronoun;

  const nextHeadingCase =
    typeof patch.headingCase === "string"
      ? patch.headingCase.replace(/\s+/g, " ").trim().slice(0, 60)
      : prevSignals.headingCase;

  let nextAxes = prevSignals.axes;
  if (Array.isArray(patch.axes)) {
    const sanitized: BrandVoiceAxis[] = [];
    for (const raw of patch.axes) {
      if (!raw || typeof raw !== "object") continue;
      const left = typeof raw.left === "string" ? raw.left.trim().slice(0, 28) : "";
      const right = typeof raw.right === "string" ? raw.right.trim().slice(0, 28) : "";
      const num = Number(raw.value);
      if (!left || !right || !Number.isFinite(num)) continue;
      const id =
        typeof raw.id === "string" && raw.id.trim()
          ? raw.id.trim().toLowerCase().slice(0, 24)
          : `${left.toLowerCase()}-${right.toLowerCase()}`;
      sanitized.push({
        id,
        left,
        right,
        value: Math.max(1, Math.min(5, Math.round(num))),
      });
      if (sanitized.length >= 6) break;
    }
    nextAxes = sanitized;
  }
  if (patch.axisUpdate && typeof patch.axisUpdate.id === "string" && Number.isFinite(Number(patch.axisUpdate.value))) {
    const clamped = Math.max(1, Math.min(5, Math.round(Number(patch.axisUpdate.value))));
    const baseAxes = nextAxes ?? [];
    nextAxes = baseAxes.map((ax) => (ax.id === patch.axisUpdate!.id ? { ...ax, value: clamped } : ax));
  }

  let nextExamples = prevSignals.examples;
  if (Array.isArray(patch.examples)) {
    const sanitized: BrandVoiceExample[] = [];
    for (const raw of patch.examples) {
      if (!raw || typeof raw !== "object") continue;
      const context = typeof raw.context === "string" ? raw.context.trim().slice(0, 48) : "";
      const say = typeof raw.say === "string" ? raw.say.trim().slice(0, 140) : "";
      const avoid = typeof raw.avoid === "string" ? raw.avoid.trim().slice(0, 140) : "";
      if (!context || !say || !avoid) continue;
      sanitized.push({ context, say, avoid });
      if (sanitized.length >= 4) break;
    }
    nextExamples = sanitized;
  }

  return {
    ...existing,
    master: {
      ...existing.master,
      tagline: nextTagline,
      intent: {
        ...prevIntent,
        targetAudience: nextTargetAudience,
        brandValues: nextBrandValues,
        toneKeywords: nextToneKeywords,
        voiceRules: nextVoiceRules,
        toneStatus: "ready",
        toneSource: "manual",
        signals: {
          ...prevSignals,
          ...(nextPronoun !== undefined ? { pronoun: nextPronoun } : {}),
          ...(nextHeadingCase !== undefined ? { headingCase: nextHeadingCase } : {}),
          ...(nextCtaVerbs !== undefined ? { ctaVerbs: nextCtaVerbs } : {}),
          ...(nextAvoid !== undefined ? { avoid: nextAvoid } : {}),
          ...(nextAxes !== undefined ? { axes: nextAxes } : {}),
          ...(nextExamples !== undefined ? { examples: nextExamples } : {}),
        },
      },
    },
  };
}

export function saveAndEnrichBrand(
  brandId: string,
  profile: BrandSystemProfile,
  deps: BrandRouteDeps,
  overrideKey?: string,
  opts?: SaveAndEnrichOptions
) {
  const hasGemini = Boolean(deps.gemini && (deps.gemini.isConfigured() || overrideKey));
  const shouldRunTone = Boolean(
    opts?.triggerToneExtraction &&
      hasGemini &&
      profile.master.intent.toneSource !== "llm" &&
      profile.master.intent.toneSource !== "manual" &&
      !inFlightToneBrands.has(brandId)
  );

  const profileToSave: BrandSystemProfile = shouldRunTone
    ? {
        ...profile,
        master: {
          ...profile.master,
          intent: {
            ...profile.master.intent,
            toneStatus: "extracting",
            toneSource: profile.master.intent.toneSource ?? "heuristic",
          },
        },
      }
    : profile;

  if (shouldRunTone) {
    inFlightToneBrands.add(brandId);
  }

  return deps.store
    .saveBrand(brandId, profileToSave)
    .then(async (saved) => {
      const isOfflineMemory =
        deps.rag.getStatus().mode === "memory" && !deps.gemini?.isConfigured() && !overrideKey;
      if (isOfflineMemory) {
        await indexBrandProfileInRag(deps.rag, saved.profile, overrideKey);
        return saved;
      }
      // Never block onboarding/save HTTP responses on multi-image Gemini Vision, LLM Tone extraction, or Firestore RAG indexing.
      void (async () => {
        try {
          const [photoRes, toneRes] = await Promise.allSettled([
            analyzeBrandPhotos(saved.profile, deps.gemini, overrideKey, {
              assetStore: deps.assetStore,
            }),
            shouldRunTone
              ? extractBrandToneWithLlm(saved.profile, deps.gemini, overrideKey, opts?.copyContext)
              : Promise.resolve(null),
          ]);

          const latest = (await deps.store.getBrand(brandId)) ?? saved.profile;
          let nextProfile = latest;
          let changed = false;

          if (photoRes.status === "fulfilled" && photoRes.value !== saved.profile) {
            nextProfile = {
              ...nextProfile,
              images: photoRes.value.images,
              photoStyle: photoRes.value.photoStyle,
              photoClusters: photoRes.value.photoClusters,
            };
            changed = true;
          }

          if (shouldRunTone && latest.master.intent.toneSource !== "manual") {
            if (toneRes.status === "fulfilled" && toneRes.value) {
              nextProfile = {
                ...nextProfile,
                master: {
                  ...nextProfile.master,
                  intent: toneRes.value,
                },
              };
              changed = true;
            } else {
              nextProfile = {
                ...nextProfile,
                master: {
                  ...nextProfile.master,
                  intent: {
                    ...nextProfile.master.intent,
                    toneStatus: "failed",
                  },
                },
              };
              changed = true;
            }
          }

          let finalProfile = nextProfile;
          if (changed) {
            const resaved = await deps.store.saveBrand(brandId, nextProfile);
            finalProfile = resaved.profile;
          }
          await indexBrandProfileInRag(deps.rag, finalProfile, overrideKey);
        } catch {
          // Non-fatal background enrichment.
        } finally {
          if (shouldRunTone) {
            inFlightToneBrands.delete(brandId);
          }
        }
      })();
      return saved;
    })
    .catch((err) => {
      if (shouldRunTone) {
        inFlightToneBrands.delete(brandId);
      }
      throw err;
    });
}

export async function handleBrandRoute(
  req: Request,
  url: URL,
  deps: BrandRouteDeps
): Promise<Response | null> {
  const { store, rag, jsonHeaders, securityHeaders } = deps;

  if (url.pathname === "/api/brands" && req.method === "GET") {
    return Response.json({ brands: await store.listBrandsAsync() }, { headers: jsonHeaders() });
  }

  // Convert ExtractedBrandData -> BrandSystemProfile, persist & auto-index RAG
  if (url.pathname === "/api/brands/from-extract" && req.method === "POST") {
    try {
      const body = (await req.json()) as {
        extracted?: ExtractedBrandData;
        brandId?: string;
        brandName?: string;
      };
      if (!body.extracted || typeof body.extracted !== "object") {
        return Response.json(
          { error: { code: "invalid_request", message: "Field 'extracted' is required." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const mapped = extractedToBrandProfile(body.extracted, {
        id: body.brandId,
        brandName: body.brandName,
      });
      const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
      const saved = await saveAndEnrichBrand(mapped.id, mapped, deps, overrideKey, {
        copyContext: buildCopyContextFromExtracted(body.extracted),
        triggerToneExtraction: true,
      });
      return Response.json(saved, { headers: jsonHeaders() });
    } catch {
      return Response.json(
        { error: { code: "invalid_json", message: "Invalid JSON payload." } },
        { status: 400, headers: jsonHeaders() }
      );
    }
  }

  // Match /api/brands/:id, /api/brands/:id/design.md, /api/brands/:id/reviews[/:reviewId]
  const match = url.pathname.match(/^\/api\/brands\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?$/);
  if (!match) return null;

  let brandId: string;
  try {
    brandId = decodeURIComponent(match[1]);
  } catch {
    return Response.json({ error: { code: "bad_id", message: "Invalid brand id." } }, { status: 400, headers: jsonHeaders() });
  }
  const sub = match[2];
  const subId = match[3];

  if (!sub && req.method === "GET") {
    const profile = await store.getBrand(brandId);
    if (!profile) {
      return Response.json(
        { error: { code: "not_found", message: `Brand "${brandId}" not found.` } },
        { status: 404, headers: jsonHeaders() }
      );
    }
    return Response.json(profile, { headers: jsonHeaders() });
  }

  if (!sub && req.method === "PATCH") {
    try {
      const existing = await store.getBrand(brandId);
      if (!existing) {
        return Response.json(
          { error: { code: "not_found", message: `Brand "${brandId}" not found.` } },
          { status: 404, headers: jsonHeaders() }
        );
      }
      const patch = (await req.json()) as BrandPatchPayload &
        ToneOfVoicePatch & {
          tone?: ToneOfVoicePatch;
          intent?: Partial<BrandSystemProfile["master"]["intent"]>;
        };
      if (!patch || typeof patch !== "object") {
        return Response.json(
          { error: { code: "invalid_patch", message: "Expected a JSON patch object." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      let { profile: patched, appliedFields } = applyBrandPatch(existing, patch);
      const hasTonePatch =
        Boolean(patch.tone && typeof patch.tone === "object") ||
        Boolean(patch.intent && typeof patch.intent === "object") ||
        "tagline" in patch ||
        "voiceRules" in patch ||
        "toneKeywords" in patch ||
        "axes" in patch ||
        "axisUpdate" in patch;
      if (hasTonePatch) {
        const nestedTone = patch.tone && typeof patch.tone === "object" ? patch.tone : {};
        const nestedIntent = patch.intent && typeof patch.intent === "object" ? patch.intent : {};
        const nestedSignals =
          nestedIntent.signals && typeof nestedIntent.signals === "object" ? nestedIntent.signals : {};
        patched = applyToneOfVoicePatch(patched, {
          tagline: nestedTone.tagline ?? patch.tagline,
          targetAudience: nestedTone.targetAudience ?? nestedIntent.targetAudience ?? patch.targetAudience,
          brandValues: nestedTone.brandValues ?? nestedIntent.brandValues ?? patch.brandValues,
          toneKeywords: nestedTone.toneKeywords ?? nestedIntent.toneKeywords ?? patch.toneKeywords,
          voiceRules: nestedTone.voiceRules ?? nestedIntent.voiceRules ?? patch.voiceRules,
          avoid: nestedTone.avoid ?? nestedSignals.avoid ?? patch.avoid,
          ctaVerbs: nestedTone.ctaVerbs ?? nestedSignals.ctaVerbs ?? patch.ctaVerbs,
          pronoun: nestedTone.pronoun ?? nestedSignals.pronoun ?? patch.pronoun,
          headingCase: nestedTone.headingCase ?? nestedSignals.headingCase ?? patch.headingCase,
          axes: nestedTone.axes ?? nestedSignals.axes ?? patch.axes,
          axisUpdate: nestedTone.axisUpdate ?? patch.axisUpdate,
          examples: nestedTone.examples ?? nestedSignals.examples ?? patch.examples,
        });
      }
      const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
      const saved = await saveAndEnrichBrand(brandId, patched, deps, overrideKey);
      return Response.json({ ...saved, appliedFields }, { headers: jsonHeaders() });
    } catch {
      return Response.json(
        { error: { code: "invalid_json", message: "Invalid JSON payload." } },
        { status: 400, headers: jsonHeaders() }
      );
    }
  }

  if (!sub && req.method === "PUT") {
    try {
      const profile = (await req.json()) as BrandSystemProfile;
      if (!profile || typeof profile !== "object" || !profile.master || !Array.isArray(profile.master.colors)) {
        return Response.json(
          { error: { code: "invalid_profile", message: "Expected a valid BrandSystemProfile JSON body." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      // Preserve completed background LLM tone when client sends a stale 'extracting' snapshot.
      let profileToPersist = profile;
      if (profile.master.intent?.toneStatus === "extracting") {
        const existing = await store.getBrand(brandId);
        const existingStatus = existing?.master.intent?.toneStatus;
        if (existing && (existingStatus === "ready" || existingStatus === "failed")) {
          profileToPersist = {
            ...profile,
            master: {
              ...profile.master,
              intent: existing.master.intent,
            },
          };
        }
      }
      const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
      const saved = await saveAndEnrichBrand(brandId, profileToPersist, deps, overrideKey);
      return Response.json(saved, { headers: jsonHeaders() });
    } catch {
      return Response.json(
        { error: { code: "invalid_json", message: "Invalid JSON payload." } },
        { status: 400, headers: jsonHeaders() }
      );
    }
  }

  if ((!sub || sub === "tone") && req.method === "PATCH") {
    try {
      const existing = await store.getBrand(brandId);
      if (!existing) {
        return Response.json(
          { error: { code: "not_found", message: `Brand "${brandId}" not found.` } },
          { status: 404, headers: jsonHeaders() }
        );
      }
      const body = (await req.json()) as
        | (ToneOfVoicePatch & {
            tone?: ToneOfVoicePatch;
            intent?: Partial<BrandSystemProfile["master"]["intent"]>;
          })
        | null;
      if (!body || typeof body !== "object") {
        return Response.json(
          { error: { code: "invalid_patch", message: "Expected a JSON patch body." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const nestedTone = body.tone && typeof body.tone === "object" ? body.tone : {};
      const nestedIntent = body.intent && typeof body.intent === "object" ? body.intent : {};
      const nestedSignals =
        nestedIntent.signals && typeof nestedIntent.signals === "object" ? nestedIntent.signals : {};

      const mergedPatch: ToneOfVoicePatch = {
        tagline: nestedTone.tagline ?? body.tagline,
        targetAudience: nestedTone.targetAudience ?? nestedIntent.targetAudience ?? body.targetAudience,
        brandValues: nestedTone.brandValues ?? nestedIntent.brandValues ?? body.brandValues,
        toneKeywords: nestedTone.toneKeywords ?? nestedIntent.toneKeywords ?? body.toneKeywords,
        voiceRules: nestedTone.voiceRules ?? nestedIntent.voiceRules ?? body.voiceRules,
        avoid: nestedTone.avoid ?? nestedSignals.avoid ?? body.avoid,
        ctaVerbs: nestedTone.ctaVerbs ?? nestedSignals.ctaVerbs ?? body.ctaVerbs,
        pronoun: nestedTone.pronoun ?? nestedSignals.pronoun ?? body.pronoun,
        headingCase: nestedTone.headingCase ?? nestedSignals.headingCase ?? body.headingCase,
        axes: nestedTone.axes ?? nestedSignals.axes ?? body.axes,
        axisUpdate: nestedTone.axisUpdate ?? body.axisUpdate,
        examples: nestedTone.examples ?? nestedSignals.examples ?? body.examples,
      };

      const updated = applyToneOfVoicePatch(existing, mergedPatch);
      const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
      const saved = await saveAndEnrichBrand(brandId, updated, deps, overrideKey);
      return Response.json(saved, { headers: jsonHeaders() });
    } catch {
      return Response.json(
        { error: { code: "invalid_json", message: "Invalid JSON payload." } },
        { status: 400, headers: jsonHeaders() }
      );
    }
  }

  if (sub === "sources" || sub === "media") {
    const sourceRes = await handleBrandSourcesRoute(req, url, brandId, sub, subId, {
      store,
      rag,
      gemini: deps.gemini,
      assetStore: deps.assetStore,
      extractorUrl: deps.extractorUrl,
      fetchImpl: deps.fetchImpl,
      onIndexProfile: (p, key) => indexBrandProfileInRag(rag, p, key),
      jsonHeaders,
      securityHeaders,
    });
    if (sourceRes) return sourceRes;
  }

  if (sub === "design.md" && req.method === "GET") {
    const profile = await store.getBrand(brandId);
    if (!profile) {
      return new Response(`Brand "${brandId}" not found.\n`, { status: 404, headers: securityHeaders });
    }
    const md = serializeProfileToDesignMd(profile, { origin: resolvePublicOrigin(req, url) });
    return new Response(md, {
      headers: {
        ...securityHeaders,
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (sub === "tokens.css" && req.method === "GET") {
    const profile = await store.getBrand(brandId);
    if (!profile) {
      return new Response(`/* Brand "${brandId}" not found. */\n`, { status: 404, headers: securityHeaders });
    }
    const css = renderBrandTokensCss(profile, { origin: resolvePublicOrigin(req, url) });
    return new Response(css, {
      headers: {
        ...securityHeaders,
        "Content-Type": "text/css; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
    });
  }

  if (sub === "deliverables" && req.method === "GET") {
    const profile = await store.getBrand(brandId);
    if (!profile) {
      return Response.json(
        { error: { code: "not_found", message: `Brand "${brandId}" not found.` } },
        { status: 404, headers: jsonHeaders() }
      );
    }
    const origin = resolvePublicOrigin(req, url);
    if (!subId) {
      const slug = encodeURIComponent(profile.id);
      return Response.json(
        {
          brandId: profile.id,
          channels: DELIVERABLE_CHANNELS.map((ch) => ({
            channel: ch,
            url: `${origin}/api/brands/${slug}/deliverables/${ch}`,
            markdownUrl: `${origin}/api/brands/${slug}/deliverables/${ch}?format=md`,
            mcpResourceUri: `qontext://brand/${slug}/channel/${ch}`,
          })),
        },
        { headers: jsonHeaders() }
      );
    }
    const channelRaw = (safeDecodeSegment(subId) ?? "").trim().toLowerCase();
    if (!isDeliverableChannel(channelRaw)) {
      return Response.json(
        {
          error: {
            code: "invalid_channel",
            message: `Channel must be one of: ${DELIVERABLE_CHANNELS.join(", ")}.`,
          },
        },
        { status: 400, headers: jsonHeaders() }
      );
    }
    const deliverable = buildBrandChannelDeliverable(profile, channelRaw, origin);
    const wantMd =
      url.searchParams.get("format") === "md" ||
      url.searchParams.get("format") === "markdown" ||
      (req.headers.get("accept") || "").includes("text/markdown");
    if (wantMd) {
      return new Response(renderChannelDeliverableMarkdown(deliverable), {
        headers: {
          ...securityHeaders,
          "Content-Type": "text/markdown; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }
    return Response.json(deliverable, { headers: jsonHeaders() });
  }

  if (sub === "logos" && subId && req.method === "GET") {
    const decodedSubId = safeDecodeSegment(subId);
    if (!decodedSubId) {
      return Response.json({ error: { code: "bad_id", message: "Invalid logo variant." } }, { status: 400, headers: jsonHeaders() });
    }
    const profile = await store.getBrand(brandId);
    if (!profile) {
      return new Response("Brand not found", { status: 404, headers: securityHeaders });
    }
    const cleanVariant = decodedSubId.replace(/\.(svg|png|webp|jpg|jpeg)$/i, "").toLowerCase();
    const logo =
      cleanVariant === "dark"
        ? profile.logos?.onDark ?? profile.logos?.onLight
        : cleanVariant === "light"
          ? profile.logos?.onLight ?? profile.logos?.onDark
          : profile.logos?.mark ?? profile.logos?.onDark ?? profile.logos?.onLight;
    if (!logo) {
      return new Response("Logo not found", { status: 404, headers: securityHeaders });
    }
    if (logo.svgMarkup) {
      return new Response(logo.svgMarkup, {
        headers: {
          ...securityHeaders,
          "Content-Security-Policy": "sandbox",
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }
    if (logo.dataUri) {
      const m = logo.dataUri.match(/^data:([^;]+);base64,(.+)$/i);
      if (m && SAFE_IMAGE_DATA_URI_MIME_RE.test(m[1])) {
        const isSvg = m[1].toLowerCase() === "image/svg+xml";
        return new Response(Buffer.from(m[2], "base64"), {
          headers: {
            ...securityHeaders,
            ...(isSvg ? { "Content-Security-Policy": "sandbox" } : {}),
            "Content-Type": m[1].toLowerCase(),
            "Cache-Control": "no-store",
          },
        });
      }
    }
    return new Response("Logo binary unavailable", { status: 404, headers: securityHeaders });
  }

  if (sub === "playground" && !subId && req.method === "POST") {
    if (!deps.gemini) {
      return Response.json(
        { error: { code: "gemini_unavailable", message: "Gemini client unavailable." } },
        { status: 503, headers: jsonHeaders() }
      );
    }
    try {
      const body = (await req.json()) as { prompt?: string; treePath?: string };
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) {
        return Response.json(
          { error: { code: "invalid_request", message: "Field 'prompt' is required." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const overrideGeminiKey = req.headers.get("x-gemini-api-key") || undefined;
      const result = await runBrandPlayground(
        {
          brandId,
          prompt,
          treePath: typeof body.treePath === "string" ? body.treePath : "/customer-web",
          overrideGeminiKey,
          origin: resolvePublicOrigin(req, url),
        },
        { store, rag, gemini: deps.gemini, telemetry: deps.telemetry }
      );
      return Response.json(result, { headers: jsonHeaders() });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Playground run failed.";
      const status = /not found/i.test(message) ? 404 : 500;
      return Response.json(
        { error: { code: "playground_failed", message } },
        { status, headers: jsonHeaders() }
      );
    }
  }

  if (sub === "brand-book.html" && req.method === "GET") {
    const profile = await store.getBrand(brandId);
    if (!profile) {
      return new Response(`Brand "${brandId}" not found.\n`, { status: 404, headers: securityHeaders });
    }
    return new Response(renderBrandBookHtml(profile), {
      headers: {
        ...securityHeaders,
        "Content-Security-Policy": [
          "default-src 'none'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.bunny.net https://api.fontshare.com https://use.typekit.net https://rsms.me",
          "font-src 'self' data: https:",
          "script-src 'unsafe-inline'",
          "img-src 'self' data: blob: https:",
          "base-uri 'none'",
          "form-action 'none'",
          "frame-ancestors 'none'",
        ].join("; "),
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (sub === "reviews" && !subId && req.method === "GET") {
    return Response.json({ reviews: await store.listReviewsAsync(brandId) }, { headers: jsonHeaders() });
  }

  if (sub === "reviews" && !subId && req.method === "POST") {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const summary = typeof body.summary === "string" ? body.summary.trim() : "";
      if (!title || !summary) {
        return Response.json(
          { error: { code: "invalid_request", message: "Fields 'title' and 'summary' are required." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const review = await store.addReview({
        brandId,
        treePath: typeof body.treePath === "string" ? body.treePath : "/",
        kind: body.kind === "proposal" ? "proposal" : "escalation",
        title,
        summary,
        sourceAgent: typeof body.sourceAgent === "string" ? body.sourceAgent : "agent-kit",
        file: typeof body.file === "string" ? body.file : undefined,
        violations: Array.isArray(body.violations)
          ? body.violations.map((v) => String(v))
          : undefined,
        proposedRule: typeof body.proposedRule === "string" ? body.proposedRule : undefined,
        previewHtml:
          typeof body.previewHtml === "string" ? body.previewHtml.slice(0, 12_000) : undefined,
        score: typeof body.score === "number" && Number.isFinite(body.score) ? body.score : undefined,
      });
      return Response.json(review, { status: 201, headers: jsonHeaders() });
    } catch {
      return Response.json(
        { error: { code: "invalid_json", message: "Invalid JSON payload." } },
        { status: 400, headers: jsonHeaders() }
      );
    }
  }

  if (sub === "reviews" && subId && req.method === "PATCH") {
    try {
      const body = (await req.json()) as { status?: string };
      if (body.status !== "approved" && body.status !== "rejected") {
        return Response.json(
          { error: { code: "invalid_request", message: "Status must be 'approved' or 'rejected'." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const reviewId = safeDecodeSegment(subId);
      if (!reviewId) {
        return Response.json(
          { error: { code: "bad_id", message: "Invalid review id." } },
          { status: 400, headers: jsonHeaders() }
        );
      }
      const updated = await store.updateReviewStatus(reviewId, body.status);
      if (!updated) {
        return Response.json(
          { error: { code: "not_found", message: "Review item not found." } },
          { status: 404, headers: jsonHeaders() }
        );
      }
      // If a proposed rule was approved, attach it to the matching sub-layer (or master voice rules),
      // regenerate DESIGN.md, persist, and re-index RAG so every agent gets the update immediately.
      if (updated.status === "approved" && updated.proposedRule) {
        const profile = await store.getBrand(brandId);
        if (profile) {
          const targetSub =
            updated.treePath && updated.treePath !== "/"
              ? profile.subLayers.find(
                  (s) =>
                    s.treePath === updated.treePath || updated.treePath.startsWith(`${s.treePath}/`)
                )
              : undefined;
          let changed = false;
          if (targetSub && !targetSub.rules.includes(updated.proposedRule)) {
            targetSub.rules.push(updated.proposedRule);
            changed = true;
          } else if (!profile.master.intent.voiceRules.includes(updated.proposedRule)) {
            profile.master.intent.voiceRules.push(updated.proposedRule);
            changed = true;
          }
          if (changed) {
            const saved = await store.saveBrand(brandId, profile);
            const overrideKey = req.headers.get("x-gemini-api-key") || undefined;
            await indexBrandProfileInRag(rag, saved.profile, overrideKey);
          }
        }
      }
      return Response.json(updated, { headers: jsonHeaders() });
    } catch {
      return Response.json(
        { error: { code: "invalid_json", message: "Invalid JSON payload." } },
        { status: 400, headers: jsonHeaders() }
      );
    }
  }

  return null;
}
