import { useRef, useState } from 'react';
import { CheckCircle2, Copy, Download, Link2, Upload } from 'lucide-react';
import { extractLogoCards, type LogoAssetCardItem, type LogoSlotKey } from '../../lib/assetLibrary';
import type { BrandLogoAsset, BrandSystemProfile } from '../../types/brandSystem';

interface AssetLogosSectionProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
  onUploadLogo: (slot: LogoSlotKey, asset: BrandLogoAsset) => void;
}

function downloadLogo(filename: string, svgMarkup?: string, src?: string | null) {
  let url = src ?? '';
  let shouldRevoke = false;
  if (svgMarkup) {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    url = URL.createObjectURL(blob);
    shouldRevoke = true;
  }
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  if (shouldRevoke) setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AssetLogosSection({
  profile,
  onCopy,
  onUploadLogo,
}: AssetLogosSectionProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadSlot, setUploadSlot] = useState<LogoSlotKey>('onLight');

  const brandSlug =
    profile.id ||
    profile.master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') ||
    'brand';
  const cards = extractLogoCards(profile);
  const verification = profile.logos?.verification;
  const availableCount = cards.filter((c) => Boolean(c.src)).length;

  const triggerUpload = (slot: LogoSlotKey) => {
    setUploadSlot(slot);
    fileRef.current?.click();
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    const surface = uploadSlot === 'onDark' ? 'dark' : 'light';
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    if (isSvg) {
      const text = (await file.text()).trim();
      if (!/<svg\b/i.test(text)) return;
      onUploadLogo(uploadSlot, { surface, svgMarkup: text });
      return;
    }
    if (!file.type.startsWith('image/')) return;
    const dataUri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not read logo file'));
      reader.readAsDataURL(file);
    });
    if (dataUri) onUploadLogo(uploadSlot, { surface, dataUri });
  };

  const buildApiUrl = (card: LogoAssetCardItem) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/api/brands/${encodeURIComponent(brandSlug)}/logos/${card.apiVariant}.${card.extension}`;
  };

  return (
    <section aria-labelledby="assets-logos-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="assets-logos-heading" className="text-[14px] font-medium text-[var(--foreground)]">
            Logos
          </h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {availableCount}/{cards.length}
          </span>
        </div>
        {verification && (
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[6px] bg-[var(--success)]/10 border border-[var(--success)]/25 text-[11px] font-mono-code text-[var(--success)]"
            title={verification.reason}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span>
              {verification.verifiedBy === 'gemini-vision' ? 'Gemini Vision verified' : 'Heuristic match'}
              {typeof verification.confidence === 'number'
                ? ` · ${Math.round(verification.confidence * 100)}%`
                : ''}
            </span>
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/svg+xml,image/png,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          void handleFilePick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {cards.map((card) => {
          const filename = `${brandSlug}-${card.apiVariant}.${card.extension}`;
          const stageClass =
            card.surface === 'dark'
              ? 'bg-[#09090b] text-[#ededed]'
              : card.surface === 'light'
                ? 'bg-[#fafafa] text-[#1a1a1a]'
                : 'bg-[var(--surface-subtle)] text-[var(--foreground)]';

          return (
            <div
              key={card.slot}
              className="rounded-[12px] border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[var(--foreground)]">{card.title}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)] truncate">{card.subtitle}</div>
                </div>
                <span className="px-2 py-0.5 rounded-[5px] bg-[var(--secondary)] text-[var(--ink-secondary)] font-mono-code text-[11px] shrink-0">
                  {card.src ? card.extension.toUpperCase() : 'Missing'}
                </span>
              </div>

              <div
                className={`h-[116px] rounded-[8px] border border-[var(--border)] flex items-center justify-center p-4 select-none ${stageClass}`}
              >
                {card.src ? (
                  <img
                    src={card.src}
                    alt={`${profile.master.brandName} ${card.title}`}
                    className={
                      card.slot === 'mark'
                        ? 'max-h-[56px] max-w-[56px] object-contain'
                        : 'max-h-[52px] max-w-[180px] object-contain'
                    }
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerUpload(card.slot)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] border border-[var(--input)] bg-[var(--card)] text-[12px] text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Upload SVG / PNG</span>
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-mono-code text-[var(--muted-foreground)] truncate">
                  {card.statusLabel}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {card.svgMarkup && (
                    <button
                      type="button"
                      title="Copy SVG markup"
                      onClick={() => onCopy(card.svgMarkup!, `${filename} markup`)}
                      className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                  {card.src && (
                    <button
                      type="button"
                      title="Copy logo URL"
                      onClick={() => onCopy(buildApiUrl(card), `${filename} URL`)}
                      className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                  {card.src && (
                    <button
                      type="button"
                      title={`Download ${filename}`}
                      onClick={() => downloadLogo(filename, card.svgMarkup, card.src)}
                      className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                  <button
                    type="button"
                    title={`Upload or replace ${card.title.toLowerCase()}`}
                    onClick={() => triggerUpload(card.slot)}
                    className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {verification?.reason && (
        <p className="text-[12px] text-[var(--muted-foreground)] px-1">{verification.reason}</p>
      )}
    </section>
  );
}
