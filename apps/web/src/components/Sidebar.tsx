import { useState } from 'react';
import {
  ChevronsUpDown,
  PanelLeftClose,
  PanelLeftOpen,
  HelpCircle,
  Check,
} from 'lucide-react';
import type { NavSection } from '../types';
import {
  AnalyticsChartIcon,
  ChangesDiffIcon,
  ClientsBotIcon,
  ContextBooksIcon,
  CreditsCoinsIcon,
  DesignPaletteIcon,
  SourcesDbIcon,
} from './Icons';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  workspaceId: string;
  onSelectWorkspace: (workspaceId: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const WORKSPACES = [
  { id: 'finn', name: 'FINN', initial: 'F' },
  { id: 'bbh', name: 'Big Berlin Hack', initial: 'B' },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  workspaceId,
  onSelectWorkspace,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const [wsOpen, setWsOpen] = useState(false);

  const currentWs = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0];

  const navItems: {
    id: NavSection;
    label: string;
    badge?: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'context',
      label: 'Context',
      icon: <ContextBooksIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'changes',
      label: 'Changes',
      icon: <ChangesDiffIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'sources',
      label: 'Sources',
      icon: <SourcesDbIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'clients',
      label: 'Clients',
      icon: <ClientsBotIcon className="w-[16px] h-[16px] shrink-0" />,
    },
    {
      id: 'design',
      label: 'Design',
      badge: 'New',
      icon: <DesignPaletteIcon className="w-[16px] h-[16px] shrink-0" />,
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
        collapsed ? 'w-[58px]' : 'w-[224px]'
      } shrink-0 bg-[#0d0d10] flex flex-col select-none transition-[width] duration-150 relative z-20`}
    >
      {/* Top workspace switcher */}
      <div className="h-[52px] px-3 flex items-center justify-between relative">
        {!collapsed ? (
          <button
            type="button"
            onClick={() => setWsOpen((v) => !v)}
            className="flex items-center gap-2 px-1.5 py-1 rounded-[8px] hover:bg-[#27272a]/70 transition-colors text-left cursor-pointer"
          >
            <span className="w-6 h-6 rounded-[6px] bg-[#18181b] border border-white/10 flex items-center justify-center text-[11px] font-medium text-[#d4d4d8]">
              {currentWs.initial}
            </span>
            <span className="text-[13.5px] font-semibold text-[#fafafa] tracking-[-0.01em] truncate max-w-[110px]">
              {currentWs.name}
            </span>
            <ChevronsUpDown className="w-3.5 h-3.5 text-[#9f9fa9]" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className="mx-auto w-7 h-7 rounded-[6px] bg-[#18181b] border border-white/10 flex items-center justify-center text-[12px] font-semibold text-[#fafafa] hover:border-white/20 cursor-pointer"
          >
            {currentWs.initial}
          </button>
        )}

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/70 transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}

        {wsOpen && !collapsed && (
          <div className="absolute left-3 top-[48px] w-[200px] bg-[#18181b] border border-white/10 rounded-[10px] shadow-xl p-1 z-50">
            <div className="px-2 py-1 text-[11px] font-medium text-[#9f9fa9]">
              Workspaces
            </div>
            {WORKSPACES.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => {
                  onSelectWorkspace(ws.id);
                  setWsOpen(false);
                }}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-[7px] text-[13.5px] hover:bg-[#27272a] text-[#fafafa] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-[5px] bg-[#27272a] border border-white/10 flex items-center justify-center text-[11px] font-medium text-[#d4d4d8]">
                    {ws.initial}
                  </span>
                  <span>{ws.name}</span>
                </span>
                {ws.id === workspaceId && (
                  <Check className="w-3.5 h-3.5 text-[#fafafa]" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Primary navigation — strictly monochrome matching app.qontext.ai */}
      <nav className="px-2.5 pt-1 flex-1 space-y-0.5" aria-label="Main navigation">
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full h-8 ${
                collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
              } flex items-center rounded-[8px] text-[13.5px] transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#27272a] text-[#fafafa] font-medium'
                  : 'text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={isActive ? 'text-[#fafafa]' : 'text-[#9f9fa9]'}>
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>

              {!collapsed && item.badge && (
                <span className="text-[10.5px] leading-none font-medium px-1.5 py-[3px] rounded-[5px] bg-white/[0.08] text-[#d4d4d8] border border-white/10">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className="w-full h-8 mt-2 flex items-center justify-center rounded-[8px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50 cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
      </nav>

      {/* Bottom credits + profile footer */}
      <div className="mt-auto pb-1">
        {!collapsed ? (
          <>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              className={`w-full px-3.5 py-2.5 flex items-center justify-between text-[13px] transition-colors cursor-pointer ${
                activeSection === 'billing'
                  ? 'text-[#fafafa]'
                  : 'text-[#9f9fa9] hover:text-[#fafafa]'
              }`}
            >
              <span className="flex items-center gap-2">
                <CreditsCoinsIcon className="w-4 h-4 text-[#9f9fa9]" />
                <span>Credits</span>
              </span>
              <span className="tabular-nums text-[12px]">
                <span className="text-[#fafafa]">99.9K</span>
                <span className="text-[#71717b]"> / 100K</span>
              </span>
            </button>

            <div className="mx-3 border-t border-white/10" />

            <div className="px-3 py-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectSection('billing')}
                className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer"
              >
                <span className="w-7 h-7 shrink-0 rounded-full bg-[#18181b] border border-white/10 flex items-center justify-center text-[11px] font-medium text-[#e4e4e7]">
                  JH
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-[13px] font-medium text-[#fafafa] truncate">
                    Jan Heiselbetz
                  </span>
                  <span className="block text-[11.5px] text-[#9f9fa9] truncate">
                    jan.heiselbetz@finn.co...
                  </span>
                </span>
              </button>

              <button
                type="button"
                title="Help and what's new"
                className="relative p-1 rounded-[7px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/70 shrink-0 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                <span className="w-[6px] h-[6px] rounded-full bg-[#412bcf] absolute top-0.5 right-0.5 ring-2 ring-[#0d0d10]" />
              </button>
            </div>
          </>
        ) : (
          <div className="border-t border-white/10 py-3 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              title="Credits: 99.9K / 100K"
              className="p-1.5 rounded-[7px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50 cursor-pointer"
            >
              <CreditsCoinsIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              title="Jan Heiselbetz"
              className="w-7 h-7 rounded-full bg-[#18181b] border border-white/10 flex items-center justify-center text-[11px] font-medium text-[#e4e4e7] cursor-pointer"
            >
              JH
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
