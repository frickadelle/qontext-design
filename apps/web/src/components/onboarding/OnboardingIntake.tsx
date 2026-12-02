import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../../data/onboardingPresets';
import {
  type BotProtectionInfo,
  extractBrandFromFigma,
  extractBrandFromPdf,
  extractBrandFromTokensJson,
  extractBrandFromUrl,
  isFigmaUrl,
  saveBrandProfile,
  uploadBrandSources,
} from '../../lib/brandApi';
import {
  fetchGeminiStatus,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../../lib/gemini';
import { runOnboardingExtraction } from '../../lib/onboardingAgent';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { BotProtectionRecoveryCard } from './BotProtectionRecoveryCard';
import { ColorPaletteStepCard } from './ColorPaletteStepCard';
import { LivePreviewReadyCard } from './LivePreviewReadyCard';
import { LogoSvgStepCard } from './LogoSvgStepCard';
import type { LogoCandidate } from './logoCandidates';
import {
  CrawlProgressCard,
  type OnboardingDumpFile,
  type StarterPresetSelection,
  UrlEntryCard,
} from './OnboardingStepCards';
import {
  buildCrawledStagesFromPages,
  buildPendingCrawlStages,
  type CrawlStage,
  extractDisplayDomain,
  normalizeWebsiteUrl,
} from './onboardingFlowUtils';

type FlowStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: { id: FlowStep; label: string }[] = [
  { id: 1, label: '1. Import' },
  { id: 2, label: '2. Extract' },
  { id: 3, label: '3. Colors' },
  { id: 4, label: '4. Logo' },
  { id: 5, label: '5. Preview' },
];

function deriveBrandNameFromDomain(rawUrl: string): string {
  const host = extractDisplayDomain(rawUrl).replace(/\.[a-z]{2,}(?:\.[a-z]{2,})?$/i, '');
  const words = host
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words.join(' ').slice(0, 36) || 'Brand';
}

function deriveBrandNameFromFiles(files: File[], intentBrief: string, domainHint?: string): string {
  if (domainHint && domainHint.trim()) {
    return deriveBrandNameFromDomain(domainHint);
  }
  const first = files[0];
  if (first) {
    const rel = (first as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const folder = rel.includes('/') ? rel.split('/')[0] : '';
    const raw = folder || first.name.replace(/\.[a-z0-9]+$/i, '');
    const cleaned = raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 2) return cleaned.slice(0, 36);
  }
  if (intentBrief.trim()) return intentBrief.trim().slice(0, 32);
  return 'Brand Dump';
}

function buildBlankDumpProfile(brandName: string, files: File[]): BrandSystemProfile {
  const base = SAMPLE_BRAND_PROFILES['intent-starter'];
  const slug =
    brandName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `brand-${Date.now()}`;
  return {
    ...structuredClone(base),
    id: `${slug}-${Date.now().toString(36).slice(-4)}`,
    sourceSummary: files.slice(0, 3).map((f) => f.name).join(' · ') || 'Brand dump',
    master: {
      ...structuredClone(base.master),
      brandName,
      tagline: `Brand system extracted from ${files.length} uploaded ${files.length === 1 ? 'file' : 'files'}.`,
      colors: [],
      typography: [],
    },
    logos: {},
    images: [],
    fontStylesheetUrls: [],
    visualGuidelines: [],
  };
}

interface OnboardingIntakeProps {
  initialUrl?: string;
  onCompleteProfile: (profile: BrandSystemProfile) => Promise<void> | void;
  onBack: () => void;
}

export function OnboardingIntake({
  initialUrl = '',
  onCompleteProfile,
  onBack,
}: OnboardingIntakeProps) {
  const runIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const [step, setStep] = useState<FlowStep>(1);
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [figmaToken, setFigmaToken] = useState('');
  const [intentBrief, setIntentBrief] = useState('');
  const [dumpFiles, setDumpFiles] = useState<OnboardingDumpFile[]>([]);
  const [blockedInfo, setBlockedInfo] = useState<BotProtectionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showKeyInput, setShowKeyInput] = useState(false);
  const [serverGeminiReady, setServerGeminiReady] = useState(false);
  const [keyDraft, setKeyDraft] = useState(() => (hasEnvGeminiKey() ? '' : getGeminiApiKey()));

  const [stages, setStages] = useState<CrawlStage[]>([]);
  const [stageIdx, setStageIdx] = useState(0);
  const [stagePhase, setStagePhase] = useState<'running' | 'done'>('running');
  const [crawlComplete, setCrawlComplete] = useState(false);

  const [profile, setProfile] = useState<BrandSystemProfile | null>(null);
  const [logoCandidates, setLogoCandidates] = useState<LogoCandidate[]>([]);
  const lastSavedStep5KeyRef = useRef<string | null>(null);

  // Auto-persist the brand profile when entering Step 5 so the displayed
  // Hosted MCP URL and CLI install command work immediately before clicking "Open brand hub".
  useEffect(() => {
    if (step !== 5 || !profile) return;
    const syncKey = JSON.stringify({
      id: profile.id,
      brandName: profile.master.brandName,
      colors: profile.master.colors,
      logos: {
        dark: Boolean(profile.logos?.onDark?.svgMarkup || profile.logos?.onDark?.imageUrl || profile.logos?.onDark?.dataUri),
        light: Boolean(profile.logos?.onLight?.svgMarkup || profile.logos?.onLight?.imageUrl || profile.logos?.onLight?.dataUri),
      },
    });
    if (lastSavedStep5KeyRef.current === syncKey) return;
    lastSavedStep5KeyRef.current = syncKey;
    let active = true;
    void saveBrandProfile(profile).then((saved) => {
      if (!active || !saved?.profile) return;
      setProfile((prev) => {
        if (!prev) return saved.profile;
        const nextId =
          saved.profile.id && saved.profile.id !== prev.id ? saved.profile.id : prev.id;
        const toneUpdated =
          prev.master.intent.toneStatus === 'extracting' &&
          saved.profile.master.intent.toneStatus !== 'extracting';
        if (nextId === prev.id && !toneUpdated) return prev;
        return {
          ...prev,
          id: nextId,
          master: {
            ...prev.master,
            ...(toneUpdated ? { intent: saved.profile.master.intent } : {}),
          },
        };
      });
    });
    return () => {
      active = false;
    };
  }, [step, profile]);

  useEffect(() => {
    let active = true;
    void fetchGeminiStatus().then((status) => {
      if (active && status.configured) setServerGeminiReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (step !== 2 || crawlComplete || stages.length === 0) return;

    const delay = stagePhase === 'running' ? 1150 : 480;
    const timer = window.setTimeout(() => {
      if (profile) {
        if (stagePhase === 'running') {
          setStagePhase('done');
        } else if (stageIdx < stages.length - 1) {
          setStageIdx((i) => i + 1);
          setStagePhase('running');
        } else {
          setCrawlComplete(true);
        }
        return;
      }

      if (stageIdx < stages.length - 1) {
        if (stagePhase === 'running') {
          setStagePhase('done');
        } else {
          setStageIdx((i) => i + 1);
          setStagePhase('running');
        }
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [step, crawlComplete, stages.length, stageIdx, stagePhase, profile]);

  const envKeyPresent = hasEnvGeminiKey() || serverGeminiReady;
  const hasAnyKey = envKeyPresent || Boolean(getGeminiApiKey());
  const domain = extractDisplayDomain(
    urlInput || profile?.master.brandName || (dumpFiles[0]?.file.name.replace(/\.[a-z0-9]+$/i, '') ?? 'brand')
  );

  const handleAddFiles = (incoming: File[]) => {
    if (incoming.length === 0) return;
    setError(null);
    const items: OnboardingDumpFile[] = incoming.map((file) => ({
      id: `dump-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
    }));
    setDumpFiles((prev) => [...prev, ...items].slice(0, 100));
  };

  const handleStartIntentPreset = ({ brandName, vibe, skipToHub }: StarterPresetSelection) => {
    const base = SAMPLE_BRAND_PROFILES['intent-starter'];
    const paletteMap = {
      minimal: [
        { name: 'Primary', role: 'primary', hex: '#412BCF', usage: 'Focused primary actions' },
        { name: 'Canvas', role: 'background', hex: '#141415', usage: 'Dark UI shell' },
        { name: 'Surface', role: 'surface', hex: '#19191B', usage: 'Cards and panels' },
        { name: 'Ink', role: 'foreground', hex: '#EDEDED', usage: 'Primary text' },
      ],
      warm: [
        { name: 'Primary', role: 'primary', hex: '#C2410C', usage: 'Editorial CTA accent' },
        { name: 'Paper', role: 'background', hex: '#FAF8F5', usage: 'Warm light canvas' },
        { name: 'Surface', role: 'surface', hex: '#FFFFFF', usage: 'Elevated cards' },
        { name: 'Ink', role: 'foreground', hex: '#1C1917', usage: 'Primary typography' },
      ],
      bold: [
        { name: 'Primary', role: 'primary', hex: '#0072EA', usage: 'High-clarity CTA' },
        { name: 'Canvas', role: 'background', hex: '#FAFAFA', usage: 'Clean consumer surface' },
        { name: 'Success', role: 'accent', hex: '#26BC58', usage: 'Positive states' },
        { name: 'Ink', role: 'foreground', hex: '#1A1A1A', usage: 'Headlines & body' },
      ],
    };
    const resolvedName = (brandName || intentBrief).trim().slice(0, 36) || base.master.brandName;
    const customSlug = (brandName || intentBrief)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const starter: BrandSystemProfile = {
      ...structuredClone(base),
      id: customSlug || `starter-${vibe}`,
      master: {
        ...structuredClone(base.master),
        brandName: resolvedName,
        colors: paletteMap[vibe],
      },
    };
    setError(null);
    setProfile(starter);
    setCrawlComplete(true);
    if (skipToHub) {
      void onCompleteProfile(starter);
      return;
    }
    setStep(3);
  };

  const handleUpdateDraftTypography = (role: 'heading' | 'body', family: string) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const nextTypo = [...prev.master.typography];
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
            sample: prev.master.brandName,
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
            sample: prev.master.tagline,
          });
        }
      }
      return { ...prev, master: { ...prev.master, typography: nextTypo } };
    });
  };

  const handleStartExtraction = async (
    overrideUrl?: string,
    opts: { filesOverride?: File[]; skipUrlCrawl?: boolean; domainHint?: string } = {}
  ) => {
    const activeRawUrl = opts.skipUrlCrawl ? '' : (overrideUrl ?? urlInput).trim();
    if (overrideUrl !== undefined) setUrlInput(overrideUrl);

    const rawFiles = opts.filesOverride ?? dumpFiles.map((d) => d.file);
    const normalized = normalizeWebsiteUrl(activeRawUrl);
    if (!normalized && rawFiles.length === 0 && !intentBrief.trim()) {
      setError('Enter a website or Figma URL, drop brand files below, or start with "No website yet?".');
      return;
    }

    const currentRun = ++runIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const activeDomain = extractDisplayDomain(
      opts.domainHint || activeRawUrl || (rawFiles.length > 0 ? deriveBrandNameFromFiles(rawFiles, intentBrief) : 'brand')
    );

    setError(null);
    setBlockedInfo(null);
    setProfile(null);
    setLogoCandidates([]);
    setStages(
      rawFiles.length > 0 && !normalized
        ? [
            {
              id: 'ingest-dump',
              runningLabel: `Extracting ${rawFiles.length} ${rawFiles.length === 1 ? 'file' : 'files'} (${activeDomain})`,
              doneLabel: `Processed ${rawFiles.length} brand ${rawFiles.length === 1 ? 'file' : 'files'}`,
              phase: 'running',
            },
            {
              id: 'index-rag',
              runningLabel: 'Building tokens, visual clusters & Brand RAG',
              doneLabel: 'Brand system ready',
              phase: 'running',
            },
          ]
        : buildPendingCrawlStages(activeDomain)
    );
    setStageIdx(0);
    setStagePhase('running');
    setCrawlComplete(false);
    setStep(2);

    try {
      let resultProfile: BrandSystemProfile | null = null;
      let crawledPages: Array<{ url?: string; status?: string }> | undefined;
      let filesAlreadyIngested = false;

      if (isFigmaUrl(activeRawUrl)) {
        resultProfile = await extractBrandFromFigma(activeRawUrl, figmaToken, { signal: controller.signal });
      } else if (!normalized && rawFiles.length === 1 && rawFiles[0].name.toLowerCase().endsWith('.json')) {
        const parsedTokens = JSON.parse(await rawFiles[0].text()) as Record<string, unknown>;
        resultProfile = await extractBrandFromTokensJson(parsedTokens, {
          brandName: rawFiles[0].name.replace(/\.json$/i, ''),
          sourceName: rawFiles[0].name,
          signal: controller.signal,
        });
        filesAlreadyIngested = true;
      } else if (
        !normalized &&
        rawFiles.length === 1 &&
        (rawFiles[0].type.includes('pdf') || rawFiles[0].name.toLowerCase().endsWith('.pdf')) &&
        rawFiles[0].size <= 15 * 1024 * 1024
      ) {
        resultProfile = await extractBrandFromPdf({
          file: rawFiles[0],
          brandName: rawFiles[0].name.replace(/\.pdf$/i, ''),
          sourceName: rawFiles[0].name,
          signal: controller.signal,
        });
        filesAlreadyIngested = true;
      } else if (normalized) {
        const extracted = await extractBrandFromUrl(normalized, { signal: controller.signal });
        if (runIdRef.current !== currentRun) return;
        if (extracted?.blockedByBotProtection?.detected && rawFiles.length === 0) {
          setBlockedInfo(extracted.blockedByBotProtection);
          setStep(1);
          return;
        }
        if (extracted) {
          if (Array.isArray(extracted.pagesCrawled)) {
            crawledPages = extracted.pagesCrawled;
          }
          resultProfile = extracted.profile ?? null;
          setLogoCandidates((extracted.logos?.all ?? []) as LogoCandidate[]);
        }
      }

      // Universal Brand Dump ingestion: runs for file-only dumps (.fig, ZIP, folder, HTML, PPTX/DOCX,
      // photos, fonts, SVGs, multi-file) AND enriches URL/Figma extracts with attached files in one flow.
      if (rawFiles.length > 0 && !filesAlreadyIngested) {
        let baseProfile = resultProfile;
        if (!baseProfile) {
          const brandName = deriveBrandNameFromFiles(rawFiles, intentBrief, opts.domainHint);
          const blank = buildBlankDumpProfile(brandName, rawFiles);
          const savedBlank = await saveBrandProfile(blank);
          baseProfile = savedBlank?.profile ?? blank;
        }
        if (runIdRef.current !== currentRun) return;

        setStages((prev) => [
          ...prev.slice(0, -1),
          {
            id: 'dump-sources',
            runningLabel: `Ingesting ${rawFiles.length} ${rawFiles.length === 1 ? 'file' : 'files'} into brand dump`,
            doneLabel: `Ingested ${rawFiles.length} brand ${rawFiles.length === 1 ? 'file' : 'files'}`,
            phase: 'running',
          },
        ]);

        const dumpRes = await uploadBrandSources(baseProfile.id, {
          files: rawFiles,
          notes: intentBrief.trim() || undefined,
        });
        if (runIdRef.current !== currentRun) return;

        const nextProfile = dumpRes.profile;
        if (nextProfile.master.colors.length === 0) {
          nextProfile.master.colors = structuredClone(SAMPLE_BRAND_PROFILES['intent-starter'].master.colors);
        }
        resultProfile = nextProfile;
      }

      if (!resultProfile) {
        setStages((prev) => [
          ...prev.slice(0, -1),
          {
            id: 'synthesize-brand',
            runningLabel: `Synthesizing ${activeDomain} design system`,
            doneLabel: `Design system ready`,
            phase: 'running',
          },
        ]);
        resultProfile = await runOnboardingExtraction({
          track: normalized ? 'existing-brand' : 'intent-starter',
          brandName: '',
          urls: normalized ?? '',
          intentNotes: intentBrief,
          discovery: { touchpoints: [], missingSurfaces: '' },
          uploads: [],
          skipUrlExtract: Boolean(normalized),
          signal: controller.signal,
        });
      }

      if (runIdRef.current !== currentRun) return;

      if (crawledPages && crawledPages.length > 0) {
        const realStages = buildCrawledStagesFromPages(activeDomain, crawledPages);
        setStages(realStages);
        setStageIdx((prev) => Math.min(prev, realStages.length - 1));
      }

      setProfile(resultProfile);
    } catch (err) {
      if (runIdRef.current !== currentRun || controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setError(
        msg === 'NO_API_KEY'
          ? `Could not extract ${activeDomain} (site may block crawlers or timed out) and no Gemini API key is configured. Drop brand files below or try a starter direction.`
          : msg
      );
      setStep(1);
    }
  };

  const handleComplete = async () => {
    if (!profile) return;
    await onCompleteProfile(profile);
  };

  const activeStage = stages[Math.min(stageIdx, Math.max(0, stages.length - 1))];
  const liveLabel = crawlComplete
    ? `Finished extracting ${domain}`
    : activeStage
      ? stagePhase === 'done'
        ? activeStage.doneLabel
        : activeStage.runningLabel
      : `Crawling ${domain}`;
  const completedCount = crawlComplete
    ? stages.length
    : Math.min(stages.length, stageIdx + (stagePhase === 'done' ? 1 : 0));

  const brandSlug =
    (profile?.id || profile?.master.brandName || domain)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'brand';
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://qontext-core-333429242603.europe-west3.run.app';
  const mcpUrl = `${origin}/mcp/${encodeURIComponent(brandSlug)}`;
  const initCommand = `curl -fsSL ${origin}/api/agent-kit/install.sh | sh -s -- --source ${origin}/api/brands/${encodeURIComponent(brandSlug)}`;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--background)] overflow-hidden">
      <header className="h-12 px-3 sm:px-5 border-b border-[var(--border)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 whitespace-nowrap">
          <button
            type="button"
            onClick={onBack}
            className="h-7 inline-flex items-center gap-1.5 text-[13px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span>Back</span>
          </button>
          <span className="text-[rgba(237,237,237,0.14)] shrink-0">/</span>
          <span className="text-[13px] font-medium text-[var(--foreground)] truncate">Import brand</span>
          <span className="xl:hidden font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums shrink-0">
            {step} / {STEP_LABELS.length}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <nav className="hidden xl:inline-flex items-center gap-0.5" aria-label="Onboarding steps">
            {STEP_LABELS.map((item) => {
              const reachable = item.id === 1 || item.id <= step || Boolean(profile);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!reachable}
                  onClick={() => reachable && setStep(item.id)}
                  className={`h-6 px-2 rounded-[6px] font-mono-code text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                    step === item.id
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]'
                      : reachable
                        ? 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer'
                        : 'text-[var(--muted-foreground)]/40 cursor-default'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {!envKeyPresent && (
            <button
              type="button"
              onClick={() => setShowKeyInput((v) => !v)}
              className="h-7 inline-flex items-center gap-1.5 text-[12px] px-2.5 rounded-[6px] border border-[var(--border)] bg-[var(--card)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
              <span className={`w-1.5 h-1.5 rounded-full ${hasAnyKey ? 'bg-[#4cc38a]' : 'bg-[#e5a93c]'}`} />
            </button>
          )}
        </div>
      </header>

      <div className="q-onboarding-dither flex-1 overflow-y-auto flex items-start sm:items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className="q-onboarding-halo" aria-hidden="true" />
        <div className="relative z-10 w-full max-w-[580px] space-y-4">
          {showKeyInput && !envKeyPresent && (
            <div className="flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--card)] p-2.5">
              <input
                type="password"
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder="Optional Gemini API key (for Vision clusters)"
                className="flex-1 h-8 px-2.5 rounded-[6px] bg-[var(--background)] border border-[var(--input)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
              />
              <QButton
                variant="primary"
                size="sm"
                onClick={() => {
                  setStoredGeminiApiKey(keyDraft);
                  setShowKeyInput(false);
                }}
              >
                Save
              </QButton>
            </div>
          )}

          {step === 1 && blockedInfo && (
            <BotProtectionRecoveryCard
              domain={extractDisplayDomain(blockedInfo.url || urlInput)}
              info={blockedInfo}
              onUploadFiles={(incoming) => {
                const items: OnboardingDumpFile[] = incoming.map((file) => ({
                  id: `dump-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  file,
                }));
                setDumpFiles(items);
                void handleStartExtraction(undefined, {
                  filesOverride: incoming,
                  skipUrlCrawl: true,
                  domainHint: blockedInfo.url || urlInput,
                });
              }}
              onRetry={() => {
                const retryUrl = blockedInfo.url || urlInput;
                void handleStartExtraction(retryUrl);
              }}
              onBack={() => setBlockedInfo(null)}
            />
          )}

          {step === 1 && !blockedInfo && (
            <UrlEntryCard
              urlInput={urlInput}
              onChangeUrl={setUrlInput}
              figmaToken={figmaToken}
              onChangeFigmaToken={setFigmaToken}
              intentBrief={intentBrief}
              onChangeIntentBrief={setIntentBrief}
              files={dumpFiles}
              onAddFiles={handleAddFiles}
              onRemoveFile={(id) => setDumpFiles((prev) => prev.filter((f) => f.id !== id))}
              onClearFiles={() => setDumpFiles([])}
              error={error}
              onSubmit={(override) => void handleStartExtraction(override)}
              onStartIntentPreset={handleStartIntentPreset}
            />
          )}

          {step === 2 && (
            <CrawlProgressCard
              domain={domain}
              profile={profile}
              liveLabel={liveLabel}
              crawlComplete={crawlComplete}
              stepComplete={stagePhase === 'done'}
              completedCount={completedCount}
              totalCount={stages.length}
              onCancel={() => {
                runIdRef.current += 1;
                abortRef.current?.abort();
                setStep(1);
              }}
              onContinue={() => setStep(3)}
            />
          )}

          {step === 3 && profile && (
            <ColorPaletteStepCard
              brandName={profile.master.brandName}
              colors={profile.master.colors}
              typography={profile.master.typography}
              onChangeColors={(colors) =>
                setProfile({ ...profile, master: { ...profile.master, colors } })
              }
              onChangeTypography={handleUpdateDraftTypography}
              onBack={() => setStep(1)}
              onContinue={() => setStep(4)}
            />
          )}

          {step === 4 && profile && (
            <LogoSvgStepCard
              profile={profile}
              domain={domain}
              logoCandidates={logoCandidates}
              onUpdateLogos={(nextLogos) => {
                setProfile({
                  ...profile,
                  logos: {
                    ...profile.logos,
                    ...nextLogos,
                  },
                });
              }}
              onBack={() => setStep(3)}
              onContinue={() => setStep(5)}
            />
          )}

          {step === 5 && profile && (
            <LivePreviewReadyCard
              profile={profile}
              domain={domain}
              mcpUrl={mcpUrl}
              initCommand={initCommand}
              onBack={() => setStep(4)}
              onOpenHub={() => void handleComplete()}
            />
          )}
        </div>
      </div>
    </div>
  );
}
