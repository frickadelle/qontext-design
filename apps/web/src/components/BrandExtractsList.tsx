import {
  type BrandSummary,
  formatBrandInitial,
  formatBrandSourceLabel,
} from '../lib/brandCatalog';

interface BrandExtractsListProps {
  brands: BrandSummary[];
  activeBrandId: string;
  loading: boolean;
  onSelectBrand: (brandId: string) => void;
}

export function BrandExtractsList({
  brands,
  activeBrandId,
  loading,
  onSelectBrand,
}: BrandExtractsListProps) {
  const countLabel = loading && brands.length <= 1 ? '…' : String(brands.length);

  return (
    <section
      aria-label="Brand extracts"
      className="flex-1 min-h-0 flex flex-col mt-4 pt-3 mx-3 border-t border-[var(--border)]"
    >
      <div className="px-2 pb-2 flex items-baseline justify-between gap-2 shrink-0">
        <span className="text-[12px] leading-[16px] text-[var(--muted-foreground)]">
          Brand extracts
        </span>
        <span
          className="font-mono-code text-[11px] leading-[16px] text-[var(--muted-foreground)] tabular-nums"
          title={`${brands.length} saved brand extracts`}
        >
          {countLabel}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5">
        {brands.map((brand) => {
          const isActive = brand.id === activeBrandId;
          const sourceLabel = formatBrandSourceLabel(brand.sourceSummary);
          return (
            <button
              key={brand.id}
              type="button"
              onClick={() => onSelectBrand(brand.id)}
              title={`${brand.brandName} · ${brand.sourceSummary || brand.id}`}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full px-2 py-1.5 rounded-[8px] text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                isActive
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-[5px] border flex items-center justify-center text-[11px] font-medium shrink-0 ${
                  isActive
                    ? 'bg-[var(--card)] border-[var(--input)] text-[var(--foreground)]'
                    : 'bg-[var(--card)]/70 border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                {formatBrandInitial(brand.brandName)}
              </span>

              <span className="min-w-0 flex-1 leading-tight">
                <span
                  className={`block text-[13px] truncate ${
                    isActive ? 'font-medium text-[var(--foreground)]' : ''
                  }`}
                >
                  {brand.brandName}
                </span>
                <span className="block text-[11px] text-[var(--muted-foreground)] truncate">
                  {sourceLabel}
                </span>
              </span>

              {typeof brand.completenessScore === 'number' && brand.completenessScore > 0 && (
                <span className="font-mono-code text-[11px] text-[var(--muted-foreground)] tabular-nums shrink-0">
                  {Math.round(brand.completenessScore)}%
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
