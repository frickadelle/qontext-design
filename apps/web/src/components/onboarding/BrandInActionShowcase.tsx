import { useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  LayoutDashboard,
  Loader2,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { getGeminiApiKey } from '../../lib/gemini';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type { BrandImageAsset, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

export type ShowcaseSurface = 'customer-portal' | 'internal-tooling' | 'social-media';

interface BrandInActionShowcaseProps {
  profile: BrandSystemProfile;
}

interface PlaygroundPreviewResult {
  mode: 'live' | 'fallback';
  durationMs: number;
  qontext: {
    html: string;
    totalViolations: number;
    judge?: { overallScore?: number };
  };
}

const SURFACE_TABS: { id: ShowcaseSurface; label: string; treePath: string }[] = [
  { id: 'customer-portal', label: 'Customer Portal', treePath: '/customer-web' },
  { id: 'internal-tooling', label: 'Internal Tooling', treePath: '/internal-tooling' },
  { id: 'social-media', label: 'Social Media', treePath: '/social' },
];

function formatFontStack(family: string): string {
  const clean = family.replace(/["']/g, '').trim() || 'Inter';
  if (/mono|code|courier/i.test(clean)) {
    return `"${clean}", ui-monospace, SFMono-Regular, Menlo, monospace`;
  }
  return `"${clean}", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
}

function parsePxRadius(raw: string | undefined, fallbackPx: number, maxPx = 24): string {
  if (!raw) return `${fallbackPx}px`;
  const nums = raw.match(/\d+(?:\.\d+)?/g)?.map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  if (!nums || nums.length === 0) return `${fallbackPx}px`;
  const chosen = nums.length >= 2 ? nums[nums.length - 1] : nums[0];
  return `${Math.min(maxPx, Math.round(chosen))}px`;
}

function pickLibraryImages(profile: BrandSystemProfile): BrandImageAsset[] {
  const imgs = profile.images ?? [];
  const usable = imgs.filter((img) => Boolean(img.dataUri || img.url));
  return [...usable].sort((a, b) => {
    const score = (img: BrandImageAsset) =>
      (img.refRole === 'product' ? 45 : img.refRole === 'style' ? 35 : 0) +
      (img.goldenCandidate ? 40 : 0) +
      (img.referenceScore ?? 0) * 3 +
      (img.kind === 'hero' ? 12 : img.kind === 'product' ? 10 : 4);
    return score(b) - score(a);
  });
}

function imgSrcOf(img?: BrandImageAsset | null): string | null {
  if (!img) return null;
  return img.dataUri || img.url || null;
}

export function BrandInActionShowcase({ profile }: BrandInActionShowcaseProps) {
  const [surface, setSurface] = useState<ShowcaseSurface>('customer-portal');
  const [assetOffset, setAssetOffset] = useState(0);
  const [generatedBySurface, setGeneratedBySurface] = useState<
    Partial<Record<ShowcaseSurface, PlaygroundPreviewResult>>
  >({});
  const [showGenerated, setShowGenerated] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const { master, subLayers } = profile;
  const brandSlug =
    profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const brandName = master.brandName || 'Brand';
  const brandHandle = brandName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'brand';

  const primaryHex =
    normalizeHexInput(
      master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`))?.hex ??
        master.colors[0]?.hex ??
        ''
    ) ?? '#0072EA';

  const secondaryHex =
    normalizeHexInput(
      master.colors.find(
        (c) =>
          /secondary|accent|surface/i.test(`${c.role} ${c.name}`) &&
          normalizeHexInput(c.hex) !== primaryHex
      )?.hex ?? ''
    ) ?? '#18181B';

  const bgCandidate = master.colors.find((c) => /background|canvas/i.test(`${c.role} ${c.name}`));
  const portalCanvasHex = normalizeHexInput(bgCandidate?.hex ?? '') ?? '#FAFAFA';
  const portalTextHex = pickReadableTextHex(portalCanvasHex);
  const portalIsLight = portalTextHex === '#111114';
  const portalCardBg = portalIsLight ? '#FFFFFF' : '#18181B';
  const portalSubtleBg = portalIsLight ? '#F4F4F6' : '#141416';
  const portalBorder = portalIsLight ? 'rgba(17,17,20,0.09)' : 'rgba(255,255,255,0.10)';
  const portalMuted = portalIsLight ? '#5C5C66' : '#A1A1A6';
  const textOnPrimary = pickReadableTextHex(primaryHex);

  const headingFamily = master.typography[0]?.family ?? 'Inter';
  const bodyFamily =
    master.typography.find((t) => /body/i.test(t.role))?.family ?? headingFamily;
  const headingStack = formatFontStack(headingFamily);
  const bodyStack = formatFontStack(bodyFamily);

  const internalSub = subLayers.find((s) => /internal/i.test(`${s.id} ${s.treePath} ${s.name}`));
  const controlRadiusRaw = master.spacing.find((s) =>
    /control.*radius|button.*radius|radius/i.test(s.token)
  )?.value;
  const cardRadiusRaw = master.spacing.find((s) => /card.*radius/i.test(s.token))?.value;
  const controlRadius = parsePxRadius(controlRadiusRaw, 6, 999);
  const cardRadius = parsePxRadius(cardRadiusRaw, 12, 20);
  const internalRadius = internalSub?.constraints?.controlRadius
    ? `${internalSub.constraints.controlRadius.min}px`
    : '6px';
  const internalControlHeight = internalSub?.constraints?.controlHeight
    ? `${internalSub.constraints.controlHeight.max}px`
    : '30px';

  const lightLogo = resolveLogoForSurface(profile.logos, 'light');
  const darkLogo = resolveLogoForSurface(profile.logos, 'dark');
  const portalLogo = portalIsLight ? lightLogo ?? darkLogo : darkLogo ?? lightLogo;
  const onDarkLogo = darkLogo ?? lightLogo;

  const libraryImages = pickLibraryImages(profile);
  const pickImage = (idx: number): BrandImageAsset | null =>
    libraryImages.length > 0 ? libraryImages[(assetOffset + idx) % libraryImages.length] : null;
  const heroImg = pickImage(0);
  const secondaryImgs = libraryImages.length > 1
    ? [pickImage(1), pickImage(2), pickImage(3)].filter((x): x is BrandImageAsset => Boolean(x))
    : [];

  const ctaLabel = master.intent.signals?.ctaVerbs?.[0] || 'Explore';
  const tagline = master.tagline || `${brandName} — built to spec.`;
  const activeGenerated = generatedBySurface[surface];

  const handleGenerateLive = async () => {
    const activeTab = SURFACE_TABS.find((t) => t.id === surface) ?? SURFACE_TABS[0];
    setIsGenerating(true);
    setGenError(null);
    const promptBySurface: Record<ShowcaseSurface, string> = {
      'customer-portal': `Design a realistic ${brandName} customer landing page hero and product grid using the real brandbook tokens, logo, and photography.`,
      'internal-tooling': `Design a compact, high-density ${brandName} internal operations workbench with sidebar, filters, and data table.`,
      'social-media': `Design a 4:5 Instagram campaign ad for ${brandName} using the real brand logo, colors, typography, and photography.`,
    };

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const key = getGeminiApiKey();
      if (key) headers['x-gemini-api-key'] = key;
      const res = await fetch(`/api/brands/${encodeURIComponent(brandSlug)}/playground`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: promptBySurface[surface],
          treePath: activeTab.treePath,
        }),
      });
      const body = (await res.json()) as PlaygroundPreviewResult & { error?: { message?: string } };
      if (!res.ok || !body.qontext?.html) {
        throw new Error(body.error?.message || `Playground request failed (${res.status}).`);
      }
      setGeneratedBySurface((prev) => ({ ...prev, [surface]: body }));
      setShowGenerated(true);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Could not generate live preview.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <section aria-labelledby="brand-in-action-v2" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 id="brand-in-action-v2" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
            Brand in action
          </h2>
          {libraryImages.length > 1 && !showGenerated && (
            <div className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 text-[11px] font-mono-code text-[var(--muted-foreground)]">
              <button
                type="button"
                aria-label="Previous brand asset"
                onClick={() => setAssetOffset((i) => (i - 1 + libraryImages.length) % libraryImages.length)}
                className="p-0.5 hover:text-[var(--foreground)] cursor-pointer"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span>
                Asset {(assetOffset % libraryImages.length) + 1}/{libraryImages.length}
              </span>
              <button
                type="button"
                aria-label="Next brand asset"
                onClick={() => setAssetOffset((i) => (i + 1) % libraryImages.length)}
                className="p-0.5 hover:text-[var(--foreground)] cursor-pointer"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] p-[3px] gap-[3px]"
            role="tablist"
            aria-label="Preview category"
          >
            {SURFACE_TABS.map((tab) => {
              const active = surface === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSurface(tab.id);
                    setGenError(null);
                  }}
                  className={`px-3 py-1.5 rounded-[6px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--card)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)] border border-[var(--border)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <QButton
            variant="outline"
            size="sm"
            disabled={isGenerating}
            onClick={() => void handleGenerateLive()}
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            )}
            <span>{isGenerating ? 'Generating…' : 'Generate via MCP'}</span>
          </QButton>
        </div>
      </div>

      {genError && (
        <div className="text-[12px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
          {genError}
        </div>
      )}

      {/* LIVE MCP-GENERATED PREVIEW */}
      {showGenerated && activeGenerated ? (
        <div className="rounded-[12px] overflow-hidden border border-[var(--border)] bg-[var(--card)]">
          <div className="px-4 h-10 border-b border-[var(--border)] flex items-center justify-between gap-3 text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-[#4cc38a] font-mono-code text-[11px]">
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>
                MCP brief + RAG · {activeGenerated.qontext.totalViolations} violations
                {activeGenerated.qontext.judge?.overallScore
                  ? ` · Score ${activeGenerated.qontext.judge.overallScore}/100`
                  : ''}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowGenerated(false)}
              className="text-[11px] font-mono-code text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
            >
              Switch to live preview
            </button>
          </div>
          <iframe
            title={`${brandName} ${surface} MCP preview`}
            srcDoc={activeGenerated.qontext.html}
            sandbox="allow-same-origin"
            className="w-full h-[500px] bg-white border-0"
          />
        </div>
      ) : (
        <>
          {/* 1. CUSTOMER PORTAL */}
          {surface === 'customer-portal' && (
            <div
              className="rounded-[12px] overflow-hidden border border-[var(--border)] shadow-[0_8px_30px_rgba(0,0,0,0.06)]"
              style={{ background: portalCanvasHex, color: portalTextHex, fontFamily: bodyStack }}
            >
              {/* Navigation */}
              <div
                className="px-6 h-14 flex items-center justify-between gap-4 border-b"
                style={{ borderColor: portalBorder, background: portalCardBg }}
              >
                <div className="flex items-center gap-7 min-w-0">
                  {portalLogo ? (
                    <img
                      src={portalLogo.src}
                      alt={brandName}
                      className="h-5 max-w-[120px] object-contain"
                    />
                  ) : (
                    <span className="text-[15px] font-semibold tracking-tight" style={{ fontFamily: headingStack }}>
                      {brandName}
                    </span>
                  )}
                  <nav className="hidden sm:flex items-center gap-5 text-[12.5px] font-medium" style={{ color: portalMuted }}>
                    <span>Collection</span>
                    <span>How it works</span>
                    <span>Business</span>
                  </nav>
                </div>
                <span
                  className="inline-flex items-center gap-1.5 px-4 h-9 text-[12.5px] font-medium"
                  style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                >
                  <span>{ctaLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
                </span>
              </div>

              {/* Hero */}
              <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-8 items-center">
                <div className="space-y-4">
                  <h3
                    className="text-[28px] sm:text-[34px] leading-[1.1] font-semibold tracking-[-0.028em]"
                    style={{ fontFamily: headingStack }}
                  >
                    {tagline}
                  </h3>
                  <p className="text-[14px] leading-[1.6] max-w-[400px]" style={{ color: portalMuted }}>
                    {master.intent.targetAudience || `Crafted for ${brandName} customers with live brand tokens.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <span
                      className="inline-flex items-center justify-center px-5 h-10 text-[13px] font-semibold"
                      style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                    >
                      {ctaLabel}
                    </span>
                    <span
                      className="inline-flex items-center justify-center px-4 h-10 text-[13px] font-medium border"
                      style={{ borderColor: portalBorder, background: portalCardBg, borderRadius: controlRadius }}
                    >
                      Compare models
                    </span>
                  </div>
                </div>

                {/* Real extracted hero photo or rich branded card */}
                <div
                  className="overflow-hidden border"
                  style={{ background: portalCardBg, borderColor: portalBorder, borderRadius: cardRadius }}
                >
                  {imgSrcOf(heroImg) ? (
                    <div className="relative">
                      <img
                        src={imgSrcOf(heroImg)!}
                        alt={heroImg?.subject || heroImg?.alt || `${brandName} hero`}
                        className="w-full h-[240px] sm:h-[270px] object-cover"
                      />
                      {heroImg?.subject && (
                        <div className="px-4 py-2.5 border-t text-[12px] flex items-center justify-between gap-2" style={{ borderColor: portalBorder, color: portalMuted }}>
                          <span className="truncate">{heroImg.subject}</span>
                          <span className="font-mono-code text-[10px] shrink-0">Asset Library</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      className="w-full h-[240px] sm:h-[270px] p-6 flex flex-col justify-between"
                      style={{
                        background: `linear-gradient(135deg, ${primaryHex} 0%, ${secondaryHex} 100%)`,
                        color: textOnPrimary,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        {onDarkLogo ? (
                          <img src={onDarkLogo.src} alt={brandName} className="h-5 max-w-[110px] object-contain" />
                        ) : (
                          <span className="text-[14px] font-semibold">{brandName}</span>
                        )}
                        <span className="font-mono-code text-[11px] opacity-75">{primaryHex}</span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="text-[20px] font-semibold tracking-tight" style={{ fontFamily: headingStack }}>
                          {brandName} Hero Visual
                        </div>
                        <div className="text-[12px] opacity-80">
                          Add brand photography in Visual Context above to populate this slot automatically.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Multi-asset product strip from extracted Asset Library */}
              {secondaryImgs.length > 0 && (
                <div
                  className="px-6 sm:px-8 py-5 border-t grid grid-cols-1 sm:grid-cols-3 gap-4"
                  style={{ borderColor: portalBorder, background: portalSubtleBg }}
                >
                  {secondaryImgs.map((img, i) => (
                    <div
                      key={`${img.id}-${i}`}
                      className="overflow-hidden border flex flex-col"
                      style={{ background: portalCardBg, borderColor: portalBorder, borderRadius: cardRadius }}
                    >
                      <img
                        src={imgSrcOf(img)!}
                        alt={img.subject || img.alt || `${brandName} asset`}
                        className="w-full h-[116px] object-cover"
                      />
                      <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium truncate">
                          {img.subject || img.alt || `${brandName} ${img.kind}`}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: primaryHex }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. INTERNAL TOOLING (High-Craft Ops Workbench) */}
          {surface === 'internal-tooling' && (
            <div
              className="rounded-[12px] overflow-hidden border border-[var(--border)] bg-[#0f0f12] text-[#ededed] grid grid-cols-1 md:grid-cols-[180px_1fr]"
              style={{ fontFamily: bodyStack }}
            >
              {/* Compact Left Rail */}
              <div className="hidden md:flex flex-col justify-between p-3.5 border-r border-[rgba(237,237,237,0.08)] bg-[#141417]">
                <div className="space-y-4">
                  <div className="px-2 pt-1 flex items-center gap-2">
                    {onDarkLogo ? (
                      <img src={onDarkLogo.src} alt={brandName} className="h-4 max-w-[96px] object-contain" />
                    ) : (
                      <span className="text-[13px] font-semibold" style={{ fontFamily: headingStack }}>
                        {brandName}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 text-[12px]">
                    {['Operations', 'Inventory', 'Bookings', 'Customers', 'Billing'].map((item, idx) => (
                      <div
                        key={item}
                        className={`h-7 px-2.5 rounded-[6px] flex items-center gap-2 ${
                          idx === 0
                            ? 'bg-white/[0.08] text-[#fafafa] font-medium'
                            : 'text-[#85858b]'
                        }`}
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 opacity-70" strokeWidth={1.5} />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="px-2 pt-3 border-t border-[rgba(237,237,237,0.08)] font-mono-code text-[10px] text-[#71717a]">
                  {internalControlHeight} · {internalRadius}
                </div>
              </div>

              {/* Main Workbench */}
              <div className="flex flex-col min-w-0">
                <div className="px-4 h-12 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-3 bg-[#141417]">
                  <span className="text-[13px] font-medium text-[#fafafa] truncate">
                    {brandName} Operations Queue
                  </span>
                  <div className="flex items-center gap-2">
                    <div
                      className="hidden sm:flex items-center gap-1.5 px-2.5 bg-[#0f0f12] border border-[rgba(237,237,237,0.10)] text-[11px] text-[#85858b]"
                      style={{ height: internalControlHeight, borderRadius: internalRadius }}
                    >
                      <Search className="w-3 h-3" strokeWidth={1.5} />
                      <span>Search queue…</span>
                    </div>
                    <span
                      className="inline-flex items-center gap-1 px-2.5 border border-[rgba(237,237,237,0.12)] text-[11px] text-[#d4d4d8]"
                      style={{ height: internalControlHeight, borderRadius: internalRadius }}
                    >
                      <SlidersHorizontal className="w-3 h-3" strokeWidth={1.5} />
                      <span>Filter</span>
                    </span>
                    <span
                      className="inline-flex items-center px-3 text-[11px] font-medium"
                      style={{
                        background: primaryHex,
                        color: textOnPrimary,
                        height: internalControlHeight,
                        borderRadius: internalRadius,
                      }}
                    >
                      + New entry
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { label: 'Active units', value: '1,284', delta: '+4.2%' },
                      { label: 'Ready today', value: '38', delta: '100% SLA' },
                      { label: 'Utilization', value: '94.6%', delta: '+1.8%' },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-[8px] bg-[#16161a] border border-[rgba(237,237,237,0.07)] px-3 py-2.5"
                      >
                        <div className="text-[11px] text-[#85858b]">{stat.label}</div>
                        <div className="flex items-baseline justify-between gap-2 mt-1">
                          <span className="text-[18px] font-semibold tabular-nums text-[#fafafa]">
                            {stat.value}
                          </span>
                          <span className="font-mono-code text-[10px]" style={{ color: primaryHex }}>
                            {stat.delta}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[8px] border border-[rgba(237,237,237,0.08)] overflow-hidden bg-[#141417]">
                    <div className="grid grid-cols-[1.6fr_0.9fr_0.8fr_0.7fr] px-3.5 py-2 border-b border-[rgba(237,237,237,0.08)] text-[11px] text-[#85858b] font-medium">
                      <span>Asset / Order</span>
                      <span>Code</span>
                      <span>Status</span>
                      <span className="text-right">Monthly</span>
                    </div>
                    {[
                      { code: 'OPS-4821', title: 'Fleet Handover · Munich', status: 'Active', val: '€649', img: pickImage(0) },
                      { code: 'OPS-4822', title: 'Corporate Batch · Berlin', status: 'Ready', val: '€1,290', img: pickImage(1) },
                      { code: 'OPS-4823', title: 'Subscription Renewal', status: 'Active', val: '€519', img: pickImage(2) },
                      { code: 'OPS-4824', title: 'Inspection Queue · Hamburg', status: 'Review', val: '€789', img: pickImage(3) },
                    ].map((row) => (
                      <div
                        key={row.code}
                        className="grid grid-cols-[1.6fr_0.9fr_0.8fr_0.7fr] items-center px-3.5 h-10 border-b last:border-b-0 border-[rgba(237,237,237,0.06)] text-[12px]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {imgSrcOf(row.img) ? (
                            <img
                              src={imgSrcOf(row.img)!}
                              alt=""
                              className="w-7 h-5 rounded-[4px] object-cover shrink-0 border border-white/10"
                            />
                          ) : (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: primaryHex }}
                            />
                          )}
                          <span className="truncate text-[#ededed]">{row.title}</span>
                        </div>
                        <span className="font-mono-code text-[11px] text-[#85858b]">{row.code}</span>
                        <span>
                          <span
                            className="inline-flex px-2 py-0.5 rounded-[4px] text-[10px] font-medium"
                            style={
                              row.status === 'Active'
                                ? { background: `${primaryHex}26`, color: primaryHex }
                                : { background: 'rgba(237,237,237,0.08)', color: '#a1a1a6' }
                            }
                          >
                            {row.status}
                          </span>
                        </span>
                        <span className="text-right font-mono-code tabular-nums text-[#ededed]">
                          {row.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. SOCIAL MEDIA (Instagram 4:5 Feed Ad + Campaign Story Spread) */}
          {surface === 'social-media' && (
            <div className="rounded-[12px] bg-[var(--surface-subtle)] border border-[var(--border)] p-5 sm:p-7 flex flex-wrap justify-center gap-6">
              {[
                { label: 'Instagram Feed · 4:5', img: pickImage(0), headline: tagline },
                ...(libraryImages.length > 1
                  ? [
                      {
                        label: 'Carousel Slide 2 · 4:5',
                        img: pickImage(1),
                        headline: pickImage(1)?.subject || `${brandName} — ${ctaLabel}`,
                      },
                    ]
                  : []),
              ].map((card, idx) => (
                <div
                  key={card.label}
                  className="w-full max-w-[340px] rounded-[12px] overflow-hidden border border-[var(--border)] bg-[#141416] text-[#ededed] shadow-[0_10px_28px_rgba(0,0,0,0.16)]"
                  style={{ fontFamily: bodyStack }}
                >
                  <div className="px-3.5 h-11 flex items-center justify-between gap-2 border-b border-[rgba(237,237,237,0.08)]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                        style={{ background: primaryHex, color: textOnPrimary }}
                      >
                        {brandName.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 leading-tight">
                        <div className="text-[12px] font-semibold truncate">{brandHandle}</div>
                        <div className="text-[10px] text-[#85858b]">{idx === 0 ? 'Sponsored' : card.label}</div>
                      </div>
                    </div>
                    <span className="text-[12px] text-[#85858b]">•••</span>
                  </div>

                  <div
                    className="relative aspect-[4/5] w-full overflow-hidden flex flex-col justify-between p-5"
                    style={{
                      background: imgSrcOf(card.img)
                        ? '#0f0f10'
                        : `linear-gradient(155deg, ${primaryHex} 0%, ${secondaryHex} 100%)`,
                    }}
                  >
                    {imgSrcOf(card.img) && (
                      <>
                        <img
                          src={imgSrcOf(card.img)!}
                          alt={card.img?.alt || `${brandName} ad visual`}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div
                          className="absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(180deg, rgba(10,10,12,0.52) 0%, rgba(10,10,12,0.08) 45%, rgba(10,10,12,0.88) 100%)',
                          }}
                        />
                      </>
                    )}

                    <div className="relative z-10 flex items-center justify-between">
                      {onDarkLogo ? (
                        <img
                          src={onDarkLogo.src}
                          alt={brandName}
                          className="h-5 max-w-[112px] object-contain"
                        />
                      ) : (
                        <span className="text-[14px] font-semibold text-white" style={{ fontFamily: headingStack }}>
                          {brandName}
                        </span>
                      )}
                    </div>

                    <div className="relative z-10 space-y-3">
                      <div
                        className="text-[22px] leading-[1.12] font-semibold tracking-[-0.02em] text-white"
                        style={{ fontFamily: headingStack }}
                      >
                        {card.headline}
                      </div>
                      <span
                        className="inline-flex items-center gap-1.5 px-4 h-9 text-[12px] font-semibold"
                        style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                      >
                        <span>{ctaLabel}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
                      </span>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 flex items-center justify-between text-[#ededed]">
                    <div className="flex items-center gap-3.5">
                      <Heart className="w-4 h-4" strokeWidth={1.6} />
                      <MessageCircle className="w-4 h-4" strokeWidth={1.6} />
                      <Send className="w-4 h-4" strokeWidth={1.6} />
                    </div>
                    <Bookmark className="w-4 h-4" strokeWidth={1.6} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 font-mono-code text-[11px] text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>primary {primaryHex}</span>
          <span>font {headingFamily}</span>
          <span>radius {controlRadius}</span>
          <span>{libraryImages.length} library assets</span>
        </div>
        {activeGenerated && !showGenerated && (
          <button
            type="button"
            onClick={() => setShowGenerated(true)}
            className="text-[var(--foreground)] hover:underline cursor-pointer"
          >
            View MCP-generated output
          </button>
        )}
      </div>
    </section>
  );
}
