import { useEffect, useRef, useState } from 'react';
import {
  ChevronsUpDown,
  PanelLeftClose,
  PanelLeftOpen,
  HelpCircle,
  Check,
  Sun,
  Moon,
} from 'lucide-react';
import {
  type BrandSummary,
  DEFAULT_FINN_SUMMARY,
  formatBrandInitial,
  formatBrandSourceLabel,
} from '../lib/brandCatalog';
import type { NavSection } from '../types';
import { BrandExtractsList } from './BrandExtractsList';
import {
  AnalyticsChartIcon,
  AssetsLibraryIcon,
  ChangesDiffIcon,
  ContextBooksIcon,
  CreditsCoinsIcon,
  DesignPaletteIcon,
} from './Icons';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  workspaceId: string;
  onSelectWorkspace: (workspaceId: string) => void;
  onSelectBrandExtract: (brandId: string) => void;
  brands: BrandSummary[];
  brandsLoading: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  workspaceId,
  onSelectWorkspace,
  onSelectBrandExtract,
  brands,
  brandsLoading,
  collapsed,
  onToggleCollapse,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const [wsOpen, setWsOpen] = useState(false);
  const wsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!wsOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wsMenuRef.current && !wsMenuRef.current.contains(event.target as Node)) {
        setWsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [wsOpen]);

  const activeBrand = brands.find((b) => b.id === workspaceId) ?? brands[0] ?? DEFAULT_FINN_SUMMARY;
  const activeInitial = formatBrandInitial(activeBrand.brandName);

  const navItems: {
    id: NavSection;
    label: string;
    badge?: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'design',
      label: 'Design',
      icon: <DesignPaletteIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'assets',
      label: 'Assets',
      icon: <AssetsLibraryIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'changes',
      label: 'Changes',
      icon: <ChangesDiffIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'context',
      label: 'Context',
      icon: <ContextBooksIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'analytics',
      label: 'Analytics',
      icon: <AnalyticsChartIcon className="w-[16px] h-[16px] shrink-0" />,
    },
  ];

  return (
    /* Borderless on the right — the inset paper box provides the crisp 1px edge */
    <aside
      className={`${
        collapsed ? 'w-[60px]' : 'w-[240px]'
      } shrink-0 bg-[var(--sidebar)] flex flex-col select-none transition-[width] duration-150 relative z-20`}
    >
      {/* Top workspace switcher — 56px header on 4px grid */}
      <div ref={wsMenuRef} className="h-14 px-3 flex items-center justify-between relative shrink-0">
        {!collapsed ? (
          <button
            type="button"
            onClick={() => setWsOpen((v) => !v)}
            aria-expanded={wsOpen}
            className="h-8 flex items-center gap-2 px-2 rounded-[8px] hover:bg-[var(--secondary)] transition-colors text-left cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <span className="w-6 h-6 rounded-[6px] bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[12px] font-medium text-[var(--foreground)] shrink-0">
              {activeInitial}
            </span>
            <span className="text-[14px] font-medium text-[var(--foreground)] truncate max-w-[120px]">
              {activeBrand.brandName}
            </span>
            <ChevronsUpDown className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={`${activeBrand.brandName} (${brands.length} brand extracts)`}
            className="mx-auto w-8 h-8 rounded-[8px] bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[12px] font-medium text-[var(--foreground)] hover:border-[var(--input)] cursor-pointer"
          >
            {activeInitial}
          </button>
        )}

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}

        {wsOpen && !collapsed && (
          <div className="absolute left-3 top-14 w-[224px] bg-[var(--card)] border border-[var(--border)] rounded-[12px] p-1 z-50 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
            <div className="px-2 py-1 flex items-center justify-between text-[12px] text-[var(--muted-foreground)]">
              <span>Brand extracts</span>
              <span className="font-mono-code text-[11px] tabular-nums">{brands.length}</span>
            </div>
            <div className="max-h-[300px] overflow-y-auto space-y-0.5">
              {brands.map((brand) => (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => {
                    onSelectWorkspace(brand.id);
                    setWsOpen(false);
                  }}
                  className="w-full py-1.5 flex items-center justify-between gap-2 px-2 rounded-[8px] text-left hover:bg-[var(--secondary)] text-[var(--foreground)] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-[4px] bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[11px] font-medium text-[var(--foreground)] shrink-0">
                      {formatBrandInitial(brand.brandName)}
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block text-[13px] truncate">{brand.brandName}</span>
                      <span className="block text-[11px] text-[var(--muted-foreground)] truncate">
                        {formatBrandSourceLabel(brand.sourceSummary)}
                      </span>
                    </span>
                  </span>
                  {brand.id === workspaceId && (
                    <Check className="w-4 h-4 text-[var(--foreground)] shrink-0" strokeWidth={1.5} />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Primary navigation — 32px rows, 4px gap, aligned 16px icon column */}
      <nav className={`px-3 pt-2 ${collapsed ? 'flex-1' : 'shrink-0'} space-y-1`} aria-label="Main navigation">
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full h-8 ${
                collapsed ? 'justify-center px-0' : 'justify-between px-3'
              } flex items-center rounded-[8px] text-[14px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                isActive
                  ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className={isActive ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}>
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
            </button>
          );
        })}

        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={`Expand sidebar (${brands.length} brand extracts)`}
            className="w-full h-8 mt-2 flex items-center justify-center rounded-[8px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60 cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}
      </nav>

      {/* Persisted Cloud Run brand extracts listed directly under FINN */}
      {!collapsed && (
        <BrandExtractsList
          brands={brands}
          activeBrandId={workspaceId}
          loading={brandsLoading}
          onSelectBrand={onSelectBrandExtract}
        />
      )}

      {/* Bottom credits + profile footer — quiet graphite, no glowing dots */}
      <div className="mt-auto pb-2">
        {!collapsed ? (
          <>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              className={`w-full h-10 px-4 flex items-center justify-between text-[13px] transition-colors cursor-pointer ${
                activeSection === 'billing'
                  ? 'text-[var(--foreground)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <CreditsCoinsIcon className="w-4 h-4 text-[var(--muted-foreground)]" />
                <span>Credits</span>
              </span>
              <span className="tabular-nums font-mono-code text-[12px]">
                <span className="text-[var(--foreground)]">99.9K</span>
                <span className="text-[var(--muted-foreground)]"> / 100K</span>
              </span>
            </button>

            <div className="mx-3 border-t border-[var(--border)]" />

            <div className="px-3 py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectSection('billing')}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
              >
                <span className="w-8 h-8 shrink-0 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[12px] font-medium text-[var(--foreground)]">
                  JH
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-[13px] font-medium text-[var(--foreground)] truncate">
                    Jan Heiselbetz
                  </span>
                  <span className="block text-[12px] text-[var(--muted-foreground)] truncate">
                    jan.heiselbetz@finn.com
                  </span>
                </span>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                  aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                  className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--sidebar-accent)] shrink-0 transition-colors cursor-pointer"
                >
                  {theme === 'light' ? (
                    <Moon className="w-4 h-4" strokeWidth={1.5} />
                  ) : (
                    <Sun className="w-4 h-4" strokeWidth={1.5} />
                  )}
                </button>
                <button
                  type="button"
                  title="Help"
                  className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--sidebar-accent)] shrink-0 transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="border-t border-[var(--sidebar-border)] py-3 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--sidebar-accent)]/60 cursor-pointer"
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <Sun className="w-4 h-4" strokeWidth={1.5} />
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              title="Credits: 99.9K / 100K"
              className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--sidebar-accent)]/60 cursor-pointer"
            >
              <CreditsCoinsIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              title="Jan Heiselbetz"
              className="w-8 h-8 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[12px] font-medium text-[var(--foreground)] cursor-pointer"
            >
              JH
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
