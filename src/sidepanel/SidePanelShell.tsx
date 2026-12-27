import { useEffect, useRef, type ReactNode } from 'react';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import { AppFooter } from '@/sidepanel/layout/AppFooter';
import { AppHeader } from '@/sidepanel/layout/AppHeader';
import { NavigationRail } from '@/sidepanel/navigation/NavigationRail';
import type { NavViewId } from '@/sidepanel/navigation/nav-items';

export interface SidePanelShellProps {
  readonly activeView: NavViewId | 'settings';
  readonly sessionState: SessionState;
  readonly onNavigate: (view: NavViewId) => void;
  readonly onOpenSettings: () => void;
  readonly onOpenExport: () => void;
  readonly children: ReactNode;
}

export function SidePanelShell({
  activeView,
  sessionState,
  onNavigate,
  onOpenSettings,
  onOpenExport,
  children,
}: SidePanelShellProps) {
  const mainRef = useRef<HTMLElement | null>(null);
  const lastViewRef = useRef<NavViewId | 'settings'>(activeView);

  useEffect(() => {
    const main = mainRef.current;
    if (main === null) {
      return;
    }
    main.scrollTop = 0;
    if (lastViewRef.current === activeView) {
      return;
    }
    lastViewRef.current = activeView;
    main.focus({ preventScroll: true });
  }, [activeView]);

  const isSettingsActive = activeView === 'settings';

  return (
    <div className="ps-shell flex flex-col bg-bg text-text">
      <a className="ps-skip-link" href="#main-content">
        Skip to main content
      </a>

      <AppHeader
        state={sessionState}
        isSettingsActive={isSettingsActive}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <NavigationRail activeView={activeView} onNavigate={onNavigate} />
        <main
          ref={mainRef}
          id="main-content"
          aria-labelledby="view-title"
          tabIndex={-1}
          className="ps-main-scroll min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 focus-visible:outline-offset-[-2px]"
        >
          {children}
        </main>
      </div>

      <AppFooter
        isSettingsActive={isSettingsActive}
        isExportActive={activeView === 'tokens'}
        onOpenSettings={onOpenSettings}
        onOpenExport={onOpenExport}
      />
    </div>
  );
}
