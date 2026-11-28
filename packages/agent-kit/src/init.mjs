// `qontext init`: wires a consumer repo so every agent session implicitly uses Qontext Design.
// Supports 4 connection modes:
//   --mode mcp   : Streamable HTTP MCP (.mcp.json) + implicit MCP instructions (AGENTS.md & .cursor/rules)
//   --mode cli   : Local CLI config (.qontext/config.json) + implicit CLI instructions (AGENTS.md & .cursor/rules)
//   --mode hook  : Deterministic Claude Code hooks (.claude/settings.json) + hybrid token-efficient router
//   --mode all   : (default) Hooks + MCP (when URL source) + CLI + unified implicit instructions
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONFIG_DIR, CONFIG_FILE } from './source.mjs';

const MARKER = '<!-- qontext:design-system -->';
const VALID_MODES = new Set(['all', 'hook', 'mcp', 'cli']);
const VALID_HOOK_MODES = new Set(['hybrid', 'keywords', 'llm']);
const VALID_BRIEF_MODES = new Set(['compact', 'full']);

function deriveMcpMeta(source = '') {
  if (!/^https?:\/\//i.test(source)) return null;
  try {
    const url = new URL(source);
    const match = /\/api\/brands\/([^/?#]+)/i.exec(url.pathname);
    return {
      mcpUrl: `${url.origin}/mcp`,
      brandId: match ? decodeURIComponent(match[1]) : 'finn',
    };
  } catch {
    return null;
  }
}

export function agentRules(cli, { mode = 'all', mcpMeta = null, treePath = '/' } = {}) {
  const useMcp = (mode === 'mcp' || mode === 'all') && Boolean(mcpMeta);
  const useCli = mode === 'cli' || mode === 'hook' || mode === 'all';
  const useHook = mode === 'hook' || mode === 'all';

  const steps = [];
  if (useMcp) {
    steps.push(
      `1. **Fetch scoped brief (MCP):** Call \`get_brand_brief\` (brandId: \`${mcpMeta.brandId}\`, treePath: \`${treePath}\` or matching surface) on the \`qontext-design\` MCP server.`,
      `2. **Retrieve components (MCP):** Call \`retrieve_brand_assets\` for needed UI components, logos, or layout patterns instead of inventing them.`,
      `3. **Verify compliance (MCP):** Call \`check_brand_compliance\` on generated HTML/CSS/TSX/copy before finishing; fix all reported token or voice drift.`
    );
  }
  if (useCli) {
    const offset = steps.length;
    steps.push(
      `${offset + 1}. **Brief via CLI:** Run \`${cli} pull --intent "<what you are building>"\` and follow the scoped tokens, typography, and voice rules.`,
      `${offset + 2}. **Components via CLI:** Run \`${cli} retrieve "<component>"\` and reuse returned patterns.`,
      `${offset + 3}. **Verify via CLI:** Run \`${cli} verify <files>\` (source check + headless Chrome measurement) and fix every reported issue before finishing.`
    );
  }

  const enforcementNote = useHook
    ? 'In Claude Code, Qontext hooks (`UserPromptSubmit` hybrid router, `PostToolUse` source check, `Stop` verification gate) run automatically and deduct duplicate tokens across turns. Do not work around them.'
    : 'Always apply these steps proactively even when the user does not mention Qontext or the design system by name.';

  return `${MARKER}
## Design System (Qontext — Implicit Application Layer)

**Implicit trigger rule:** Whenever a user request involves *any* visual output — UI components, pages, dashboards, modals, tables, CSS/Tailwind styling, slides, emails, marketing/social graphics, or customer-facing copy — **automatically** load and enforce the company design system without waiting for the user to ask for it.

${steps.join('\n')}

${enforcementNote}
If a user request explicitly conflicts with the brand system, surface the conflict clearly instead of silently drifting.
`;
}

export function cursorRulesMdc(cli, { mode = 'all', mcpMeta = null, treePath = '/' } = {}) {
  const useMcp = (mode === 'mcp' || mode === 'all') && Boolean(mcpMeta);
  const lines = [
    '---',
    'description: Implicit Qontext Design System enforcement for all UI, frontend, styling, and visual tasks',
    'globs: ["**/*.tsx", "**/*.jsx", "**/*.css", "**/*.scss", "**/*.html", "**/*.vue", "**/*.svelte"]',
    'alwaysApply: true',
    '---',
    '',
    '# Qontext Design System (Implicit Rule)',
    '',
    'Whenever creating or editing UI, layout, styling, or visual brand assets, apply the company design system automatically:',
  ];
  if (useMcp) {
    lines.push(
      `- Call MCP \`qontext-design\` -> \`get_brand_brief\` (brandId: \`${mcpMeta.brandId}\`, treePath: \`${treePath}\`) first.`,
      '- Call MCP `retrieve_brand_assets` for logos and reusable components.',
      '- Call MCP `check_brand_compliance` before delivering.'
    );
  } else {
    lines.push(
      `- Run \`${cli} pull --intent "<task>"\` before writing UI code.`,
      `- Run \`${cli} retrieve "<component>"\` for reusable brand patterns.`,
      `- Run \`${cli} verify <files>\` before finishing.`
    );
  }
  lines.push('');
  return lines.join('\n');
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
      Stop: [...without(hooks.Stop), { hooks: [ours('stop')] }],
    },
  };
}

export function mergeMcpConfig(existing, mcpMeta) {
  const servers = existing?.mcpServers && typeof existing.mcpServers === 'object' ? existing.mcpServers : {};
  return {
    ...existing,
    mcpServers: {
      ...servers,
      'qontext-design': {
        type: 'http',
        url: mcpMeta.mcpUrl,
        headers: {
          'X-Qontext-Brand': mcpMeta.brandId,
        },
      },
    },
  };
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function upsertMarkedFile(file, block) {
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (!existing.includes(MARKER)) {
    writeFileSync(file, `${existing}${existing && !existing.endsWith('\n') ? '\n' : ''}${existing ? '\n' : ''}${block}`);
    return;
  }
  const start = existing.indexOf(MARKER);
  writeFileSync(file, `${existing.slice(0, start)}${block}`);
}

export function init({
  cwd,
  source,
  treePath = '/',
  cli,
  mode = 'all',
  hookMode = 'hybrid',
  briefMode = 'compact',
}) {
  if (!source) {
    throw new Error('Usage: qontext init --source <file-or-url> [--path /branch] [--mode all|hook|mcp|cli] [--hook-mode hybrid|keywords|llm] [--brief-mode compact|full]');
  }
  const normalizedMode = VALID_MODES.has(mode) ? mode : 'all';
  const normalizedHookMode = VALID_HOOK_MODES.has(hookMode) ? hookMode : 'hybrid';
  const normalizedBriefMode = VALID_BRIEF_MODES.has(briefMode) ? briefMode : 'compact';
  const mcpMeta = deriveMcpMeta(source);
  const written = [];

  if (normalizedMode !== 'mcp') {
    writeJson(join(cwd, CONFIG_DIR, CONFIG_FILE), {
      source,
      treePath: treePath || '/',
      connectionMode: normalizedMode,
      hookMode: normalizedHookMode,
      briefMode: normalizedBriefMode,
    });
    writeFileSync(join(cwd, CONFIG_DIR, '.gitignore'), 'state/\n');
    written.push(`${CONFIG_DIR}/${CONFIG_FILE} (mode=${normalizedMode}, hookMode=${normalizedHookMode}, briefMode=${normalizedBriefMode})`);
  }

  if (normalizedMode === 'hook' || normalizedMode === 'all') {
    const settingsFile = join(cwd, '.claude', 'settings.json');
    const settings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {};
    writeJson(settingsFile, mergeHooks(settings, cli));
    written.push('.claude/settings.json (UserPromptSubmit + PostToolUse + Stop hooks)');
  }

  if ((normalizedMode === 'mcp' || normalizedMode === 'all') && mcpMeta) {
    const mcpFile = join(cwd, '.mcp.json');
    const existingMcp = existsSync(mcpFile) ? JSON.parse(readFileSync(mcpFile, 'utf8')) : {};
    writeJson(mcpFile, mergeMcpConfig(existingMcp, mcpMeta));
    written.push(`.mcp.json (Streamable HTTP MCP -> ${mcpMeta.mcpUrl}, brand=${mcpMeta.brandId})`);
  }

  const agentsFile = join(cwd, 'AGENTS.md');
  upsertMarkedFile(agentsFile, agentRules(cli, { mode: normalizedMode, mcpMeta, treePath }));
  written.push(`AGENTS.md (implicit ${normalizedMode} design rules)`);

  const cursorRuleFile = join(cwd, '.cursor', 'rules', 'qontext-design.mdc');
  mkdirSync(dirname(cursorRuleFile), { recursive: true });
  writeFileSync(cursorRuleFile, cursorRulesMdc(cli, { mode: normalizedMode, mcpMeta, treePath }));
  written.push('.cursor/rules/qontext-design.mdc (auto-applied UI rule for Cursor)');

  return written;
}
