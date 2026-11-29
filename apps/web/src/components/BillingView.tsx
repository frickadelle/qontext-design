import {
  ChevronDown,
  CreditCard,
  SlidersHorizontal,
  User,
  Users,
  UserSquare2,
} from 'lucide-react';
import { QButton } from './QButton';
import { PageHeader, PageScroll, SectionCard } from './PageShell';

const DAILY_USAGE = [
  { date: 'Nov 21', value: 0 },
  { date: 'Nov 22', value: 0 },
  { date: 'Nov 23', value: 8.7 },
  { date: 'Nov 24', value: 0 },
  { date: 'Nov 25', value: 0 },
  { date: 'Nov 26', value: 0 },
  { date: 'Nov 27', value: 0 },
  { date: 'Nov 28', value: 0 },
];

export function BillingView() {
  return (
    <PageScroll withSubnav>
      {/* Settings subnav aligned identically with Clients */}
      <div className="w-[184px] shrink-0 select-none">
        <h2 className="text-[15px] font-medium text-[var(--foreground)] px-2 mb-4 leading-[32px]">
          Settings
        </h2>

        <div className="text-[12px] text-[var(--muted-foreground)] px-2 mb-2">Personal</div>
        <button
          type="button"
          className="w-full h-8 px-2 rounded-[8px] flex items-center gap-2 text-[14px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60 mb-6 transition-colors cursor-pointer"
        >
          <UserSquare2 className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
          <span>Profile</span>
        </button>

        <div className="text-[12px] text-[var(--muted-foreground)] px-2 mb-2">Workspace</div>
        <div className="space-y-1">
          {[
            { label: 'General', icon: SlidersHorizontal, active: false },
            { label: 'Members', icon: User, active: false },
            { label: 'Groups', icon: Users, active: false },
            { label: 'Billing', icon: CreditCard, active: true },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                className={`w-full h-8 px-2 rounded-[8px] flex items-center gap-2 text-[14px] transition-colors cursor-pointer ${
                  item.active
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/60'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    item.active ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'
                  }`}
                  strokeWidth={1.5}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Billing main content */}
      <div className="flex-1 min-w-0">
        <PageHeader title="Billing" />

        {/* Plan card */}
        <SectionCard className="mb-6 flex items-center justify-between">
          <div>
            <div className="text-[15px] font-medium text-[var(--foreground)]">Explore</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mt-1 tabular-nums">
              Free plan · 100K credits included
            </div>
          </div>
          <QButton variant="primary">Upgrade</QButton>
        </SectionCard>

        <h2 className="text-[15px] font-medium text-[var(--foreground)] mb-4">Usage</h2>

        {/* Credits bar */}
        <SectionCard className="mb-4">
          <div className="text-[14px] font-medium text-[var(--foreground)] mb-4">
            Credits
          </div>
          <div className="flex items-center justify-between text-[13px] mb-2 tabular-nums">
            <span className="text-[var(--foreground)]">0% used</span>
            <span className="text-[var(--muted-foreground)]">8.7 of 100K credits</span>
          </div>
          <div className="w-full h-2 rounded-[4px] bg-[var(--secondary)] overflow-hidden mb-3">
            <div className="h-full w-[1%] bg-[#412bcf] rounded-[4px]" />
          </div>
          <div className="text-[12px] text-[var(--muted-foreground)]">
            Current period resets on Dec 21, 2026
          </div>
        </SectionCard>

        {/* Daily credit usage chart */}
        <SectionCard>
          <div className="flex items-center justify-between mb-6">
            <span className="text-[14px] font-medium text-[var(--foreground)]">
              Daily credit usage
            </span>
            <QButton variant="outline">
              <span>This period</span>
              <ChevronDown className="w-4 h-4 text-[var(--muted-foreground)]" strokeWidth={1.5} />
            </QButton>
          </div>

          <div className="h-[164px] flex items-end gap-4 pl-6 pr-2 border-b border-[var(--border)] relative">
            <div className="absolute left-0 top-0 bottom-0 flex flex-col justify-between font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
              <span>9</span>
              <span>6</span>
              <span>3</span>
              <span>0</span>
            </div>

            {DAILY_USAGE.map((d) => (
              <div
                key={d.date}
                className="flex-1 h-full flex flex-col justify-end items-center"
              >
                {d.value > 0 && (
                  <div
                    className="w-full max-w-[48px] rounded-t-[6px] bg-[#412bcf]"
                    style={{ height: `${(d.value / 9) * 100}%` }}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="flex gap-4 pl-6 pr-2 mt-3 font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {DAILY_USAGE.map((d) => (
              <div key={d.date} className="flex-1 text-center">
                {d.date}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4 mt-4 text-[12px] text-[var(--muted-foreground)]">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-[2px] bg-[#412bcf]" />
              <span>Agents</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-[2px] bg-[#3f3f46]" />
              <span>Files</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-[2px] bg-[var(--secondary)] border border-[var(--input)]" />
              <span>Searches</span>
            </span>
          </div>
        </SectionCard>
      </div>
    </PageScroll>
  );
}
