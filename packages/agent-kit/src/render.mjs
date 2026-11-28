// Renders an HTML/SVG file to a PNG with a locally installed Chrome/Chromium (no npm dependency).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RENDERABLE_EXTENSIONS = ['.html', '.htm', '.svg'];
const RENDER_TIMEOUT_MS = 20000;
const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];

export function findBrowser(env = process.env) {
  return [env.QONTEXT_CHROME, ...CANDIDATES].find((p) => p && existsSync(p)) ?? null;
}

export function screenshot(browser, file, pngPath, [width, height] = [1440, 900]) {
  const result = spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${width},${height}`,
    `--screenshot=${pngPath}`, pathToFileURL(file).href], { timeout: RENDER_TIMEOUT_MS, stdio: 'ignore' });
  if (result.error || !existsSync(pngPath)) throw new Error(`Could not render ${file}: ${result.error?.message ?? 'no screenshot produced'}`);
  return pngPath;
}
