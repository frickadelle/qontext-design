import {
  ChevronDown,
  CreditCard,
  SlidersHorizontal,
  User,
  Users,
  UserSquare2,
} from 'lucide-react';
import { QButton } from './QButton';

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
    <div className="flex-1 h-full overflow-y-auto bg-[#111114]">
      <div className="max-w-[1140px] mx-auto px-12 py-14 flex gap-12">
        {/* Settings subnav matching screenshot */}
        <div className="w-[196px] shrink-0 select-none">
          <h2 className="text-[16px] font-semibold text-[#fafafa] px-2.5 mb-4">
            Settings
          </h2>

          <div className="text-[12px] text-[#71717b] px-2.5 mb-1.5">Personal</div>
          <button
            type="button"
            className="w-full h-9 px-2.5 rounded-[8px] flex items-center gap-2.5 text-[14px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/40 mb-4 cursor-pointer"
          >
            <UserSquare2 className="w-4 h-4 text-[#9f9fa9]" />
            <span>Profile</span>
          </button>

          <div className="text-[12px] text-[#71717b] px-2.5 mb-1.5">Workspace</div>
          <div className="space-y-0.5">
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
                  className={`w-full h-9 px-2.5 rounded-[8px] flex items-center gap-2.5 text-[14px] transition-colors cursor-pointer ${
                    item.active
                      ? 'bg-[#27272a]/70 text-[#fafafa] font-medium'
                      : 'text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/40'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      item.active ? 'text-[#8b96fd]' : 'text-[#9f9fa9]'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Billing main content */}
        <div className="flex-1 min-w-0 max-w-[820px]">
          <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#fafafa] mb-6">
            Billing
          </h1>

          {/* Plan card */}
          <div className="rounded-[14px] border border-white/10 bg-[#111114] p-6 mb-7 flex items-center justify-between">
            <div>
              <div className="text-[16px] font-semibold text-[#fafafa]">Explore</div>
              <div className="text-[14px] text-[#9f9fa9] mt-1">
                Free plan · 100K credits included
              </div>
            </div>
            <QButton variant="primary">Upgrade</QButton>
          </div>

          <h2 className="text-[16px] font-semibold text-[#fafafa] mb-4">Usage</h2>

          {/* Credits bar */}
          <div className="rounded-[14px] border border-white/10 bg-[#111114] p-6 mb-5">
            <div className="text-[15px] font-semibold text-[#fafafa] mb-4">
              Credits
            </div>
            <div className="flex items-center justify-between text-[13.5px] mb-2">
              <span className="text-[#fafafa]">0% used</span>
              <span className="text-[#9f9fa9]">8.7 of 100K credits</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#27272a] overflow-hidden mb-3">
              <div className="h-full w-[1%] bg-[#412bcf] rounded-full" />
            </div>
            <div className="text-[13px] text-[#9f9fa9]">
              Current period resets on Dec 21, 2026
            </div>
          </div>

          {/* Daily credit usage chart */}
          <div className="rounded-[14px] border border-white/10 bg-[#111114] p-6">
            <div className="flex items-center justify-between mb-6">
              <span className="text-[15px] font-semibold text-[#fafafa]">
                Daily credit usage
              </span>
              <QButton variant="outline">
                <span>This period</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#9f9fa9]" />
              </QButton>
            </div>

            <div className="h-[168px] flex items-end gap-4 pl-6 pr-2 border-b border-white/10 relative">
              <div className="absolute left-0 top-0 bottom-0 flex flex-col justify-between text-[12px] text-[#71717b]">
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
                      className="w-full max-w-[52px] rounded-t-[6px] bg-[#232258] border border-[#363487]/60"
                      style={{ height: `${(d.value / 9) * 100}%` }}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="flex gap-4 pl-6 pr-2 mt-2.5 text-[12px] text-[#71717b]">
              {DAILY_USAGE.map((d) => (
                <div key={d.date} className="flex-1 text-center">
                  {d.date}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-5 mt-5 text-[13px] text-[#9f9fa9]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#412bcf]" />
                <span className="border-b border-dotted border-white/30">Agents</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#262560]" />
                <span className="border-b border-dotted border-white/30">Files</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#363488]" />
                <span className="border-b border-dotted border-white/30">Searches</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
