#!/usr/bin/env node
// qontext agent kit CLI. Zero dependencies; runs on Node >= 18 or Bun.
//   qontext init --source <file-or-url> [--path /branch] [--mode all|hook|mcp|cli] [--hook-mode hybrid|keywords|llm] [--brief-mode compact|full]
//   qontext pull [--intent "..."] [--path /branch] [--compact]  print the design brief for a branch
//   qontext retrieve "<intent>" [--path /branch]                components (with code) matching an intent
//   qontext classify "<prompt>" [--hook-mode hybrid|keywords|llm] test how the 3-tier router classifies a prompt
//   qontext check <file...> [--path /branch]                    check files; exit 2 on violations
//   qontext verify <file...> [--path /branch]                   source check + rendered measurement in local Chrome
//   qontext screenshot <file> [--out shot.png]                  render a PNG for a qualitative look
//   qontext hook <prompt|post-edit|stop>                        harness hook entrypoints (JSON on stdin)
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAsset, renderBrief, renderCompactBrief } from './brief.mjs';
import { checkText, formatReport } from './check.mjs';
import { HOOK_HANDLERS } from './hooks.mjs';
import { init } from './init.mjs';
import { classifyPrompt } from './router.mjs';
import { resolveTreePath, retrieve } from './scope.mjs';
import { findBrowser, screenshot } from './render.mjs';
import { loadProfile, readConfig } from './source.mjs';
import { verifyFile } from './verify.mjs';

function parseArgs(argv) {
  const flags = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) { flags[key] = true; } else { flags[key] = next; i++; }
    } else rest.push(argv[i]);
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
    const written = init({
      cwd,
      source: flags.source,
      treePath: flags.path,
      cli,
      mode: flags.mode || 'all',
      hookMode: flags['hook-mode'] || 'hybrid',
      briefMode: flags['brief-mode'] || 'compact',
    });
    return { exitCode: 0, stdout: `qontext init: wrote\n${written.map((w) => `- ${w}`).join('\n')}`, stderr: '' };
  }
  if (command === 'hook') return runHook(rest[0]);
  if (command === 'classify') {
    const config = readConfig(cwd);
    const profile = config.source ? await loadProfile(config.source, cwd).catch(() => null) : null;
    const promptText = rest.join(' ');
    const decision = await classifyPrompt(promptText, profile, {
      ...config,
      hookMode: flags['hook-mode'] || config.hookMode,
    });
    return { exitCode: 0, stdout: JSON.stringify(decision, null, 2), stderr: '' };
  }
  if (command === 'screenshot') {
    const browser = findBrowser();
    if (!rest[0] || !existsSync(rest[0])) throw new Error('Usage: qontext screenshot <file> [--out shot.png]');
    if (!browser) throw new Error('No Chrome/Chromium found. Set QONTEXT_CHROME to its path.');
    const out = screenshot(browser, resolve(rest[0]), resolve(flags.out ?? `${rest[0]}.png`));
    return { exitCode: 0, stdout: `qontext screenshot: ${out}`, stderr: '' };
  }

  const config = readConfig(cwd);
  const profile = await loadProfile(config.source, cwd);
  const intent = flags.intent ?? rest.join(' ');
  const treePath = flags.path ?? resolveTreePath(profile, intent, config.treePath);

  if (command === 'pull') {
    const out = flags.compact ? renderCompactBrief(profile, treePath) : renderBrief(profile, treePath);
    return { exitCode: 0, stdout: out, stderr: '' };
  }
  if (command === 'retrieve') {
    // Prefer live semantic vector RAG when source points to a qontext-core /api/brands/:id endpoint.
    const brandApiMatch = /^https?:\/\/[^/]+\/api\/brands\/([^/?#]+)/i.exec(config.source || '');
    if (brandApiMatch) {
      try {
        const origin = new URL(config.source).origin;
        const ragRes = await fetch(`${origin}/api/rag/retrieve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ companyId: decodeURIComponent(brandApiMatch[1]), query: intent, treePath, limit: 6 }),
          signal: AbortSignal.timeout(3000),
        });
        if (ragRes.ok) {
          const data = await ragRes.json();
          if (Array.isArray(data.results) && data.results.length > 0) {
            return { exitCode: 0, stdout: data.results.map((r) => renderAsset(r.asset)).join('\n\n'), stderr: '' };
          }
        }
      } catch {
        // Fall through cleanly to local keyword retrieval when offline.
      }
    }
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
  if (command === 'verify') {
    if (rest.length === 0) throw new Error('Usage: qontext verify <file...>');
    const results = await Promise.all(rest.map((f) => verifyFile(resolve(f), profile, flags.path ?? config.treePath)));
    const text = results.map((r, i) => `${r.report || `qontext verify: ${rest[i]} passed the check.`} [measurement: ${r.measured}]`).join('\n\n');
    return results.some((r) => !r.ok) ? { exitCode: 2, stdout: '', stderr: text } : { exitCode: 0, stdout: text, stderr: '' };
  }
  throw new Error('Usage: qontext <init|pull|retrieve|check|verify|screenshot|hook> (see header of cli.mjs)');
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
