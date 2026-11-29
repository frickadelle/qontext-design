import { useRef, useState } from 'react';
import { Check, Copy, Download, Link2, Upload } from 'lucide-react';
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
        <div className="flex items-baseline gap-2">
          <h2 id="assets-logos-heading" className="text-[14px] font-medium text-[var(--foreground)] text-balance">
            Logos
          </h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {availableCount}/{cards.length}
          </span>
        </div>

        {verification && (
          <span
            className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums"
            title={verification.reason}
          >
            <Check className="size-3.5 text-[var(--foreground)] shrink-0" strokeWidth={1.75} />
            <span>
              {verification.verifiedBy === 'gemini-vision' ? 'Verified' : 'Heuristic'}
              {typeof verification.confidence === 'number'
                ? ` · ${Math.round(verification.confidence * 100)}%`
                : ''}
            </span>
          </span>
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
              className="rounded-[10px] border border-[var(--border)] bg-[var(--card)] overflow-hidden flex flex-col"
            >
              <div
                className={`h-[120px] flex items-center justify-center p-5 select-none border-b border-[var(--border)] ${stageClass}`}
              >
                {card.src ? (
                  <img
                    src={card.src}
                    alt={`${profile.master.brandName} ${card.title}`}
                    className={
                      card.slot === 'mark'
                        ? 'max-h-[52px] max-w-[52px] object-contain'
                        : 'max-h-[48px] max-w-[180px] object-contain'
                    }
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerUpload(card.slot)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] border border-[var(--input)] bg-[var(--card)] text-[12px] text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer"
                  >
                    <Upload className="size-3.5" strokeWidth={1.5} />
                    <span>Upload SVG / PNG</span>
                  </button>
                )}
              </div>

              <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[var(--foreground)] truncate">
                    {card.title}
                  </div>
                  <div className="font-mono-code text-[11px] text-[var(--muted-foreground)] truncate">
                    {card.src ? `${card.extension.toUpperCase()} · ${card.statusLabel}` : card.subtitle}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {card.svgMarkup && (
                    <button
                      type="button"
                      aria-label={`Copy ${card.title} SVG markup`}
                      title="Copy SVG markup"
                      onClick={() => onCopy(card.svgMarkup!, `${filename} markup`)}
                      className="size-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      <Copy className="size-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                  {card.src && (
                    <button
                      type="button"
                      aria-label={`Copy ${card.title} URL`}
                      title="Copy logo URL"
                      onClick={() => onCopy(buildApiUrl(card), `${filename} URL`)}
                      className="size-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      <Link2 className="size-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                  {card.src && (
                    <button
                      type="button"
                      aria-label={`Download ${filename}`}
                      title={`Download ${filename}`}
                      onClick={() => downloadLogo(filename, card.svgMarkup, card.src)}
                      className="size-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      <Download className="size-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Upload or replace ${card.title}`}
                    title={`Replace ${card.title.toLowerCase()}`}
                    onClick={() => triggerUpload(card.slot)}
                    className="size-7 rounded-[6px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <Upload className="size-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
