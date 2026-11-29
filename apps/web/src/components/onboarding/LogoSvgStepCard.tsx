import { useRef, useState } from 'react';
import { AlertCircle, Check, Loader2, Upload } from 'lucide-react';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { resolveLogoSvgSummary, tintMonochromeSvg } from './onboardingFlowUtils';

const ACCEPTED_RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

interface LogoSvgStepCardProps {
  profile: BrandSystemProfile;
  domain: string;
  onUpdateLogos: (logos: BrandSystemProfile['logos']) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function LogoSvgStepCard({
  profile,
  domain,
  onUpdateLogos,
  onBack,
  onContinue,
}: LogoSvgStepCardProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const summary = resolveLogoSvgSummary(profile, domain);
  const previewIsDark = summary.primarySurface === 'dark';

  const handleUploadLogo = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadError(null);

    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      const svg = (await file.text()).trim();
      if (!/<svg\b/i.test(svg)) {
        setUploadError('File does not contain valid SVG markup.');
        return;
      }
      onUpdateLogos({
        onDark: { surface: 'dark', svgMarkup: tintMonochromeSvg(svg, '#ededed') },
        onLight: { surface: 'light', svgMarkup: tintMonochromeSvg(svg, '#1a1a1a') },
        verification: undefined,
      });
      return;
    }

    if (ACCEPTED_RASTER_TYPES.has(file.type)) {
      if (file.size > MAX_LOGO_BYTES) {
        setUploadError('Logo image exceeds the 5 MB limit.');
        return;
      }
      setIsUploading(true);
      try {
        const dataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('Could not read the uploaded logo file.'));
          reader.onerror = () => reject(new Error('Could not read the uploaded logo file.'));
          reader.readAsDataURL(file);
        });
        onUpdateLogos({
          onDark: { surface: 'dark', dataUri },
          onLight: { surface: 'light', dataUri },
          verification: undefined,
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
        <p className="text-[13px] text-[var(--ink-secondary)]">{summary.subline}</p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          {summary.hasExtractedLogo ? (
            <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#26bc58] bg-[#26bc58]/10 border border-[#26bc58]/25 px-2 py-0.5 rounded-[6px]">
              <Check className="w-3 h-3" strokeWidth={2} />
              <span>{summary.badgeText}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#e5a93c] bg-[#e5a93c]/10 border border-[#e5a93c]/25 px-2 py-0.5 rounded-[6px]">
              <AlertCircle className="w-3 h-3" strokeWidth={2} />
              <span>{summary.badgeText}</span>
            </span>
          )}
        </div>

        <div
          className={`h-[120px] rounded-[8px] border border-[var(--border)] flex items-center justify-center p-5 transition-colors duration-200 ${
            summary.hasExtractedLogo
              ? previewIsDark
                ? 'bg-[#09090b]'
                : 'bg-[#fafafa]'
              : 'bg-[var(--sidebar)]'
          }`}
        >
          {summary.hasExtractedLogo && summary.primarySrc ? (
            <img
              src={summary.primarySrc}
              alt={`${profile.master.brandName} main logo`}
              className="max-h-14 max-w-[260px] object-contain select-none"
            />
          ) : (
            <div className="text-center space-y-2">
              <p className="text-[12.5px] text-[var(--muted-foreground)]">
                No logo extracted from {domain}
              </p>
              <QButton
                variant="outline"
                size="sm"
                disabled={isUploading}
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5 text-[var(--muted-foreground)]" strokeWidth={1.5} />
                <span>Upload SVG or PNG</span>
              </QButton>
            </div>
          )}
        </div>

        {summary.verificationReason && (
          <div className="flex items-start justify-between gap-3 text-[12px] pt-1 border-t border-[var(--border)]">
            <span className="text-[var(--ink-secondary)] shrink-0">Gemini note</span>
            <span className="text-[var(--muted-foreground)] text-right">
              {summary.verificationReason}
            </span>
          </div>
        )}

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
              <span>{isUploading ? 'Uploading…' : summary.hasExtractedLogo ? 'Replace logo' : 'Upload logo'}</span>
            </QButton>
          </div>

          <QButton variant="primary" size="sm" onClick={onContinue}>
            <span>{summary.hasExtractedLogo ? 'Looks good' : 'Continue anyway'}</span>
          </QButton>
        </div>
      </div>
    </div>
  );
}
