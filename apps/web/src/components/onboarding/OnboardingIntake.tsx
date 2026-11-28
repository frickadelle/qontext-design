import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { convertExtractedToProfile, extractBrandFromUrl } from '../../lib/brandApi';
import { drawWithF13 } from '../../lib/f13';
import {
  fetchGeminiStatus,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../../lib/gemini';
import { readFileAsOnboardingAsset, runOnboardingExtraction } from '../../lib/onboardingAgent';
import type { BrandSystemProfile, UploadedOnboardingAsset } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { LogoSvgStepCard } from './LogoSvgStepCard';
import {
  CrawlProgressCard,
  ReadyStepCard,
  UrlEntryCard,
} from './OnboardingStepCards';
import {
  buildCrawledStagesFromPages,
  buildPendingCrawlStages,
  type CrawlStage,
  extractDisplayDomain,
  isRasterLogo,
  normalizeWebsiteUrl,
  tintMonochromeSvg,
} from './onboardingFlowUtils';

type FlowStep = 1 | 2 | 3 | 4;

const STEP_LABELS: { id: FlowStep; label: string }[] = [
  { id: 1, label: '1. URL' },
  { id: 2, label: '2. Crawl' },
  { id: 3, label: '3. Logo SVG' },
  { id: 4, label: '4. Ready' },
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

  const [step, setStep] = useState<FlowStep>(1);
  const [urlInput, setUrlInput] = useState(initialUrl);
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
  const domain = extractDisplayDomain(urlInput);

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

  const maybeVectorizeRasterLogo = async (
    nextProfile: BrandSystemProfile
  ): Promise<{ profile: BrandSystemProfile; viaF13: boolean }> => {
    const candidate = nextProfile.logos?.onLight ?? nextProfile.logos?.onDark ?? nextProfile.logos?.mark;
    if (!candidate || !isRasterLogo(candidate) || !candidate.dataUri) {
      return { profile: nextProfile, viaF13: false };
    }
    try {
      const f13Result = await drawWithF13({
        referenceImage: candidate.dataUri,
        prompt: `Convert the brand logo for ${nextProfile.master.brandName} into a crisp, minimal vector SVG on a transparent background preserving exact typography and proportions.`,
      });
      return {
        viaF13: true,
        profile: {
          ...nextProfile,
          logos: {
            ...nextProfile.logos,
            onDark: { surface: 'dark', svgMarkup: tintMonochromeSvg(f13Result.svg, '#ededed'), sourceUrl: candidate.sourceUrl },
            onLight: { surface: 'light', svgMarkup: tintMonochromeSvg(f13Result.svg, '#1a1a1a'), sourceUrl: candidate.sourceUrl },
          },
        },
      };
    } catch {
      return { profile: nextProfile, viaF13: false };
    }
  };

  const handleStartExtraction = async (overrideUrl?: string) => {
    const activeRawUrl = (overrideUrl ?? urlInput).trim();
    if (overrideUrl !== undefined) setUrlInput(overrideUrl);

    const normalized = normalizeWebsiteUrl(activeRawUrl);
    if (!normalized && uploads.length === 0) {
      setError('Enter a website URL (e.g. finn.com) or attach brand files.');
      return;
    }

    const currentRun = ++runIdRef.current;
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

      if (normalized && uploads.length === 0) {
        const rawExtracted = await extractBrandFromUrl(normalized);
        if (runIdRef.current !== currentRun) return;
        if (rawExtracted) {
          if (Array.isArray(rawExtracted.pagesCrawled)) {
            crawledPages = rawExtracted.pagesCrawled as Array<{ url?: string; status?: string }>;
          }
          resultProfile = await convertExtractedToProfile(rawExtracted);
        }
      }

      if (!resultProfile) {
        resultProfile = await runOnboardingExtraction({
          track: uploads.length > 0 ? 'scattered-assets' : 'existing-brand',
          brandName: '',
          urls: normalized ?? '',
          intentNotes: '',
          discovery: { touchpoints: [], missingSurfaces: '' },
          uploads,
        });
      }

      if (runIdRef.current !== currentRun) return;

      if (crawledPages && crawledPages.length > 0) {
        const realStages = buildCrawledStagesFromPages(activeDomain, crawledPages);
        setStages(realStages);
        setStageIdx((prev) => Math.min(prev, realStages.length - 1));
      }

      const vectorized = await maybeVectorizeRasterLogo(resultProfile);
      if (runIdRef.current !== currentRun) return;

      setConvertedByF13(vectorized.viaF13);
      setProfile(vectorized.profile);
    } catch (err) {
      if (runIdRef.current !== currentRun) return;
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setError(
        msg === 'NO_API_KEY'
          ? 'Could not reach the live extractor and no Gemini API key is configured. Add a key above or check the extractor service.'
          : msg
      );
      setStep(1);
    }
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
  const initCommand = `npx @qontext/agent-kit init --source ${origin}/api/brands/${brandSlug}`;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#141415] overflow-hidden">
      <header className="h-12 px-5 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-7 inline-flex items-center gap-1.5 text-[13px] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Back</span>
          </button>
          <span className="text-[rgba(237,237,237,0.14)]">/</span>
          <span className="text-[13px] font-medium text-[#ededed]">Import brand</span>
          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">{step} / 4</span>
        </div>

        <div className="flex items-center gap-2">
          <nav className="hidden sm:inline-flex items-center gap-1" aria-label="Onboarding steps">
            {STEP_LABELS.map((item) => {
              const reachable = item.id === 1 || item.id <= step || Boolean(profile);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!reachable}
                  onClick={() => reachable && setStep(item.id)}
                  className={`h-6 px-2 rounded-[6px] font-mono-code text-[11px] transition-colors ${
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
              className="h-7 inline-flex items-center gap-1.5 text-[12px] px-2.5 rounded-[6px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
              <span className={`w-1.5 h-1.5 rounded-full ${hasAnyKey ? 'bg-[#4cc38a]' : 'bg-[#e5a93c]'}`} />
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-[520px] space-y-4">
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
              uploads={uploads}
              onSelectFiles={(files) => void handleFiles(files)}
              onRemoveUpload={(id) => setUploads((prev) => prev.filter((u) => u.id !== id))}
              error={uploadError || error}
              onSubmit={(override) => void handleStartExtraction(override)}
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
              onCancel={() => setStep(1)}
              onContinue={() => setStep(3)}
            />
          )}

          {step === 3 && profile && (
            <LogoSvgStepCard
              profile={profile}
              domain={domain}
              convertedByF13={convertedByF13}
              onUpdateLogoSvg={(darkSvg, lightSvg, viaF13) => {
                setConvertedByF13(viaF13);
                setProfile({
                  ...profile,
                  logos: {
                    ...profile.logos,
                    onDark: { surface: 'dark', svgMarkup: darkSvg },
                    onLight: { surface: 'light', svgMarkup: lightSvg },
                  },
                });
              }}
              onBack={() => setStep(2)}
              onContinue={() => setStep(4)}
            />
          )}

          {step === 4 && profile && (
            <ReadyStepCard
              brandName={profile.master.brandName}
              initCommand={initCommand}
              onOpenHub={() => void onCompleteProfile(profile)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
