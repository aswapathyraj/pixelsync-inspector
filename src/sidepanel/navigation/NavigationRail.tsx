import { cn } from '@/shared/lib/cn';
import { NAV_ITEMS, type NavViewId } from '@/sidepanel/navigation/nav-items';

export interface NavigationRailProps {
  readonly activeView: NavViewId | 'settings';
  readonly onNavigate: (view: NavViewId) => void;
}

export function NavigationRail({ activeView, onNavigate }: NavigationRailProps) {
  return (
    <nav
      aria-label="Primary"
      className="flex w-12 flex-none flex-col items-center gap-1 border-r border-line bg-bg px-2 py-2.5"
    >
      {NAV_ITEMS.map((item) => {
        const active = activeView === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              onNavigate(item.id);
            }}
            className={cn(
              'nav-item flex h-8 w-8 flex-none items-center justify-center rounded-[10px] transition-colors duration-150',
              active ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-raised hover:text-text',
            )}
          >
            <Icon
              aria-hidden="true"
              className="h-[17px] w-[17px]"
              strokeWidth={active ? 2.2 : 1.8}
            />
            <span aria-hidden="true" className="nav-tooltip">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
