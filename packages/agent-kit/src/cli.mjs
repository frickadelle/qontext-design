#!/usr/bin/env node
// qontext agent kit CLI — 1:1 parity with Qontext Hosted MCP. Zero dependencies; runs on Node >= 18 or Bun.
//   qontext init --source <file-or-url> [--path /branch]           write .qontext/config.json + AGENTS.md
//   qontext pull [--intent "..."] [--path /branch]                 scoped DESIGN.md brief (= get_brand_brief)
//   qontext tokens [--format css|json|dtcg] [--path /branch]       colors, typography, spacing, tokens.css (= get_brand_tokens)
//   qontext components [--kind all|button|icon|pattern]            button CSS, patterns, constraints, icons (= get_brand_components)
//   qontext voice [--channel web|linkedin|...] [--path /branch]    tone of voice & channel wording (= get_brand_voice)
//   qontext assets                                                 official logos, favicons & fonts (= get_brand_assets)
//   qontext photos [--tag Hero] [--subject "..."] [--limit 6]      categorized Asset Library photos & prompts (= get_brand_photos)
//   qontext deliverable <channel> [--format markdown|json]         7-channel ready-to-use kit (= get_brand_deliverable)
//   qontext retrieve "<query>" [--path /branch] [--channel all]    semantic Brand RAG search (= retrieve_brand_assets)
//   qontext check <file...> [--path /branch]                       deterministic compliance check (= check_brand_compliance)
//   qontext verify <file...> [--path /branch]                      source check + rendered Chrome measurement
//   qontext screenshot <file> [--out shot.png]                     render a PNG for visual inspection
//   qontext propose --title "..." --summary "..."                  propose brand rule / escalate (= propose_brand_update)
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAsset, renderBrief } from './brief.mjs';
import { checkText, formatReport } from './check.mjs';
import { init } from './init.mjs';
import { findBrowser, screenshot } from './render.mjs';
import { resolveTreePath, retrieve } from './scope.mjs';
import { buildAuthHeaders, loadProfile, readConfig } from './source.mjs';
import { verifyFile } from './verify.mjs';

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = 'true';
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      rest.push(argv[i]);
    }
  }
  return { flags, rest };
}

function parseHostedBrandEndpoint(source = '') {
  const match = /^(https?:\/\/[^/]+)\/api\/brands\/([^/?#]+)/i.exec(source || '');
  if (!match) return null;
  return { origin: match[1], brandId: decodeURIComponent(match[2]) };
}

/** Invokes the exact same Hosted MCP tool so CLI and MCP return 100% identical payloads when online. */
async function callHostedMcpTool(config, toolName, args = {}) {
  const endpoint = parseHostedBrandEndpoint(config.source);
  if (!endpoint || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(`${endpoint.origin}/mcp/${encodeURIComponent(endpoint.brandId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Qontext-Client': 'qontext-cli',
        ...buildAuthHeaders(config.apiKey),
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: toolName, arguments: { brandId: endpoint.brandId, ...args } },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    const text = body?.result?.content?.map((c) => c?.text ?? '').filter(Boolean).join('\n');
    if (!text) return null;
    return { text, isError: Boolean(body?.result?.isError) };
  } catch {
    return null;
  }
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
  if (command === 'screenshot') {
    const browser = findBrowser();
    if (!rest[0] || !existsSync(rest[0])) throw new Error('Usage: qontext screenshot <file> [--out shot.png]');
    if (!browser) throw new Error('No Chrome/Chromium found. Set QONTEXT_CHROME to its path.');
    const out = screenshot(browser, resolve(rest[0]), resolve(flags.out ?? `${rest[0]}.png`));
    return { exitCode: 0, stdout: `qontext screenshot: ${out}`, stderr: '' };
  }

  const config = readConfig(cwd);
  const intent = flags.intent ?? rest.join(' ');
  const profile = await loadProfile(config.source, cwd, config.apiKey);
  const treePath = flags.path ?? resolveTreePath(profile, intent, config.treePath);

  if (command === 'pull') {
    const mcp = await callHostedMcpTool(config, 'get_brand_brief', { treePath });
    if (mcp && !mcp.isError) return { exitCode: 0, stdout: mcp.text, stderr: '' };
    return { exitCode: 0, stdout: renderBrief(profile, treePath), stderr: '' };
  }

  if (command === 'tokens') {
    const format = flags.format || 'css+json';
    const mcp = await callHostedMcpTool(config, 'get_brand_tokens', { treePath, format });
    if (mcp) return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
    return {
      exitCode: 0,
      stdout: JSON.stringify(
        {
          brandId: profile.id,
          colors: profile.master.colors,
          typography: profile.master.typography,
          spacing: profile.master.spacing,
          constraints: profile.constraints ?? null,
        },
        null,
        2
      ),
      stderr: '',
    };
  }

  if (command === 'components') {
    const kind = flags.kind || 'all';
    const mcp = await callHostedMcpTool(config, 'get_brand_components', {
      treePath,
      kind,
      includeSvgMarkup: flags['include-svg'] === 'true',
    });
    if (mcp) return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
    const components = (profile.assets ?? []).filter((a) => a.category === 'component');
    return { exitCode: 0, stdout: JSON.stringify({ brandId: profile.id, components }, null, 2), stderr: '' };
  }

  if (command === 'voice') {
    const mcp = await callHostedMcpTool(config, 'get_brand_voice', {
      treePath,
      ...(flags.channel ? { channel: flags.channel } : {}),
    });
    if (mcp) return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
    return { exitCode: 0, stdout: JSON.stringify(profile.master.intent, null, 2), stderr: '' };
  }

  if (command === 'assets') {
    const mcp = await callHostedMcpTool(config, 'get_brand_assets', {
      includeSvgMarkup: flags['include-svg'] === 'true',
    });
    if (mcp) return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
    return {
      exitCode: 0,
      stdout: JSON.stringify(
        {
          brandId: profile.id,
          logos: profile.logos ?? {},
          favicons: profile.favicons ?? [],
          fontStylesheetUrls: profile.fontStylesheetUrls ?? [],
          fontAssets: profile.fontAssets ?? [],
        },
        null,
        2
      ),
      stderr: '',
    };
  }

  if (command === 'photos') {
    const mcp = await callHostedMcpTool(config, 'get_brand_photos', {
      ...(flags.subject ? { subject: flags.subject } : {}),
      ...(flags.query ? { query: flags.query } : {}),
      ...(flags.tag ? { tag: flags.tag } : {}),
      ...(flags.channel ? { channel: flags.channel } : {}),
      ...(flags.limit ? { limit: Number(flags.limit) } : {}),
    });
    if (mcp) return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
    const active = (profile.images ?? []).filter((img) => !img.excluded);
    return { exitCode: 0, stdout: JSON.stringify({ brandId: profile.id, photos: active }, null, 2), stderr: '' };
  }

  if (command === 'deliverable') {
    const channel = rest[0] || flags.channel || 'web';
    const format = flags.format || 'markdown';
    const mcp = await callHostedMcpTool(config, 'get_brand_deliverable', { channel, format });
    if (mcp) return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
    return { exitCode: 0, stdout: renderBrief(profile, treePath), stderr: '' };
  }

  if (command === 'propose') {
    if (!flags.title || !flags.summary) {
      throw new Error('Usage: qontext propose --title "..." --summary "..." [--kind proposal|escalation]');
    }
    const mcp = await callHostedMcpTool(config, 'propose_brand_update', {
      title: flags.title,
      summary: flags.summary,
      kind: flags.kind || 'proposal',
      treePath,
      ...(flags.rule ? { proposedRule: flags.rule } : {}),
    });
    if (!mcp) throw new Error('Hosted Qontext server is unreachable; cannot submit proposal offline.');
    return { exitCode: mcp.isError ? 1 : 0, stdout: mcp.isError ? '' : mcp.text, stderr: mcp.isError ? mcp.text : '' };
  }

  if (command === 'retrieve') {
    const endpoint = parseHostedBrandEndpoint(config.source);
    if (endpoint) {
      try {
        const ragRes = await fetch(`${endpoint.origin}/api/rag/retrieve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...buildAuthHeaders(config.apiKey) },
          body: JSON.stringify({
            companyId: endpoint.brandId,
            query: intent,
            treePath,
            ...(flags.channel ? { channel: flags.channel } : {}),
            limit: flags.limit ? Number(flags.limit) : 6,
          }),
          signal: AbortSignal.timeout(4000),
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
    const stdout = hits.length
      ? hits.map((h) => renderAsset(h.asset)).join('\n\n')
      : `No asset matches "${intent}" in ${treePath}. Build it from the tokens and rules in \`qontext pull\`.`;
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

  throw new Error(
    'Usage: qontext <init|pull|tokens|components|voice|assets|photos|deliverable|retrieve|check|verify|screenshot|propose>'
  );
}

main()
  .then(({ exitCode, stdout, stderr }) => {
    if (stdout) process.stdout.write(`${stdout}\n`);
    if (stderr) process.stderr.write(`${stderr}\n`);
    process.exitCode = exitCode;
  })
  .catch((error) => {
    process.stderr.write(`qontext: ${error.message}\n`);
    process.exitCode = 1;
  });
