import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'title'
> {
  readonly label: string;
  readonly icon: ReactNode;
  readonly size?: 'sm' | 'md';
  readonly tone?: 'default' | 'ghost' | 'accent';
}

const SIZES = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-8 w-8 rounded-[10px]',
} as const;

const TONES = {
  default: 'border border-line bg-elevated text-muted hover:bg-raised hover:text-text',
  ghost: 'text-muted hover:bg-raised hover:text-text',
  accent: 'bg-accent-soft text-accent hover:brightness-110',
} as const;

export function IconButton({
  label,
  icon,
  size = 'md',
  tone = 'default',
  type = 'button',
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex flex-none items-center justify-center transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:h-4 [&_svg]:w-4',
        SIZES[size],
        TONES[tone],
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
    </button>
  );
}
