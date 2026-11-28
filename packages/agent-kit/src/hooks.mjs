// Harness hook handlers (Claude Code / Codex hook JSON on stdin). The harness runs these
// deterministically; the model is never asked whether it wants to. Each returns { exitCode, stdout, stderr }.
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { renderBrief } from './brief.mjs';
import { CHECKED_EXTENSIONS, checkText, formatReport } from './check.mjs';
import { resolveTreePath } from './scope.mjs';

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
  const result = checkText(readFileSync(file, 'utf8'), profile, config.treePath);
  if (result.ok) return PASS;
  return { exitCode: 2, stdout: '', stderr: formatReport(file, result, profile.master.brandName) };
}

export const HOOK_HANDLERS = { prompt: onPrompt, 'post-edit': onPostEdit };
