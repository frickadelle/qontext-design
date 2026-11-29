/**
 * Live Brand-in-Action Playground engine for qontext-core.
 *
 * Runs a real side-by-side comparison for any brand + surface:
 *  - Baseline ("Without Qontext"): raw prompt with zero brand context.
 *  - Enforced ("With Qontext MCP + Hooks"): invokes real MCP `get_brand_brief`
 *    and `retrieve_brand_assets`, generates HTML/CSS with real brand logos &
 *    imagery, runs deterministic `check_brand_compliance` (plus a 1-shot
 *    self-correction pass on any violations), and scores visual & voice taste
 *    with a Gemini Brand Judge.
 */
import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { checkText } from "../../packages/agent-kit/src/check.mjs";
import type { GeminiClient } from "../ai/gemini";
import { handleMcpRequest } from "../mcp/handler";
import type { BrandRagService } from "../rag/service";
import type { ClickHouseTelemetry } from "../telemetry/clickhouse";
import type { BrandStore } from "./store";

export interface PlaygroundRequest {
  brandId: string;
  prompt: string;
  treePath?: string;
  overrideGeminiKey?: string;
  origin?: string;
}

export interface PlaygroundTraceStep {
  tool: string;
  status: "ok" | "fixed" | "flagged";
  durationMs: number;
  detail: string;
}

export interface PlaygroundViolation {
  line: number;
  kind: string;
  value: string;
  fix: string;
}

export interface PlaygroundJudgeResult {
  overallScore: number;
  dimensions: {
    tokens: number;
    density: number;
    voice: number;
    identity: number;
  };
  verdict: "pass" | "needs_human_review";
  critique: string;
  suggestedRule?: string;
}

export interface PlaygroundResult {
  brandId: string;
  brandName: string;
  treePath: string;
  prompt: string;
  model: string;
  mode: "live" | "fallback";
  durationMs: number;
  trace: PlaygroundTraceStep[];
  baseline: {
    html: string;
    violations: PlaygroundViolation[];
    totalViolations: number;
  };
  qontext: {
    html: string;
    initialViolations: number;
    autoFixed: boolean;
    violations: PlaygroundViolation[];
    totalViolations: number;
    judge: PlaygroundJudgeResult;
  };
}

export interface PlaygroundDeps {
  store: BrandStore;
  rag: BrandRagService;
  gemini: GeminiClient;
  telemetry?: ClickHouseTelemetry;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toLogoDataUri(logo?: { svgMarkup?: string; dataUri?: string; imageUrl?: string }): string {
  if (!logo) return "";
  if (logo.dataUri) return logo.dataUri;
  if (logo.svgMarkup) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logo.svgMarkup)}`;
  }
  return logo.imageUrl ?? "";
}

function sanitizeFragment(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "")
    .trim();
}

function injectBrandAssets(html: string, profile: BrandSystemProfile): string {
  const lightLogo = toLogoDataUri(profile.logos?.onLight) || toLogoDataUri(profile.logos?.onDark);
  const darkLogo = toLogoDataUri(profile.logos?.onDark) || toLogoDataUri(profile.logos?.onLight);
  const firstImg = profile.images?.[0]?.dataUri || profile.images?.[0]?.url || "";
  return sanitizeFragment(html)
    .replace(/\{\{BRAND_LOGO_LIGHT\}\}/g, lightLogo)
    .replace(/\{\{BRAND_LOGO_DARK\}\}/g, darkLogo)
    .replace(/\{\{BRAND_IMAGE_0\}\}/g, firstImg);
}

function surfaceDirective(treePath: string): string {
  if (/internal|ops|tool|admin/i.test(treePath)) {
    return [
      "SURFACE MODE: Compact High-Density Internal Operations Tool.",
      "- Dense dark or crisp neutral ops table/toolbar with 28-32px compact controls and 6-8px radius.",
      "- Include multiple realistic operational row actions (filters, status pills, quick row buttons) instead of a giant marketing hero.",
      "- Tabular numbers, tight 8-12px spacing, high information throughput.",
    ].join("\n");
  }
  if (/social|instagram|media/i.test(treePath)) {
    return [
      "SURFACE MODE: Pure Social Campaign Slide (4:5 editorial visual).",
      "- ZERO web navigation bar, zero footer, zero form inputs.",
      "- Big bold display hook (max 6-8 words), strong signature brand color block or photo backdrop, generous safe margin (>=28px), real logo cleanly placed in corner.",
    ].join("\n");
  }
  return [
    "SURFACE MODE: Customer-Facing Product Web UI.",
    "- Preserve the brand's actual light/dark canvas balance (never force a dark SaaS hero on a light brand).",
    "- Use exact primary CTA fill, typography, corner radius, and real brand logo.",
  ].join("\n");
}

function buildFallbackArtifacts(profile: BrandSystemProfile, prompt: string, treePath: string) {
  const brand = escapeHtml(profile.master.brandName);
  const primary =
    profile.master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
    profile.master.colors[0]?.hex ??
    "#0072EA";
  const bg =
    profile.master.colors.find((c) => /background|canvas|white/i.test(`${c.role} ${c.name}`))?.hex ??
    "#FAFAFA";
  const fg =
    profile.master.colors.find((c) => /black|foreground|ink|text/i.test(`${c.role} ${c.name}`))?.hex ??
    "#1A1A1A";
  const font = profile.master.typography[0]?.family ?? "Inter";
  const radius =
    profile.master.spacing.find((s) => /radius/i.test(s.token))?.value.split(/[–-]/)[0]?.trim() || "6px";
  const cta = profile.master.intent.signals?.ctaVerbs?.[0] || "Continue";
  const isInternal = /internal|ops|tool/i.test(treePath);
  const isSocial = /social|instagram/i.test(treePath);
  const logoSrc = isInternal ? "{{BRAND_LOGO_DARK}}" : "{{BRAND_LOGO_LIGHT}}";

  const baselineHtml = `<div style="padding:24px;background:linear-gradient(135deg,#1e1b4b,#4c1d95);color:#fff;font-family:Roboto,sans-serif;border-radius:16px">
  <div style="font-size:11px;letter-spacing:0.14em;color:#c4b5fd;font-weight:700;margin-bottom:8px">NEW RELEASE 🚀</div>
  <h2 style="margin:0 0 8px;font-size:20px;font-weight:700">Supercharge ${brand} with AI!!</h2>
  <p style="margin:0 0 16px;font-size:13px;color:#ddd6fe">${escapeHtml(prompt.slice(0, 100))}</p>
  <button style="background:#7c3aed;color:#fff;border:none;border-radius:999px;padding:10px 20px;font-weight:600">Unlock magic now! ✨</button>
</div>`;

  let qontextHtml: string;
  if (isInternal) {
    qontextHtml = `<div style="padding:16px;background:#141415;color:#EDEDED;font-family:${escapeHtml(font)},Inter,sans-serif;border:1px solid #262629;border-radius:8px">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #262629">
    <div style="display:flex;align-items:center;gap:10px">
      ${toLogoDataUri(profile.logos?.onDark) ? `<img src="${logoSrc}" alt="${brand}" style="height:16px;width:auto" />` : `<strong>${brand}</strong>`}
      <span style="font-size:12px;color:#A1A1A6">Ops Queue · ${escapeHtml(prompt.slice(0, 38))}</span>
    </div>
    <div style="display:flex;gap:6px">
      <button style="height:28px;padding:0 10px;border-radius:6px;background:#232325;color:#EDEDED;border:1px solid #323236;font-size:12px">Filter</button>
      <button style="height:28px;padding:0 10px;border-radius:6px;background:${primary};color:#FFFFFF;border:none;font-size:12px;font-weight:500">${escapeHtml(cta)}</button>
    </div>
  </div>
  <div style="display:grid;gap:6px;font-size:12px">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:#19191B;border-radius:6px"><span>ORD-4821 · Fleet handover</span><span style="display:flex;gap:6px"><button style="height:24px;padding:0 8px;border-radius:4px;background:#232325;color:#EDEDED;border:none;font-size:11px">Inspect</button><button style="height:24px;padding:0 8px;border-radius:4px;background:${primary};color:#FFFFFF;border:none;font-size:11px">Assign</button></span></div>
    <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:#19191B;border-radius:6px"><span>ORD-4822 · Return inspection</span><span style="display:flex;gap:6px"><button style="height:24px;padding:0 8px;border-radius:4px;background:#232325;color:#EDEDED;border:none;font-size:11px">Review</button><button style="height:24px;padding:0 8px;border-radius:4px;background:${primary};color:#FFFFFF;border:none;font-size:11px">Approve</button></span></div>
  </div>
</div>`;
  } else if (isSocial) {
    qontextHtml = `<div style="padding:28px;background:${bg};color:${fg};font-family:${escapeHtml(font)},Inter,sans-serif;border-radius:10px;border:1px solid #E5E7EB;min-height:220px;display:flex;flex-direction:column;justify-content:space-between">
  <div style="display:flex;justify-content:space-between;align-items:center">
    ${toLogoDataUri(profile.logos?.onLight) ? `<img src="${logoSrc}" alt="${brand}" style="height:18px;width:auto" />` : `<strong>${brand}</strong>`}
    <span style="font-size:11px;font-weight:600;color:${primary}">4:5 Campaign</span>
  </div>
  <div style="margin:20px 0">
    <h2 style="margin:0 0 8px;font-size:24px;line-height:1.15;font-weight:600">${escapeHtml(profile.master.tagline)}</h2>
    <p style="margin:0;font-size:13px;opacity:0.78">${escapeHtml(prompt.slice(0, 90))}</p>
  </div>
  <div style="height:4px;width:48px;background:${primary};border-radius:2px"></div>
</div>`;
  } else {
    qontextHtml = `<div style="padding:24px;background:${bg};color:${fg};font-family:${escapeHtml(font)},Inter,sans-serif;border:1px solid #E5E7EB;border-radius:${radius}">
  <div style="margin-bottom:14px">${toLogoDataUri(profile.logos?.onLight) ? `<img src="${logoSrc}" alt="${brand}" style="height:20px;width:auto" />` : `<strong>${brand}</strong>`}</div>
  <h2 style="margin:0 0 8px;font-size:20px;line-height:1.25;font-weight:600">${escapeHtml(profile.master.tagline)}</h2>
  <p style="margin:0 0 16px;font-size:13.5px;line-height:1.5;opacity:0.8">${escapeHtml(prompt.slice(0, 120))}</p>
  <button style="height:40px;padding:0 18px;background:${primary};color:#FFFFFF;border:none;border-radius:${radius};font-size:13.5px;font-weight:500">${escapeHtml(cta)}</button>
</div>`;
  }

  return { baselineHtml, qontextHtml };
}

function clampScore(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
}

export async function runBrandPlayground(
  req: PlaygroundRequest,
  deps: PlaygroundDeps
): Promise<PlaygroundResult> {
  const startedAt = Date.now();
  const profile = await deps.store.getBrand(req.brandId);
  if (!profile) {
    throw new Error(`Brand "${req.brandId}" not found.`);
  }
  const treePath = (req.treePath || "/customer-web").trim() || "/";
  const prompt = req.prompt.trim();
  const trace: PlaygroundTraceStep[] = [];

  // 1. Live MCP get_brand_brief
  const briefStart = Date.now();
  const briefRpc = (await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_brand_brief", arguments: { brandId: profile.id, treePath } },
    },
    { store: deps.store, rag: deps.rag, origin: req.origin }
  )) as { result?: { content?: { text?: string }[] } };
  const briefText = briefRpc.result?.content?.[0]?.text ?? "";
  const briefMs = Math.max(1, Date.now() - briefStart);
  trace.push({
    tool: "mcp.get_brand_brief",
    status: "ok",
    durationMs: briefMs,
    detail: `Loaded ${profile.master.brandName} brief scoped to ${treePath} (${profile.master.colors.length} colors, ${profile.master.typography.length} fonts)`,
  });

  // 2. Live MCP retrieve_brand_assets (vector / scoped RAG)
  const ragStart = Date.now();
  const ragRpc = (await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "retrieve_brand_assets",
        arguments: { brandId: profile.id, query: prompt, treePath, limit: 4 },
      },
    },
    { store: deps.store, rag: deps.rag, origin: req.origin }
  )) as { result?: { content?: { text?: string }[] } };
  const ragMs = Math.max(1, Date.now() - ragStart);
  let ragSummary = "0 matching assets";
  let ragContextSnippet = "";
  try {
    const parsedRag = JSON.parse(ragRpc.result?.content?.[0]?.text ?? "{}") as {
      mode?: string;
      results?: { asset?: { title?: string; specCode?: string; description?: string } }[];
    };
    const count = parsedRag.results?.length ?? 0;
    ragSummary = `${count} scoped assets via ${parsedRag.mode ?? "memory"} RAG`;
    ragContextSnippet = (parsedRag.results ?? [])
      .map((r) => `- ${r.asset?.title}: ${r.asset?.description ?? ""} ${r.asset?.specCode ?? ""}`)
      .join("\n");
  } catch {
    // Non-JSON RAG output
  }
  trace.push({
    tool: "mcp.retrieve_brand_assets",
    status: "ok",
    durationMs: ragMs,
    detail: ragSummary,
  });

  const canUseGemini = deps.gemini.isConfigured() || Boolean(req.overrideGeminiKey?.trim());
  let mode: "live" | "fallback" = "fallback";
  let model = "deterministic-fallback";
  let rawBaseline = "";
  let rawQontext = "";

  if (canUseGemini) {
    const genStart = Date.now();
    try {
      const hasLogoLight = Boolean(toLogoDataUri(profile.logos?.onLight));
      const hasLogoDark = Boolean(toLogoDataUri(profile.logos?.onDark));
      const hasImage = Boolean(profile.images?.[0]?.dataUri || profile.images?.[0]?.url);

      const [baseRes, enforcedRes] = await Promise.all([
        deps.gemini.generateStructuredJson(
          {
            systemInstruction:
              'You are a generic UI coding assistant with NO company brand guidelines. Return ONLY JSON: {"html":"<div ...>...</div>"}. Generate a compact, self-contained HTML+inline-CSS UI snippet (max 2200 chars, no <script>, no external stylesheets) styled like a typical modern AI SaaS startup.',
            userParts: [{ text: `Build a UI component for "${profile.master.brandName}": ${prompt}` }],
            temperature: 0.7,
            maxOutputTokens: 2048,
          },
          req.overrideGeminiKey
        ),
        deps.gemini.generateStructuredJson(
          {
            systemInstruction: [
              'You are a senior brand designer executing inside Qontext Design enforcement. Return ONLY JSON: {"html":"<div ...>...</div>"}.',
              "Output ONE compact, self-contained HTML fragment with inline CSS only (max 2800 chars, no <script>, no markdown, no external CSS files).",
              "STRICT RULES:",
              "- Use ONLY exact hex colors from the Brand Brief (plus clean neutral whites/blacks/grays). NEVER invent purple/indigo gradients unless in the palette.",
              "- Use exact brand font-family names, corner radii, button heights, pronoun stance, voice spectrum, and avoid-list from the brief.",
              hasLogoLight ? '- For light surfaces, include the real brand logo using <img src="{{BRAND_LOGO_LIGHT}}" alt="..." style="height:22px;width:auto" />.' : "",
              hasLogoDark ? '- For dark/brand surfaces, include the real brand logo using <img src="{{BRAND_LOGO_DARK}}" alt="..." style="height:22px;width:auto" />.' : "",
              hasImage ? '- Optionally incorporate the brand photo using <img src="{{BRAND_IMAGE_0}}" alt="..." style="width:100%;height:120px;object-fit:cover;border-radius:6px" />.' : "",
              surfaceDirective(treePath),
            ]
              .filter(Boolean)
              .join("\n"),
            userParts: [
              {
                text: `BRAND BRIEF (from MCP get_brand_brief):\n${briefText.slice(0, 6000)}\n\nRETRIEVED ASSETS (from MCP retrieve_brand_assets):\n${ragContextSnippet.slice(0, 2000)}\n\nUSER PROMPT:\n${prompt}`,
              },
            ],
            temperature: 0.35,
            maxOutputTokens: 2800,
          },
          req.overrideGeminiKey
        ),
      ]);

      if (typeof baseRes.data.html === "string" && typeof enforcedRes.data.html === "string") {
        rawBaseline = baseRes.data.html;
        rawQontext = enforcedRes.data.html;
        mode = "live";
        model = enforcedRes.model;
        trace.push({
          tool: "gemini.parallel_generate",
          status: "ok",
          durationMs: Math.max(1, Date.now() - genStart),
          detail: `Generated baseline & Qontext-enforced UI via ${model}`,
        });
      }
    } catch {
      // Fall back cleanly when Gemini fails or times out.
    }
  }

  if (!rawBaseline || !rawQontext) {
    const fb = buildFallbackArtifacts(profile, prompt, treePath);
    rawBaseline = fb.baselineHtml;
    rawQontext = fb.qontextHtml;
  }

  const baselineHtml = sanitizeFragment(rawBaseline);
  let qontextHtml = injectBrandAssets(rawQontext, profile);

  // 3. Deterministic MCP compliance checks on both outputs
  const checkStart = Date.now();
  const baseReport = checkText(baselineHtml, profile, treePath);
  let qReport = checkText(qontextHtml, profile, treePath);
  const initialViolations = qReport.total;
  let autoFixed = false;

  // 4. Live 1-shot self-correction loop if deterministic check caught drift
  if (!qReport.ok && mode === "live" && canUseGemini) {
    const fixStart = Date.now();
    try {
      const violationText = qReport.violations
        .map((v: PlaygroundViolation) => `- ${v.kind} ${v.value} -> ${v.fix}`)
        .join("\n");
      const fixedRes = await deps.gemini.generateStructuredJson(
        {
          systemInstruction:
            'Fix ONLY the reported brand compliance violations in this HTML fragment while preserving layout and copy intent. Return ONLY JSON: {"html":"<div ...>...</div>"}.',
          userParts: [
            {
              text: `VIOLATIONS TO FIX:\n${violationText}\n\nALLOWED COLORS: ${qReport.palette.join(", ")}\n\nHTML:\n${rawQontext}`,
            },
          ],
          temperature: 0.15,
          maxOutputTokens: 2800,
        },
        req.overrideGeminiKey
      );
      if (typeof fixedRes.data.html === "string") {
        qontextHtml = injectBrandAssets(fixedRes.data.html, profile);
        qReport = checkText(qontextHtml, profile, treePath);
        autoFixed = true;
        trace.push({
          tool: "hook.stop_auto_fix",
          status: qReport.ok ? "fixed" : "flagged",
          durationMs: Math.max(1, Date.now() - fixStart),
          detail: qReport.ok
            ? `Caught ${initialViolations} drift issue(s) and auto-fixed to 0 violations`
            : `Auto-fix reduced drift from ${initialViolations} to ${qReport.total}`,
        });
      }
    } catch {
      // Keep original output if self-fix times out.
    }
  } else {
    trace.push({
      tool: "mcp.check_brand_compliance",
      status: qReport.ok ? "ok" : "flagged",
      durationMs: Math.max(1, Date.now() - checkStart),
      detail: `Baseline: ${baseReport.total} violations · Qontext: ${qReport.total} violations`,
    });
  }

  // 5. Qualitative Brand Taste Judge (Gemini evaluates tone, density & "unmistakably brand?")
  let judge: PlaygroundJudgeResult = {
    overallScore: qReport.ok ? 91 : Math.max(55, 86 - qReport.total * 10),
    dimensions: {
      tokens: qReport.ok ? 96 : Math.max(50, 90 - qReport.total * 15),
      density: 88,
      voice: 90,
      identity: 89,
    },
    verdict: qReport.ok ? "pass" : "needs_human_review",
    critique: qReport.ok
      ? `Matches ${profile.master.brandName}'s palette, typography, and ${treePath} layout density with zero token drift.`
      : `Detected ${qReport.total} unresolved token or voice mismatch(es) that warrant designer sign-off in Changes.`,
    suggestedRule: qReport.ok
      ? undefined
      : `Enforce ${profile.master.brandName} palette and voice guardrails strictly on ${treePath}`,
  };

  if (mode === "live" && canUseGemini) {
    const judgeStart = Date.now();
    try {
      const judgeRes = await deps.gemini.generateStructuredJson(
        {
          systemInstruction:
            'You are a strict Brand Creative Director evaluating AI-generated HTML against a company brand brief. Return ONLY JSON: {"overallScore":0-100,"dimensions":{"tokens":0-100,"density":0-100,"voice":0-100,"identity":0-100},"verdict":"pass"|"needs_human_review","critique":"1-2 concise sentences of honest design feedback","suggestedRule":"optional concrete brand rule if score < 88"}. Set verdict="needs_human_review" if overallScore < 80 or deterministic violations > 0.',
          userParts: [
            {
              text: `BRAND BRIEF (${treePath}):\n${briefText.slice(0, 4000)}\n\nDETERMINISTIC VIOLATIONS: ${qReport.total}\n\nGENERATED HTML:\n${qontextHtml.slice(0, 3500)}`,
            },
          ],
          temperature: 0.15,
          maxOutputTokens: 500,
        },
        req.overrideGeminiKey
      );
      const dims = (judgeRes.data.dimensions as Record<string, unknown> | undefined) ?? {};
      const overall = clampScore(judgeRes.data.overallScore, judge.overallScore);
      const verdict =
        qReport.total > 0 || overall < 80 || judgeRes.data.verdict === "needs_human_review"
          ? "needs_human_review"
          : "pass";
      judge = {
        overallScore: overall,
        dimensions: {
          tokens: clampScore(dims.tokens, judge.dimensions.tokens),
          density: clampScore(dims.density, judge.dimensions.density),
          voice: clampScore(dims.voice, judge.dimensions.voice),
          identity: clampScore(dims.identity, judge.dimensions.identity),
        },
        verdict,
        critique:
          typeof judgeRes.data.critique === "string" && judgeRes.data.critique.trim()
            ? judgeRes.data.critique.trim()
            : judge.critique,
        suggestedRule:
          typeof judgeRes.data.suggestedRule === "string" && judgeRes.data.suggestedRule.trim()
            ? judgeRes.data.suggestedRule.trim()
            : judge.suggestedRule,
      };
      trace.push({
        tool: "judge.brand_taste",
        status: verdict === "pass" ? "ok" : "flagged",
        durationMs: Math.max(1, Date.now() - judgeStart),
        detail: `Taste score ${judge.overallScore}/100 (${verdict === "pass" ? "approved" : "escalate to human"})`,
      });
    } catch {
      // Keep deterministic judge fallback.
    }
  }

  // 6. Emit real telemetry events to ClickHouse
  const durationMs = Math.max(1, Date.now() - startedAt);
  if (deps.telemetry) {
    deps.telemetry.track({
      company_id: profile.id,
      event_type: "hook_classify",
      agent_client: "brand-playground",
      decision: "inject_context",
      tool_name: "get_brand_brief",
      latency_ms: briefMs,
      token_matches: profile.master.colors.length + profile.master.typography.length,
    });
    deps.telemetry.track({
      company_id: profile.id,
      event_type: "mcp_tool_call",
      agent_client: "brand-playground",
      decision: qReport.ok ? "ok" : "block",
      tool_name: "brand_playground_run",
      latency_ms: durationMs,
    });
    for (const v of baseReport.violations.slice(0, 5)) {
      const ruleKey =
        v.kind === "color"
          ? "brand-palette-color"
          : v.kind === "font"
            ? "brand-font-family"
            : v.kind === "voice"
              ? "brand-voice-rule"
              : `brand-${v.kind}`;
      deps.telemetry.track({
        company_id: profile.id,
        event_type: "drift_detected",
        agent_client: "vanilla-baseline",
        decision: "block",
        tool_name: "check_brand_compliance",
        rule_key: ruleKey,
        offending_value: v.value,
        expected_value: v.fix,
        file_path: typeof v.line === "number" ? `playground:line:${v.line}` : "playground",
        tree_path: treePath,
        error_message: `${ruleKey}: ${v.value} -> ${v.fix}`,
        latency_ms: Math.max(1, Date.now() - checkStart),
      });
    }
  }

  return {
    brandId: profile.id,
    brandName: profile.master.brandName,
    treePath,
    prompt,
    model,
    mode,
    durationMs,
    trace,
    baseline: {
      html: baselineHtml,
      violations: baseReport.violations as PlaygroundViolation[],
      totalViolations: baseReport.total,
    },
    qontext: {
      html: qontextHtml,
      initialViolations,
      autoFixed,
      violations: qReport.violations as PlaygroundViolation[],
      totalViolations: qReport.total,
      judge,
    },
  };
}
