import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

export type BannerTone = 'info' | 'success' | 'warning' | 'danger';

interface BannerToneConfig {
  readonly accent: string;
  readonly Icon: LucideIcon;
}

const TONE_CONFIG: Record<BannerTone, BannerToneConfig> = {
  info: { accent: 'var(--ps-info)', Icon: Info },
  success: { accent: 'var(--ps-accent)', Icon: CircleCheck },
  warning: { accent: 'var(--ps-warning)', Icon: TriangleAlert },
  danger: { accent: 'var(--ps-danger)', Icon: CircleAlert },
};

export interface BannerProps {
  readonly tone?: BannerTone;
  readonly title?: string;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly className?: string;
}

export function Banner({ tone = 'info', title, children, action, className }: BannerProps) {
  const { accent, Icon } = TONE_CONFIG[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'rounded-xl border border-l-[3px] border-line bg-elevated p-3 shadow-sm',
        className,
      )}
      style={{ borderLeftColor: accent }}
    >
      <div className="flex items-start gap-2.5">
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none" style={{ color: accent }} />
        <div className="min-w-0 flex-1">
          {title !== undefined ? (
            <p className="text-[12.5px] font-semibold leading-snug text-text">{title}</p>
          ) : null}
          <div
            className={cn(
              'break-words text-[12px] leading-relaxed text-muted',
              title !== undefined && 'mt-0.5',
            )}
          >
            {children}
          </div>
          {action !== undefined ? (
            <div className="mt-2.5 flex flex-wrap gap-2">{action}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
