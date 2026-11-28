// Harness hook handlers (Claude Code / Codex hook JSON on stdin). The harness runs these
// deterministically; the model is never asked whether it wants to. Each returns { exitCode, stdout, stderr }.
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { renderBrief } from './brief.mjs';
import { CHECKED_EXTENSIONS, checkText, formatReport } from './check.mjs';
import { resolveTreePath } from './scope.mjs';
import { readState, withFile, withStopRound, writeState } from './state.mjs';
import { verifyFile } from './verify.mjs';

export const MAX_STOP_ROUNDS = 3;
const MAX_VERIFIED_FILES = 3;

const UI_INTENT = /\b(ui|ux|design|page|landing|screen|component|button|form|table|dashboard|layout|style|css|html|frontend|website|post|slide|banner|instagram|linkedin|email|mockup|seite|oberfläche|tool)\b/i;
const PASS = { exitCode: 0, stdout: '', stderr: '' };

/** UserPromptSubmit: put the scoped design brief into context before the model starts. */
export function onPrompt(input, profile, config) {
  const prompt = String(input.prompt ?? '');
  if (!UI_INTENT.test(prompt)) return PASS;
  const treePath = resolveTreePath(profile, prompt, config.treePath);
  const stdout = ['[qontext] Follow this company design system for any UI or visual output. Every file edit is checked against it.',
    '', renderBrief(profile, treePath)].join('\n');
  return { exitCode: 0, stdout, stderr: '' };
}

/** PostToolUse (Write|Edit): check the edited file; exit 2 feeds the report back to the model. */
export function onPostEdit(input, profile, config) {
  const file = input.tool_input?.file_path;
  if (!file || !CHECKED_EXTENSIONS.includes(extname(file).toLowerCase()) || !existsSync(file)) return PASS;
  const cwd = input.cwd || process.cwd();
  writeState(cwd, input.session_id, withFile(readState(cwd, input.session_id), file)); // remembered for the Stop gate
  const result = checkText(readFileSync(file, 'utf8'), profile, config.treePath);
  if (result.ok) return PASS;
  return { exitCode: 2, stdout: '', stderr: formatReport(file, result, profile.master.brandName) };
}

/**
 * Stop: the hard gate. Before the agent may finish, every UI file it touched in this session must pass the
 * deterministic check and (for renderable files) the visual judge. Exit 2 keeps the agent working.
 * After MAX_STOP_ROUNDS blocked attempts it lets go, so a disagreement can never loop forever.
 */
export async function onStop(input, profile, config, verify = verifyFile) {
  const cwd = input.cwd || process.cwd();
  const state = readState(cwd, input.session_id);
  const files = state.files.filter((f) => existsSync(f)).slice(-MAX_VERIFIED_FILES);
  if (files.length === 0) return PASS;
  const results = await Promise.all(files.map((f) => verify(f, profile, config.treePath)));
  const failed = results.filter((r) => !r.ok);
  if (failed.length === 0) return PASS;
  if (state.stopRounds >= MAX_STOP_ROUNDS) {
    return { exitCode: 0, stdout: '', stderr: `qontext: design issues remain after ${MAX_STOP_ROUNDS} rounds; letting the agent stop.` };
  }
  writeState(cwd, input.session_id, withStopRound(state));
  const header = `[qontext] Not done yet (round ${state.stopRounds + 1}/${MAX_STOP_ROUNDS}): the output must follow the design system before you finish.`;
  return { exitCode: 2, stdout: '', stderr: [header, ...failed.map((r) => r.report)].join('\n\n') };
}

export const HOOK_HANDLERS = { prompt: onPrompt, 'post-edit': onPostEdit, stop: onStop };
