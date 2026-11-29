// `qontext init`: wires a consumer repo with `.qontext/config.json` and `AGENTS.md`
// so CLI agents consume the exact same design system, assets, RAG, and compliance checks as Hosted MCP.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONFIG_DIR, CONFIG_FILE } from './source.mjs';

const MARKER = '<!-- qontext:design-system -->';

export function agentRules(cli) {
  return `${MARKER}
## Design system (Qontext)

Before building any UI, marketing copy, slide deck, email, or visual asset:
1. Run \`${cli} pull --intent "<what you are building>"\` for the scoped DESIGN.md brief (same as MCP \`get_brand_brief\`).
2. Pull focused slices on demand (1:1 parity with Hosted MCP):
   - \`${cli} tokens [--format css|json|dtcg]\` — exact hex palette, typography, spacing, radii & \`tokens.css\`
   - \`${cli} components [--kind all|button|icon|pattern]\` — button CSS, UI patterns, constraints & icons
   - \`${cli} voice [--channel web|linkedin|instagram|email|slides|internal-app|tv]\` — Tone of Voice, pronoun, CTA verbs & channel wording
   - \`${cli} assets\` — official logos (onDark/onLight/mark polarity), favicons & font URLs
   - \`${cli} photos [--tag Product|Hero|Editorial] [--subject "..."]\` — categorized Asset Library references & Nano Banana / Veo prompts
   - \`${cli} deliverable <slides|email|instagram|linkedin|tv|web|internal-app>\` — complete channel kit
   - \`${cli} retrieve "<query>"\` — semantic Brand RAG search across rules & assets
3. Before finishing, run \`${cli} check <files>\` (same deterministic check as MCP \`check_brand_compliance\`) or \`${cli} verify <files>\` (adds local Chrome rendered measurement) and fix every reported issue.

Follow the Unslop craft rules in the brief and NEVER print "Qontext", extracted CI metadata, raw hex codes, or token specs in end-user copy or footers.
`;
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function init({ cwd, source, treePath, cli }) {
  if (!source) throw new Error('Usage: qontext init --source <file-or-url> [--path /internal-tooling]');
  writeJson(join(cwd, CONFIG_DIR, CONFIG_FILE), { source, treePath: treePath || '/' });

  const agentsFile = join(cwd, 'AGENTS.md');
  const agents = existsSync(agentsFile) ? readFileSync(agentsFile, 'utf8') : '';
  if (!agents.includes(MARKER)) writeFileSync(agentsFile, `${agents}${agents ? '\n' : ''}${agentRules(cli)}`);

  return [`${CONFIG_DIR}/${CONFIG_FILE}`, 'AGENTS.md (CLI workflow with 1:1 MCP parity)'];
}
