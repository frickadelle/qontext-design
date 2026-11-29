import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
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
import { applyPhotoRefState, type PhotoRefState } from '../../lib/visualContextState';
import { renderBrandBookHtml, resolveVoiceSignals } from '../../lib/brandExports';
import { recolorMonochromeSvg, svgToDataUri } from '../../lib/logoAsset';
import {
  refineBrandProfileWithGemini,
} from '../../lib/onboardingAgent';
import {
  flattenTreeNodes,
  searchBrandRag,
  serializeBrandToMarkdown,
} from '../../lib/onboardingRag';
import type {
  BrandLogoAsset,
  BrandQuestion,
  BrandReadinessGap,
  BrandSystemProfile,
  BrandTreeNode,
} from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BrandSpecimenRoot } from './BrandSpecimenRoot';

const BrandFolderPanel = lazy(() =>
  import('./BrandFolderPanel').then((m) => ({ default: m.BrandFolderPanel }))
);
const BrandArtifactsExplorer = lazy(() =>
  import('./BrandArtifactsExplorer').then((m) => ({ default: m.BrandArtifactsExplorer }))
);
const OnboardingIntake = lazy(() =>
  import('./OnboardingIntake').then((m) => ({ default: m.OnboardingIntake }))
);

const CLEAN_BRANDBOOK_PATH = '/__v2/brandbook';
const CLEAN_SETUP_PATH = '/__v2/setup';

interface OnboardingViewProps {
  workspaceId: string;
  brands?: BrandSummary[];
  onSelectWorkspace?: (workspaceId: string) => void;
  onPublishToContext: (fileName: string, markdown: string) => void;
}

export default function OnboardingView({
  workspaceId,
  brands = [],
  onSelectWorkspace,
  onPublishToContext,
}: OnboardingViewProps) {
  const [mode, setMode] = useState<'hub' | 'import'>('hub');
  const [profile, setProfile] = useState<BrandSystemProfile>(
    SAMPLE_BRAND_PROFILES['existing-brand']
  );
  const [selectedPath, setSelectedPath] = useState<string>('/');
  const [logoMode, setLogoMode] = useState<'dark' | 'light'>('dark');
  const [statusText, setStatusText] = useState<string | null>(null);
  const [openCodeId, setOpenCodeId] = useState<string | null>(null);

  const [isRefining, setIsRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load persisted brand profile for the active workspace (falls back cleanly to FINN preset).
  useEffect(() => {
    let active = true;
    setError(null);
    setStatusText('Loading brand…');
    void fetchBrandProfile(workspaceId).then((loaded) => {
      if (!active) return;
      if (loaded) {
        setProfile(loaded);
        setLogoMode(loaded.logos?.onLight && !loaded.logos?.onDark ? 'light' : 'dark');
        setSelectedPath('/');
        setMode('hub');
      } else if (workspaceId === 'finn') {
        setProfile(SAMPLE_BRAND_PROFILES['existing-brand']);
        setLogoMode('dark');
        setSelectedPath('/');
      }
      setStatusText(null);
    });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const { master, subLayers } = profile;
  const flatNodes = useMemo(() => flattenTreeNodes(profile.contextTree), [profile.contextTree]);
  const selectedNode = flatNodes.find((n) => n.path === selectedPath) ?? flatNodes[0];
  const isRoot = selectedNode.path === '/';

  const activeSub = useMemo(() => {
    if (isRoot) return undefined;
    return subLayers.find(
      (s) => s.treePath === selectedNode.path || selectedNode.path.startsWith(`${s.treePath}/`)
    );
  }, [isRoot, subLayers, selectedNode.path]);

  const scopedAssets = useMemo(
    () => searchBrandRag(profile, { query: '', treePath: selectedNode.path, category: 'all' }),
    [profile, selectedNode.path]
  );

  const activeGap = useMemo(
    () =>
      master.gaps.find((g) =>
        isRoot
          ? g.targetPath === '/'
          : g.targetPath === selectedNode.path || selectedNode.path.startsWith(`${g.targetPath}/`)
      ),
    [master.gaps, isRoot, selectedNode.path]
  );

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

  const handleCompleteImport = (extracted: BrandSystemProfile) => {
    setError(null);
    setProfile(extracted);
    if (extracted.logos?.onLight && !extracted.logos?.onDark) {
      setLogoMode('light');
    } else {
      setLogoMode('dark');
    }
    setSelectedPath('/');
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

  const handleRefine = async (instruction: string) => {
    if (!instruction.trim() || isRefining) return;
    setError(null);
    setIsRefining(true);
    try {
      const updated = await refineBrandProfileWithGemini(profile, instruction);
      await persistProfile(updated, 'Updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update design system');
    } finally {
      setIsRefining(false);
    }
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
        nextTypo.push({ role: 'Heading', family, weight: '600', size: '36px', lineHeight: '1.15', sample: profile.master.brandName });
      }
    } else {
      const bodyIdx = nextTypo.findIndex((t) => /body/i.test(t.role));
      if (bodyIdx >= 0) {
        nextTypo[bodyIdx] = { ...nextTypo[bodyIdx], family };
      } else {
        nextTypo.push({ role: 'Body', family, weight: '400', size: '16px', lineHeight: '1.5', sample: profile.master.tagline });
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

  const renderFolderTree = (nodes: BrandTreeNode[]) =>
    nodes.map((node) => {
      const active = selectedPath === node.path;
      const hasGap = master.gaps.some((g) => g.targetPath === node.path && node.path !== '/');
      const Icon = active ? FolderOpen : Folder;
      return (
        <div key={node.id}>
          <button
            type="button"
            onClick={() => setSelectedPath(node.path)}
            className={`w-full h-8 px-2 rounded-[8px] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] ${
              active
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
              <span className="text-[14px] truncate">{node.label}</span>
            </span>
            {hasGap && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] shrink-0" title="Open rule gap" />
            )}
          </button>
          {node.children && node.children.length > 0 && (
            <div className="ml-3 pl-2 mt-1 space-y-1 border-l border-[var(--border)]">
              {renderFolderTree(node.children)}
            </div>
          )}
        </div>
      );
    });

  const isCleanBrandbook = selectedPath === CLEAN_BRANDBOOK_PATH;
  const isCleanSetup = selectedPath === CLEAN_SETUP_PATH;

  return (
    <div className="flex-1 flex min-w-0 h-full bg-[var(--background)]">
      <aside className="hidden lg:flex lg:w-[220px] xl:w-[240px] shrink-0 bg-[var(--surface-subtle)] border-r border-[var(--border)] flex-col p-4 gap-6 select-none">
        <div className="flex items-baseline justify-between px-2">
          <span className="text-[12px] leading-[16px] text-[var(--muted-foreground)]">Folders</span>
          <span className="font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)] tabular-nums">
            {flatNodes.length + 2}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto space-y-1" aria-label="Brand folders">
          {renderFolderTree(profile.contextTree)}

          <div className="pt-4 mt-4 border-t border-[var(--border)] space-y-1">
            <div className="px-2 pb-1 text-[11px] font-mono-code text-[var(--muted-foreground)]">
              Clean v2 (Compare)
            </div>
            {[
              { path: CLEAN_BRANDBOOK_PATH, label: 'Brandbook', icon: BookOpen },
              { path: CLEAN_SETUP_PATH, label: 'Setup Instructions', icon: Terminal },
            ].map((item) => {
              const active = selectedPath === item.path;
              const ItemIcon = item.icon;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => setSelectedPath(item.path)}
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
          {brands.length > 1 && onSelectWorkspace && (
            <select
              aria-label="Select brand extract"
              value={workspaceId}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="h-7 max-w-[150px] px-2 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[12px] text-[var(--foreground)] shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.brandName}
                </option>
              ))}
            </select>
          )}
          <div className="flex-1 flex items-center gap-1 overflow-x-auto min-w-0">
            {[
              ...flatNodes.map((n) => ({ id: n.id, path: n.path, label: n.label })),
              { id: 'v2-brandbook', path: CLEAN_BRANDBOOK_PATH, label: 'Brandbook (v2)' },
              { id: 'v2-setup', path: CLEAN_SETUP_PATH, label: 'Setup Instructions' },
            ].map((node) => {
              const active = selectedPath === node.path;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedPath(node.path)}
                  className={`h-7 px-2.5 rounded-[6px] text-[12px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {node.label}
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
          <div className="max-w-[1040px] mx-auto">
            <header className="flex flex-wrap items-baseline justify-between gap-4 pb-6 mb-8 border-b border-[var(--border)]">
              <div className="flex items-baseline gap-3 flex-wrap">
                <h1 className="text-[24px] leading-[28px] font-medium text-[var(--foreground)]">
                  {isCleanBrandbook
                    ? `${master.brandName} · Brandbook`
                    : isCleanSetup
                      ? 'Setup Instructions'
                      : isRoot
                        ? master.brandName
                        : selectedNode.label}
                </h1>
                <span className="font-mono-code text-[12px] leading-[16px] text-[var(--muted-foreground)]">
                  {statusText ??
                    (isCleanBrandbook
                      ? `/api/brands/${brandSlug}`
                      : isCleanSetup
                        ? `${brandSlug} · agent setup`
                        : isRoot
                          ? `/api/brands/${brandSlug}`
                          : selectedNode.path)}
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

            {isCleanSetup ? (
              <Suspense fallback={<div className="h-64 rounded-[12px] bg-[var(--card)] border border-[rgba(237,237,237,0.06)]" />}>
                <BrandArtifactsExplorer
                  profile={profile}
                  onCopy={copyText}
                  onPublishFile={(filename, content) => {
                    onPublishToContext(filename, content);
                    flashStatus(`Saved /design-system/${filename} to Context`);
                  }}
                />
              </Suspense>
            ) : isCleanBrandbook ? (
              <BrandSpecimenRoot
                profile={profile}
                variant="clean"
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
            ) : isRoot ? (
              <BrandSpecimenRoot
                profile={profile}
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
            ) : (
              <Suspense fallback={<div className="h-64 rounded-[12px] bg-[var(--card)] border border-[rgba(237,237,237,0.06)]" />}>
                <BrandFolderPanel
                  activeSub={activeSub}
                  activeGap={activeGap}
                  scopedAssets={scopedAssets}
                  openCodeId={openCodeId}
                  isRefining={isRefining}
                  onToggleCode={setOpenCodeId}
                  onCopy={copyText}
                  onDeriveGap={(gap: BrandReadinessGap) =>
                    void handleRefine(
                      `Resolve gap "${gap.title}" at "${gap.targetPath}": ${gap.suggestion}. Add concrete overrides and one asset, then remove this gap.`
                    )
                  }
                />
              </Suspense>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
