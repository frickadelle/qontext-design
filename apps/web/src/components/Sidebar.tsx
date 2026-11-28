import { useState } from 'react';
import {
  ChevronsUpDown,
  PanelLeftClose,
  PanelLeftOpen,
  Check,
} from 'lucide-react';
import type { NavSection } from '../types';
import {
  AnalyticsChartIcon,
  ChangesDiffIcon,
  ContextBooksIcon,
  DesignPaletteIcon,
} from './Icons';

interface SidebarBrandItem {
  id: string;
  brandName: string;
}

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  workspaceId: string;
  brands?: SidebarBrandItem[];
  onSelectWorkspace: (workspaceId: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const DEFAULT_BRANDS: SidebarBrandItem[] = [{ id: 'finn', brandName: 'FINN' }];

export function Sidebar({
  activeSection,
  onSelectSection,
  workspaceId,
  brands = DEFAULT_BRANDS,
  onSelectWorkspace,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const [wsOpen, setWsOpen] = useState(false);

  const workspaces = (brands.length > 0 ? brands : DEFAULT_BRANDS).map((b) => ({
    id: b.id,
    name: b.brandName || b.id,
    initial: (b.brandName || b.id).trim().charAt(0).toUpperCase() || 'B',
  }));
  const currentWs = workspaces.find((w) => w.id === workspaceId) ?? workspaces[0];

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
      } shrink-0 bg-[#0f0f10] flex flex-col select-none transition-[width] duration-150 relative z-20`}
    >
      {/* Top workspace switcher — 56px header on 4px grid */}
      <div className="h-14 px-3 flex items-center justify-between relative">
        {!collapsed ? (
          <button
            type="button"
            onClick={() => setWsOpen((v) => !v)}
            className="h-8 flex items-center gap-2 px-2 rounded-[8px] hover:bg-[#232325] transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b96fd]/55"
          >
            <span className="w-6 h-6 rounded-[6px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[12px] font-medium text-[#ededed]">
              {currentWs.initial}
            </span>
            <span className="text-[14px] font-medium text-[#ededed] truncate max-w-[120px]">
              {currentWs.name}
            </span>
            <ChevronsUpDown className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className="mx-auto w-8 h-8 rounded-[8px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[12px] font-medium text-[#ededed] hover:border-[rgba(237,237,237,0.16)] cursor-pointer"
          >
            {currentWs.initial}
          </button>
        )}

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}

        {wsOpen && !collapsed && (
          <div className="absolute left-3 top-14 w-[216px] max-h-[280px] overflow-y-auto bg-[#19191b] border border-[rgba(237,237,237,0.10)] rounded-[12px] p-1 z-50">
            <div className="px-2 py-1 text-[12px] text-[#85858b]">Brands ({workspaces.length})</div>
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => {
                  onSelectWorkspace(ws.id);
                  setWsOpen(false);
                }}
                className="w-full h-8 flex items-center justify-between px-2 rounded-[8px] text-[14px] hover:bg-[#232325] text-[#ededed] cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 shrink-0 rounded-[4px] bg-[#232325] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[12px] font-medium text-[#ededed]">
                    {ws.initial}
                  </span>
                  <span className="truncate">{ws.name}</span>
                </span>
                {ws.id === workspaceId && (
                  <Check className="w-4 h-4 shrink-0 text-[#ededed]" strokeWidth={1.5} />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Primary navigation — 32px rows, 4px gap, aligned 16px icon column */}
      <nav className="px-3 pt-2 flex-1 space-y-1" aria-label="Main navigation">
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
              } flex items-center rounded-[8px] text-[14px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b96fd]/55 ${
                isActive
                  ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                  : 'text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#232325]/60'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className={isActive ? 'text-[#ededed]' : 'text-[#85858b]'}>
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
            title="Expand sidebar"
            className="w-full h-8 mt-2 flex items-center justify-center rounded-[8px] text-[#85858b] hover:text-[#ededed] hover:bg-[#232325]/60 cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
          </button>
        )}
      </nav>

      {/* Live platform footer — honest MCP & brand-as-software status */}
      <div className="mt-auto pb-3">
        <div className="mx-3 border-t border-[rgba(237,237,237,0.08)]" />
        {!collapsed ? (
          <div className="px-4 pt-3 flex items-center justify-between gap-2 text-[12px]">
            <div className="min-w-0">
              <div className="text-[#ededed] font-medium truncate">Qontext Design</div>
              <div className="font-mono-code text-[11px] text-[#85858b] truncate">
                Brand as Software
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] font-mono-code text-[11px] text-[#4cc38a] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
              <span>MCP</span>
            </span>
          </div>
        ) : (
          <div className="pt-3 flex justify-center">
            <span
              title="Qontext Design · MCP Live"
              className="w-2 h-2 rounded-full bg-[#4cc38a]"
            />
          </div>
        )}
      </div>
    </aside>
  );
}
