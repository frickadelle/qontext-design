import { useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  LayoutDashboard,
  MessageCircle,
  Search,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import { resolveLogoForSurface } from '../../lib/logoAsset';
import { resolvePhotoRefState } from '../../lib/visualContextState';
import type { BrandImageAsset, BrandSystemProfile } from '../../types/brandSystem';
import { resolveAssetTags } from './BrandVisualContextSection';
import { resolveBrandRadiusPx } from './CornerRadiusShowcase';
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

function formatFontStack(family: string): string {
  const clean = family.replace(/["']/g, '').trim() || 'Inter';
  if (/mono|code|courier/i.test(clean)) {
    return `"${clean}", ui-monospace, SFMono-Regular, Menlo, monospace`;
  }
  return `"${clean}", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
}

function imgSrcOf(img?: BrandImageAsset | null): string | null {
  if (!img) return null;
  if (img.dataUri) return img.dataUri;
  const mediaMatch = img.url.match(/(\/api\/brands\/[^/]+\/media\/[^/?#]+)$/);
  return mediaMatch ? mediaMatch[1] : img.url;
}

/**
 * Selects only non-excluded, appropriately categorized photography from the Asset Library
 * (never icons, favicons, badges, or excluded assets).
 */
function pickCategorizedPhotos(
  profile: BrandSystemProfile,
  preferredTags: string[]
): BrandImageAsset[] {
  const clusters = profile.photoClusters ?? [];
  const imgs = (profile.images ?? []).filter((img) => {
    if (!imgSrcOf(img)) return false;
    if (resolvePhotoRefState(img, clusters) === 'exclude') return false;
    const tags = resolveAssetTags(img, profile).map((t) => t.toLowerCase());
    if (tags.some((t) => /^(icon|favicon|logo|button)$/.test(t))) return false;
    return true;
  });

  const prefLower = preferredTags.map((t) => t.toLowerCase());
  return [...imgs].sort((a, b) => {
    const score = (img: BrandImageAsset) => {
      const tags = resolveAssetTags(img, profile).map((t) => t.toLowerCase());
      const tagHit = prefLower.reduce((acc, pref, idx) => {
        if (tags.includes(pref)) return acc + (30 - idx * 5);
        return acc;
      }, 0);
      return tagHit + (img.goldenCandidate ? 15 : 0) + (img.kind === 'hero' ? 8 : img.kind === 'product' ? 6 : 0);
    };
    return score(b) - score(a);
  });
}

export function BrandInActionShowcase({ profile }: BrandInActionShowcaseProps) {
  const [surface, setSurface] = useState<ShowcaseSurface>('customer-portal');
  const [assetOffset, setAssetOffset] = useState(0);

  const { master, subLayers } = profile;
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

  // Exact Brandbook radius alignment with CornerRadiusShowcase
  const brandRadiusPx = resolveBrandRadiusPx(profile);
  const controlRadius = `${brandRadiusPx}px`;
  const cardRadius = `${Math.min(20, brandRadiusPx)}px`;

  const internalSub = subLayers.find((s) => /internal/i.test(`${s.id} ${s.treePath} ${s.name}`));
  const internalRadius = internalSub?.constraints?.controlRadius
    ? `${internalSub.constraints.controlRadius.min}px`
    : controlRadius;
  const internalControlHeight = internalSub?.constraints?.controlHeight
    ? `${internalSub.constraints.controlHeight.max}px`
    : '30px';

  const lightLogo = resolveLogoForSurface(profile.logos, 'light');
  const darkLogo = resolveLogoForSurface(profile.logos, 'dark');
  const portalLogo = portalIsLight ? lightLogo ?? darkLogo : darkLogo ?? lightLogo;
  const onDarkLogo = darkLogo ?? lightLogo;

  const portalPhotos = pickCategorizedPhotos(profile, ['Hero', 'Product', 'Style']);
  const productPhotos = pickCategorizedPhotos(profile, ['Product', 'Hero', 'Style']);
  const socialPhotos = pickCategorizedPhotos(profile, ['Hero', 'Style', 'Product']);

  const activePool =
    surface === 'social-media'
      ? socialPhotos
      : surface === 'internal-tooling'
        ? productPhotos
        : portalPhotos;

  const pickFrom = (pool: BrandImageAsset[], idx: number): BrandImageAsset | null =>
    pool.length > 0 ? pool[(assetOffset + idx) % pool.length] : null;

  const heroImg = pickFrom(portalPhotos, 0);
  const productStripImgs =
    productPhotos.length > 1
      ? [pickFrom(productPhotos, 1), pickFrom(productPhotos, 2), pickFrom(productPhotos, 3)].filter(
          (x): x is BrandImageAsset => Boolean(x)
        )
      : [];

  return (
    <section aria-labelledby="brand-in-action-v2" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 id="brand-in-action-v2" className="text-[14px] leading-[20px] font-medium text-[var(--foreground)]">
            Brand in action
          </h2>
          {activePool.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 text-[11px] font-mono-code text-[var(--muted-foreground)]">
              <button
                type="button"
                aria-label="Previous brand asset"
                onClick={() => setAssetOffset((i) => (i - 1 + activePool.length) % activePool.length)}
                className="p-0.5 hover:text-[var(--foreground)] cursor-pointer"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span>
                Asset {(assetOffset % activePool.length) + 1}/{activePool.length}
              </span>
              <button
                type="button"
                aria-label="Next brand asset"
                onClick={() => setAssetOffset((i) => (i + 1) % activePool.length)}
                className="p-0.5 hover:text-[var(--foreground)] cursor-pointer"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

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
                    ? 'bg-[var(--card)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)] border border-[var(--border)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. CUSTOMER PORTAL */}
      {surface === 'customer-portal' && (
        <div
          className="rounded-[12px] overflow-hidden border border-[var(--border)] shadow-[0_8px_30px_rgba(0,0,0,0.06)]"
          style={{ background: portalCanvasHex, color: portalTextHex, fontFamily: bodyStack }}
        >
          <div
            className="px-6 h-14 flex items-center justify-between gap-4 border-b"
            style={{ borderColor: portalBorder, background: portalCardBg }}
          >
            <div className="flex items-center gap-7 min-w-0">
              {portalLogo ? (
                <img src={portalLogo.src} alt={brandName} className="h-5 max-w-[120px] object-contain" />
              ) : (
                <span className="text-[15px] font-semibold tracking-tight" style={{ fontFamily: headingStack }}>
                  {brandName}
                </span>
              )}
              <nav className="hidden sm:flex items-center gap-5 text-[12.5px] font-medium" style={{ color: portalMuted }}>
                <span>Lorem</span>
                <span>Ipsum</span>
                <span>Dolor</span>
              </nav>
            </div>
            <span
              className="inline-flex items-center gap-1.5 px-4 h-9 text-[12.5px] font-medium"
              style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
            >
              <span>Lorem ipsum</span>
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
            </span>
          </div>

          <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-8 items-center">
            <div className="space-y-4">
              <h3
                className="text-[28px] sm:text-[34px] leading-[1.1] font-semibold tracking-[-0.028em]"
                style={{ fontFamily: headingStack }}
              >
                Lorem ipsum dolor sit amet, consectetur.
              </h3>
              <p className="text-[14px] leading-[1.6] max-w-[400px]" style={{ color: portalMuted }}>
                Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span
                  className="inline-flex items-center justify-center px-5 h-10 text-[13px] font-semibold"
                  style={{ background: primaryHex, color: textOnPrimary, borderRadius: controlRadius }}
                >
                  Lorem ipsum
                </span>
                <span
                  className="inline-flex items-center justify-center px-4 h-10 text-[13px] font-medium border"
                  style={{ borderColor: portalBorder, background: portalCardBg, borderRadius: controlRadius }}
                >
                  Dolor sit
                </span>
              </div>
            </div>

            <div
              className="overflow-hidden border"
              style={{ background: portalCardBg, borderColor: portalBorder, borderRadius: cardRadius }}
            >
              {imgSrcOf(heroImg) ? (
                <img
                  src={imgSrcOf(heroImg)!}
                  alt={heroImg?.alt || `${brandName} asset`}
                  className="w-full h-[240px] sm:h-[270px] object-cover"
                />
              ) : (
                <div
                  className="w-full h-[240px] sm:h-[270px] p-6 flex flex-col justify-between"
                  style={{
                    background: `linear-gradient(135deg, ${primaryHex} 0%, ${secondaryHex} 100%)`,
                    color: textOnPrimary,
                  }}
                >
                  {onDarkLogo ? (
                    <img src={onDarkLogo.src} alt={brandName} className="h-5 max-w-[110px] object-contain self-start" />
                  ) : (
                    <span className="text-[14px] font-semibold">{brandName}</span>
                  )}
                  <div className="text-[18px] font-semibold tracking-tight" style={{ fontFamily: headingStack }}>
                    Lorem ipsum dolor sit
                  </div>
                </div>
              )}
            </div>
          </div>

          {productStripImgs.length > 0 && (
            <div
              className="px-6 sm:px-8 py-5 border-t grid grid-cols-1 sm:grid-cols-3 gap-4"
              style={{ borderColor: portalBorder, background: portalSubtleBg }}
            >
              {productStripImgs.map((img, i) => (
                <div
                  key={`${img.id}-${i}`}
                  className="overflow-hidden border flex flex-col"
                  style={{ background: portalCardBg, borderColor: portalBorder, borderRadius: cardRadius }}
                >
                  <img
                    src={imgSrcOf(img)!}
                    alt={img.alt || `${brandName} asset`}
                    className="w-full h-[116px] object-cover"
                  />
                  <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium truncate">Lorem ipsum {i + 1}</span>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: primaryHex }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. INTERNAL TOOLING (Brand-independent semantic status/delta colors, brand primary only on primary CTA) */}
      {surface === 'internal-tooling' && (
        <div
          className="rounded-[12px] overflow-hidden border border-[var(--border)] bg-[#0f0f12] text-[#ededed] grid grid-cols-1 md:grid-cols-[176px_1fr]"
          style={{ fontFamily: bodyStack }}
        >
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
                {['Operations', 'Inventory', 'Orders', 'Accounts', 'Reports'].map((item, idx) => (
                  <div
                    key={item}
                    className={`h-7 px-2.5 flex items-center gap-2 ${
                      idx === 0 ? 'bg-white/[0.08] text-[#fafafa] font-medium' : 'text-[#85858b]'
                    }`}
                    style={{ borderRadius: internalRadius }}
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

          <div className="flex flex-col min-w-0">
            <div className="px-4 h-12 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-3 bg-[#141417]">
              <span className="text-[13px] font-medium text-[#fafafa] truncate">Operations Queue</span>
              <div className="flex items-center gap-2">
                <div
                  className="hidden sm:flex items-center gap-1.5 px-2.5 bg-[#0f0f12] border border-[rgba(237,237,237,0.10)] text-[11px] text-[#85858b]"
                  style={{ height: internalControlHeight, borderRadius: internalRadius }}
                >
                  <Search className="w-3 h-3" strokeWidth={1.5} />
                  <span>Search…</span>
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
                  + New
                </span>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {/* Universal semantic metric deltas (emerald = positive, never brand primary/secondary) */}
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { label: 'Active', value: '1,284', delta: '+4.2%', positive: true },
                  { label: 'On-time SLA', value: '99.4%', delta: '+0.6%', positive: true },
                  { label: 'Pending review', value: '14', delta: '-3', positive: false },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="bg-[#16161a] border border-[rgba(237,237,237,0.07)] px-3 py-2.5"
                    style={{ borderRadius: cardRadius }}
                  >
                    <div className="text-[11px] text-[#85858b]">{stat.label}</div>
                    <div className="flex items-baseline justify-between gap-2 mt-1">
                      <span className="text-[18px] font-semibold tabular-nums text-[#fafafa]">
                        {stat.value}
                      </span>
                      <span
                        className={`font-mono-code text-[10px] ${
                          stat.positive ? 'text-[#34d399]' : 'text-[#fbbf24]'
                        }`}
                      >
                        {stat.delta}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="border border-[rgba(237,237,237,0.08)] overflow-hidden bg-[#141417]"
                style={{ borderRadius: cardRadius }}
              >
                <div className="grid grid-cols-[1.6fr_0.9fr_0.8fr_0.7fr] px-3.5 py-2 border-b border-[rgba(237,237,237,0.08)] text-[11px] text-[#85858b] font-medium">
                  <span>Record</span>
                  <span>ID</span>
                  <span>Status</span>
                  <span className="text-right">Amount</span>
                </div>
                {[
                  { code: 'OPS-4821', title: 'Standard Order #4821', status: 'Active', val: '€649', img: pickFrom(productPhotos, 0) },
                  { code: 'OPS-4822', title: 'Priority Batch #4822', status: 'Ready', val: '€1,290', img: pickFrom(productPhotos, 1) },
                  { code: 'OPS-4823', title: 'Renewal Queue #4823', status: 'Active', val: '€519', img: pickFrom(productPhotos, 2) },
                  { code: 'OPS-4824', title: 'Inspection #4824', status: 'Pending', val: '€789', img: pickFrom(productPhotos, 3) },
                ].map((row) => {
                  const badgeStyle =
                    row.status === 'Active'
                      ? 'bg-[#10b981]/15 text-[#34d399]'
                      : row.status === 'Pending'
                        ? 'bg-[#f59e0b]/15 text-[#fbbf24]'
                        : 'bg-white/[0.08] text-[#a1a1a6]';
                  return (
                    <div
                      key={row.code}
                      className="grid grid-cols-[1.6fr_0.9fr_0.8fr_0.7fr] items-center px-3.5 h-10 border-b last:border-b-0 border-[rgba(237,237,237,0.06)] text-[12px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {imgSrcOf(row.img) ? (
                          <img
                            src={imgSrcOf(row.img)!}
                            alt=""
                            className="w-7 h-5 object-cover shrink-0 border border-white/10"
                            style={{ borderRadius: internalRadius }}
                          />
                        ) : (
                          <span className="w-2 h-2 rounded-full shrink-0 bg-[#52525b]" />
                        )}
                        <span className="truncate text-[#ededed]">{row.title}</span>
                      </div>
                      <span className="font-mono-code text-[11px] text-[#85858b]">{row.code}</span>
                      <span>
                        <span
                          className={`inline-flex px-2 py-0.5 text-[10px] font-medium ${badgeStyle}`}
                          style={{ borderRadius: internalRadius }}
                        >
                          {row.status}
                        </span>
                      </span>
                      <span className="text-right font-mono-code tabular-nums text-[#ededed]">
                        {row.val}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. SOCIAL MEDIA (4:5 Feed Ad + Carousel Spread) */}
      {surface === 'social-media' && (
        <div className="rounded-[12px] bg-[var(--surface-subtle)] border border-[var(--border)] p-5 sm:p-7 flex flex-wrap justify-center gap-6">
          {[
            { label: 'Sponsored', img: pickFrom(socialPhotos, 0), headline: 'Lorem ipsum dolor sit amet.' },
            ...(socialPhotos.length > 1
              ? [
                  {
                    label: 'Slide 2 · 4:5',
                    img: pickFrom(socialPhotos, 1),
                    headline: 'Ut enim ad minim veniam.',
                  },
                ]
              : []),
          ].map((card) => (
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
                    <div className="text-[10px] text-[#85858b]">{card.label}</div>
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
                    <img src={onDarkLogo.src} alt={brandName} className="h-5 max-w-[112px] object-contain" />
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
                    <span>Lorem ipsum</span>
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-code text-[11px] text-[var(--muted-foreground)]">
        <span>primary {primaryHex}</span>
        <span>font {headingFamily}</span>
        <span>radius {controlRadius}</span>
        <span>{activePool.length} active assets</span>
      </div>
    </section>
  );
}
