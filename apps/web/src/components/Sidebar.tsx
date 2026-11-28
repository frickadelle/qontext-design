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
          <div className="absolute left-3 top-14 w-[216px] bg-[#19191b] border border-[rgba(237,237,237,0.10)] rounded-[12px] p-1 z-50">
            <div className="px-2 py-1 text-[12px] text-[#85858b]">Workspaces</div>
            {WORKSPACES.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => {
                  onSelectWorkspace(ws.id);
                  setWsOpen(false);
                }}
                className="w-full h-8 flex items-center justify-between px-2 rounded-[8px] text-[14px] hover:bg-[#232325] text-[#ededed] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-[4px] bg-[#232325] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[12px] font-medium text-[#ededed]">
                    {ws.initial}
                  </span>
                  <span>{ws.name}</span>
                </span>
                {ws.id === workspaceId && (
                  <Check className="w-4 h-4 text-[#ededed]" strokeWidth={1.5} />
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

      {/* Bottom credits + profile footer — quiet graphite, no glowing dots */}
      <div className="mt-auto pb-2">
        {!collapsed ? (
          <>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              className={`w-full h-10 px-4 flex items-center justify-between text-[13px] transition-colors cursor-pointer ${
                activeSection === 'billing'
                  ? 'text-[#ededed]'
                  : 'text-[#a1a1a6] hover:text-[#ededed]'
              }`}
            >
              <span className="flex items-center gap-2">
                <CreditsCoinsIcon className="w-4 h-4 text-[#85858b]" />
                <span>Credits</span>
              </span>
              <span className="tabular-nums font-mono-code text-[12px]">
                <span className="text-[#ededed]">99.9K</span>
                <span className="text-[#85858b]"> / 100K</span>
              </span>
            </button>

            <div className="mx-3 border-t border-[rgba(237,237,237,0.08)]" />

            <div className="px-3 py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectSection('billing')}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
              >
                <span className="w-8 h-8 shrink-0 rounded-full bg-[#19191b] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[12px] font-medium text-[#ededed]">
                  JH
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-[13px] font-medium text-[#ededed] truncate">
                    Jan Heiselbetz
                  </span>
                  <span className="block text-[12px] text-[#85858b] truncate">
                    jan.heiselbetz@finn.com
                  </span>
                </span>
              </button>

              <button
                type="button"
                title="Help"
                className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] shrink-0 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </>
        ) : (
          <div className="border-t border-[rgba(237,237,237,0.08)] py-3 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              title="Credits: 99.9K / 100K"
              className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#85858b] hover:text-[#ededed] hover:bg-[#232325]/60 cursor-pointer"
            >
              <CreditsCoinsIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectSection('billing')}
              title="Jan Heiselbetz"
              className="w-8 h-8 rounded-full bg-[#19191b] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[12px] font-medium text-[#ededed] cursor-pointer"
            >
              JH
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
