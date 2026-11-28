#!/usr/bin/env node
/**
 * Enforces Brotli-compressed frontend bundle budgets in CI:
 *   - Cold-entry JS: <= 150 KiB
 *   - Lazy route JS chunk: <= 50 KiB
 *   - Total CSS: <= 20 KiB
 *
 * Usage:
 *   bun scripts/check-bundle-budget.mjs apps/web/dist
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const BUDGETS_BYTES = {
  entryJs: 150 * 1024,
  routeJs: 50 * 1024,
  totalCss: 20 * 1024,
};

const distDir = process.argv[2] ?? "apps/web/dist";

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function brotliSize(filePath) {
  const buf = readFileSync(filePath);
  return brotliCompressSync(buf, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;
}

const fmt = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

const files = walk(distDir);
const jsFiles = files.filter((f) => extname(f) === ".js");
const cssFiles = files.filter((f) => extname(f) === ".css");

const entryJsFiles = jsFiles.filter((f) => /(^|[-_/])(index|main|entry)\b/i.test(basename(f)));
const routeJsFiles = jsFiles.filter((f) => !entryJsFiles.includes(f));

let failed = false;

const entryTotal = entryJsFiles.reduce((acc, f) => acc + brotliSize(f), 0);
if (entryTotal > BUDGETS_BYTES.entryJs) {
  console.error(`FAIL entry JS: ${fmt(entryTotal)} > ${fmt(BUDGETS_BYTES.entryJs)}`);
  failed = true;
} else {
  console.log(`PASS entry JS: ${fmt(entryTotal)} / ${fmt(BUDGETS_BYTES.entryJs)}`);
}

for (const file of routeJsFiles) {
  const size = brotliSize(file);
  if (size > BUDGETS_BYTES.routeJs) {
    console.error(`FAIL route JS (${basename(file)}): ${fmt(size)} > ${fmt(BUDGETS_BYTES.routeJs)}`);
    failed = true;
  }
}
if (routeJsFiles.length > 0 && !failed) {
  console.log(`PASS route JS (${routeJsFiles.length} chunks, max budget ${fmt(BUDGETS_BYTES.routeJs)})`);
}

const cssTotal = cssFiles.reduce((acc, f) => acc + brotliSize(f), 0);
if (cssTotal > BUDGETS_BYTES.totalCss) {
  console.error(`FAIL total CSS: ${fmt(cssTotal)} > ${fmt(BUDGETS_BYTES.totalCss)}`);
  failed = true;
} else {
  console.log(`PASS total CSS: ${fmt(cssTotal)} / ${fmt(BUDGETS_BYTES.totalCss)}`);
}

if (failed) process.exit(1);
