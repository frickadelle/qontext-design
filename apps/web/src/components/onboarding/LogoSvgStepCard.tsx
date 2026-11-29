import { useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import type { BrandLogoAsset, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import {
  resolveLogoSvgSummary,
  tintMonochromeSvg,
} from './onboardingFlowUtils';

const ACCEPTED_RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

function readRasterFileAsDataUrl(file: File): Promise<string> {
  if (file.size > MAX_LOGO_BYTES) {
    return Promise.reject(new Error('Logo file exceeds the 5 MB limit.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read the uploaded logo file.'));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read the uploaded logo file.'));
    reader.readAsDataURL(file);
  });
}

interface LogoSvgStepCardProps {
  profile: BrandSystemProfile;
  domain: string;
  onUpdateLogo: (logos: { onDark: BrandLogoAsset; onLight: BrandLogoAsset }) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function LogoSvgStepCard({
  profile,
  domain,
  onUpdateLogo,
  onBack,
  onContinue,
}: LogoSvgStepCardProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [surface, setSurface] = useState<'light' | 'dark'>(() =>
    profile.logos?.onLight || !profile.logos?.onDark ? 'light' : 'dark'
  );

  const summary = resolveLogoSvgSummary(profile, domain);
  const activeSrc = surface === 'light' ? summary.lightSrc : summary.darkSrc;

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

    if (ACCEPTED_RASTER_TYPES.has(file.type)) {
      setIsUploading(true);
      try {
        const dataUrl = await readRasterFileAsDataUrl(file);
        onUpdateLogo({
          onDark: { surface: 'dark', dataUri: dataUrl },
          onLight: { surface: 'light', dataUri: dataUrl },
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
          {summary.sourceLabel}. Upload your own if this isn&apos;t the right one.
        </p>
      </div>

      <div className="q-onboarding-card rounded-[12px] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
            {summary.badgeText}
          </span>
          <div
            className="inline-flex bg-[var(--background)] border border-[var(--border)] rounded-[6px] p-[2px] gap-[2px]"
            role="group"
            aria-label="Logo preview surface"
          >
            {(['light', 'dark'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSurface(m)}
                className={`px-2 py-0.5 rounded-[4px] text-[11.5px] capitalize transition-colors cursor-pointer ${
                  surface === m
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`h-[120px] rounded-[8px] border border-[var(--border)] flex items-center justify-center p-5 transition-colors ${
            surface === 'dark' ? 'bg-[#141415]' : 'bg-[#ffffff]'
          }`}
        >
          <img
            src={activeSrc}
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
