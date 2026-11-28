// `qontext init`: wires a consumer repo so every agent session loads and is checked against the design system.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONFIG_DIR, CONFIG_FILE } from './source.mjs';

const MARKER = '<!-- qontext:design-system -->';

export function agentRules(cli) {
  return `${MARKER}
## Design system (Qontext)

Before building any UI or visual output (page, tool, social post, slide):
1. Run \`${cli} pull --intent "<what you are building>"\` and follow the brief it prints.
2. Run \`${cli} retrieve "<component you need>"\` and reuse the returned code instead of inventing components.
3. After writing files, run \`${cli} check <files>\` and fix every reported issue before you finish.
`;
}

export function mergeHooks(settings, cli) {
  const ours = (cmd) => ({ type: 'command', command: `${cli} hook ${cmd}` });
  const without = (list = []) => list.filter((g) => !JSON.stringify(g).includes(' hook '));
  const hooks = settings.hooks ?? {};
  return {
    ...settings,
    hooks: {
      ...hooks,
      UserPromptSubmit: [...without(hooks.UserPromptSubmit), { hooks: [ours('prompt')] }],
      PostToolUse: [...without(hooks.PostToolUse), { matcher: 'Write|Edit|MultiEdit', hooks: [ours('post-edit')] }],
    },
  };
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function init({ cwd, source, treePath, cli }) {
  if (!source) throw new Error('Usage: qontext init --source <file-or-url> [--path /internal-tooling]');
  writeJson(join(cwd, CONFIG_DIR, CONFIG_FILE), { source, treePath: treePath || '/' });

  const settingsFile = join(cwd, '.claude', 'settings.json');
  const settings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {};
  writeJson(settingsFile, mergeHooks(settings, cli));

  const agentsFile = join(cwd, 'AGENTS.md');
  const agents = existsSync(agentsFile) ? readFileSync(agentsFile, 'utf8') : '';
  if (!agents.includes(MARKER)) writeFileSync(agentsFile, `${agents}${agents ? '\n' : ''}${agentRules(cli)}`);

  return [`${CONFIG_DIR}/${CONFIG_FILE}`, '.claude/settings.json (UserPromptSubmit + PostToolUse hooks)', 'AGENTS.md (rules for agents without hooks)'];
}
