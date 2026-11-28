import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Flag,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  runBrandPlaygroundApi,
  submitBrandReview,
  type BrandPlaygroundResult,
} from '../../lib/brandApi';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandInActionCardProps {
  profile: BrandSystemProfile;
  onOpenChanges?: () => void;
}

type SurfacePresetId = 'customer' | 'internal' | 'social';

function buildPresets(brandName: string, subLayers: BrandSystemProfile['subLayers']) {
  const customerPath =
    subLayers.find((s) => /portal|customer/i.test(s.treePath))?.treePath || '/customer-web';
  const internalPath =
    subLayers.find((s) => /internal|ops|tool/i.test(s.treePath))?.treePath || '/internal-tooling';
  const socialPath =
    subLayers.find((s) => /social|instagram/i.test(s.treePath))?.treePath || '/social';

  return [
    {
      id: 'customer' as const,
      label: 'Customer Web',
      treePath: customerPath,
      prompt: `Build a customer launch card for ${brandName} with headline, value summary, and primary CTA`,
    },
    {
      id: 'internal' as const,
      label: 'Internal Tooling',
      treePath: internalPath,
      prompt: `Build a compact internal ops queue for ${brandName} with filter controls, dense rows, and quick row actions`,
    },
    {
      id: 'social' as const,
      label: 'Social 4:5',
      treePath: socialPath,
      prompt: `Design an Instagram 4:5 campaign slide announcing ${brandName}'s latest release with zero web chrome`,
    },
  ];
}

function buildIframeDoc(html: string, fontFamily: string): string {
  const cleanFont = fontFamily.replace(/["']/g, '').trim();
  const isGoogle =
    cleanFont &&
    !/^(system-ui|sans-serif|serif|monospace|arial|helvetica|georgia|geist|suisse)/i.test(cleanFont);
  const fontLink = isGoogle
    ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(cleanFont)}:wght@400;500;600;700&display=swap" />`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8" />${fontLink}<style>*{box-sizing:border-box}html,body{margin:0;padding:12px;background:#0f0f10;font-family:"${cleanFont || 'Inter'}",-apple-system,BlinkMacSystemFont,Inter,sans-serif;overflow-x:hidden}</style></head><body>${html}</body></html>`;
}

export function BrandInActionCard({ profile, onOpenChanges }: BrandInActionCardProps) {
  const { master } = profile;
  const presets = buildPresets(master.brandName, profile.subLayers);
  const [surface, setSurface] = useState<SurfacePresetId>('customer');
  const [prompt, setPrompt] = useState(presets[0].prompt);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BrandPlaygroundResult | null>(null);
  const [escalating, setEscalating] = useState(false);
  const [escalated, setEscalated] = useState(false);
  const lastProfileVersionRef = useRef<string>('');

  const activePreset = presets.find((p) => p.id === surface) ?? presets[0];
  const brandSlug =
    profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const headingFont = master.typography[0]?.family ?? 'Inter';
  const profileVersion = `${profile.id}:${profile.updatedAt}:${master.colors.map((c) => c.hex).join(',')}:${master.intent.signals?.axes?.map((a) => a.value).join(',') ?? ''}`;
  const brandChangedSinceRun = Boolean(result && lastProfileVersionRef.current && lastProfileVersionRef.current !== profileVersion);

  useEffect(() => {
    setPrompt(activePreset.prompt);
    setEscalated(false);
  }, [surface, profile.id]);

  const handleRun = async () => {
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError(null);
    setEscalated(false);
    try {
      const data = await runBrandPlaygroundApi(brandSlug, {
        prompt: prompt.trim(),
        treePath: activePreset.treePath,
      });
      setResult(data);
      lastProfileVersionRef.current = profileVersion;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Playground run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleEscalate = async () => {
    if (!result || escalating || escalated) return;
    setEscalating(true);
    const judge = result.qontext.judge;
    const saved = await submitBrandReview(brandSlug, {
      kind: judge.verdict === 'needs_human_review' ? 'escalation' : 'proposal',
      treePath: result.treePath,
      title: `${master.brandName} · ${activePreset.label} taste review (${judge.overallScore}/100)`,
      summary: `Prompt: ${result.prompt}\n\nJudge critique: ${judge.critique}\nDimensions: Tokens ${judge.dimensions.tokens} · Density ${judge.dimensions.density} · Voice ${judge.dimensions.voice} · Identity ${judge.dimensions.identity}`,
      sourceAgent: 'brand-playground-judge',
      proposedRule:
        judge.suggestedRule ||
        `Preserve ${master.brandName} visual hierarchy and tone on ${result.treePath}`,
      previewHtml: result.qontext.html,
      score: judge.overallScore,
      violations: result.qontext.violations.map((v) => `${v.kind} ${v.value}: ${v.fix}`),
    });
    setEscalating(false);
    if (saved) setEscalated(true);
  };

  return (
    <section
      id="playground"
      aria-labelledby="brand-in-action-heading"
      className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="brand-in-action-heading"
            className="text-[14px] leading-[20px] font-medium text-[#ededed] flex items-center gap-2"
          >
            <span>Brand in action — live MCP playground</span>
            {result && (
              <span className="font-mono-code text-[11px] px-2 py-0.5 rounded-[5px] bg-[#141415] border border-[rgba(237,237,237,0.08)] text-[#a1a1a6]">
                {result.mode === 'live' ? result.model : 'offline fallback'} · {(result.durationMs / 1000).toFixed(1)}s
              </span>
            )}
          </h2>
          <p className="text-[12px] text-[#85858b] mt-0.5">
            Run one real prompt across surfaces: raw agent vs. Qontext MCP + compliance auto-fix + Brand Taste Judge
          </p>
        </div>

        <div
          className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
          role="tablist"
          aria-label="Target surface"
        >
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={surface === p.id}
              onClick={() => setSurface(p.id)}
              className={`px-2.5 py-1 rounded-[4px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                surface === p.id
                  ? 'bg-[#232325] text-[#ededed] font-medium'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Prompt composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleRun();
        }}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={`Describe any UI or visual to generate for ${master.brandName}…`}
          aria-label="Brand playground prompt"
          className="flex-1 min-w-0 h-9 px-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.12)] text-[13px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.28)]"
        />
        <QButton variant="primary" size="sm" type="submit" disabled={running || !prompt.trim()} className="h-9 px-3.5 shrink-0">
          {running ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
          ) : brandChangedSinceRun ? (
            <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
          ) : (
            <Play className="w-4 h-4" strokeWidth={1.5} />
          )}
          <span>
            {running ? 'Running MCP + Judge…' : brandChangedSinceRun ? 'Re-run with edits' : 'Generate live A/B'}
          </span>
        </QButton>
      </form>

      {brandChangedSinceRun && (
        <div className="rounded-[8px] border border-[#8b96fd]/30 bg-[#412bcf]/10 px-3 py-2 text-[12px] text-[#c7ceff] flex items-center justify-between gap-2">
          <span>Brand tokens or voice changed above — re-run to verify live propagation across agents.</span>
          <span className="font-mono-code text-[11px] shrink-0">{activePreset.treePath}</span>
        </div>
      )}

      {error && (
        <div className="rounded-[8px] border border-[#e5484d]/30 bg-[#e5484d]/10 px-3 py-2 text-[12px] text-[#ffb4b6]">
          {error}
        </div>
      )}

      {!result ? (
        <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[13px] font-medium text-[#ededed] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8b96fd]" strokeWidth={1.5} />
              <span>Ready to run live side-by-side generation on <code className="font-mono-code text-[#a1a1a6]">{activePreset.treePath}</code></span>
            </div>
            <p className="text-[12px] text-[#85858b]">
              Executes real MCP <code className="font-mono-code">get_brand_brief</code> + RAG retrieval + Gemini 3.8 Flash + deterministic compliance auto-fix + Brand Taste Judge.
            </p>
          </div>
          <QButton variant="outline" size="sm" disabled={running} onClick={() => void handleRun()} className="shrink-0">
            <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Run live test</span>
          </QButton>
        </div>
      ) : (
        <>
          {/* Live MCP & Enforcement Trace */}
          <div className="flex flex-wrap items-center gap-1.5">
            {result.trace.map((step, i) => (
              <span
                key={`${step.tool}-${i}`}
                title={step.detail}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] border font-mono-code text-[11px] ${
                  step.status === 'fixed'
                    ? 'bg-[#4cc38a]/12 border-[#4cc38a]/30 text-[#4cc38a]'
                    : step.status === 'flagged'
                      ? 'bg-[#e5a93c]/12 border-[#e5a93c]/30 text-[#e5a93c]'
                      : 'bg-[#141415] border-[rgba(237,237,237,0.08)] text-[#a1a1a6]'
                }`}
              >
                <span>{step.tool}</span>
                <span className="opacity-65 tabular-nums">{step.durationMs}ms</span>
              </span>
            ))}
          </div>

          {/* Side-by-side Sandboxed Renders */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT: Without Qontext */}
            <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-[#a1a1a6] font-medium">
                  <ShieldAlert className="w-4 h-4 text-[#e5484d]" strokeWidth={1.5} />
                  <span>Without Qontext (raw prompt)</span>
                </span>
                <span className="font-mono-code text-[#e5484d] tabular-nums">
                  {result.baseline.totalViolations} violations
                </span>
              </div>

              <iframe
                title="Without Qontext preview"
                sandbox=""
                srcDoc={buildIframeDoc(result.baseline.html, 'Roboto')}
                className="w-full h-[270px] rounded-[8px] border border-[rgba(237,237,237,0.10)] bg-[#0f0f10]"
              />

              <div className="space-y-1 font-mono-code text-[11.5px] text-[#85858b]">
                {result.baseline.violations.length > 0 ? (
                  result.baseline.violations.slice(0, 4).map((v, idx) => (
                    <div key={idx} className="truncate">
                      <span className="text-[#e5484d]">×</span> {v.kind} {v.value} → {v.fix}
                    </div>
                  ))
                ) : (
                  <div className="text-[#85858b]">Generic styling without brand tokens or logo.</div>
                )}
              </div>
            </div>

            {/* RIGHT: With Qontext MCP + Hooks + Taste Judge */}
            <div className="rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-[#ededed] font-medium">
                  <ShieldCheck className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
                  <span>With Qontext MCP + Hooks</span>
                  {result.qontext.autoFixed && (
                    <span className="font-mono-code text-[10.5px] px-1.5 py-0.5 rounded-[4px] bg-[#4cc38a]/15 text-[#4cc38a]">
                      auto-fixed {result.qontext.initialViolations}→{result.qontext.totalViolations}
                    </span>
                  )}
                </span>
                <span
                  className={`font-mono-code tabular-nums ${
                    result.qontext.judge.overallScore >= 80 ? 'text-[#4cc38a]' : 'text-[#e5a93c]'
                  }`}
                >
                  Taste {result.qontext.judge.overallScore}/100
                </span>
              </div>

              <iframe
                title="With Qontext preview"
                sandbox=""
                srcDoc={buildIframeDoc(result.qontext.html, headingFont)}
                className="w-full h-[270px] rounded-[8px] border border-[rgba(237,237,237,0.12)] bg-[#0f0f10]"
              />

              {/* 4-dimension Brand Taste Judge breakdown */}
              <div className="grid grid-cols-4 gap-2 pt-0.5">
                {(
                  [
                    ['Tokens', result.qontext.judge.dimensions.tokens],
                    ['Density', result.qontext.judge.dimensions.density],
                    ['Voice', result.qontext.judge.dimensions.voice],
                    ['Identity', result.qontext.judge.dimensions.identity],
                  ] as const
                ).map(([label, score]) => (
                  <div
                    key={label}
                    className="rounded-[6px] bg-[#19191b] border border-[rgba(237,237,237,0.07)] px-2 py-1.5 text-center"
                  >
                    <div className="text-[10.5px] text-[#85858b]">{label}</div>
                    <div className="font-mono-code text-[12px] font-medium text-[#ededed] tabular-nums">
                      {score}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <p className="text-[#a1a1a6] flex-1 min-w-[200px] leading-[17px]">
                  {result.qontext.judge.critique}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  {escalated ? (
                    <QButton variant="outline" size="sm" onClick={onOpenChanges}>
                      <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
                      <span>View in Changes</span>
                    </QButton>
                  ) : (
                    <QButton
                      variant={result.qontext.judge.verdict === 'needs_human_review' ? 'primary' : 'outline'}
                      size="sm"
                      disabled={escalating}
                      onClick={() => void handleEscalate()}
                    >
                      <Flag className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{escalating ? 'Sending…' : 'Send to Human Review'}</span>
                    </QButton>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
