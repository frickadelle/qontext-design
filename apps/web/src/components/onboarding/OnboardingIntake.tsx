import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../../data/onboardingPresets';
import {
  convertExtractedToProfile,
  extractBrandFromFigma,
  extractBrandFromPdf,
  extractBrandFromTokensJson,
  extractBrandFromUrl,
  isFigmaUrl,
} from '../../lib/brandApi';
import {
  fetchGeminiStatus,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../../lib/gemini';
import { readFileAsOnboardingAsset, runOnboardingExtraction } from '../../lib/onboardingAgent';
import type {
  BrandSystemProfile,
  UploadedOnboardingAsset,
} from '../../types/brandSystem';
import { QButton } from '../QButton';
import { ColorPaletteStepCard } from './ColorPaletteStepCard';
import { LivePreviewReadyCard } from './LivePreviewReadyCard';
import { LogoSvgStepCard } from './LogoSvgStepCard';
import { CrawlProgressCard, UrlEntryCard } from './OnboardingStepCards';
import {
  buildCrawledStagesFromPages,
  buildPendingCrawlStages,
  type CrawlStage,
  extractDisplayDomain,
  normalizeWebsiteUrl,
} from './onboardingFlowUtils';

type FlowStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: { id: FlowStep; label: string }[] = [
  { id: 1, label: '1. URL' },
  { id: 2, label: '2. Crawl' },
  { id: 3, label: '3. Colors' },
  { id: 4, label: '4. Logo' },
  { id: 5, label: '5. Preview' },
];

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
  const [uploads, setUploads] = useState<UploadedOnboardingAsset[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showKeyInput, setShowKeyInput] = useState(false);
  const [serverGeminiReady, setServerGeminiReady] = useState(false);
  const [keyDraft, setKeyDraft] = useState(() => (hasEnvGeminiKey() ? '' : getGeminiApiKey()));

  const [stages, setStages] = useState<CrawlStage[]>([]);
  const [stageIdx, setStageIdx] = useState(0);
  const [stagePhase, setStagePhase] = useState<'running' | 'done'>('running');
  const [crawlComplete, setCrawlComplete] = useState(false);

  const [profile, setProfile] = useState<BrandSystemProfile | null>(null);
  const [convertedByF13, setConvertedByF13] = useState(false);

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
  const domain = extractDisplayDomain(urlInput || profile?.master.brandName || 'brand');

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    const added: UploadedOnboardingAsset[] = [];
    for (const file of Array.from(fileList)) {
      try {
        added.push(await readFileAsOnboardingAsset(file));
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `Could not read ${file.name}`);
      }
    }
    if (added.length > 0) setUploads((prev) => [...prev, ...added]);
  };

  const handleStartIntentPreset = (vibe: 'minimal' | 'warm' | 'bold') => {
    const vibeDescriptions = {
      minimal: 'Minimal technical dark-first product design system with crisp geometry and focused accent.',
      warm: 'Warm editorial brand design system with tactile paper canvas, serif or humanist typography, and calm warmth.',
      bold: 'Bold consumer brand design system with high-clarity light surfaces, decisive primary CTA, and approachable voice.',
    };
    if (hasAnyKey) {
      const combinedNotes = [
        intentBrief.trim(),
        `Creative direction: ${vibeDescriptions[vibe]}`,
        'Create Master DNA plus tailored sub-layers for /customer-web, /internal-tooling (compact 28-32px controls), and /social.',
      ]
        .filter(Boolean)
        .join('\n');
      setIntentBrief(combinedNotes);
      const currentRun = ++runIdRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setProfile(null);
      setConvertedByF13(false);
      setStages([
        { id: 'intent-1', runningLabel: 'Synthesizing brand DNA from brief', doneLabel: 'Synthesized brand DNA', phase: 'running' },
        { id: 'intent-2', runningLabel: 'Deriving Master & channel sub-layers', doneLabel: 'Derived channel sub-layers', phase: 'running' },
      ]);
      setStageIdx(0);
      setStagePhase('running');
      setCrawlComplete(false);
      setStep(2);
      void runOnboardingExtraction({
        track: 'intent-starter',
        brandName: intentBrief.trim().split(/[\n.,]/)[0]?.slice(0, 28) || '',
        urls: '',
        intentNotes: combinedNotes,
        discovery: { touchpoints: ['Customer Web', 'Internal Tooling', 'Social'], missingSurfaces: '' },
        uploads: [],
        skipUrlExtract: true,
        signal: controller.signal,
      })
        .then((synthesized) => {
          if (runIdRef.current !== currentRun) return;
          setProfile(synthesized);
        })
        .catch(() => {
          if (runIdRef.current !== currentRun) return;
          const base = SAMPLE_BRAND_PROFILES['intent-starter'];
          setProfile({
            ...base,
            id: `starter-${vibe}`,
            master: {
              ...base.master,
              brandName: intentBrief.trim() ? intentBrief.trim().slice(0, 28) : base.master.brandName,
            },
          });
        });
      return;
    }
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
    const starter: BrandSystemProfile = {
      ...base,
      id: `starter-${vibe}`,
      master: {
        ...base.master,
        brandName: intentBrief.trim() ? intentBrief.trim().slice(0, 28) : base.master.brandName,
        colors: paletteMap[vibe],
      },
    };
    setError(null);
    setConvertedByF13(false);
    setProfile(starter);
    setCrawlComplete(true);
    setStep(3);
  };

  const handleStartExtraction = async (overrideUrl?: string) => {
    const activeRawUrl = (overrideUrl ?? urlInput).trim();
    if (overrideUrl !== undefined) setUrlInput(overrideUrl);

    const normalized = normalizeWebsiteUrl(activeRawUrl);
    if (!normalized && uploads.length === 0 && !intentBrief.trim()) {
      setError('Enter a website URL (e.g. finn.com), attach brand files, or start from a brief.');
      return;
    }

    const currentRun = ++runIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const activeDomain = extractDisplayDomain(activeRawUrl || 'brand');

    setError(null);
    setProfile(null);
    setConvertedByF13(false);
    setStages(buildPendingCrawlStages(activeDomain));
    setStageIdx(0);
    setStagePhase('running');
    setCrawlComplete(false);
    setStep(2);

    try {
      let resultProfile: BrandSystemProfile | null = null;
      let crawledPages: Array<{ url?: string; status?: string }> | undefined;
      let alreadyTriedUrlExtract = false;

      if (isFigmaUrl(activeRawUrl)) {
        const rawExtracted = await extractBrandFromFigma(activeRawUrl, figmaToken);
        if (runIdRef.current !== currentRun) return;
        resultProfile = await convertExtractedToProfile(rawExtracted, { signal: controller.signal });
      } else if (!normalized && uploads.length === 1 && uploads[0].name.toLowerCase().endsWith('.json') && uploads[0].textContent) {
        const parsedTokens = JSON.parse(uploads[0].textContent) as Record<string, unknown>;
        const rawExtracted = await extractBrandFromTokensJson(parsedTokens, {
          brandName: uploads[0].name.replace(/\.json$/i, ''),
          sourceName: uploads[0].name,
        });
        if (runIdRef.current !== currentRun) return;
        resultProfile = await convertExtractedToProfile(rawExtracted, { signal: controller.signal });
      } else if (
        !normalized &&
        uploads.length === 1 &&
        (uploads[0].mimeType.includes('pdf') || uploads[0].name.toLowerCase().endsWith('.pdf')) &&
        (uploads[0].base64Data || uploads[0].rawFile)
      ) {
        const pdfUpload = uploads[0];
        const rawExtracted = await extractBrandFromPdf({
          pdfBase64: pdfUpload.base64Data,
          file: pdfUpload.rawFile,
          brandName: pdfUpload.name.replace(/\.pdf$/i, ''),
          sourceName: pdfUpload.name,
          signal: controller.signal,
        });
        if (runIdRef.current !== currentRun) return;
        resultProfile = await convertExtractedToProfile(rawExtracted, { signal: controller.signal });
      } else if (normalized && uploads.length === 0 && !intentBrief.trim()) {
        alreadyTriedUrlExtract = true;
        const rawExtracted = await extractBrandFromUrl(normalized, { signal: controller.signal });
        if (runIdRef.current !== currentRun) return;
        if (rawExtracted) {
          if (Array.isArray(rawExtracted.pagesCrawled)) {
            crawledPages = rawExtracted.pagesCrawled as Array<{ url?: string; status?: string }>;
          }
          resultProfile = await convertExtractedToProfile(rawExtracted, { signal: controller.signal });
        }
      }

      if (!resultProfile) {
        setStages((prev) => [
          ...prev.slice(0, -1),
          {
            id: 'fallback-infer',
            runningLabel: `Direct crawl timed out — inferring ${activeDomain} brand signals`,
            doneLabel: `Inferred ${activeDomain} brand profile`,
            phase: 'running',
          },
        ]);
        resultProfile = await runOnboardingExtraction({
          track: uploads.length > 0 ? 'scattered-assets' : normalized ? 'existing-brand' : 'intent-starter',
          brandName: '',
          urls: normalized ?? '',
          intentNotes: intentBrief,
          discovery: { touchpoints: [], missingSurfaces: '' },
          uploads,
          skipUrlExtract: alreadyTriedUrlExtract,
          signal: controller.signal,
        });
      }

      if (runIdRef.current !== currentRun) return;

      if (crawledPages && crawledPages.length > 0) {
        const realStages = buildCrawledStagesFromPages(activeDomain, crawledPages);
        setStages(realStages);
        setStageIdx((prev) => Math.min(prev, realStages.length - 1));
      }

      // Keep the backend's canonical extracted logo (native SVG or original crisp raster) untouched.
      setProfile(resultProfile);
    } catch (err) {
      if (runIdRef.current !== currentRun || controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setError(
        msg === 'NO_API_KEY'
          ? `Could not extract ${activeDomain} (site may block crawlers or timed out) and no Gemini API key is configured. Add a key above, attach a PDF/screenshot, or try a starter direction.`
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
  const initCommand = `curl -fsSL ${origin}/api/agent-kit/install.sh | sh -s -- --source ${origin}/api/brands/${brandSlug}`;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#141415] overflow-hidden">
      <header className="h-12 px-3 sm:px-5 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 whitespace-nowrap">
          <button
            type="button"
            onClick={onBack}
            className="h-7 inline-flex items-center gap-1.5 text-[13px] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span>Back</span>
          </button>
          <span className="text-[rgba(237,237,237,0.14)] shrink-0">/</span>
          <span className="text-[13px] font-medium text-[#ededed] truncate">Import brand</span>
          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums shrink-0">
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
                      ? 'bg-[#232325] text-[#ededed] border border-[rgba(237,237,237,0.08)]'
                      : reachable
                        ? 'text-[#85858b] hover:text-[#ededed] cursor-pointer'
                        : 'text-[#85858b]/40 cursor-default'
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
              className="h-7 inline-flex items-center gap-1.5 text-[12px] px-2.5 rounded-[6px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
              <span className={`w-1.5 h-1.5 rounded-full ${hasAnyKey ? 'bg-[#4cc38a]' : 'bg-[#e5a93c]'}`} />
            </button>
          )}
        </div>
      </header>

      <div className="q-onboarding-dither flex-1 overflow-y-auto flex items-start sm:items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className="q-onboarding-halo" aria-hidden="true" />
        <div className="relative z-10 w-full max-w-[540px] space-y-4">
          {showKeyInput && !envKeyPresent && (
            <div className="flex items-center gap-2 rounded-[10px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] p-2.5">
              <input
                type="password"
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder="Optional Gemini API key (for PDFs)"
                className="flex-1 h-8 px-2.5 rounded-[6px] bg-[#141415] border border-[rgba(237,237,237,0.12)] text-[13px] text-[#ededed] placeholder:text-[#85858b] outline-none"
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

          {step === 1 && (
            <UrlEntryCard
              urlInput={urlInput}
              onChangeUrl={setUrlInput}
              figmaToken={figmaToken}
              onChangeFigmaToken={setFigmaToken}
              intentBrief={intentBrief}
              onChangeIntentBrief={setIntentBrief}
              uploads={uploads}
              onSelectFiles={(files) => void handleFiles(files)}
              onRemoveUpload={(id) => setUploads((prev) => prev.filter((u) => u.id !== id))}
              error={uploadError || error}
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
              onChangeColors={(colors) =>
                setProfile({ ...profile, master: { ...profile.master, colors } })
              }
              onBack={() => setStep(1)}
              onContinue={() => setStep(4)}
            />
          )}

          {step === 4 && profile && (
            <LogoSvgStepCard
              profile={profile}
              domain={domain}
              convertedByF13={convertedByF13}
              onUpdateLogo={(logos) => {
                setConvertedByF13(false);
                setProfile({
                  ...profile,
                  logos: {
                    ...profile.logos,
                    ...logos,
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
              convertedByF13={convertedByF13}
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
