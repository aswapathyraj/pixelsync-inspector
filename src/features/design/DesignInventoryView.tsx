import type { DesignInventoryState } from '@/core/application/design/design-inventory-service';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import { getSessionGuidance } from '@/shared/lib/session-status';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { ViewHeader } from '@/shared/ui/ViewHeader';

type Mode = 'colors' | 'typography' | 'spacing';

export interface DesignInventoryViewProps {
  readonly mode: Mode;
  readonly sessionState: SessionState;
  readonly inventoryState: DesignInventoryState;
  readonly onRefresh: () => void;
}

const META: Record<Mode, { eyebrow: string; title: string; description: string; empty: string }> = {
  colors: {
    eyebrow: 'Phase 3 — Design extraction',
    title: 'Colors',
    description: 'Colors discovered from computed styles on the current page.',
    empty: 'No visible colors were found.',
  },
  typography: {
    eyebrow: 'Phase 3 — Design extraction',
    title: 'Typography',
    description: 'Font styles discovered from computed styles on the current page.',
    empty: 'No typography styles were found.',
  },
  spacing: {
    eyebrow: 'Phase 3 — Design extraction',
    title: 'Spacing',
    description: 'Spacing values discovered from computed layout styles on the current page.',
    empty: 'No spacing values were found.',
  },
};

export function DesignInventoryView({
  mode,
  sessionState,
  inventoryState,
  onRefresh,
}: DesignInventoryViewProps) {
  const meta = META[mode];
  const connected = sessionState.phase === 'connected';
  const guidance = getSessionGuidance(sessionState);
  const inv = inventoryState.inventory;

  return (
    <div>
      <ViewHeader eyebrow={meta.eyebrow} title={meta.title} description={meta.description} />
      <div className="space-y-3">
        {!connected ? (
          <Banner tone={guidance.tone} title={guidance.title}>
            {guidance.description}
          </Banner>
        ) : (
          <>
            <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={onRefresh}
                  disabled={inventoryState.status === 'loading'}
                >
                  {inventoryState.status === 'loading'
                    ? 'Scanning…'
                    : inv
                      ? 'Refresh'
                      : 'Scan page'}
                </Button>
                {inv ? (
                  <span className="text-[11px] text-muted">
                    {inv.scannedElements} elements scanned{inv.truncated ? ' (truncated)' : ''}
                  </span>
                ) : null}
              </div>
              {inventoryState.status === 'error' && inventoryState.error ? (
                <p className="mt-2 text-[12px] text-danger">{inventoryState.error.message}</p>
              ) : null}
            </section>

            {!inv ? (
              <section className="rounded-2xl border border-dashed border-line bg-elevated p-4 text-center shadow-sm">
                <p className="text-[13px] font-semibold text-text">No scan yet</p>
                <p className="mt-1 text-[12px] text-muted">
                  Scan the connected page to extract {meta.title.toLowerCase()}.
                </p>
              </section>
            ) : mode === 'colors' ? (
              <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
                {inv.colors.length === 0 ? (
                  <p className="text-[12px] text-muted">{meta.empty}</p>
                ) : (
                  <ul className="space-y-2">
                    {inv.colors.map((item) => (
                      <li key={item.value} className="flex items-center gap-2.5">
                        <span
                          className="h-7 w-7 flex-none rounded-md border border-line"
                          style={{ backgroundColor: item.value }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[11px] text-text">{item.value}</p>
                          <p className="text-[10px] text-muted">
                            {item.usages.join(', ')} · {item.count}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : mode === 'typography' ? (
              <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
                {inv.typography.length === 0 ? (
                  <p className="text-[12px] text-muted">{meta.empty}</p>
                ) : (
                  <ul className="space-y-2">
                    {inv.typography.map((item, i) => (
                      <li
                        key={`${item.fontFamily}-${item.fontSize}-${item.fontWeight}-${i}`}
                        className="rounded-lg border border-line bg-bg p-2.5"
                      >
                        <p
                          className="truncate text-[12px] text-text"
                          style={{ fontFamily: item.fontFamily, fontSize: '13px' }}
                        >
                          {item.fontFamily || '(unknown)'}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-muted">
                          {item.fontSize} / {item.fontWeight} / lh {item.lineHeight} / ls{' '}
                          {item.letterSpacing} · {item.count}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : (
              <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
                {inv.spacing.length === 0 ? (
                  <p className="text-[12px] text-muted">{meta.empty}</p>
                ) : (
                  <ul className="space-y-2">
                    {inv.spacing.map((item) => (
                      <li key={item.value} className="flex items-center gap-2.5">
                        <span
                          className="h-2 flex-none rounded bg-accent/60"
                          style={{ width: `min(${item.value}, 160px)` }}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[11px] text-text">{item.value}</span>
                        <span className="text-[10px] text-muted">· {item.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
