import { CircleCheck, RefreshCw } from 'lucide-react';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import { HEARTBEAT_INTERVAL_MS } from '@/core/contracts/protocol';
import { ROADMAP_PHASES } from '@/features/planned/plannedFeatures';
import { cn } from '@/shared/lib/cn';
import { getSessionGuidance } from '@/shared/lib/session-status';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { ViewHeader } from '@/shared/ui/ViewHeader';

export interface OverviewViewProps {
  readonly state: SessionState;
  readonly onConnect: () => void;
}

const FOUNDATION_ITEMS = [
  {
    title: 'Real side-panel session',
    detail:
      'The toolbar action opens the panel and a validated handshake connects it to the active page.',
  },
  {
    title: 'Element inspector',
    detail:
      'Pick an element to inspect its DOM path, ancestry, attributes, box model, and computed styles.',
  },
  {
    title: 'Local, typed foundation',
    detail:
      'Versioned messaging, local settings, and strict boundaries keep the runtime predictable.',
  },
] as const;

export function OverviewView({ state, onConnect }: OverviewViewProps) {
  const guidance = getSessionGuidance(state);
  const heartbeatSeconds = HEARTBEAT_INTERVAL_MS / 1000;
  const showRetryAction = guidance.actionLabel !== null && state.phase !== 'connecting';

  return (
    <div>
      <ViewHeader
        eyebrow="Phase 2 — Element inspector"
        title="Overview"
        description="A live view of your inspection session and the element inspector."
      />

      <div className="space-y-3">
        <section
          aria-labelledby="session-heading"
          className="ps-live-card rounded-2xl border border-line p-3.5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
            <h2
              id="session-heading"
              className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted"
            >
              Inspection session
            </h2>
            <StatusBadge state={state} className="shrink-0" />
          </div>

          {state.phase === 'connected' && state.page !== null && state.sessionId !== null ? (
            <div className="mt-3">
              <p className="line-clamp-2 break-words font-display text-[18px] font-semibold leading-snug tracking-[-0.01em] text-text">
                {state.page.title}
              </p>
              <p
                className="mt-1 truncate font-mono text-[11px] text-muted"
                title={state.page.origin + state.page.pathname}
              >
                {state.page.origin}
                {state.page.pathname === '/' ? '' : state.page.pathname}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 flex-none rounded-full bg-accent"
                  />
                  <span className="truncate">Live lease · heartbeat every {heartbeatSeconds}s</span>
                </span>
                <Button variant="secondary" size="sm" onClick={onConnect}>
                  <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  Reconnect
                </Button>
              </div>

              <p className="mt-3 border-t border-line pt-3 text-[12px] leading-relaxed text-muted">
                Session{' '}
                <span className="font-mono text-[11px] text-text">{state.sessionId.slice(-8)}</span>{' '}
                is active. Page data stays in this browser and is released when the session ends.
              </p>
            </div>
          ) : state.phase === 'connecting' ? (
            <div className="mt-3 flex items-start gap-2.5" role="status">
              <Spinner className="mt-0.5" />
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold leading-snug text-text">
                  {guidance.title}
                </p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                  {guidance.description}
                </p>
              </div>
            </div>
          ) : (
            <Banner
              className="mt-3"
              tone={guidance.tone}
              title={guidance.title}
              action={
                showRetryAction && guidance.actionLabel !== null ? (
                  <Button
                    size="sm"
                    variant={
                      state.phase === 'idle' || state.phase === 'permission-required'
                        ? 'primary'
                        : 'secondary'
                    }
                    onClick={onConnect}
                  >
                    {guidance.actionLabel}
                  </Button>
                ) : undefined
              }
            >
              {guidance.description}
            </Banner>
          )}
        </section>

        <section
          aria-labelledby="foundation-heading"
          className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm"
        >
          <p className="ps-eyebrow">Live in this build</p>
          <h2
            id="foundation-heading"
            className="mt-1 font-display text-[15px] font-semibold leading-tight tracking-[-0.01em] text-text"
          >
            Phase 1 foundation
          </h2>
          <ul className="mt-3 space-y-2.5">
            {FOUNDATION_ITEMS.map((item) => (
              <li key={item.title} className="flex items-start gap-2.5">
                <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none text-accent" />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold leading-snug text-text">{item.title}</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="roadmap-heading">
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="roadmap-heading"
              className="font-display text-[15px] font-semibold leading-tight tracking-[-0.01em] text-text"
            >
              Roadmap
            </h2>
            <span className="font-mono text-[10px] text-muted">6 phases</span>
          </div>
          <ol className="mt-2.5 space-y-2">
            {ROADMAP_PHASES.map((item) => (
              <li
                key={item.phase}
                className={cn(
                  'flex gap-2.5 rounded-xl border p-2.5',
                  item.status === 'current'
                    ? 'border-accent/35 bg-accent-soft'
                    : item.status === 'done'
                      ? 'border-line bg-elevated'
                      : 'border-line bg-elevated',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-7 flex-none items-center justify-center rounded-md font-mono text-[10px] font-semibold',
                    item.status === 'current'
                      ? 'bg-accent text-accent-contrast'
                      : item.status === 'done'
                        ? 'bg-accent-soft text-accent'
                        : 'bg-raised text-muted',
                  )}
                >
                  {String(item.phase).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-[12.5px] font-semibold leading-snug text-text">
                      {item.title}
                    </h3>
                    {item.status === 'current' ? (
                      <span className="rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-[0.1em] text-accent-contrast">
                        Now
                      </span>
                    ) : item.status === 'done' ? (
                      <span className="rounded-full border border-accent/30 bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-[0.1em] text-accent">
                        Done
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
