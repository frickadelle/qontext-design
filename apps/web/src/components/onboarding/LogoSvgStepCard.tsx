import { useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { F13_ACCEPTED_IMAGE_TYPES, readReferenceImageFile } from '../../lib/f13';
import type { BrandLogoAsset, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import {
  resolveLogoSvgSummary,
  tintMonochromeSvg,
} from './onboardingFlowUtils';

interface LogoSvgStepCardProps {
  profile: BrandSystemProfile;
  domain: string;
  convertedByF13?: boolean;
  onUpdateLogo: (logos: { onDark: BrandLogoAsset; onLight: BrandLogoAsset }) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function LogoSvgStepCard({
  profile,
  domain,
  convertedByF13 = false,
  onUpdateLogo,
  onBack,
  onContinue,
}: LogoSvgStepCardProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const summary = resolveLogoSvgSummary(profile, domain, convertedByF13);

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
      onUpdateLogo({
        onDark: { surface: 'dark', svgMarkup: tintMonochromeSvg(svg, '#ededed') },
        onLight: { surface: 'light', svgMarkup: tintMonochromeSvg(svg, '#1a1a1a') },
      });
      return;
    }

    if (F13_ACCEPTED_IMAGE_TYPES.has(file.type)) {
      setIsUploading(true);
      try {
        const refImg = await readReferenceImageFile(file);
        onUpdateLogo({
          onDark: { surface: 'dark', dataUri: refImg.dataUrl },
          onLight: { surface: 'light', dataUri: refImg.dataUrl },
        });
      } catch (err) {
        setUploadError(
          err instanceof Error ? err.message : 'Could not read the uploaded logo file.'
        );
      } finally {
        setIsUploading(false);
      }
      return;
    }

    setUploadError('Upload an SVG, PNG, JPEG, or WebP logo file.');
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
          Review brand logo
        </h1>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Logo extracted from {domain}. Upload your own if this isn&apos;t the right one.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <div className="h-[120px] rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] flex items-center justify-center p-5">
          <img
            src={summary.darkSrc}
            alt={`${profile.master.brandName} logo`}
            className="max-h-14 max-w-[260px] object-contain select-none"
          />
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
              disabled={isUploading}
              onClick={() => fileRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
              )}
              <span>{isUploading ? 'Uploading…' : 'Upload logo'}</span>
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
