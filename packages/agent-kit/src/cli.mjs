#!/usr/bin/env node
// qontext agent kit CLI. Zero dependencies; runs on Node >= 18 or Bun.
//   qontext init --source <file-or-url> [--path /branch]   wire hooks + AGENTS.md into this repo
//   qontext pull [--intent "..."] [--path /branch]         print the design brief for a branch
//   qontext retrieve "<intent>" [--path /branch]           components (with code) matching an intent
//   qontext check <file...> [--path /branch]               check files; exit 2 on violations
//   qontext hook <prompt|post-edit>                        harness hook entrypoints (JSON on stdin)
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderAsset, renderBrief } from './brief.mjs';
import { checkText, formatReport } from './check.mjs';
import { HOOK_HANDLERS } from './hooks.mjs';
import { init } from './init.mjs';
import { resolveTreePath, retrieve } from './scope.mjs';
import { loadProfile, readConfig } from './source.mjs';

function parseArgs(argv) {
  const flags = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { flags[argv[i].slice(2)] = argv[i + 1]; i++; } else rest.push(argv[i]);
  }
  return { flags, rest };
}

async function runHook(name) {
  const handler = HOOK_HANDLERS[name];
  if (!handler) throw new Error(`Unknown hook "${name}". Use: ${Object.keys(HOOK_HANDLERS).join(', ')}`);
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const config = readConfig(input.cwd || process.cwd());
  const profile = await loadProfile(config.source, input.cwd || process.cwd());
  return handler(input, profile, config);
}

async function main() {
  const [command, ...argv] = process.argv.slice(2);
  const { flags, rest } = parseArgs(argv);
  const cwd = process.cwd();

  if (command === 'init') {
    const cli = `node ${JSON.stringify(fileURLToPath(import.meta.url))}`;
    const written = init({ cwd, source: flags.source, treePath: flags.path, cli });
    return { exitCode: 0, stdout: `qontext init: wrote\n${written.map((w) => `- ${w}`).join('\n')}`, stderr: '' };
  }
  if (command === 'hook') return runHook(rest[0]);

  const config = readConfig(cwd);
  const profile = await loadProfile(config.source, cwd);
  const intent = flags.intent ?? rest.join(' ');
  const treePath = flags.path ?? resolveTreePath(profile, intent, config.treePath);

  if (command === 'pull') return { exitCode: 0, stdout: renderBrief(profile, treePath), stderr: '' };
  if (command === 'retrieve') {
    const hits = retrieve(profile, intent, treePath);
    const stdout = hits.length ? hits.map((h) => renderAsset(h.asset)).join('\n\n')
      : `No component matches "${intent}" in ${treePath}. Build it from the tokens and rules in \`qontext pull\`.`;
    return { exitCode: 0, stdout, stderr: '' };
  }
  if (command === 'check') {
    if (rest.length === 0) throw new Error('Usage: qontext check <file...>');
    const missing = rest.filter((f) => !existsSync(f));
    if (missing.length) throw new Error(`File not found: ${missing.join(', ')}`);
    const reports = rest.map((f) => ({ f, r: checkText(readFileSync(f, 'utf8'), profile, flags.path ?? config.treePath) }));
    const text = reports.map(({ f, r }) => formatReport(f, r, profile.master.brandName)).join('\n\n');
    const failed = reports.some(({ r }) => !r.ok);
    return failed ? { exitCode: 2, stdout: '', stderr: text } : { exitCode: 0, stdout: text, stderr: '' };
  }
  throw new Error('Usage: qontext <init|pull|retrieve|check|hook> (see header of cli.mjs)');
}

// A broken hook must never block the developer: unexpected errors exit 1 (non-blocking), only violations exit 2.
main().then(({ exitCode, stdout, stderr }) => {
  if (stdout) process.stdout.write(`${stdout}\n`);
  if (stderr) process.stderr.write(`${stderr}\n`);
  process.exitCode = exitCode;
}).catch((error) => {
  process.stderr.write(`qontext: ${error.message}\n`);
  process.exitCode = 1;
});
