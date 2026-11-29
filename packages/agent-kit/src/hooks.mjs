// Harness hook handlers (Claude Code / Codex hook JSON on stdin). The harness runs these
// deterministically; the model is never asked whether it wants to. Each returns { exitCode, stdout, stderr }.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { renderBrief } from './brief.mjs';
import { CHECKED_EXTENSIONS, checkText, formatReport } from './check.mjs';
import { resolveTreePath } from './scope.mjs';
import { findBrowser, RENDERABLE_EXTENSIONS, screenshot } from './render.mjs';
import { buildAuthHeaders, CONFIG_DIR } from './source.mjs';
import { readState, STATE_DIR, withFile, withReview, withStopRound, writeState } from './state.mjs';
import { verifyFile } from './verify.mjs';

export const MAX_STOP_ROUNDS = 3;
const MAX_VERIFIED_FILES = 3;
export const MAX_SELF_REVIEWS = 2;

const UI_INTENT = /\b(ui|ux|design|page|landing|screen|component|button|form|table|dashboard|layout|style|css|html|frontend|website|post|slide|banner|instagram|linkedin|email|mockup|seite|oberfläche|tool)\b/i;
const PASS = { exitCode: 0, stdout: '', stderr: '' };

function emitTelemetry(config, event) {
  const match = /^https?:\/\/[^/]+\/api\/brands\/([^/?#]+)/i.exec(config?.source || '');
  if (!match || typeof fetch !== 'function') return;
  try {
    const origin = new URL(config.source).origin;
    const companyId = decodeURIComponent(match[1]);
    void fetch(`${origin}/api/telemetry/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildAuthHeaders(config?.apiKey) },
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

function ruleKeyForKind(kind) {
  if (kind === 'color') return 'brand-palette-color';
  if (kind === 'font') return 'brand-font-family';
  if (kind === 'voice') return 'brand-voice-rule';
  return `brand-${kind || 'token'}`;
}

/** UserPromptSubmit: put the scoped design brief into context before the model starts. */
export function onPrompt(input, profile, config) {
  const startedAt = Date.now();
  const prompt = String(input.prompt ?? '');
  const sessionId = String(input.session_id || '');
  if (!UI_INTENT.test(prompt)) {
    emitTelemetry(config, {
      event_type: 'hook_classify',
      decision: 'allow',
      tool_name: 'prompt_hook',
      tree_path: config.treePath || '/',
      session_id: sessionId,
      latency_ms: Math.max(1, Date.now() - startedAt),
      token_matches: 0,
    });
    return PASS;
  }
  const treePath = resolveTreePath(profile, prompt, config.treePath);
  const stdout = ['[qontext] Brand foundation loaded. Preserve the brand’s signature colors, typography, and voice as creative guardrails—neutrals and soft surface tints are always fine so you can design with high visual craft and strong hierarchy.',
    '', renderBrief(profile, treePath)].join('\n');
  emitTelemetry(config, {
    event_type: 'hook_classify',
    decision: 'inject_context',
    tool_name: 'prompt_hook',
    tree_path: treePath,
    session_id: sessionId,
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
  const sessionId = String(input.session_id || '');
  const fileName = basename(file);
  const treePath = config.treePath || '/';
  writeState(cwd, input.session_id, withFile(readState(cwd, input.session_id), file)); // remembered for the Stop gate
  const result = checkText(readFileSync(file, 'utf8'), profile, config.treePath);
  const latencyMs = Math.max(1, Date.now() - startedAt);
  if (result.ok) {
    emitTelemetry(config, {
      event_type: 'hook_classify',
      decision: 'allow',
      tool_name: 'post_edit_check',
      file_path: fileName,
      tree_path: treePath,
      session_id: sessionId,
      latency_ms: latencyMs,
    });
    return PASS;
  }
  for (const v of result.violations.slice(0, 5)) {
    const ruleKey = ruleKeyForKind(v.kind);
    emitTelemetry(config, {
      event_type: 'drift_detected',
      decision: 'block',
      tool_name: 'post_edit_check',
      rule_key: ruleKey,
      offending_value: v.value || '',
      expected_value: v.fix || '',
      file_path: v.line ? `${fileName}:${v.line}` : fileName,
      tree_path: treePath,
      error_message: `${ruleKey}: ${v.value} -> ${v.fix}`,
      session_id: sessionId,
      latency_ms: latencyMs,
    });
  }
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
      headers: { 'Content-Type': 'application/json', ...buildAuthHeaders(config?.apiKey) },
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
  const startedAt = Date.now();
  const cwd = input.cwd || process.cwd();
  const sessionId = String(input.session_id || '');
  const treePath = config.treePath || '/';
  const state = readState(cwd, input.session_id);
  const files = state.files.filter((f) => existsSync(f)).slice(-MAX_VERIFIED_FILES);
  if (files.length === 0) return PASS;
  const fileLabel = files.map((f) => basename(f)).join(', ');
  const results = await Promise.all(files.map((f) => deps.verify(f, profile, config.treePath)));
  const failed = results.filter((r) => !r.ok);
  const latencyMs = Math.max(1, Date.now() - startedAt);
  if (failed.length > 0) {
    const firstSummary = failed.map((r) => r.report.split('\n').slice(0, 2).join(' ')).join(' | ').slice(0, 260);
    if (state.stopRounds >= MAX_STOP_ROUNDS) {
      const escalated = await escalateToHumanReview(config, config.treePath, failed);
      emitTelemetry(config, {
        event_type: 'stop_gate',
        decision: 'error',
        tool_name: 'stop_gate_escalation',
        rule_key: 'escalation-max-rounds',
        file_path: fileLabel,
        tree_path: treePath,
        error_message: firstSummary || `Unresolved brand drift after ${MAX_STOP_ROUNDS} rounds`,
        session_id: sessionId,
        latency_ms: latencyMs,
      });
      const note = escalated ? ' Escalated to human review in Qontext Changes.' : '';
      return { exitCode: 0, stdout: '', stderr: `qontext: design issues remain after ${MAX_STOP_ROUNDS} rounds; letting the agent stop.${note}` };
    }
    writeState(cwd, input.session_id, withStopRound(state));
    emitTelemetry(config, {
      event_type: 'stop_gate',
      decision: 'block',
      tool_name: 'stop_gate',
      rule_key: 'unresolved-drift',
      file_path: fileLabel,
      tree_path: treePath,
      error_message: firstSummary,
      session_id: sessionId,
      latency_ms: latencyMs,
    });
    const header = `[qontext] Not done yet (round ${state.stopRounds + 1}/${MAX_STOP_ROUNDS}): the output must follow the design system before you finish.`;
    return { exitCode: 2, stdout: '', stderr: [header, ...failed.map((r) => r.report)].join('\n\n') };
  }
  emitTelemetry(config, {
    event_type: 'stop_gate',
    decision: 'allow',
    tool_name: 'stop_gate',
    file_path: fileLabel,
    tree_path: treePath,
    session_id: sessionId,
    latency_ms: latencyMs,
  });
  const changedSinceReview = state.edits !== state.reviewedEdits;
  if (!changedSinceReview || state.reviews >= MAX_SELF_REVIEWS) return PASS;
  const shots = deps.takeScreenshots(files, cwd);
  if (shots.length === 0) return PASS;
  writeState(cwd, input.session_id, withReview(state));
  return { exitCode: 2, stdout: '', stderr: selfReviewRequest(shots, profile, config.treePath, state.reviews + 1) };
}

export const HOOK_HANDLERS = { prompt: onPrompt, 'post-edit': onPostEdit, stop: onStop };
