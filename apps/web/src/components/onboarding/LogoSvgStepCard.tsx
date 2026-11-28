import { useRef, useState } from 'react';
import { Check, Loader2, Upload } from 'lucide-react';
import { drawWithF13, F13_ACCEPTED_IMAGE_TYPES, readReferenceImageFile } from '../../lib/f13';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import {
  resolveLogoSvgSummary,
  tintMonochromeSvg,
} from './onboardingFlowUtils';

interface LogoSvgStepCardProps {
  profile: BrandSystemProfile;
  domain: string;
  convertedByF13: boolean;
  onUpdateLogoSvg: (darkSvg: string, lightSvg: string, viaF13: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function LogoSvgStepCard({
  profile,
  domain,
  convertedByF13,
  onUpdateLogoSvg,
  onBack,
  onContinue,
}: LogoSvgStepCardProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [surface, setSurface] = useState<'dark' | 'light'>('dark');
  const [isVectorizing, setIsVectorizing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const summary = resolveLogoSvgSummary(profile, domain, convertedByF13);
  const isLight = surface === 'light';
  const activeSrc = isLight ? summary.lightSrc : summary.darkSrc;

  const handleUploadLogo = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadError(null);

    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      const svg = (await file.text()).trim();
      if (!svg.includes('<svg')) {
        setUploadError('File does not contain valid SVG markup.');
        return;
      }
      onUpdateLogoSvg(
        tintMonochromeSvg(svg, '#ededed'),
        tintMonochromeSvg(svg, '#1a1a1a'),
        false
      );
      return;
    }

    if (F13_ACCEPTED_IMAGE_TYPES.has(file.type)) {
      setIsVectorizing(true);
      try {
        const refImg = await readReferenceImageFile(file);
        const result = await drawWithF13({
          referenceImage: refImg.dataUrl,
          prompt: `Vectorize the brand logo for ${profile.master.brandName} into a clean, sharp SVG on a transparent background.`,
        });
        onUpdateLogoSvg(
          tintMonochromeSvg(result.svg, '#ededed'),
          tintMonochromeSvg(result.svg, '#1a1a1a'),
          true
        );
      } catch (err) {
        setUploadError(
          err instanceof Error ? err.message : 'Could not convert raster image to SVG.'
        );
      } finally {
        setIsVectorizing(false);
      }
      return;
    }

    setUploadError('Upload an SVG, PNG, JPEG, or WebP logo file.');
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[#ededed]">
          {summary.headline}
        </h1>
        <p className="text-[13px] text-[#a1a1a6]">
          Vectorized from {domain} into clean dark and light SVGs for every surface.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <span className="q-laser-edge" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#4cc38a] bg-[#4cc38a]/10 border border-[#4cc38a]/25 px-2 py-0.5 rounded-[6px]">
            <Check className="w-3 h-3" strokeWidth={2} />
            <span>{summary.badgeText}</span>
          </span>

          <div
            className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
            role="group"
            aria-label="Logo preview surface"
          >
            {(['dark', 'light'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSurface(mode)}
                className={`px-2.5 py-1 rounded-[4px] text-[12px] leading-[16px] capitalize transition-colors cursor-pointer ${
                  surface === mode
                    ? 'bg-[#232325] text-[#ededed]'
                    : 'text-[#85858b] hover:text-[#ededed]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`h-[108px] rounded-[8px] border border-[rgba(237,237,237,0.08)] flex items-center justify-center p-5 transition-colors duration-200 ${
            isLight ? 'bg-[#fafafa]' : 'bg-[#0f0f10]'
          }`}
        >
          <img
            src={activeSrc}
            alt={`${profile.master.brandName} SVG logo on ${surface} surface`}
            className="max-h-12 max-w-[240px] object-contain select-none"
          />
        </div>

        <div className="divide-y divide-[rgba(237,237,237,0.08)]">
          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[#a1a1a6]">Output files</span>
            <span className="font-mono-code text-[12px] text-[#85858b] truncate">
              {isLight ? summary.lightFilename : summary.darkFilename} · scalable vector
            </span>
          </div>
          <div className="h-[34px] flex items-center justify-between gap-3 text-[13px]">
            <span className="text-[#a1a1a6]">Source</span>
            <span className="font-mono-code text-[12px] text-[#85858b] truncate">
              {summary.sourceLabel}
            </span>
          </div>
        </div>

        {uploadError && (
          <div className="text-[12px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
            {uploadError}
          </div>
        )}

        <input
          ref={fileRef}
          type="file"
          accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            void handleUploadLogo(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <QButton variant="ghost" size="sm" onClick={onBack}>
              <span>Back</span>
            </QButton>
            <QButton
              variant="outline"
              size="sm"
              disabled={isVectorizing}
              onClick={() => fileRef.current?.click()}
            >
              {isVectorizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.5} />
              )}
              <span>{isVectorizing ? 'Converting…' : 'Upload own SVG'}</span>
            </QButton>
          </div>

          <QButton variant="primary" size="sm" onClick={onContinue}>
            <span>Looks good</span>
          </QButton>
        </div>
      </div>
    </div>
  );
}
