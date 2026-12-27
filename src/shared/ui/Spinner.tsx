import { cn } from '@/shared/lib/cn';

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('ps-spinner h-4 w-4', className)} />;
}
