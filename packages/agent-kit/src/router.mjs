// 3-tier token-efficient intent router for Qontext hooks:
//   Tier 0: Negative / non-visual engineering short-circuit (0 tokens, <0.2ms)
//   Tier 1: Weighted bilingual (EN + DE) keyword & file-extension database (0 tokens, <1ms)
//   Tier 2: Gemini Decision Model via POST /api/hook/classify (ONLY for ambiguous prompts in hybrid mode)
import { normalizeTreePath, resolveTreePath } from './scope.mjs';

export const DEFAULT_CLASSIFY_TIMEOUT_MS = 8000;

export const KEYWORD_DB = {
  // High-confidence visual / UI / brand terms & phrases (+3 each)
  strongVisual: [
    'landing page', 'landingpage', 'hero section', 'navbar', 'nav bar', 'navigation bar',
    'sidebar', 'footer', 'pricing card', 'pricing page', 'preisübersicht', 'preistabelle',
    'signup modal', 'login modal', 'modal', 'dialog', 'drawer', 'dropdown', 'tooltip',
    'popover', 'accordion', 'carousel', 'breadcrumb', 'pagination', 'skeleton loader',
    'onboarding flow', 'onboarding wizard', 'checkout page', 'dashboard', 'wireframe',
    'mockup', 'figma', 'tailwind', 'stylesheet', 'css', 'scss', 'flexbox', 'css grid',
    'responsive', 'dark mode', 'light mode', 'color palette', 'farbpalette', 'brand color',
    'markenfarbe', 'typography', 'typografie', 'font family', 'schriftart', 'logo',
    'favicon', 'wordmark', 'svg', 'icon set', 'illustration', 'visual hierarchy',
    'whitespace', 'padding', 'margin', 'border radius', 'box shadow', 'gradient',
    'oberfläche', 'benutzeroberfläche', 'startseite', 'produktseite', 'webseite',
    'website', 'frontend', 'ui component', 'ux', 'ui', 'design system', 'design-system',
    'design tokens', 'brand guidelines', 'corporate design', 'markenrichtlinien',
    'instagram', 'linkedin post', 'social media', 'social post', 'story graphic',
    'banner', 'ad creative', 'werbeanzeige', 'anzeige', 'kampagne', 'flyer', 'poster',
    'brochure', 'broschüre', 'pitch deck', 'slide deck', 'präsentation', 'presentation slide',
    'folien', 'newsletter template', 'email template', 'e-mail-vorlage', 'thumbnail',
    'cover image', 'titelbild', 'og image', 'hero image', 'infographic', 'infografik',
    'visuell', 'grafik', 'look and feel', 'rebrand', 'redesign', 'unslop',
    'web page', 'webpage', 'button styling', 'hover state', 'animation', 'transition',
  ],

  // Ambiguous terms that may be visual OR backend/ops (+1 each -> routed to Gemini Decision Model)
  ambiguous: [
    'design', 'page', 'seite', 'table', 'tabelle', 'post', 'form', 'formular', 'button',
    'card', 'karte', 'component', 'komponente', 'layout', 'style', 'theme', 'color',
    'farbe', 'font', 'header', 'screen', 'bildschirm', 'view', 'ansicht', 'chart',
    'diagramm', 'graph', 'report', 'bericht', 'email', 'mail', 'newsletter', 'slide',
    'deck', 'template', 'vorlage', 'tool', 'portal', 'widget', 'panel', 'tab', 'menu',
    'menü', 'grid', 'hero', 'cta', 'section', 'bereich', 'checkout', 'onboarding',
    'pricing', 'preview', 'vorschau', 'brand', 'marke', 'headline', 'überschrift',
    'image', 'bild', 'photo', 'foto', 'visual', 'übersicht', 'konfigurator', 'showcase',
  ],

  // Strong non-visual engineering / infra / ops phrases (-3 each)
  negativeContext: [
    'http post', 'post request', 'post endpoint', 'get request', 'rest api', 'graphql',
    'webhook', 'api route', 'api endpoint', 'backend', 'server-side', 'database table',
    'sql table', 'db table', 'postgres', 'postgresql', 'mysql', 'sqlite', 'firestore',
    'clickhouse', 'migration', 'schema', 'sql query', 'database query', 'redis', 'caching',
    'system design', 'design doc', 'architecture doc', 'technical design', 'rfc',
    'unit test', 'integration test', 'e2e test', 'flaky test', 'jest', 'vitest', 'bun test',
    'ci/cd', 'github actions', 'workflow', 'dockerfile', 'docker', 'kubernetes', 'terraform',
    'cloud run', 'cloud build', 'gcp', 'iam', 'secret manager', 'env var', 'cli tool',
    'bash script', 'shell script', 'cron', 'regex', 'parser', 'lexer', 'compiler',
    'bundler', 'typecheck', 'typescript error', 'lint', 'eslint', 'prettier', 'git rebase',
    'git merge', 'cherry-pick', 'bun install', 'package.json', 'memory leak', 'stack trace',
    'benchmark', 'rate limit', 'auth token', 'jwt', 'oauth', 'encryption', 'ssl', 'cors',
    'email validation', 'email regex', 'smtp', 'dns', 'proxy', 'sync script', 'refactor',
    'datenbank', 'datenbanktabelle', 'backend-api', 'unit-test', 'pipeline', 'deploy',
  ],

  visualFileExt: /\b[\w./-]+\.(tsx|jsx|css|scss|sass|less|html|vue|svelte|svg|astro)\b/gi,
  nonVisualFileExt: /\b[\w./-]+\.(sql|tf|sh|bash|zsh|yaml|yml|toml|go|py|rs|dockerfile|test\.[tj]sx?|spec\.[tj]sx?)\b/gi,
};

function escapeRegex(term) {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchPhrases(text, phrases) {
  const hits = [];
  for (const phrase of phrases) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_-])${escapeRegex(phrase)}(?![\\p{L}\\p{N}_-])`, 'iu');
    if (re.test(text)) hits.push(phrase);
  }
  return hits;
}

function matchPattern(text, regex) {
  const matches = text.match(regex);
  return matches ? [...new Set(matches.map((m) => m.toLowerCase()))] : [];
}

export function listAvailableTreePaths(profile) {
  const set = new Set(['/']);
  for (const sub of profile?.subLayers ?? []) {
    if (sub?.treePath) set.add(normalizeTreePath(sub.treePath));
  }
  const walk = (nodes = []) => {
    for (const n of nodes) {
      if (n?.path) set.add(normalizeTreePath(n.path));
      if (Array.isArray(n?.children)) walk(n.children);
    }
  };
  walk(profile?.contextTree);
  return [...set];
}

/**
 * Tier 0 + Tier 1 local classifier (0 tokens, <1ms).
 * Classifies unambiguous visual/non-visual prompts locally and flags borderline prompts as `ambiguous`.
 */
export function classifyLocal(prompt, profile, fallbackTreePath = '/', extraKeywords = []) {
  const text = String(prompt ?? '').trim();
  const defaultPath = normalizeTreePath(fallbackTreePath);
  if (!text) {
    return {
      visual: false,
      ambiguous: false,
      score: 0,
      confidence: 1,
      tier: 'keyword_skip',
      treePath: defaultPath,
      matchedSignals: { strong: [], ambiguous: [], negative: [], visualFiles: [], nonVisualFiles: [] },
      reason: 'empty prompt',
    };
  }

  const strongList = extraKeywords.length
    ? [...KEYWORD_DB.strongVisual, ...extraKeywords]
    : KEYWORD_DB.strongVisual;

  const strong = matchPhrases(text, strongList);
  const ambiguous = matchPhrases(text, KEYWORD_DB.ambiguous);
  const negative = matchPhrases(text, KEYWORD_DB.negativeContext);
  const visualFiles = matchPattern(text, KEYWORD_DB.visualFileExt);
  const nonVisualFiles = matchPattern(text, KEYWORD_DB.nonVisualFileExt);

  const positiveScore = strong.length * 3 + visualFiles.length * 3 + ambiguous.length;
  const negativeScore = negative.length * 3 + nonVisualFiles.length * 2;
  const score = positiveScore - negativeScore;
  const treePath = profile ? resolveTreePath(profile, text, defaultPath) : defaultPath;
  const matchedSignals = { strong, ambiguous, negative, visualFiles, nonVisualFiles };

  // Tier 0: zero visual signals at all -> instant skip
  if (positiveScore === 0) {
    return {
      visual: false,
      ambiguous: false,
      score,
      confidence: negativeScore > 0 ? 0.98 : 0.9,
      tier: 'keyword_skip',
      treePath,
      matchedSignals,
      reason: negativeScore > 0 ? `non-visual engineering (${negative[0] || nonVisualFiles[0]})` : 'no visual keywords',
    };
  }

  // Tier 1a: strong visual signal with zero conflicting negative engineering signals -> instant visual
  if ((strong.length >= 1 || visualFiles.length >= 1) && negativeScore === 0) {
    return {
      visual: true,
      ambiguous: false,
      score,
      confidence: 0.95,
      tier: 'keyword_strong',
      treePath,
      matchedSignals,
      reason: `strong visual signal (${strong[0] || visualFiles[0]})`,
    };
  }

  // Tier 1b: heavily dominated by negative engineering context with no strong visual signal -> instant skip
  if (strong.length === 0 && visualFiles.length === 0 && negativeScore >= 3 && ambiguous.length <= 1) {
    return {
      visual: false,
      ambiguous: false,
      score,
      confidence: 0.92,
      tier: 'keyword_skip',
      treePath,
      matchedSignals,
      reason: `disambiguated non-visual (${negative[0]})`,
    };
  }

  // Tier 1c: multiple strong visual signals clearly outweighing minor backend mention -> visual
  if (score >= 5 && (strong.length >= 2 || visualFiles.length >= 1)) {
    return {
      visual: true,
      ambiguous: false,
      score,
      confidence: 0.88,
      tier: 'keyword_strong',
      treePath,
      matchedSignals,
      reason: `multi-signal visual (${strong.slice(0, 2).join(', ')})`,
    };
  }

  // Borderline / ambiguous: flag for Tier 2 Gemini Decision Model
  return {
    visual: score >= 1,
    ambiguous: true,
    score,
    confidence: 0.55,
    tier: 'ambiguous',
    treePath,
    matchedSignals,
    reason: `ambiguous (${ambiguous.slice(0, 2).join(', ') || strong[0] || 'mixed'})`,
  };
}

export function resolveClassifyUrl(config = {}) {
  if (config.classifyUrl) return config.classifyUrl;
  if (process.env.QONTEXT_CLASSIFY_URL) return process.env.QONTEXT_CLASSIFY_URL;
  const source = String(config.source || '');
  if (/^https?:\/\//i.test(source)) {
    try {
      return `${new URL(source).origin}/api/hook/classify`;
    } catch {
      return '';
    }
  }
  return '';
}

function extractBrandId(source = '') {
  const match = /^https?:\/\/[^/]+\/api\/brands\/([^/?#]+)/i.exec(source);
  return match ? decodeURIComponent(match[1]) : undefined;
}

/**
 * Full 3-tier async prompt router.
 * Modes:
 *   - 'hybrid' (default): Tier 0/1 local keyword DB -> Tier 2 Gemini Decision Model ONLY on ambiguous prompts.
 *   - 'keywords': Tier 0/1 local keyword DB only (zero network, <1ms).
 *   - 'llm': Always consult Gemini Decision Model (falls back to local on offline/timeout).
 */
export async function classifyPrompt(prompt, profile, config = {}, deps = {}) {
  const startedAt = Date.now();
  const mode = String(config.hookMode || process.env.QONTEXT_HOOK_MODE || 'hybrid').toLowerCase();
  const fallbackTreePath = normalizeTreePath(config.treePath || '/');
  const local = classifyLocal(prompt, profile, fallbackTreePath, config.extraKeywords || []);

  if (mode === 'keywords') {
    return { ...local, llmCalled: false, latencyMs: Math.max(1, Date.now() - startedAt) };
  }

  const shouldCallLlm = mode === 'llm' || (mode === 'hybrid' && local.ambiguous);
  if (!shouldCallLlm) {
    return { ...local, llmCalled: false, latencyMs: Math.max(1, Date.now() - startedAt) };
  }

  const classifyUrl = resolveClassifyUrl(config);
  const fetchImpl = deps.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!classifyUrl || !fetchImpl) {
    return {
      ...local,
      tier: local.ambiguous ? 'keyword_fallback' : local.tier,
      llmCalled: false,
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  const timeoutMs = Number(config.classifyTimeoutMs || DEFAULT_CLASSIFY_TIMEOUT_MS);
  try {
    const res = await fetchImpl(classifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        prompt: String(prompt ?? '').slice(0, 600),
        brandId: extractBrandId(config.source),
        availablePaths: listAvailableTreePaths(profile),
        defaultTreePath: fallbackTreePath,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.ok) {
      const data = await res.json();
      if (typeof data?.visual === 'boolean') {
        return {
          visual: data.visual,
          ambiguous: false,
          score: local.score,
          confidence: typeof data.confidence === 'number' ? data.confidence : 0.85,
          tier: data.cached ? 'gemini_cache' : 'gemini_decision',
          treePath: data.treePath ? normalizeTreePath(data.treePath) : local.treePath,
          matchedSignals: local.matchedSignals,
          reason: String(data.reason || 'gemini decision'),
          model: data.model || 'gemini',
          llmCalled: true,
          cached: Boolean(data.cached),
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      }
    }
  } catch {
    // Never block a developer if the decision model is offline or exceeds the latency budget.
  }

  return {
    ...local,
    tier: 'keyword_fallback',
    llmCalled: false,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}
