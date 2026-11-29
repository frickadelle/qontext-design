import type { ReactNode } from 'react';

/**
 * Unified Qontext Inset Paper Container (rounded box floating on --sidebar shell)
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
      className={`h-full bg-[var(--background)] border border-[var(--border)] rounded-[14px] overflow-hidden flex min-w-0 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none ${className}`}
    >
      {children}
    </div>
  );
}

/** Standardized two-pane workspace shell (used by Context & Human review) */
export function SplitPane({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex-1 flex min-w-0 h-full bg-[var(--background)] ${className}`}>
      {children}
    </div>
  );
}

/** Standardized secondary left pane inside SplitPane */
export function SplitSidebar({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <aside
      className={`w-[240px] shrink-0 bg-[var(--surface-subtle)] border-r border-[var(--border)] flex flex-col select-none ${className}`}
    >
      {children}
    </aside>
  );
}

/** Standardized right workspace pane inside SplitPane */
export function SplitMain({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex-1 flex flex-col min-w-0 bg-[var(--background)] ${className}`}>
      {children}
    </div>
  );
}

/** Standardized 56px top bar inside SplitSidebar / SplitMain */
export function SplitHeader({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`h-14 px-4 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0 ${className}`}
    >
      {children}
    </div>
  );
}

/** Standardized centered empty state across all workspace views */
export function EmptyState({
  illustration,
  title,
  description,
}: {
  illustration: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="m-auto text-center pb-14 select-none px-6">
      <div className="flex justify-center mb-4">{illustration}</div>
      <h2 className="text-[15px] font-medium text-[var(--foreground)] mb-1">{title}</h2>
      <p className="text-[13px] text-[var(--muted-foreground)] max-w-[42ch]">{description}</p>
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
    <div className="flex-1 h-full overflow-y-auto bg-[var(--background)]">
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
      <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--foreground)] leading-tight">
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
      className={`rounded-[12px] border border-[var(--border)] bg-[var(--card)] p-6 ${className}`}
    >
      {children}
    </div>
  );
}
