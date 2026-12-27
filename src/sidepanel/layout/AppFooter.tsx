import { Download, Settings } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';

export interface AppFooterProps {
  readonly isSettingsActive: boolean;
  readonly isExportActive: boolean;
  readonly onOpenSettings: () => void;
  readonly onOpenExport: () => void;
}

export function AppFooter({
  isSettingsActive,
  isExportActive,
  onOpenSettings,
  onOpenExport,
}: AppFooterProps) {
  return (
    <footer className="flex flex-none items-center gap-1 border-t border-line bg-bg px-2 py-1.5">
      <Button
        variant="ghost"
        size="sm"
        aria-current={isExportActive ? 'page' : undefined}
        onClick={onOpenExport}
        className={cn(
          'h-7 gap-1.5 px-2 text-[11.5px]',
          isExportActive && 'bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent',
        )}
      >
        <Download aria-hidden="true" className="h-3.5 w-3.5" />
        Export
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-current={isSettingsActive ? 'page' : undefined}
        onClick={onOpenSettings}
        className={cn(
          'h-7 gap-1.5 px-2 text-[11.5px]',
          isSettingsActive && 'bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent',
        )}
      >
        <Settings aria-hidden="true" className="h-3.5 w-3.5" />
        Settings
      </Button>
      <span className="min-w-2 flex-1" />
      <span
        className="inline-flex items-center rounded-full border border-line bg-elevated px-2 py-1 text-[10px] font-semibold leading-none text-muted"
        title="Free plan · local-only features"
      >
        Free
      </span>
    </footer>
  );
}
