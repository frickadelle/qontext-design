import { useRef, useState } from 'react';
import { Check, Loader2, Upload } from 'lucide-react';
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
  const [surface, setSurface] = useState<'dark' | 'light'>(() =>
    profile.logos?.onLight || !profile.logos?.onDark ? 'light' : 'dark'
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const summary = resolveLogoSvgSummary(profile, domain);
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
          <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#26bc58] bg-[#26bc58]/10 border border-[#26bc58]/25 px-2 py-0.5 rounded-[6px]">
            <Check className="w-3 h-3" strokeWidth={2} />
            <span>{summary.badgeText}</span>
          </span>

          <div
            className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]"
            role="group"
            aria-label="Logo preview surface"
          >
            {(['light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSurface(mode)}
                className={`px-2.5 py-1 rounded-[4px] text-[12px] leading-[16px] capitalize transition-colors cursor-pointer ${
                  surface === mode
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`h-[120px] rounded-[8px] border border-[var(--border)] flex items-center justify-center p-5 transition-colors duration-200 ${
            isLight ? 'bg-[#fafafa]' : 'bg-[#09090b]'
          }`}
        >
          <img
            src={activeSrc}
            alt={`${profile.master.brandName} logo on ${surface} surface`}
            className="max-h-14 max-w-[260px] object-contain select-none"
          />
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
