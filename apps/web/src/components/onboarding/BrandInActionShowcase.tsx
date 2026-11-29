import { useState } from 'react';
import { Bookmark, Heart, MessageCircle, Search, Send } from 'lucide-react';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { normalizeHexInput, pickReadableTextHex } from './onboardingFlowUtils';

export type ShowcaseSurface = 'customer-portal' | 'internal-tooling' | 'social-media';

interface BrandInActionShowcaseProps {
  profile: BrandSystemProfile;
}

const SURFACE_TABS: { id: ShowcaseSurface; label: string }[] = [
  { id: 'customer-portal', label: 'Customer Portal' },
  { id: 'internal-tooling', label: 'Internal Tooling' },
  { id: 'social-media', label: 'Social Media' },
];

export function BrandInActionShowcase({ profile }: BrandInActionShowcaseProps) {
  const [surface, setSurface] = useState<ShowcaseSurface>('customer-portal');

  const { master } = profile;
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
  const portalBorder = portalIsLight ? 'rgba(17,17,20,0.10)' : 'rgba(255,255,255,0.10)';
  const portalMuted = portalIsLight ? '#64646C' : '#A1A1A6';
  const textOnPrimary = pickReadableTextHex(primaryHex);

  const headingFont = master.typography[0]?.family ?? 'Inter';
  const bodyFont = master.typography.find((t) => /body/i.test(t.role))?.family ?? headingFont;
  const controlRadius =
    master.spacing.find((s) => /control.*radius|button.*radius|radius/i.test(s.token))?.value.split(/[–-]/)[0]?.trim() ||
    '8px';
  const cardRadius =
    master.spacing.find((s) => /card.*radius/i.test(s.token))?.value.split(/[–-]/)[0]?.trim() || '12px';

  const lightLogo = resolveLogoForSurface(profile.logos, 'light');
  const darkLogo = resolveLogoForSurface(profile.logos, 'dark');
  const portalLogo = portalIsLight ? lightLogo ?? darkLogo : darkLogo ?? lightLogo;
  const onDarkLogo = darkLogo ?? lightLogo;

  const heroImage =
    profile.images?.find((img) => img.kind === 'hero' || img.kind === 'product') ??
    profile.images?.[0];
  const heroImgSrc = heroImage?.dataUri || heroImage?.url || null;

  const ctaLabel = master.intent.signals?.ctaVerbs?.[0] || 'Get started';
  const tagline = master.tagline || `Built with ${brandName} design tokens.`;

  return (
    <section aria-labelledby="brand-in-action-v2" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="brand-in-action-v2" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
          Brand in action
        </h2>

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
                onClick={() => setSurface(tab.id)}
                className={`px-3 py-1.5 rounded-[6px] text-[12px] leading-[16px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. CUSTOMER PORTAL (Landing Page) */}
      {surface === 'customer-portal' && (
        <div
          className="rounded-[12px] overflow-hidden border border-[var(--border)]"
          style={{ background: portalCanvasHex, color: portalTextHex, fontFamily: bodyFont }}
        >
          {/* Top nav */}
          <div
            className="px-6 h-14 flex items-center justify-between gap-4 border-b"
            style={{ borderColor: portalBorder }}
          >
            <div className="flex items-center gap-6 min-w-0">
              {portalLogo ? (
                <img
                  src={portalLogo.src}
                  alt={brandName}
                  className="h-5 max-w-[128px] object-contain"
                />
              ) : (
                <span className="text-[15px] font-semibold tracking-tight" style={{ fontFamily: headingFont }}>
                  {brandName}
                </span>
              )}
              <nav className="hidden sm:flex items-center gap-5 text-[12px]" style={{ color: portalMuted }}>
                <span>Overview</span>
                <span>Pricing</span>
                <span>Customers</span>
              </nav>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-[12px] hidden sm:inline" style={{ color: portalMuted }}>
                Sign in
              </span>
              <span
                className="px-3.5 py-1.5 text-[12px] font-medium"
                style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
              >
                {ctaLabel}
              </span>
            </div>
          </div>

          {/* Hero */}
          <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-8 items-center">
            <div className="space-y-4">
              <h3
                className="text-[28px] sm:text-[34px] leading-[1.12] font-semibold tracking-[-0.025em]"
                style={{ fontFamily: headingFont }}
              >
                {tagline}
              </h3>
              <p className="text-[14px] leading-[1.55] max-w-[420px]" style={{ color: portalMuted }}>
                Every headline, button, spacing step, and color surface inherits directly from the{' '}
                {brandName} brandbook.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span
                  className="inline-flex items-center justify-center px-5 h-10 text-[13px] font-medium"
                  style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                >
                  {ctaLabel}
                </span>
                <span
                  className="inline-flex items-center justify-center px-4 h-10 text-[13px] font-medium border"
                  style={{ borderColor: portalBorder, borderRadius: controlRadius }}
                >
                  Explore catalog
                </span>
              </div>
            </div>

            <div
              className="overflow-hidden border"
              style={{ background: portalCardBg, borderColor: portalBorder, borderRadius: cardRadius }}
            >
              {heroImgSrc ? (
                <img
                  src={heroImgSrc}
                  alt={heroImage?.alt || `${brandName} visual`}
                  className="w-full h-[220px] sm:h-[250px] object-cover"
                />
              ) : (
                <div
                  className="w-full h-[220px] sm:h-[250px] p-6 flex flex-col justify-between"
                  style={{
                    background: `linear-gradient(135deg, ${primaryHex}22 0%, ${secondaryHex}30 100%)`,
                  }}
                >
                  <span
                    className="self-start px-2.5 py-1 text-[11px] font-medium"
                    style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                  >
                    Featured
                  </span>
                  <div className="space-y-1">
                    <div className="text-[18px] font-semibold" style={{ fontFamily: headingFont }}>
                      {brandName} Showcase
                    </div>
                    <div className="text-[12px]" style={{ color: portalMuted }}>
                      Rendered live with extracted brand tokens
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Feature strip */}
          <div
            className="px-6 sm:px-8 py-4 border-t grid grid-cols-3 gap-4"
            style={{ borderColor: portalBorder, background: portalCardBg }}
          >
            {[
              { label: 'All-inclusive', detail: 'Transparent monthly pricing' },
              { label: 'Fast delivery', detail: 'Ready in days, not months' },
              { label: 'Flexible terms', detail: 'Pause or switch anytime' },
            ].map((item) => (
              <div key={item.label} className="min-w-0">
                <div className="text-[12px] font-semibold truncate">{item.label}</div>
                <div className="text-[11px] truncate" style={{ color: portalMuted }}>
                  {item.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. INTERNAL TOOLING (High-density Ops Console) */}
      {surface === 'internal-tooling' && (
        <div
          className="rounded-[12px] overflow-hidden border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
          style={{ fontFamily: bodyFont }}
        >
          {/* Compact header */}
          <div className="px-4 h-11 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-[var(--card)]">
            <div className="flex items-center gap-3 min-w-0">
              {onDarkLogo ? (
                <img src={onDarkLogo.src} alt={brandName} className="h-4 max-w-[96px] object-contain" />
              ) : (
                <span className="text-[13px] font-semibold" style={{ fontFamily: headingFont }}>
                  {brandName}
                </span>
              )}
              <span className="text-[var(--muted-foreground)]">/</span>
              <span className="text-[12px] text-[var(--ink-secondary)] truncate">Operations · Orders</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden sm:flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--border)] text-[11px] text-[var(--muted-foreground)]">
                <Search className="w-3 h-3" strokeWidth={1.5} />
                <span>Filter records…</span>
              </div>
              <span
                className="inline-flex items-center h-7 px-3 text-[11px] font-medium rounded-[6px]"
                style={{ background: primaryHex, color: textOnPrimary }}
              >
                + New entry
              </span>
            </div>
          </div>

          {/* Dense metrics + table */}
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { k: 'Active', v: '1,284' },
                { k: 'Pending review', v: '19' },
                { k: 'SLA on-time', v: '99.4%' },
              ].map((m) => (
                <div
                  key={m.k}
                  className="rounded-[8px] bg-[var(--card)] border border-[var(--border)] px-3 py-2.5"
                >
                  <div className="text-[11px] text-[var(--muted-foreground)]">{m.k}</div>
                  <div className="text-[18px] font-semibold tabular-nums mt-0.5">{m.v}</div>
                </div>
              ))}
            </div>

            <div className="rounded-[8px] border border-[var(--border)] overflow-hidden">
              <div className="grid grid-cols-[1.1fr_1.4fr_0.9fr_0.8fr] px-3 py-2 bg-[var(--card)] border-b border-[var(--border)] text-[11px] text-[var(--muted-foreground)] font-medium">
                <span>ID</span>
                <span>Account</span>
                <span>Status</span>
                <span className="text-right">Monthly</span>
              </div>
              {[
                { id: 'ORD-4821', acct: 'Nordic Mobility GmbH', status: 'Active', amount: '€649' },
                { id: 'ORD-4822', acct: 'Vela Operations AG', status: 'Scheduled', amount: '€519' },
                { id: 'ORD-4823', acct: 'Kora Logistics SE', status: 'Active', amount: '€789' },
                { id: 'ORD-4824', acct: 'Alpen Fleet KG', status: 'Review', amount: '€459' },
              ].map((row) => (
                <div
                  key={row.id}
                  className="grid grid-cols-[1.1fr_1.4fr_0.9fr_0.8fr] items-center px-3 h-9 border-b last:border-b-0 border-[var(--border)] text-[12px]"
                >
                  <span className="font-mono-code text-[11px] text-[var(--ink-secondary)]">{row.id}</span>
                  <span className="truncate text-[var(--foreground)]">{row.acct}</span>
                  <span>
                    <span
                      className="inline-flex px-2 py-0.5 rounded-[4px] text-[10px] font-medium"
                      style={
                        row.status === 'Active'
                          ? { background: `${primaryHex}26`, color: primaryHex }
                          : { background: 'var(--secondary)', color: 'var(--muted-foreground)' }
                      }
                    >
                      {row.status}
                    </span>
                  </span>
                  <span className="text-right font-mono-code tabular-nums text-[var(--foreground)]">
                    {row.amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. SOCIAL MEDIA (Instagram 4:5 Ad) */}
      {surface === 'social-media' && (
        <div className="rounded-[12px] bg-[var(--surface-subtle)] border border-[var(--border)] p-5 sm:p-8 flex justify-center">
          <div
            className="w-full max-w-[380px] rounded-[12px] overflow-hidden border border-[var(--input)] bg-[var(--card)] text-[var(--foreground)]"
            style={{ fontFamily: bodyFont }}
          >
            {/* IG Post Header */}
            <div className="px-3.5 h-12 flex items-center justify-between gap-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                  style={{ background: primaryHex, color: textOnPrimary }}
                >
                  {brandName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[12px] font-semibold truncate">{brandHandle}</div>
                  <div className="text-[10px] text-[var(--muted-foreground)]">Sponsored</div>
                </div>
              </div>
              <span className="text-[12px] text-[var(--muted-foreground)]">•••</span>
            </div>

            {/* 4:5 Ad Canvas */}
            <div
              className="relative aspect-[4/5] w-full overflow-hidden flex flex-col justify-between p-5"
              style={{
                background: heroImgSrc
                  ? '#0f0f10'
                  : `linear-gradient(155deg, ${primaryHex} 0%, ${secondaryHex} 100%)`,
              }}
            >
              {heroImgSrc && (
                <>
                  <img
                    src={heroImgSrc}
                    alt={heroImage?.alt || `${brandName} ad visual`}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(10,10,12,0.55) 0%, rgba(10,10,12,0.12) 45%, rgba(10,10,12,0.86) 100%)',
                    }}
                  />
                </>
              )}

              {/* Top safe-zone logo */}
              <div className="relative z-10 flex items-center justify-between">
                {onDarkLogo ? (
                  <img
                    src={onDarkLogo.src}
                    alt={brandName}
                    className="h-5 max-w-[112px] object-contain"
                  />
                ) : (
                  <span className="text-[14px] font-semibold text-white" style={{ fontFamily: headingFont }}>
                    {brandName}
                  </span>
                )}
              </div>

              {/* Bottom campaign lockup */}
              <div className="relative z-10 space-y-3">
                <div
                  className="text-[24px] leading-[1.12] font-semibold tracking-[-0.02em] text-white"
                  style={{ fontFamily: headingFont }}
                >
                  {tagline}
                </div>
                <span
                  className="inline-flex items-center px-4 h-9 text-[12px] font-semibold"
                  style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                >
                  {ctaLabel}
                </span>
              </div>
            </div>

            {/* IG Action Bar + Caption */}
            <div className="px-3.5 py-3 space-y-2">
              <div className="flex items-center justify-between text-[var(--foreground)]">
                <div className="flex items-center gap-3.5">
                  <Heart className="w-4 h-4" strokeWidth={1.6} />
                  <MessageCircle className="w-4 h-4" strokeWidth={1.6} />
                  <Send className="w-4 h-4" strokeWidth={1.6} />
                </div>
                <Bookmark className="w-4 h-4" strokeWidth={1.6} />
              </div>
              <p className="text-[12px] leading-[1.45] text-[var(--prose-body)]">
                <span className="font-semibold text-[var(--foreground)] mr-1.5">{brandHandle}</span>
                {tagline}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Compact token readout */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-code text-[11px] text-[var(--muted-foreground)]">
        <span>primary {primaryHex}</span>
        <span>font {headingFont}</span>
        <span>radius {controlRadius}</span>
      </div>
    </section>
  );
}
