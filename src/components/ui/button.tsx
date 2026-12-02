import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Spinner } from './spinner';

const variants = {
  primary: 'bg-accent text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_1px_2px_rgb(20_40_80/0.18)] hover:bg-accent-hover',
  secondary: 'border border-line bg-surface text-ink shadow-[0_1px_2px_rgb(20_40_80/0.07)] hover:bg-raised',
  ghost: 'text-muted hover:bg-hover hover:text-ink',
  danger: 'border border-line bg-surface text-danger hover:bg-danger-soft',
} as const;

const sizes = { sm: 'h-9 px-3.5 text-[13.5px]', md: 'h-11 px-4.5 text-[15px]' } as const;

export const buttonClass = (variant: keyof typeof variants = 'primary', size: keyof typeof sizes = 'md') =>
  cn(
    'inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-[background-color,transform] duration-100',
    'active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
    sizes[size],
  );

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...rest }: Props) {
  return (
    <button type={type} className={cn(buttonClass(variant, size), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
  active?: boolean;
}

/** Round icon control with a 40px target and an accessible name. */
export function IconButton({ label, children, active, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        'inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted transition-[background-color,color,transform] duration-100',
        'hover:bg-hover hover:text-ink active:scale-95 disabled:pointer-events-none disabled:opacity-40',
        active && 'bg-accent-soft text-accent-text',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
