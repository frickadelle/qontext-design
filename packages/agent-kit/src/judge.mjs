// Visual verification: a Gemini vision model scores a rendered screenshot against the scoped design brief.
import { readFileSync } from 'node:fs';
import { renderBrief } from './brief.mjs';

export const PASS_SCORE = 7;
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-3.8-flash';
const JUDGE_TIMEOUT_MS = 45000;

export function judgePrompt(profile, treePath) {
  return `You are a strict brand reviewer. Below is the company design system for this surface. The image is a screenshot of what an AI agent just built.

${renderBrief(profile, treePath)}
Judge the screenshot against the design system: colours, typography, spacing/density, component style, surface goal and rules.
Reply with ONLY JSON: {"score": <1-10>, "issues": ["<concrete, fixable problem>", ...]} with at most 5 issues. Score ${PASS_SCORE}+ means a brand designer would accept it.`;
}

export function parseVerdict(text) {
  const match = String(text).match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Judge returned no JSON verdict.');
  const raw = JSON.parse(match[0]);
  const score = Number(raw.score);
  if (!Number.isFinite(score)) throw new Error('Judge verdict has no numeric score.');
  const issues = Array.isArray(raw.issues) ? raw.issues.map(String).slice(0, 5) : [];
  return { score, issues, ok: score >= PASS_SCORE };
}

export async function judgeScreenshot({ pngPath, profile, treePath, apiKey, model = process.env.QONTEXT_JUDGE_MODEL || DEFAULT_MODEL, fetchImpl = fetch }) {
  const body = {
    contents: [{ parts: [{ text: judgePrompt(profile, treePath) },
      { inline_data: { mime_type: 'image/png', data: readFileSync(pngPath).toString('base64') } }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 },
  };
  const res = await fetchImpl(`${BASE_URL}/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body), signal: AbortSignal.timeout(JUDGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Judge model responded ${res.status}`);
  const data = await res.json();
  return parseVerdict(data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '');
}
