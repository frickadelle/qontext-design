import { useRef } from 'react';
import { Image as ImageIcon, PenTool, Upload } from 'lucide-react';
import type { BrandImageAsset, BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface BrandImagerySectionProps {
  profile: BrandSystemProfile;
  onAddImage?: (image: BrandImageAsset) => void;
  onOpenStudio?: () => void;
}

export function BrandImagerySection({
  profile,
  onAddImage,
  onOpenStudio,
}: BrandImagerySectionProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const images = (profile.images ?? []).filter((img) => Boolean(img.dataUri || img.url));

  const handleFilePick = async (file: File | undefined) => {
    if (!file || !onAddImage || !file.type.startsWith('image/')) return;
    if (file.size > 4 * 1024 * 1024) return;
    const dataUri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });
    if (!dataUri) return;
    onAddImage({
      id: `exemplary-${Date.now()}`,
      url: file.name,
      dataUri,
      kind: 'editorial',
      alt: file.name.replace(/\.[^.]+$/, ''),
    });
  };

  return (
    <section
      id="imagery"
      aria-labelledby="imagery-heading"
      className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="imagery-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
            Imagery &amp; exemplary work
          </h2>
          <p className="text-[12px] text-[#85858b] mt-0.5">
            Visual references agents ground photography, mood, and F13 vector illustrations in
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenStudio && (
            <QButton variant="outline" size="sm" onClick={onOpenStudio}>
              <PenTool className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
              <span>F13 Vector Studio</span>
            </QButton>
          )}
          {onAddImage && (
            <QButton variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
              <span>Add reference</span>
            </QButton>
          )}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          void handleFilePick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {images.length === 0 ? (
        <div className="rounded-[10px] bg-[#141415] border border-dashed border-[rgba(237,237,237,0.12)] px-5 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-[8px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] flex items-center justify-center shrink-0">
              <ImageIcon className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
            </span>
            <div>
              <div className="text-[13px] font-medium text-[#ededed]">
                No exemplary visuals attached yet
              </div>
              <p className="text-[12px] text-[#85858b] mt-0.5 max-w-[54ch]">
                Upload approved campaign photos, product screenshots, or hero spreads so agents inherit {profile.master.brandName}&rsquo;s visual taste — or crawl a live URL to capture imagery automatically.
              </p>
            </div>
          </div>
          {onAddImage && (
            <QButton variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="shrink-0">
              <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Upload visual</span>
            </QButton>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {images.slice(0, 8).map((img) => {
            const src = img.dataUri || img.url;
            return (
              <div
                key={img.id}
                className="group rounded-[10px] bg-[#141415] border border-[rgba(237,237,237,0.08)] overflow-hidden flex flex-col"
              >
                <div className="aspect-[16/10] bg-[#0f0f10] overflow-hidden relative">
                  <img
                    src={src}
                    alt={img.alt || `${profile.master.brandName} visual`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-[4px] bg-[#0f0f10]/80 border border-[rgba(237,237,237,0.12)] font-mono-code text-[10px] text-[#ededed] capitalize">
                    {img.kind}
                  </span>
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="text-[#a1a1a6] truncate">
                    {img.alt || 'Brand visual'}
                  </span>
                  {img.width && img.height ? (
                    <span className="font-mono-code text-[10.5px] text-[#85858b] shrink-0 tabular-nums">
                      {img.width}×{img.height}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
