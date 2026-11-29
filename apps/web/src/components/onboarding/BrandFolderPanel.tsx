import { Code2, Copy, Loader2 } from 'lucide-react';
import type { BrandReadinessGap, BrandSubLayer } from '../../types/brandSystem';
import type { RagRankedAsset } from '../../lib/onboardingRag';
import { QButton } from '../QButton';

interface BrandFolderPanelProps {
  activeSub?: BrandSubLayer;
  activeGap?: BrandReadinessGap;
  scopedAssets: RagRankedAsset[];
  openCodeId: string | null;
  isRefining: boolean;
  onToggleCode: (id: string | null) => void;
  onCopy: (value: string, label: string) => void;
  onDeriveGap: (gap: BrandReadinessGap) => void;
}

export function BrandFolderPanel({
  activeSub,
  activeGap,
  scopedAssets,
  openCodeId,
  isRefining,
  onToggleCode,
  onCopy,
  onDeriveGap,
}: BrandFolderPanelProps) {
  return (
    <div className="space-y-6">
      {activeSub && (
        <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <div className="text-[12px] leading-[16px] font-medium text-[var(--muted-foreground)] mb-2">
                Overrides
              </div>
              {activeSub.overrides.map((ov, idx) => (
                <div
                  key={idx}
                  className="min-h-8 py-1.5 flex items-center justify-between gap-3 border-b border-[var(--border)] last:border-b-0 text-[13px]"
                >
                  <span className="text-[var(--ink-secondary)] truncate">{ov.property}</span>
                  <span className="font-mono-code text-[12px] text-[var(--foreground)] text-right">
                    {ov.layerValue}
                  </span>
                </div>
              ))}
            </div>

            <div>
              <div className="text-[12px] leading-[16px] font-medium text-[var(--muted-foreground)] mb-2">
                Context and formats
              </div>
              <div className="h-8 flex items-center justify-between gap-3 border-b border-[var(--border)] text-[13px]">
                <span className="text-[var(--ink-secondary)]">Location</span>
                <span className="font-mono-code text-[12px] text-[var(--foreground)] truncate">
                  {activeSub.contextHint}
                </span>
              </div>
              <div className="h-8 flex items-center justify-between gap-3 border-b border-[var(--border)] text-[13px]">
                <span className="text-[var(--ink-secondary)]">Formats</span>
                <span className="font-mono-code text-[12px] text-[var(--foreground)] truncate">
                  {activeSub.formats?.join(' · ') ?? 'Responsive'}
                </span>
              </div>
              <div className="h-8 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[var(--ink-secondary)]">Goal</span>
                <span className="text-[12px] text-[var(--foreground)] truncate max-w-[180px]">
                  {activeSub.goal}
                </span>
              </div>
            </div>

            <div>
              <div className="text-[12px] leading-[16px] font-medium text-[var(--muted-foreground)] mb-2">
                Inheritance
              </div>
              <div className="h-8 flex items-center justify-between gap-3 border-b border-[var(--border)] text-[13px]">
                <span className="text-[var(--ink-secondary)]">Parent</span>
                <span className="font-mono-code text-[12px] text-[var(--foreground)]">Meta-design system</span>
              </div>
              <div className="h-8 flex items-center justify-between gap-3 border-b border-[var(--border)] text-[13px]">
                <span className="text-[var(--ink-secondary)]">Inherited</span>
                <span className="font-mono-code text-[12px] text-[var(--foreground)] truncate max-w-[170px]">
                  {activeSub.inheritedFromMaster.join(' · ')}
                </span>
              </div>
              <div className="h-8 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[var(--ink-secondary)]">Key rule</span>
                <span className="text-[12px] text-[var(--foreground)] truncate max-w-[170px]">
                  {activeSub.rules[0] ?? 'Follows master DNA'}
                </span>
              </div>
            </div>
          </div>

          {activeGap && (
            <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px] min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] shrink-0" />
                <span className="text-[var(--foreground)]">{activeGap.title}</span>
              </div>
              <QButton
                variant="outline"
                size="sm"
                disabled={isRefining}
                onClick={() => onDeriveGap(activeGap)}
              >
                {isRefining && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />}
                <span>Derive rules</span>
              </QButton>
            </div>
          )}
        </div>
      )}

      <section className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[14px] font-medium text-[var(--foreground)]">Assets and rules</h2>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {scopedAssets.length}
          </span>
        </div>
        <div className="divide-y divide-[rgba(237,237,237,0.08)]">
          {scopedAssets.map(({ asset, inheritedFromRoot }) => {
            const codeOpen = openCodeId === asset.id;
            return (
              <div key={asset.id} className="py-3 space-y-2">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[13px] font-medium text-[var(--foreground)]">{asset.title}</span>
                    <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">
                      {asset.category}
                      {inheritedFromRoot ? ' · inherited' : ''}
                    </span>
                  </div>
                  {asset.specCode && (
                    <div className="flex items-center gap-1">
                      <QButton
                        variant="ghost"
                        size="sm"
                        onClick={() => onToggleCode(codeOpen ? null : asset.id)}
                      >
                        <Code2 className="w-4 h-4" strokeWidth={1.5} />
                        <span>{codeOpen ? 'Hide' : 'Code'}</span>
                      </QButton>
                      <QButton
                        variant="outline"
                        size="sm"
                        onClick={() => onCopy(asset.specCode ?? '', asset.title)}
                      >
                        <Copy className="w-4 h-4" strokeWidth={1.5} />
                      </QButton>
                    </div>
                  )}
                </div>
                <p className="text-[13px] leading-[20px] text-[var(--ink-secondary)] max-w-[75ch]">
                  {asset.description}
                </p>
                {codeOpen && asset.specCode && (
                  <pre className="rounded-[8px] bg-[var(--background)] border border-[var(--border)] p-3 text-[12px] font-mono-code text-[#cad5e2] overflow-x-auto">
                    {asset.specCode}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
