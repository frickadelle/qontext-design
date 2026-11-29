import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type QButtonVariant = 'primary' | 'outline' | 'ghost';
export type QButtonSize = 'sm' | 'default' | 'icon';

interface QButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: QButtonVariant;
  size?: QButtonSize;
  shortcut?: string[];
  children: ReactNode;
}

export function QButton({
  variant = 'outline',
  size = 'default',
  shortcut,
  className = '',
  children,
  ...props
}: QButtonProps) {
  const variantClass =
    variant === 'primary'
      ? 'q-btn-primary'
      : variant === 'ghost'
        ? 'q-btn-ghost'
        : 'q-btn-outline';

  const sizeClass =
    size === 'icon'
      ? 'h-8 w-8 p-0 justify-center'
      : size === 'sm'
        ? 'h-8 px-3 text-[13px] gap-2'
        : 'h-8 px-3 text-[14px] gap-2';

  return (
    <button
      type={props.type ?? 'button'}
      className={`inline-flex items-center font-medium whitespace-nowrap select-none cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)] ${variantClass} ${sizeClass} ${className}`}
      {...props}
    >
      {children}
      {shortcut && shortcut.length > 0 && (
        <span className="inline-flex items-center gap-1 ml-1 -mr-1">
          {shortcut.map((key) => (
            <kbd
              key={key}
              className={`inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-[5px] text-[11px] font-medium font-sans leading-none ${
                variant === 'primary'
                  ? 'bg-black/20 text-white/85'
                  : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'
              }`}
            >
              {key}
            </kbd>
          ))}
        </span>
      )}
    </button>
  );
}
