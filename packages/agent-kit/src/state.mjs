// Per-session state for the hooks: which UI files the agent touched and how often Stop was blocked or asked for a self-review.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_DIR } from './source.mjs';

export const STATE_DIR = 'state';
const EMPTY = { files: [], stopRounds: 0, edits: 0, reviews: 0, reviewedEdits: -1, briefSentPaths: [] };

const stateFile = (cwd, sessionId) =>
  join(cwd, CONFIG_DIR, STATE_DIR, `${String(sessionId || 'default').replace(/[^\w-]/g, '_')}.json`);

export function readState(cwd, sessionId) {
  const file = stateFile(cwd, sessionId);
  if (!existsSync(file)) return EMPTY;
  try { return { ...EMPTY, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { return EMPTY; }
}

export function writeState(cwd, sessionId, state) {
  mkdirSync(join(cwd, CONFIG_DIR, STATE_DIR), { recursive: true });
  writeFileSync(stateFile(cwd, sessionId), `${JSON.stringify(state)}\n`);
  return state;
}

export const withFile = (state, file) => ({ ...state, edits: state.edits + 1, files: state.files.includes(file) ? state.files : [...state.files, file] });
export const withReview = (state) => ({ ...state, reviews: state.reviews + 1, reviewedEdits: state.edits });
export const withStopRound = (state) => ({ ...state, stopRounds: state.stopRounds + 1 });
export const withBriefSent = (state, treePath) => ({
  ...state,
  briefSentPaths: (state.briefSentPaths || []).includes(treePath)
    ? state.briefSentPaths
    : [...(state.briefSentPaths || []), treePath],
});
