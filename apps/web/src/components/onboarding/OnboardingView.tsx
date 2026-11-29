import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Folder,
  FolderOpen,
  Images,
  Pencil,
  Plus,
  Terminal,
} from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../../data/onboardingPresets';
import {
  fetchBrandProfile,
  patchBrandToneOfVoice,
  saveBrandProfile,
  type BrandSummary,
  type ToneOfVoicePatch,
} from '../../lib/brandApi';
import { DEFAULT_FINN_SUMMARY } from '../../lib/brandCatalog';
import { recolorMonochromeSvg, resolveLogoForSurface, svgToDataUri } from '../../lib/logoAsset';
import { serializeBrandToMarkdown } from '../../lib/onboardingRag';
import type {
  BrandColorToken,
  BrandLogoAsset,
  BrandQuestion,
  BrandSystemProfile,
} from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BrandSpecimenRoot } from './BrandSpecimenRoot';

const BrandArtifactsExplorer = lazy(() =>
  import('./BrandArtifactsExplorer').then((m) => ({ default: m.BrandArtifactsExplorer }))
);
const AssetsView = lazy(() => import('../AssetsView'));
const OnboardingIntake = lazy(() =>
  import('./OnboardingIntake').then((m) => ({ default: m.OnboardingIntake }))
);

type HubSection = 'brandbook' | 'assets' | 'setup';

function readInitialHubSection(): HubSection {
  if (typeof window === 'undefined') return 'brandbook';
  try {
    const param = new URLSearchParams(window.location.search).get('tab')?.trim();
    if (param === 'assets' || param === 'setup' || param === 'brandbook') return param;
  } catch {
    // Ignore URL errors in restricted frames.
  }
  return 'brandbook';
}

function syncHubSectionUrl(next: HubSection) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (next === 'brandbook') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', next);
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  } catch {
    // Ignore history errors in restricted frames.
  }
}

interface OnboardingViewProps {
  workspaceId: string;
  brands?: BrandSummary[];
  brandsLoading?: boolean;
  resetSignal?: number;
  onSelectWorkspace?: (workspaceId: string) => void;
  onPublishToContext: (fileName: string, markdown: string) => void;
}

export default function OnboardingView({
  workspaceId,
  brands = [],
  brandsLoading = false,
  resetSignal = 0,
  onSelectWorkspace,
  onPublishToContext,
}: OnboardingViewProps) {
  const [mode, setMode] = useState<'hub' | 'import'>('hub');
  const [profile, setProfile] = useState<BrandSystemProfile>(
    SAMPLE_BRAND_PROFILES['existing-brand']
  );
  const [section, setSection] = useState<HubSection>(readInitialHubSection);
  const [logoMode, setLogoMode] = useState<'dark' | 'light'>('light');
  const [statusText, setStatusText] = useState<string | null>(null);
  const [isLoadingBrand, setIsLoadingBrand] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingBrandName, setEditingBrandName] = useState(false);
  const [brandNameDraft, setBrandNameDraft] = useState('');
  const skipNextFetchIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const initialWorkspaceRef = useRef(workspaceId);

  useEffect(() => {
    if (resetSignal > 0) {
      setMode('hub');
    }
  }, [resetSignal]);

  const handleChangeSection = (next: HubSection) => {
    setSection(next);
    syncHubSectionUrl(next);
  };

  const visibleBrands = brands.length > 0 ? brands : [DEFAULT_FINN_SUMMARY];

  useEffect(() => {
    if (skipNextFetchIdRef.current && skipNextFetchIdRef.current === workspaceId) {
      skipNextFetchIdRef.current = null;
      return;
    }
    let active = true;
    setError(null);
    setIsLoadingBrand(true);
    setStatusText('Loading brand…');
    void fetchBrandProfile(workspaceId).then((loaded) => {
      if (!active) return;
      if (loaded) {
        setProfile(loaded);
        setLogoMode(loaded.logos?.onLight ? 'light' : 'dark');
        if (workspaceId !== initialWorkspaceRef.current) {
          handleChangeSection('brandbook');
        }
        setMode('hub');
      } else if (workspaceId === 'finn') {
        setProfile(SAMPLE_BRAND_PROFILES['existing-brand']);
        setLogoMode('light');
        if (workspaceId !== initialWorkspaceRef.current) {
          handleChangeSection('brandbook');
        }
      } else {
        setError(`Could not load brand "${workspaceId}".`);
      }
      initialWorkspaceRef.current = '';
      setIsLoadingBrand(false);
      setStatusText(null);
    });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    const onBrandUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ workspaceId?: string }>).detail;
      if (savingRef.current) return;
      if (detail?.workspaceId && detail.workspaceId !== workspaceId) return;
      void fetchBrandProfile(workspaceId).then((loaded) => {
        if (active && loaded) {
          setProfile(loaded);
        }
      });
    };
    window.addEventListener('qontext:brand-updated', onBrandUpdated);
    return () => {
      active = false;
      window.removeEventListener('qontext:brand-updated', onBrandUpdated);
    };
  }, [workspaceId]);

  // Poll while background LLM Tone-of-Voice extraction is in progress so Brand Home updates live.
  useEffect(() => {
    if (mode !== 'hub' || !profile.id || profile.master.intent.toneStatus !== 'extracting') return;
    let active = true;
    let attempts = 0;
    const brandId = profile.id;

    const poll = async () => {
      attempts += 1;
      const loaded = await fetchBrandProfile(brandId);
      if (!active || !loaded) return;
      const nextStatus = loaded.master.intent.toneStatus;
      if (nextStatus !== 'extracting') {
        setProfile((prev) =>
          prev.id === brandId
            ? { ...prev, master: { ...prev.master, intent: loaded.master.intent } }
            : prev
        );
        if (nextStatus === 'ready') {
          flashStatus('Tone of voice ready');
        }
        window.clearInterval(timer);
      } else if (attempts >= 20) {
        window.clearInterval(timer);
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [mode, profile.id, profile.master.intent.toneStatus]);

  // Poll while background 5-level deep crawl is enriching the Asset Library.
  useEffect(() => {
    if (mode !== 'hub' || !profile.id || profile.deepCrawlStatus !== 'crawling') return;
    let active = true;
    let attempts = 0;
    const brandId = profile.id;

    const poll = async () => {
      attempts += 1;
      const loaded = await fetchBrandProfile(brandId);
      if (!active || !loaded) return;
      if (loaded.deepCrawlStatus !== 'crawling') {
        setProfile((prev) =>
          prev.id === brandId
            ? {
                ...prev,
                images: loaded.images ?? prev.images,
                favicons: loaded.favicons ?? prev.favicons,
                icons: loaded.icons ?? prev.icons,
                iconStyle: loaded.iconStyle ?? prev.iconStyle,
                fontStylesheetUrls: loaded.fontStylesheetUrls ?? prev.fontStylesheetUrls,
                assets: loaded.assets ?? prev.assets,
                deepCrawlStatus: loaded.deepCrawlStatus,
              }
            : prev
        );
        if (loaded.deepCrawlStatus === 'ready') {
          flashStatus('Deep crawl complete — new assets added');
        }
        window.clearInterval(timer);
      } else if (attempts >= 35) {
        window.clearInterval(timer);
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [mode, profile.id, profile.deepCrawlStatus]);

  const { master } = profile;

  const flashStatus = (msg: string) => {
    setStatusText(msg);
    setTimeout(() => setStatusText(null), 2200);
  };

  const persistProfile = async (next: BrandSystemProfile, message: string) => {
    setProfile(next);
    savingRef.current = true;
    setIsSaving(true);
    try {
      const saved = await saveBrandProfile(next);
      if (saved?.profile) setProfile(saved.profile);
      flashStatus(saved ? `${message} · RAG indexed` : message);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    flashStatus(`Copied ${label}`);
  };

  const handleSelectBrand = (brandId: string) => {
    setError(null);
    handleChangeSection('brandbook');
    setMode('hub');
    onSelectWorkspace?.(brandId);
  };

  const handleCompleteImport = (extracted: BrandSystemProfile) => {
    setError(null);
    setProfile(extracted);
    setLogoMode(extracted.logos?.onLight && !extracted.logos?.onDark ? 'light' : 'dark');
    setSection('brandbook');
    setMode('hub');
    if (extracted.id) {
      skipNextFetchIdRef.current = extracted.id;
      onSelectWorkspace?.(extracted.id);
    }
    flashStatus(`Created ${extracted.master.brandName}`);
    void saveBrandProfile(extracted).then((saved) => {
      if (saved) {
        if (saved.profile.id && saved.profile.id !== extracted.id) {
          skipNextFetchIdRef.current = saved.profile.id;
          onSelectWorkspace?.(saved.profile.id);
        }
        if (saved.profile.master.intent.toneStatus !== 'extracting') {
          setProfile((prev) =>
            prev.id === extracted.id || prev.id === saved.profile.id
              ? {
                  ...prev,
                  id: saved.profile.id || prev.id,
                  master: { ...prev.master, intent: saved.profile.master.intent },
                }
              : prev
          );
        }
        flashStatus(`Saved ${extracted.master.brandName} · synced`);
      }
    });
  };

  const handleUpdateBrandName = (nextName: string) => {
    const cleaned = nextName.trim().slice(0, 48);
    if (!cleaned || cleaned === profile.master.brandName) return;
    const contextTree = profile.contextTree.map((node, idx) =>
      idx === 0 && node.kind === 'root' ? { ...node, label: cleaned } : node
    );
    void persistProfile(
      { ...profile, contextTree, master: { ...profile.master, brandName: cleaned } },
      `Renamed to ${cleaned}`
    );
  };

  const handleUpdateColor = (index: number, hex: string, name?: string) => {
    const colors = profile.master.colors.map((c, i) =>
      i === index ? { ...c, hex, ...(name ? { name } : {}) } : c
    );
    void persistProfile({ ...profile, master: { ...profile.master, colors } }, `Updated ${hex}`);
  };

  const handleAddColor = (color: BrandColorToken) => {
    const colors = [...profile.master.colors, color];
    void persistProfile({ ...profile, master: { ...profile.master, colors } }, `Added ${color.name}`);
  };

  const handleRemoveColor = (index: number) => {
    if (profile.master.colors.length <= 1) return;
    const removed = profile.master.colors[index];
    const colors = profile.master.colors.filter((_, i) => i !== index);
    void persistProfile(
      { ...profile, master: { ...profile.master, colors } },
      `Removed ${removed?.name ?? 'color'}`
    );
  };

  const handleUpdateScaleSize = (oldSize: string, newSizePx: string) => {
    const normalizedOld = oldSize.replace(/\s*px$/i, '').trim();
    const nextTypo = profile.master.typography.map((t) =>
      t.size.replace(/\s*px$/i, '').trim() === normalizedOld ? { ...t, size: newSizePx } : t
    );
    void persistProfile(
      { ...profile, master: { ...profile.master, typography: nextTypo } },
      `Updated scale step to ${newSizePx}`
    );
  };

  const handleUpdateRadius = (radiusPx: number) => {
    const value = `${radiusPx}px`;
    const hasRadius = profile.master.spacing.some((s) => /radius/i.test(s.token));
    const spacing = hasRadius
      ? profile.master.spacing.map((s) => (/radius/i.test(s.token) ? { ...s, value } : s))
      : [...profile.master.spacing, { token: '--radius', value, usage: 'Buttons & cards' }];
    const constraints = {
      ...(profile.constraints ?? {}),
      controlRadius: { min: radiusPx, max: radiusPx },
    };
    void persistProfile(
      { ...profile, constraints, master: { ...profile.master, spacing } },
      `Updated radius to ${value}`
    );
  };

  const handleUpdateTone = (patch: ToneOfVoicePatch) => {
    const prevIntent = profile.master.intent;
    const prevSignals = prevIntent.signals ?? {};
    const optimistic: BrandSystemProfile = {
      ...profile,
      master: {
        ...profile.master,
        tagline: patch.tagline !== undefined ? patch.tagline : profile.master.tagline,
        intent: {
          ...prevIntent,
          ...(patch.targetAudience !== undefined ? { targetAudience: patch.targetAudience } : {}),
          ...(patch.brandValues !== undefined ? { brandValues: patch.brandValues } : {}),
          ...(patch.toneKeywords !== undefined ? { toneKeywords: patch.toneKeywords } : {}),
          ...(patch.voiceRules !== undefined ? { voiceRules: patch.voiceRules } : {}),
          toneStatus: 'ready',
          toneSource: 'manual',
          signals: {
            ...prevSignals,
            ...(patch.pronoun !== undefined ? { pronoun: patch.pronoun } : {}),
            ...(patch.headingCase !== undefined ? { headingCase: patch.headingCase } : {}),
            ...(patch.ctaVerbs !== undefined ? { ctaVerbs: patch.ctaVerbs } : {}),
            ...(patch.avoid !== undefined ? { avoid: patch.avoid } : {}),
            ...(patch.axes !== undefined ? { axes: patch.axes } : {}),
            ...(patch.examples !== undefined ? { examples: patch.examples } : {}),
          },
        },
      },
    };
    setProfile(optimistic);
    savingRef.current = true;
    setIsSaving(true);
    void patchBrandToneOfVoice(profile.id || 'finn', patch)
      .then((saved) => {
        if (saved?.profile) setProfile(saved.profile);
        flashStatus(saved ? 'Updated tone of voice · RAG indexed' : 'Updated tone of voice');
      })
      .finally(() => {
        savingRef.current = false;
        setIsSaving(false);
      });
  };

  const handleUpdateVoiceAxis = (axisId: string, value: number) => {
    const clamped = Math.max(1, Math.min(5, Math.round(value)));
    const existingAxes = profile.master.intent.signals?.axes ?? [];
    const nextAxes = existingAxes.map((ax) => (ax.id === axisId ? { ...ax, value: clamped } : ax));
    void persistProfile(
      {
        ...profile,
        master: {
          ...profile.master,
          intent: {
            ...profile.master.intent,
            toneStatus: 'ready',
            toneSource: 'manual',
            signals: {
              ...(profile.master.intent.signals ?? {}),
              axes: nextAxes,
            },
          },
        },
      },
      'Updated tone of voice'
    );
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
    if (savingRef.current) return;
    const slug = profile.id || master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
    onPublishToContext(`${slug}-brand-dna.md`, serializeBrandToMarkdown(profile));
    void persistProfile(profile, `Synced /design-system/${slug}-brand-dna.md`);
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
  const headerLightLogo = resolveLogoForSurface(profile.logos, 'light');
  const headerDarkLogo = resolveLogoForSurface(profile.logos, 'dark');
  const hasHeaderLogo = Boolean(headerLightLogo || headerDarkLogo);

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
            const isSelectedBrand = workspaceId === brand.id;
            const Icon = isSelectedBrand ? FolderOpen : Folder;
            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => handleSelectBrand(brand.id)}
                title={brand.sourceSummary ? `${brand.brandName} · ${brand.sourceSummary}` : brand.brandName}
                aria-current={isSelectedBrand ? 'page' : undefined}
                className={`w-full h-8 px-2 rounded-[8px] text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] ${
                  isSelectedBrand
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
                }`}
              >
                <Icon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                <span className="text-[14px] truncate">{brand.brandName}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[var(--border)]">
          <QButton variant="outline" className="w-full justify-center" onClick={() => setMode('import')}>
            <Plus className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <span>Import brand</span>
          </QButton>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="lg:hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 flex items-center gap-2 shrink-0">
          <div className="flex-1 flex items-center gap-1 overflow-x-auto min-w-0">
            {visibleBrands.map((brand) => {
              const active = workspaceId === brand.id;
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
            <header className="pb-5 mb-8 border-b border-[var(--border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                  {editingBrandName ? (
                    <input
                      type="text"
                      value={brandNameDraft}
                      onChange={(e) => setBrandNameDraft(e.target.value)}
                      onBlur={() => {
                        handleUpdateBrandName(brandNameDraft);
                        setEditingBrandName(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleUpdateBrandName(brandNameDraft);
                          setEditingBrandName(false);
                        } else if (e.key === 'Escape') {
                          setEditingBrandName(false);
                        }
                      }}
                      aria-label="Brand name"
                      className="h-8 px-2.5 rounded-[6px] bg-[var(--card)] border border-[var(--input)] text-[18px] font-semibold tracking-[-0.02em] text-[var(--foreground)] outline-none w-[220px]"
                      autoFocus
                    />
                  ) : hasHeaderLogo ? (
                    <div className="inline-flex items-center gap-1.5 min-w-0 group">
                      <span className="inline-flex items-center h-8 shrink-0">
                        {headerLightLogo && (
                          <img
                            src={headerLightLogo.src}
                            alt={master.brandName}
                            className={`h-6 max-w-[140px] object-contain ${headerDarkLogo ? 'dark:hidden' : ''}`}
                          />
                        )}
                        {headerDarkLogo && (
                          <img
                            src={headerDarkLogo.src}
                            alt={master.brandName}
                            className={`h-6 max-w-[140px] object-contain ${headerLightLogo ? 'hidden dark:block' : ''}`}
                          />
                        )}
                      </span>
                      <button
                        type="button"
                        title={`Rename ${master.brandName}`}
                        aria-label="Rename brand"
                        onClick={() => {
                          setBrandNameDraft(master.brandName);
                          setEditingBrandName(true);
                        }}
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-all cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 min-w-0 group">
                      <h1 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-[var(--foreground)] truncate">
                        {master.brandName}
                      </h1>
                      <button
                        type="button"
                        title="Rename brand"
                        aria-label="Rename brand"
                        onClick={() => {
                          setBrandNameDraft(master.brandName);
                          setEditingBrandName(true);
                        }}
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  )}
                  <span className="font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)]">
                    {statusText ?? `/api/brands/${brandSlug}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <QButton variant="primary" size="sm" disabled={isSaving} onClick={handleSyncToContext}>
                    {statusText?.startsWith('Synced') && <Check className="w-4 h-4" strokeWidth={1.5} />}
                    <span>{isSaving ? 'Saving…' : 'Save and sync'}</span>
                  </QButton>
                </div>
              </div>

              <div
                className="inline-flex flex-wrap bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] p-[3px] gap-[3px]"
                role="tablist"
                aria-label={`${master.brandName} sections`}
              >
                {([
                  { id: 'brandbook' as const, label: 'Brandbook', icon: BookOpen },
                  { id: 'assets' as const, label: 'Asset Library', icon: Images },
                  { id: 'setup' as const, label: 'Setup Instructions', icon: Terminal },
                ]).map((tab) => {
                  const active = section === tab.id;
                  const TabIcon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleChangeSection(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-[12.5px] leading-[16px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--card)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)] border border-[var(--border)]'
                          : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent'
                      }`}
                    >
                      <TabIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{tab.label}</span>
                      {tab.id === 'assets' && profile.deepCrawlStatus === 'crawling' && (
                        <span
                          className="size-1.5 rounded-full bg-[var(--foreground)]/60 animate-pulse"
                          title="Deep-crawling 5 site levels for more assets…"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </header>

            {error && (
              <div className="mb-6 text-[13px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-4 py-3">
                {error}
              </div>
            )}

            {section === 'setup' ? (
              <Suspense fallback={<div className="h-64 rounded-[12px] bg-[var(--card)] border border-[rgba(237,237,237,0.06)]" />}>
                <BrandArtifactsExplorer
                  key={profile.id}
                  profile={profile}
                  onCopy={copyText}
                />
              </Suspense>
            ) : section === 'assets' ? (
              <Suspense fallback={<div className="h-64 rounded-[12px] bg-[var(--card)] border border-[rgba(237,237,237,0.06)]" />}>
                <AssetsView
                  key={profile.id}
                  profile={profile}
                  onCopy={copyText}
                  onProfileUpdated={(next, msg) => {
                    setProfile(next);
                    flashStatus(msg);
                  }}
                />
              </Suspense>
            ) : (
              <BrandSpecimenRoot
                key={profile.id}
                profile={profile}
                logoMode={logoMode}
                onChangeLogoMode={setLogoMode}
                onUpdateColor={handleUpdateColor}
                onAddColor={handleAddColor}
                onRemoveColor={handleRemoveColor}
                onUpdateTypography={handleUpdateTypography}
                onUpdateScaleSize={handleUpdateScaleSize}
                onUpdateRadius={handleUpdateRadius}
                onUpdateVoiceAxis={handleUpdateVoiceAxis}
                onUpdateTone={handleUpdateTone}
                onResolveQuestion={handleResolveQuestion}
                onUploadLogo={handleUploadLogo}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
