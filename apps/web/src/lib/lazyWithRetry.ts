import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_COOLDOWN_MS = 15_000;

function triggerChunkReload(key: string): boolean {
  if (typeof window === 'undefined') return false;
  const storageKey = `qontext:chunk-reload:${key}`;
  try {
    const last = Number(window.sessionStorage.getItem(storageKey) || 0);
    if (Number.isFinite(last) && Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(storageKey, String(Date.now()));
  } catch {
    // Ignore storage errors (private mode) and still attempt one reload.
  }
  window.location.reload();
  return true;
}

function isChunkLoadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /dynamically imported module|importing a module script|failed to fetch|loading chunk|mime type/i.test(
    message
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  key: string
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      if (isChunkLoadError(err) && triggerChunkReload(key)) {
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}

export function installVitePreloadErrorHandler(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    triggerChunkReload('vite-preload');
  });
}
