import { lazy, Suspense, useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  Folder,
  FolderOpen,
  Plus,
  Terminal,
} from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../../data/onboardingPresets';
import { fetchBrandProfile, saveBrandProfile, type BrandSummary } from '../../lib/brandApi';
import { DEFAULT_FINN_SUMMARY } from '../../lib/brandCatalog';
import { renderBrandBookHtml, resolveVoiceSignals } from '../../lib/brandExports';
import { recolorMonochromeSvg, svgToDataUri } from '../../lib/logoAsset';
import { serializeBrandToMarkdown } from '../../lib/onboardingRag';
import { applyPhotoRefState, type PhotoRefState } from '../../lib/visualContextState';
import type {
  BrandLogoAsset,
  BrandQuestion,
  BrandSystemProfile,
} from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BrandSpecimenRoot } from './BrandSpecimenRoot';

const BrandArtifactsExplorer = lazy(() =>
  import('./BrandArtifactsExplorer').then((m) => ({ default: m.BrandArtifactsExplorer }))
);
const OnboardingIntake = lazy(() =>
  import('./OnboardingIntake').then((m) => ({ default: m.OnboardingIntake }))
);

type DesignSubView = 'overview' | 'brandbook' | 'setup';

interface OnboardingViewProps {
  workspaceId: string;
  brands?: BrandSummary[];
  brandsLoading?: boolean;
  onSelectWorkspace?: (workspaceId: string) => void;
  onPublishToContext: (fileName: string, markdown: string) => void;
}

export default function OnboardingView({
  workspaceId,
  brands = [],
  brandsLoading = false,
  onSelectWorkspace,
  onPublishToContext,
}: OnboardingViewProps) {
  const [mode, setMode] = useState<'hub' | 'import'>('hub');
  const [profile, setProfile] = useState<BrandSystemProfile>(
    SAMPLE_BRAND_PROFILES['existing-brand']
  );
  const [activeView, setActiveView] = useState<DesignSubView>('overview');
  const [logoMode, setLogoMode] = useState<'dark' | 'light'>('dark');
  const [statusText, setStatusText] = useState<string | null>(null);
  const [isLoadingBrand, setIsLoadingBrand] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleBrands = brands.length > 0 ? brands : [DEFAULT_FINN_SUMMARY];

  // Load persisted brand profile for the active brand (falls back cleanly to FINN preset).
  useEffect(() => {
    let active = true;
    setError(null);
    setIsLoadingBrand(true);
    setStatusText('Loading brand…');
    void fetchBrandProfile(workspaceId).then((loaded) => {
      if (!active) return;
      if (loaded) {
        setProfile(loaded);
        setLogoMode(loaded.logos?.onLight && !loaded.logos?.onDark ? 'light' : 'dark');
        setActiveView('overview');
        setMode('hub');
      } else if (workspaceId === 'finn') {
        setProfile(SAMPLE_BRAND_PROFILES['existing-brand']);
        setLogoMode('dark');
        setActiveView('overview');
      } else {
        setError(`Could not load brand "${workspaceId}".`);
      }
      setIsLoadingBrand(false);
      setStatusText(null);
    });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const { master } = profile;

  const flashStatus = (msg: string) => {
    setStatusText(msg);
    setTimeout(() => setStatusText(null), 2200);
  };

  const persistProfile = async (next: BrandSystemProfile, message: string) => {
    setProfile(next);
    const saved = await saveBrandProfile(next);
    if (saved?.profile) setProfile(saved.profile);
    flashStatus(saved ? `${message} · RAG indexed` : message);
  };

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    flashStatus(`Copied ${label}`);
  };

  const handleSelectBrand = (brandId: string) => {
    setError(null);
    setActiveView('overview');
    setMode('hub');
    onSelectWorkspace?.(brandId);
  };

  const handleCompleteImport = (extracted: BrandSystemProfile) => {
    setError(null);
    setProfile(extracted);
    if (extracted.logos?.onLight && !extracted.logos?.onDark) {
      setLogoMode('light');
    } else {
      setLogoMode('dark');
    }
    setActiveView('overview');
    setMode('hub');
    if (extracted.id) onSelectWorkspace?.(extracted.id);
    flashStatus(`Imported ${extracted.master.brandName}`);
    void saveBrandProfile(extracted).then((saved) => {
      if (saved) {
        if (saved.profile.id && saved.profile.id !== extracted.id) {
          onSelectWorkspace?.(saved.profile.id);
        }
        flashStatus(`Imported ${extracted.master.brandName} · synced`);
      }
    });
  };

  const handleUpdateColor = (index: number, hex: string) => {
    const colors = profile.master.colors.map((c, i) => (i === index ? { ...c, hex } : c));
    void persistProfile({ ...profile, master: { ...profile.master, colors } }, `Updated ${hex}`);
  };

  const handleUpdateTypography = (role: 'heading' | 'body', family: string) => {
    const nextTypo = [...profile.master.typography];
    if (role === 'heading') {
      if (nextTypo[0]) {
        nextTypo[0] = { ...nextTypo[0], family };
      } else {
        nextTypo.push({
          role: 'Heading',
          family,
          weight: '600',
          size: '36px',
          lineHeight: '1.15',
          sample: profile.master.brandName,
        });
      }
    } else {
      const bodyIdx = nextTypo.findIndex((t) => /body/i.test(t.role));
      if (bodyIdx >= 0) {
        nextTypo[bodyIdx] = { ...nextTypo[bodyIdx], family };
      } else {
        nextTypo.push({
          role: 'Body',
          family,
          weight: '400',
          size: '16px',
          lineHeight: '1.5',
          sample: profile.master.tagline,
        });
      }
    }
    void persistProfile(
      { ...profile, master: { ...profile.master, typography: nextTypo } },
      `Updated ${role} font to ${family}`
    );
  };

  const handleAddVoiceRule = (rule: string) => {
    const voiceRules = [...profile.master.intent.voiceRules, rule];
    void persistProfile(
      { ...profile, master: { ...profile.master, intent: { ...profile.master.intent, voiceRules } } },
      'Added rule'
    );
  };

  const handleSetImageRefState = (imageId: string, nextState: PhotoRefState) => {
    const next = applyPhotoRefState(profile, imageId, nextState);
    const label =
      nextState === 'product'
        ? 'Locked as Product Ref'
        : nextState === 'style'
          ? 'Marked as Style Ref'
          : 'Excluded reference photo';
    void persistProfile(next, label);
  };

  const handleUpdateVoiceAxis = (axisId: string, value: number) => {
    setProfile((prev) => {
      const resolved = resolveVoiceSignals(prev);
      const axes = resolved.axes.map((axis) =>
        axis.id === axisId ? { ...axis, value } : axis
      );
      const currentPronoun = prev.master.intent.signals?.pronoun ?? resolved.pronoun;
      const isGerman = /\b(du|sie)\b/i.test(currentPronoun);
      const nextPronoun =
        axisId === 'formality' && isGerman
          ? value >= 3
            ? 'Du (informal, approachable)'
            : 'Sie (formal)'
          : prev.master.intent.signals?.pronoun;

      const next: BrandSystemProfile = {
        ...prev,
        master: {
          ...prev.master,
          intent: {
            ...prev.master.intent,
            signals: {
              ...prev.master.intent.signals,
              ...(nextPronoun ? { pronoun: nextPronoun } : {}),
              axes,
            },
          },
        },
      };
      void saveBrandProfile(next).then((saved) => {
        flashStatus(saved ? 'Updated voice calibration · RAG indexed' : 'Updated voice calibration');
      });
      return next;
    });
  };

  const handleUploadLogo = (surface: 'dark' | 'light', asset: BrandLogoAsset) => {
    const nextLogos = {
      ...(profile.logos ?? {}),
      ...(surface === 'dark' ? { onDark: asset } : { onLight: asset }),
    };
    void persistProfile({ ...profile, logos: nextLogos }, `Updated ${surface} logo`);
  };

  const handleResolveQuestion = (question: BrandQuestion, value: string, label: string) => {
    const questions = (profile.questions ?? []).map((q) =>
      q.id === question.id ? { ...q, resolvedValue: value } : q
    );
    const gaps = profile.master.gaps.filter((g) => g.id !== `gap-${question.id}`);
    const voiceRules = [
      ...profile.master.intent.voiceRules,
      `Confirmed (${question.field.replace(/_/g, ' ')}): ${label}`,
    ];
    let nextLogos = profile.logos;
    if (value === 'auto-invert' || value === 'invert') {
      if (question.field === 'dark_logo' && profile.logos?.onLight?.svgMarkup) {
        const adapted = recolorMonochromeSvg(profile.logos.onLight.svgMarkup, 'dark');
        if (adapted) {
          nextLogos = {
            ...profile.logos,
            onDark: { surface: 'dark', svgMarkup: adapted, dataUri: svgToDataUri(adapted) },
          };
        }
      } else if (question.field === 'light_logo' && profile.logos?.onDark?.svgMarkup) {
        const adapted = recolorMonochromeSvg(profile.logos.onDark.svgMarkup, 'light');
        if (adapted) {
          nextLogos = {
            ...profile.logos,
            onLight: { surface: 'light', svgMarkup: adapted, dataUri: svgToDataUri(adapted) },
          };
        }
      }
    }
    void persistProfile(
      {
        ...profile,
        logos: nextLogos,
        questions,
        master: {
          ...profile.master,
          gaps,
          intent: { ...profile.master.intent, voiceRules },
        },
      },
      'Confirmed intent'
    );
  };

  const handleSyncToContext = () => {
    const slug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
    onPublishToContext(`${slug}-brand-dna.md`, serializeBrandToMarkdown(profile));
    void persistProfile(profile, `Synced /design-system/${slug}-brand-dna.md`);
  };

  const handleOpenBrandBook = () => {
    const html = renderBrandBookHtml(profile);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    flashStatus('Opened Brand Book (use Print -> Save as PDF)');
  };

  if (mode === 'import') {
    return (
      <Suspense fallback={<div className="flex-1 bg-[var(--background)]" />}>
        <OnboardingIntake
          onCompleteProfile={handleCompleteImport}
          onBack={() => setMode('hub')}
        />
      </Suspense>
    );
  }

  const brandSlug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const countLabel = brandsLoading && visibleBrands.length <= 1 ? '…' : String(visibleBrands.length);

  return (
    <div className="flex-1 flex min-w-0 h-full bg-[var(--background)]">
      <aside className="hidden lg:flex lg:w-[220px] xl:w-[240px] shrink-0 bg-[var(--surface-subtle)] border-r border-[var(--border)] flex-col p-4 gap-5 select-none">
        <div className="flex items-center justify-between px-2">
          <span className="flex items-baseline gap-2">
            <span className="text-[12px] leading-[16px] text-[var(--muted-foreground)]">Brands</span>
            <span
              className="font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)] tabular-nums"
              title={`${visibleBrands.length} saved brands`}
            >
              {countLabel}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setMode('import')}
            title="Import brand"
            aria-label="Import brand"
            className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto space-y-1" aria-label="Brands">
          {visibleBrands.map((brand) => {
            const active = workspaceId === brand.id && activeView === 'overview';
            const isSelectedBrand = workspaceId === brand.id;
            const Icon = isSelectedBrand ? FolderOpen : Folder;
            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => handleSelectBrand(brand.id)}
                title={brand.sourceSummary ? `${brand.brandName} · ${brand.sourceSummary}` : brand.brandName}
                aria-current={active ? 'page' : undefined}
                className={`w-full h-8 px-2 rounded-[8px] text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] ${
                  active
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                    : isSelectedBrand
                      ? 'text-[var(--foreground)] hover:bg-[var(--secondary)]/60'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
                }`}
              >
                <Icon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                <span className="text-[14px] truncate">{brand.brandName}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[var(--border)] space-y-1">
            <div className="px-2 pb-1 text-[11px] font-mono-code text-[var(--muted-foreground)]">
              Clean v2 (Compare)
            </div>
            {[
              { view: 'brandbook' as const, label: 'Brandbook', icon: BookOpen },
              { view: 'setup' as const, label: 'Setup Instructions', icon: Terminal },
            ].map((item) => {
              const active = activeView === item.view;
              const ItemIcon = item.icon;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => setActiveView(item.view)}
                  className={`w-full h-8 px-2 rounded-[8px] text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] ${
                    active
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
                  }`}
                >
                  <ItemIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                  <span className="text-[14px] truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="pt-4 border-t border-[var(--border)] space-y-1">
          <QButton variant="outline" className="w-full justify-center" onClick={() => setMode('import')}>
            <Plus className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <span>Import brand</span>
          </QButton>
          <button
            type="button"
            onClick={handleOpenBrandBook}
            className="w-full h-8 px-2 rounded-[8px] text-[13px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-[var(--muted-foreground)]" strokeWidth={1.5} />
            <span>Open Brand Book</span>
          </button>
          <a
            href={`/api/brands/${encodeURIComponent(brandSlug)}/design.md`}
            target="_blank"
            rel="noreferrer"
            className="w-full h-8 px-2 rounded-[8px] text-[13px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60 flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--muted-foreground)]" strokeWidth={1.5} />
            <span>Open DESIGN.md</span>
          </a>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="lg:hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 flex items-center gap-2 shrink-0">
          <div className="flex-1 flex items-center gap-1 overflow-x-auto min-w-0">
            {visibleBrands.map((brand) => {
              const active = workspaceId === brand.id && activeView === 'overview';
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => handleSelectBrand(brand.id)}
                  className={`h-7 px-2.5 rounded-[6px] text-[12px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {brand.brandName}
                </button>
              );
            })}
            <span className="w-px h-4 bg-[var(--border)] mx-1 shrink-0" aria-hidden="true" />
            {[
              { view: 'brandbook' as const, label: 'Brandbook' },
              { view: 'setup' as const, label: 'Setup' },
            ].map((item) => {
              const active = activeView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => setActiveView(item.view)}
                  className={`h-7 px-2.5 rounded-[6px] text-[12px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <QButton variant="outline" size="sm" className="shrink-0" onClick={() => setMode('import')}>
            <Plus className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <span>Import</span>
          </QButton>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 lg:px-10 pt-5 sm:pt-8 pb-10 sm:pb-12">
          <div
            className={`max-w-[1040px] mx-auto transition-opacity duration-150 ${
              isLoadingBrand ? 'opacity-60' : 'opacity-100'
            }`}
          >
            <header className="flex flex-wrap items-baseline justify-between gap-4 pb-6 mb-8 border-b border-[var(--border)]">
              <div className="flex items-baseline gap-3 flex-wrap">
                <h1 className="text-[24px] leading-[28px] font-medium text-[var(--foreground)]">
                  {activeView === 'brandbook'
                    ? `${master.brandName} · Brandbook`
                    : activeView === 'setup'
                      ? 'Setup Instructions'
                      : master.brandName}
                </h1>
                <span className="font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)]">
                  {statusText ??
                    (activeView === 'setup'
                      ? `${brandSlug} · agent setup`
                      : `/api/brands/${brandSlug}`)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <QButton variant="outline" size="sm" onClick={handleOpenBrandBook}>
                  <BookOpen className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  <span>Brand book</span>
                </QButton>
                <QButton variant="primary" size="sm" onClick={handleSyncToContext}>
                  {statusText?.startsWith('Synced') && <Check className="w-4 h-4" strokeWidth={1.5} />}
                  <span>Save and sync</span>
                </QButton>
              </div>
            </header>

            {error && (
              <div className="mb-6 text-[13px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-4 py-3">
                {error}
              </div>
            )}

            {activeView === 'setup' ? (
              <Suspense fallback={<div className="h-64 rounded-[12px] bg-[var(--card)] border border-[rgba(237,237,237,0.06)]" />}>
                <BrandArtifactsExplorer
                  key={profile.id}
                  profile={profile}
                  onCopy={copyText}
                  onPublishFile={(filename, content) => {
                    onPublishToContext(filename, content);
                    flashStatus(`Saved /design-system/${filename} to Context`);
                  }}
                />
              </Suspense>
            ) : (
              <BrandSpecimenRoot
                key={`${profile.id}:${activeView}`}
                profile={profile}
                variant={activeView === 'brandbook' ? 'clean' : 'legacy'}
                logoMode={logoMode}
                onChangeLogoMode={setLogoMode}
                onCopy={copyText}
                onUpdateColor={handleUpdateColor}
                onUpdateTypography={handleUpdateTypography}
                onUpdateVoiceAxis={handleUpdateVoiceAxis}
                onAddVoiceRule={handleAddVoiceRule}
                onResolveQuestion={handleResolveQuestion}
                onUploadLogo={handleUploadLogo}
                onProfileUpdated={(next, msg) => {
                  setProfile(next);
                  flashStatus(msg);
                }}
                onSetImageRefState={handleSetImageRefState}
                onPublishFile={(filename, content) => {
                  onPublishToContext(filename, content);
                  flashStatus(`Saved /design-system/${filename} to Context`);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
