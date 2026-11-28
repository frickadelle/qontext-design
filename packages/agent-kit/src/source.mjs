// Loads the brand profile (BrandSystemProfile JSON, see apps/web/src/types/brandSystem.ts)
// from a local file or an http(s) URL. The source is whatever the extraction publishes.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const CONFIG_DIR = '.qontext';
export const CONFIG_FILE = 'config.json';
const FETCH_TIMEOUT_MS = 4000;

export function readConfig(cwd = process.cwd()) {
  const file = join(cwd, CONFIG_DIR, CONFIG_FILE);
  const fromFile = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return {
    source: process.env.QONTEXT_SOURCE || fromFile.source || '',
    treePath: process.env.QONTEXT_TREE_PATH || fromFile.treePath || '/',
    hookMode: process.env.QONTEXT_HOOK_MODE || fromFile.hookMode || 'hybrid',
    briefMode: process.env.QONTEXT_BRIEF_MODE || fromFile.briefMode || 'compact',
    connectionMode: fromFile.connectionMode || 'all',
    classifyUrl: process.env.QONTEXT_CLASSIFY_URL || fromFile.classifyUrl || '',
    classifyTimeoutMs: Number(process.env.QONTEXT_CLASSIFY_TIMEOUT_MS || fromFile.classifyTimeoutMs || 1200),
    extraKeywords: Array.isArray(fromFile.extraKeywords) ? fromFile.extraKeywords : [],
  };
}

export function assertProfile(value) {
  const ok = value && typeof value === 'object' && value.master && Array.isArray(value.master.colors)
    && Array.isArray(value.master.typography) && Array.isArray(value.subLayers) && Array.isArray(value.assets);
  if (!ok) throw new Error('Qontext source is not a brand profile (expected master.colors, master.typography, subLayers, assets).');
  return value;
}

export async function loadProfile(source, cwd = process.cwd()) {
  if (!source) throw new Error('No Qontext source configured. Run `qontext init --source <file-or-url>` or set QONTEXT_SOURCE.');
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Qontext source responded ${res.status} for ${source}`);
    return assertProfile(await res.json());
  }
  const file = resolve(cwd, source);
  if (!existsSync(file)) throw new Error(`Qontext source file not found: ${file}`);
  return assertProfile(JSON.parse(readFileSync(file, 'utf8')));
}
