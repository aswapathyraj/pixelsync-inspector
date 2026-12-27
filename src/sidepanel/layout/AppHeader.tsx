import { Globe, Settings } from 'lucide-react';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import { displayHost } from '@/core/domain/elements/page-identity';
import { IconButton } from '@/shared/ui/IconButton';
import { StatusBadge } from '@/shared/ui/StatusBadge';

export interface AppHeaderProps {
  readonly state: SessionState;
  readonly isSettingsActive: boolean;
  readonly onOpenSettings: () => void;
}

function scopeLabel(state: SessionState): string {
  if (state.phase === 'connected' && state.page !== null) {
    return displayHost(state.page.origin);
  }
  switch (state.phase) {
    case 'idle':
      return 'No tab connected';
    case 'connecting':
      return 'Connecting…';
    case 'permission-required':
      return 'Reconnect to inspect';
    case 'unsupported':
      return 'Page not supported';
    case 'error':
    case 'connected':
      return 'No page connected';
  }
}

export function AppHeader({ state, isSettingsActive, onOpenSettings }: AppHeaderProps) {
  const scope = scopeLabel(state);
  const scopeTitle = state.phase === 'connected' && state.page !== null ? state.page.url : scope;

  return (
    <header className="flex-none border-b border-line bg-bg">
      <div className="flex items-center gap-2 px-3 pb-2 pt-2.5">
        <span className="flex h-7 w-7 flex-none items-center justify-center overflow-hidden rounded-lg">
          <img
            src="/brand/logo-mark.png"
            alt=""
            width={28}
            height={28}
            className="brand-mark-dark h-full w-full object-contain"
          />
          <img
            src="/brand/logo-mark-light.png"
            alt=""
            width={28}
            height={28}
            className="brand-mark-light h-full w-full object-contain"
          />
        </span>
        <p className="min-w-0 flex-1 truncate font-display text-[14px] font-semibold leading-tight tracking-[-0.01em] text-text">
          PixelSync Inspector
        </p>
        <IconButton
          label="Open settings"
          icon={<Settings />}
          size="sm"
          tone={isSettingsActive ? 'accent' : 'ghost'}
          aria-current={isSettingsActive ? 'page' : undefined}
          onClick={onOpenSettings}
        />
      </div>

      <div className="flex items-center gap-2 px-3 pb-2.5">
        <div aria-live="polite" className="flex flex-none items-center">
          <StatusBadge state={state} />
        </div>
        <span
          className="inline-flex min-w-0 flex-1 items-center justify-end gap-1 text-[11px] leading-none text-muted"
          title={scopeTitle}
        >
          <Globe aria-hidden="true" className="h-3 w-3 flex-none text-faint" />
          <span className="truncate font-mono text-[10.5px]">{scope}</span>
        </span>
      </div>
    </header>
  );
}
