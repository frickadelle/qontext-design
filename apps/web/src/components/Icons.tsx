import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

/** Tilted bookshelf icon matching Qontext "Context" nav item */
export function ContextBooksIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <rect x="2.5" y="3" width="2.75" height="12" rx="0.6" />
      <rect x="7" y="3" width="2.75" height="12" rx="0.6" />
      <path d="M11.7 3.5l2.6-.7 2.2 11.4-2.6.7-2.2-11.4z" />
    </svg>
  );
}

/** Document with +/- icon matching Qontext "Changes" nav item */
export function ChangesDiffIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <path d="M10.5 2.5H4.75A1.25 1.25 0 003.5 3.75v10.5A1.25 1.25 0 004.75 15.5h8.5a1.25 1.25 0 001.25-1.25V6.5l-4-4z" />
      <path d="M10.5 2.5v4h4" />
      <path d="M9 8.2v2.8M7.6 9.6h2.8M7.6 12.8h2.8" />
    </svg>
  );
}

/** Database cylinder icon matching Qontext "Sources" nav item */
export function SourcesDbIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <ellipse cx="9" cy="4.75" rx="5.5" ry="2" />
      <path d="M3.5 4.75v8.5c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2v-8.5" />
      <path d="M3.5 9c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2" />
    </svg>
  );
}

/** Bot / MCP Client icon matching Qontext "Clients" nav item */
export function ClientsBotIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <path d="M9 3v2" />
      <circle cx="9" cy="2.4" r="0.6" fill="currentColor" stroke="none" />
      <rect x="3.5" y="5" width="11" height="9" rx="2" />
      <path d="M2 8.5h1.5M14.5 8.5H16" />
      <circle cx="7" cy="9.2" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="11" cy="9.2" r="0.8" fill="currentColor" stroke="none" />
      <path d="M7.2 11.8h3.6" />
    </svg>
  );
}

/**
 * Monochrome palette with paint dots (Claude Design style, native to Qontext's monochrome stroke system)
 */
export function DesignPaletteIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <path d="M9 2.25C5.27 2.25 2.25 5.27 2.25 9c0 3.73 3.02 6.75 6.75 6.75 1.12 0 1.88-.72 1.88-1.56 0-.42-.16-.79-.42-1.08-.25-.28-.41-.64-.41-1.03 0-.84.68-1.52 1.52-1.52h1.78c1.32 0 2.4-1.08 2.4-2.4C15.75 4.84 12.73 2.25 9 2.25z" />
      <circle cx="6.2" cy="7.2" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="9.1" cy="5.5" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="12.1" cy="7.0" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="6.0" cy="10.6" r="0.95" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Monochrome image-frame icon matching Qontext "Assets" nav item */
export function AssetsLibraryIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <rect x="2.75" y="3" width="12.5" height="12" rx="2" />
      <circle cx="6.75" cy="7" r="1.2" />
      <path d="M15 11.75l-3.1-3.1a1 1 0 00-1.42 0L4.75 14.4" />
    </svg>
  );
}

/** Monochrome bar-chart icon matching Qontext "Analytics" nav item */
export function AnalyticsChartIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <path d="M3 14.5h12" />
      <rect x="4.2" y="9.2" width="2.2" height="5.3" rx="0.5" />
      <rect x="7.9" y="6.2" width="2.2" height="8.3" rx="0.5" />
      <rect x="11.6" y="3.5" width="2.2" height="11" rx="0.5" />
    </svg>
  );
}

/** Coins icon matching Qontext "Credits" footer item */
export function CreditsCoinsIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <circle cx="7" cy="7.5" r="3.75" />
      <path d="M10.2 6.2a3.75 3.75 0 112.1 6.7 3.75 3.75 0 01-5.15-1.5" />
    </svg>
  );
}

/** Structure hierarchy icon matching Qontext "Structure" row */
export function StructureTreeIcon({ className = 'w-4 h-4', ...props }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} {...props}>
      <path d="M3.5 4h3.5M3.5 8.5h4.5M3.5 13h4.5" />
      <path d="M10.5 4h4M10.5 8.5h4M10.5 13h3" />
    </svg>
  );
}

/** Outlined multi-file folder illustration for Context empty state */
export function EmptyFilesIllustration({ className = 'w-24 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 64" fill="none" className={className}>
      <g stroke="var(--input)" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        <rect x="10" y="16" width="22" height="30" rx="3" transform="rotate(-10 10 16)" fill="var(--card)" />
        <path d="M16 24l10-1.8M17.2 30l8-1.4M18.4 36l6-1" />
        <rect x="64" y="14" width="22" height="30" rx="3" transform="rotate(10 64 14)" fill="var(--card)" />
        <path d="M68 23l9 1.6M67 29l7 1.2" />
        <path
          d="M28 16h12l4 5h22a3 3 0 013 3v24a3 3 0 01-3 3H28a3 3 0 01-3-3V19a3 3 0 013-3z"
          fill="var(--background)"
        />
      </g>
    </svg>
  );
}

/** Outlined changes illustration for Changes empty state */
export function EmptyChangesIllustration({ className = 'w-24 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 64" fill="none" className={className}>
      <g stroke="var(--input)" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        <rect x="12" y="18" width="22" height="28" rx="3" transform="rotate(-8 12 18)" fill="var(--card)" />
        <rect x="62" y="18" width="22" height="28" rx="3" transform="rotate(8 62 18)" fill="var(--card)" />
        <path d="M67 26l8 1.2M66 32l8 1.2M65 38l6 1" />
        <path
          d="M35 12h18l8 8v30a3 3 0 01-3 3H35a3 3 0 01-3-3V15a3 3 0 013-3z"
          fill="var(--background)"
        />
        <path d="M53 12v8h8" />
        <path d="M46.5 27v8M42.5 31h8M42.5 40h8" />
      </g>
    </svg>
  );
}

/** Outlined chat bubbles illustration for Right Chat panel empty state */
export function EmptyChatIllustration({ className = 'w-16 h-13' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 52" fill="none" className={className}>
      <g stroke="var(--input)" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M12 16a3 3 0 013-3h18a3 3 0 013 3v14a3 3 0 01-3 3H19l-5 5v-5h-1a1 1 0 01-1-1V16z"
          transform="rotate(-8 22 24)"
          fill="var(--card)"
        />
        <path
          d="M32 14a3 3 0 013-3h14a3 3 0 013 3v12a3 3 0 01-3 3h-3v4l-4-4h-7a3 3 0 01-3-3V14z"
          transform="rotate(8 42 22)"
          fill="var(--background)"
        />
        <path d="M38 18h8M38 22h5" />
      </g>
    </svg>
  );
}
