// Harness hook handlers (Claude Code / Codex hook JSON on stdin). The harness runs these
// deterministically; the model is never asked whether it wants to. Each returns { exitCode, stdout, stderr }.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { renderBrief, renderBriefReminder, renderCompactBrief } from './brief.mjs';
import { CHECKED_EXTENSIONS, checkText, formatReport } from './check.mjs';
import { classifyPrompt } from './router.mjs';
import { findBrowser, RENDERABLE_EXTENSIONS, screenshot } from './render.mjs';
import { CONFIG_DIR } from './source.mjs';
import { readState, STATE_DIR, withBriefSent, withFile, withReview, withStopRound, writeState } from './state.mjs';
import { verifyFile } from './verify.mjs';

export const MAX_STOP_ROUNDS = 3;
const MAX_VERIFIED_FILES = 3;
export const MAX_SELF_REVIEWS = 2;

const PASS = { exitCode: 0, stdout: '', stderr: '' };

function emitTelemetry(config, event) {
  const match = /^https?:\/\/[^/]+\/api\/brands\/([^/?#]+)/i.exec(config?.source || '');
  if (!match || typeof fetch !== 'function') return;
  try {
    const origin = new URL(config.source).origin;
    const companyId = decodeURIComponent(match[1]);
    void fetch(`${origin}/api/telemetry/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company_id: companyId,
        agent_client: process.env.QONTEXT_AGENT_CLIENT || 'claude-code',
        ...event,
      }),
      signal: AbortSignal.timeout(450),
    }).catch(() => {});
  } catch {
    // Telemetry is best-effort and must never slow down or break hooks.
  }
}

/**
 * UserPromptSubmit: 3-tier token-efficient router + session deduplication.
 * - Tier 0/1: Local bilingual keyword & file-extension DB (<1ms, 0 tokens).
 * - Tier 2: Gemini Decision Model via POST /api/hook/classify ONLY on ambiguous prompts (in hybrid mode).
 * - Session dedup: Full/compact brief is injected once per (session, treePath); follow-up turns get a ~35-token reminder.
 */
export async function onPrompt(input, profile, config = {}, deps = {}) {
  const startedAt = Date.now();
  const prompt = String(input.prompt ?? '');
  const decision = await classifyPrompt(prompt, profile, config, deps);

  if (!decision.visual) {
    emitTelemetry(config, {
      event_type: 'hook_classify',
      decision: 'allow',
      tool_name: 'prompt_hook',
      rule_key: decision.tier,
      latency_ms: Math.max(1, Date.now() - startedAt),
      token_matches: 0,
    });
    return PASS;
  }

  const treePath = decision.treePath;
  const cwd = input.cwd || '';
  const hasSession = Boolean(cwd && input.session_id);
  const state = hasSession ? readState(cwd, input.session_id) : null;
  const alreadyInjected = Boolean(state?.briefSentPaths?.includes(treePath));

  let stdout;
  let telemetryDecision = 'inject_context';
  if (alreadyInjected) {
    stdout = renderBriefReminder(profile, treePath);
    telemetryDecision = 'inject_reminder';
  } else {
    const briefMode = String(config.briefMode || process.env.QONTEXT_BRIEF_MODE || 'compact').toLowerCase();
    const hasMcp = config.connectionMode === 'all' || config.connectionMode === 'mcp';
    const briefText = briefMode === 'full'
      ? renderBrief(profile, treePath)
      : renderCompactBrief(profile, treePath, { hasMcp });
    stdout = [
      `[qontext] Brand foundation loaded (${decision.tier}, scope \`${treePath}\`). Preserve the brand’s signature colors, typography, and voice as creative guardrails—neutrals and soft surface tints are always fine for visual craft and hierarchy.`,
      '',
      briefText,
    ].join('\n');
    if (hasSession && state) {
      writeState(cwd, input.session_id, withBriefSent(state, treePath));
    }
  }

  emitTelemetry(config, {
    event_type: 'hook_classify',
    decision: telemetryDecision,
    tool_name: 'prompt_hook',
    rule_key: decision.tier,
    latency_ms: Math.max(1, Date.now() - startedAt),
    token_matches: (profile.master?.colors?.length ?? 0) + (profile.master?.typography?.length ?? 0),
  });
  return { exitCode: 0, stdout, stderr: '' };
}

/** PostToolUse (Write|Edit): check the edited file; exit 2 feeds the report back to the model. */
export function onPostEdit(input, profile, config) {
  const startedAt = Date.now();
  const file = input.tool_input?.file_path;
  if (!file || !CHECKED_EXTENSIONS.includes(extname(file).toLowerCase()) || !existsSync(file)) return PASS;
  const cwd = input.cwd || process.cwd();
  writeState(cwd, input.session_id, withFile(readState(cwd, input.session_id), file)); // remembered for the Stop gate
  const result = checkText(readFileSync(file, 'utf8'), profile, config.treePath);
  const latencyMs = Math.max(1, Date.now() - startedAt);
  if (result.ok) {
    emitTelemetry(config, {
      event_type: 'hook_classify',
      decision: 'allow',
      tool_name: 'post_edit_check',
      latency_ms: latencyMs,
    });
    return PASS;
  }
  emitTelemetry(config, {
    event_type: 'drift_detected',
    decision: 'block',
    tool_name: 'post_edit_check',
    rule_key: `brand-${result.violations[0]?.kind || 'token'}`,
    latency_ms: latencyMs,
  });
  return { exitCode: 2, stdout: '', stderr: formatReport(file, result, profile.master.brandName) };
}

/** Screenshots the renderable files so the working agent can look at its own output. Returns PNG paths. */
export function takeScreenshots(files, cwd, env = process.env) {
  const browser = findBrowser(env);
  if (!browser) return [];
  const dir = join(cwd, CONFIG_DIR, STATE_DIR, 'shots');
  mkdirSync(dir, { recursive: true });
  return files.filter((f) => RENDERABLE_EXTENSIONS.includes(extname(f).toLowerCase())).flatMap((f) => {
    try { return [screenshot(browser, f, join(dir, `${basename(f)}.png`))]; } catch { return []; }
  });
}

function selfReviewRequest(shots, profile, treePath, round) {
  return [`[qontext] Qualitative check (${round}/${MAX_SELF_REVIEWS}): the numbers pass. Now LOOK at what you built before you finish.`,
    `Open ${shots.length > 1 ? 'these screenshots' : 'this screenshot'} with your file/image reader:`, ...shots.map((s) => `- ${s}`),
    'Compare with the design system below as a senior brand designer: check both brand fidelity (signature colors, typography, tone) and visual craft (hierarchy, contrast, whitespace, polish).',
    'Fix what does not fit. If everything fits, say so in one line and finish. If you cannot view images, say that explicitly and finish.',
    '', renderBrief(profile, treePath)].join('\n');
}

/**
 * Stop: the hard gate. Before the agent may finish, every UI file it touched in this session must pass the
 * source check and rendered measurement; then the agent reviews screenshots of its own output against the
 * brief (any model that can read images; no extra API key). Exit 2 keeps the agent working. Both loops are capped.
 */
async function escalateToHumanReview(config, treePath, failed) {
  const match = /^https?:\/\/[^/]+\/api\/brands\/([^/?#]+)/i.exec(config?.source || '');
  if (!match) return false;
  try {
    const origin = new URL(config.source).origin;
    const brandId = decodeURIComponent(match[1]);
    const res = await fetch(`${origin}/api/brands/${encodeURIComponent(brandId)}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'escalation',
        treePath,
        title: `Unresolved brand drift after ${MAX_STOP_ROUNDS} rounds`,
        summary: failed.map((r) => r.report).join('\n').slice(0, 1200),
        sourceAgent: 'agent-kit-stop-hook',
        violations: failed.map((r) => r.report.split('\n')[0]),
      }),
      signal: AbortSignal.timeout(2500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function onStop(input, profile, config, deps = { verify: verifyFile, takeScreenshots }) {
  const cwd = input.cwd || process.cwd();
  const state = readState(cwd, input.session_id);
  const files = state.files.filter((f) => existsSync(f)).slice(-MAX_VERIFIED_FILES);
  if (files.length === 0) return PASS;
  const results = await Promise.all(files.map((f) => deps.verify(f, profile, config.treePath)));
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    if (state.stopRounds >= MAX_STOP_ROUNDS) {
      const escalated = await escalateToHumanReview(config, config.treePath, failed);
      const note = escalated ? ' Escalated to human review in Qontext Changes.' : '';
      return { exitCode: 0, stdout: '', stderr: `qontext: design issues remain after ${MAX_STOP_ROUNDS} rounds; letting the agent stop.${note}` };
    }
    writeState(cwd, input.session_id, withStopRound(state));
    const header = `[qontext] Not done yet (round ${state.stopRounds + 1}/${MAX_STOP_ROUNDS}): the output must follow the design system before you finish.`;
    return { exitCode: 2, stdout: '', stderr: [header, ...failed.map((r) => r.report)].join('\n\n') };
  }
  const changedSinceReview = state.edits !== state.reviewedEdits;
  if (!changedSinceReview || state.reviews >= MAX_SELF_REVIEWS) return PASS;
  const shots = deps.takeScreenshots(files, cwd);
  if (shots.length === 0) return PASS;
  writeState(cwd, input.session_id, withReview(state));
  return { exitCode: 2, stdout: '', stderr: selfReviewRequest(shots, profile, config.treePath, state.reviews + 1) };
}

export const HOOK_HANDLERS = { prompt: onPrompt, 'post-edit': onPostEdit, stop: onStop };
