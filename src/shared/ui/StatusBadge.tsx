import type { SessionState } from '@/core/application/session/inspection-session-service';
import { cn } from '@/shared/lib/cn';
import { getSessionStatusDisplay, type StatusTone } from '@/shared/lib/session-status';

const TONE_STYLES: Record<StatusTone, { container: string; dot: string; label: string }> = {
  neutral: { container: 'border-line bg-elevated', dot: 'bg-faint', label: 'text-muted' },
  progress: { container: 'border-line bg-elevated', dot: 'bg-info ps-pulse', label: 'text-text' },
  success: { container: 'border-accent/35 bg-accent-soft', dot: 'bg-accent', label: 'text-text' },
  warning: { container: 'border-line bg-elevated', dot: 'bg-warning', label: 'text-text' },
  danger: { container: 'border-line bg-elevated', dot: 'bg-danger', label: 'text-text' },
};

export function StatusBadge({
  state,
  className,
}: {
  readonly state: SessionState;
  readonly className?: string;
}) {
  const status = getSessionStatusDisplay(state);
  const styles = TONE_STYLES[status.tone];
  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2 py-[3px] text-[11px] font-semibold leading-none',
        styles.container,
        styles.label,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 flex-none rounded-full', styles.dot)} />
      <span className="truncate">{status.label}</span>
    </span>
  );
}
