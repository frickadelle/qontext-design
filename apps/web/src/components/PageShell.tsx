import type { ReactNode } from 'react';

/**
 * Unified Qontext Inset Paper Container (the #111114 rounded box floating on #0d0d10 shell)
 */
export function InsetPanel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`h-full bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[14px] overflow-hidden flex min-w-0 ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Unified vertical scroll page layout used by Sources, Clients, Billing, and Design System.
 * Guarantees identical top offset (pt-14), horizontal padding, and column width across views.
 */
export function PageScroll({
  children,
  withSubnav = false,
}: {
  children: ReactNode;
  withSubnav?: boolean;
}) {
  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#111114]">
      <div
        className={`max-w-[1040px] mx-auto px-4 sm:px-8 lg:px-10 pt-6 sm:pt-10 lg:pt-14 pb-12 sm:pb-16 ${
          withSubnav ? 'flex flex-col md:flex-row gap-6 md:gap-10 items-start' : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/** Unified page H1 + right CTA header */
export function PageHeader({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 mb-6 min-h-[34px]">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#fafafa] leading-tight">
        {title}
      </h1>
      {action}
    </div>
  );
}

/** Unified Qontext bordered section card */
export function SectionCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[12px] border border-white/10 bg-[#111114] p-6 ${className}`}
    >
      {children}
    </div>
  );
}
