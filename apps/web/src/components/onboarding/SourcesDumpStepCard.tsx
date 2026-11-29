import { lazy, Suspense, useState } from 'react';
import type { PhotoRefState } from '../../lib/visualContextState';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

const BrandVisualContextSection = lazy(() =>
  import('./BrandVisualContextSection').then((m) => ({ default: m.BrandVisualContextSection }))
);

interface SourcesDumpStepCardProps {
  profile: BrandSystemProfile;
  onProfileUpdated: (next: BrandSystemProfile, message: string) => void;
  onSetImageRefState: (imageId: string, state: PhotoRefState) => void;
  onBeforeUpload: () => Promise<BrandSystemProfile | null>;
  onBack: () => void;
  onSkip: () => void;
  onContinue: () => void;
}

export function SourcesDumpStepCard({
  profile,
  onProfileUpdated,
  onSetImageRefState,
  onBeforeUpload,
  onBack,
  onSkip,
  onContinue,
}: SourcesDumpStepCardProps) {
  const [hasAddedSources, setHasAddedSources] = useState(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const handleCopy = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    setCopyToast(`Copied ${label}`);
    window.setTimeout(() => setCopyToast((prev) => (prev === `Copied ${label}` ? null : prev)), 1500);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-1">
          <h1 className="text-[20px] leading-[26px] font-medium tracking-[-0.02em] text-[var(--foreground)]">
            Add brand sources
          </h1>
          <p className="text-[13px] text-[var(--ink-secondary)]">
            Optional: drop photos, folders, ZIPs, PDFs, .fig files, HTML, PPTX/DOCX decks, SVGs, tokens, or fonts for {profile.master.brandName}.
          </p>
        </div>
        {copyToast && (
          <span className="font-mono-code text-[11.5px] text-[var(--muted-foreground)]">
            {copyToast}
          </span>
        )}
      </div>

      <Suspense
        fallback={
          <div className="h-[220px] rounded-[12px] bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[13px] text-[var(--muted-foreground)]">
            Loading brand dump…
          </div>
        }
      >
        <BrandVisualContextSection
          profile={profile}
          onCopy={handleCopy}
          onBeforeUpload={onBeforeUpload}
          onProfileUpdated={(next, message) => {
            setHasAddedSources(true);
            onProfileUpdated(next, message);
          }}
          onSetImageRefState={onSetImageRefState}
        />
      </Suspense>

      <div className="flex items-center justify-between gap-2 pt-1">
        <QButton variant="ghost" size="sm" onClick={onBack}>
          <span>Back</span>
        </QButton>

        <div className="flex items-center gap-2">
          <QButton variant="ghost" size="sm" onClick={onSkip}>
            <span>Skip</span>
          </QButton>
          <QButton variant="primary" size="sm" onClick={onContinue}>
            <span>{hasAddedSources ? 'Continue to preview' : 'Continue'}</span>
          </QButton>
        </div>
      </div>
    </div>
  );
}
