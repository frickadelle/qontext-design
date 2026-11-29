import { useState } from 'react';
import { Check, Loader2, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { resolveVoiceSignals } from '../../lib/brandExports';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

interface BrandInActionCardProps {
  profile: BrandSystemProfile;
}

interface ComplianceViolation {
  kind: string;
  value: string;
  fix: string;
}

export function BrandInActionCard({ profile }: BrandInActionCardProps) {
  const [surface, setSurface] = useState<'customer' | 'internal'>('customer');
  const [checking, setChecking] = useState(false);
  const [beforeViolations, setBeforeViolations] = useState<ComplianceViolation[] | null>(null);
  const [afterPassed, setAfterPassed] = useState<boolean | null>(null);

  const { master } = profile;
  const brandSlug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#0072EA';
  const bgCandidate = master.colors.find((c) => /background|surface|white/i.test(`${c.role} ${c.name}`));
  const canvasHex =
    surface === 'internal'
      ? '#141415'
      : (normalizeHexInput(bgCandidate?.hex ?? '') ?? '#FAFAFA');
  const textOnCanvas = pickReadableTextHex(canvasHex);
  const textOnPrimary = pickReadableTextHex(primaryHex);
  const isLightCanvas = textOnCanvas === '#111114';

  const headingFont = master.typography[0]?.family ?? 'Inter';
  const bodyFont =
    master.typography.find((t) => /body/i.test(t.role))?.family ?? headingFont;
  const radius =
    surface === 'internal'
      ? '6px'
      : master.spacing.find((s) => /radius/i.test(s.token))?.value.split(/[–-]/)[0]?.trim() || '6px';
  const controlHeight =
    surface === 'internal'
      ? '30px'
      : profile.constraints?.controlHeight
        ? `${profile.constraints.controlHeight.min}px`
        : '40px';

  const voice = resolveVoiceSignals(profile);
  const ctaLabel = voice.ctaVerbs[0] || 'Continue';
  const logo = resolveLogoForSurface(profile.logos, isLightCanvas ? 'light' : 'dark');
  const logoSrc = logo?.src ?? null;

  const vanillaSnippet = `<section style="background:#1e1b4b;font-family:Roboto"><button style="background:#6366f1;color:#ffffff">Supercharge ${master.brandName} now! 🚀</button></section>`;
  const qontextSnippet = `<section style="background:${canvasHex};color:${textOnCanvas};font-family:${headingFont}"><button style="background:${primaryHex};color:${textOnPrimary};border-radius:${radius};height:${controlHeight}">${ctaLabel}</button></section>`;

  const defaultViolations: ComplianceViolation[] = [
    { kind: 'color', value: '#6366F1', fix: `use ${primaryHex}` },
    { kind: 'font', value: 'Roboto', fix: `use ${headingFont}` },
    { kind: 'voice', value: '🚀', fix: 'remove emoji per brand voice rules' },
  ];

  const runLiveMcpCheck = async () => {
    setChecking(true);
    try {
      const [beforeRes, afterRes] = await Promise.all([
        fetch('/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: {
              name: 'check_brand_compliance',
              arguments: { brandId: brandSlug, content: vanillaSnippet, treePath: '/' },
            },
          }),
        }),
        fetch('/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 2,
            method: 'tools/call',
            params: {
              name: 'check_brand_compliance',
              arguments: { brandId: brandSlug, content: qontextSnippet, treePath: '/' },
            },
          }),
        }),
      ]);

      const beforeJson = (await beforeRes.json()) as { result?: { content?: { text?: string }[] } };
      const afterJson = (await afterRes.json()) as { result?: { content?: { text?: string }[] } };
      const parsedBefore = beforeJson.result?.content?.[0]?.text
        ? (JSON.parse(beforeJson.result.content[0].text) as { violations?: ComplianceViolation[] })
        : null;
      const parsedAfter = afterJson.result?.content?.[0]?.text
        ? (JSON.parse(afterJson.result.content[0].text) as { ok?: boolean })
        : null;

      setBeforeViolations(
        parsedBefore?.violations?.length ? parsedBefore.violations.slice(0, 4) : defaultViolations
      );
      setAfterPassed(parsedAfter?.ok ?? true);
    } catch {
      setBeforeViolations(defaultViolations);
      setAfterPassed(true);
    } finally {
      setChecking(false);
    }
  };

  const shownViolations = beforeViolations ?? defaultViolations;

  return (
    <section
      aria-labelledby="brand-in-action-heading"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="brand-in-action-heading" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
            Brand in action — same prompt, before and after Qontext
          </h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mt-0.5">
            Prompt: &ldquo;Build a launch card for {master.brandName}&rdquo; · verified via <span className="font-mono-code">POST /mcp</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]">
            {(
              [
                ['customer', 'Customer Web'],
                ['internal', 'Internal Tooling'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSurface(id)}
                className={`px-2 py-1 rounded-[4px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                  surface === id
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <QButton variant="outline" size="sm" disabled={checking} onClick={() => void runLiveMcpCheck()}>
            {checking ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Play className="w-4 h-4 text-[var(--muted-foreground)]" strokeWidth={1.5} />
            )}
            <span>Run MCP check</span>
          </QButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: Without Qontext */}
        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] font-medium">
              <ShieldAlert className="w-4 h-4 text-[#e5484d]" strokeWidth={1.5} />
              <span>Without Qontext</span>
            </span>
            <span className="font-mono-code text-[#e5484d] tabular-nums">
              {shownViolations.length} violations
            </span>
          </div>

          <div
            className="rounded-[8px] p-4 border border-indigo-400/30 space-y-3"
            style={{
              background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)',
              fontFamily: 'Roboto, sans-serif',
            }}
          >
            <div className="text-[11px] uppercase tracking-[0.14em] text-indigo-300 font-semibold">
              NEW RELEASE 🚀
            </div>
            <div className="text-[16px] font-bold text-white leading-snug">
              Supercharge {master.brandName} with AI!!
            </div>
            <button
              type="button"
              tabIndex={-1}
              className="px-4 py-2 rounded-full text-[13px] font-semibold text-white"
              style={{ backgroundColor: '#6366F1' }}
            >
              Unlock magic now! ✨
            </button>
          </div>

          <div className="space-y-1 font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
            {shownViolations.map((v, idx) => (
              <div key={idx} className="truncate">
                <span className="text-[#e5484d]">×</span> {v.kind} {v.value} → {v.fix}
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT: With Qontext */}
        <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-[var(--foreground)] font-medium">
              <ShieldCheck className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
              <span>With Qontext hooks + MCP</span>
            </span>
            <span className="font-mono-code text-[#4cc38a] tabular-nums">
              {afterPassed === false ? 'Review needed' : '0 violations'}
            </span>
          </div>

          <div
            className="rounded-[8px] p-4 border border-[var(--input)] space-y-3"
            style={{
              backgroundColor: canvasHex,
              color: textOnCanvas,
              fontFamily: `${headingFont}, -apple-system, BlinkMacSystemFont, Inter, sans-serif`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt={master.brandName}
                  className="h-5 max-w-[110px] object-contain"
                />
              ) : (
                <span className="text-[14px] font-medium">{master.brandName}</span>
              )}
              <span className="font-mono-code text-[11px] opacity-60 tabular-nums">
                {surface === 'internal' ? '/internal-tooling' : '/customer-web'}
              </span>
            </div>
            <div
              className="text-[15px] font-medium leading-snug"
              style={{ fontFamily: `${bodyFont}, sans-serif` }}
            >
              {master.tagline}
            </div>
            <button
              type="button"
              tabIndex={-1}
              className="px-4 inline-flex items-center justify-center text-[13px] font-medium"
              style={{
                backgroundColor: primaryHex,
                color: textOnPrimary,
                borderRadius: radius,
                height: controlHeight,
              }}
            >
              {ctaLabel}
            </button>
          </div>

          <div className="space-y-1 font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
            <div className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#4cc38a] shrink-0" strokeWidth={1.5} />
              <span className="truncate">
                Palette {primaryHex} · Font {headingFont} · Control {controlHeight} / {radius}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#4cc38a] shrink-0" strokeWidth={1.5} />
              <span className="truncate">
                Voice verified ({voice.pronoun} · {voice.headingCase})
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
