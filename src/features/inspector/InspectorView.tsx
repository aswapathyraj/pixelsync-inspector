import { useEffect, useRef, type ReactNode } from 'react';
import { Crosshair, MousePointerClick, Square, X } from 'lucide-react';
import type { InspectorState } from '@/core/application/inspector/element-inspector-service';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import type { ElementRef, ElementSnapshot } from '@/core/domain/elements/element-inspection';
import { formatElementLabel } from '@/core/domain/elements/element-inspection';
import { getSessionGuidance } from '@/shared/lib/session-status';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { ViewHeader } from '@/shared/ui/ViewHeader';
import { BoxModelDiagram } from '@/features/inspector/BoxModelDiagram';

export interface InspectorViewProps {
  readonly sessionState: SessionState;
  readonly inspector: InspectorState;
  readonly onStartPicker: () => void;
  readonly onStopPicker: () => void;
  readonly onStepPicker: (
    direction: 'parent' | 'first-child' | 'previous-sibling' | 'next-sibling',
  ) => void;
  readonly onConfirmPicker: () => void;
  readonly onInspectElement: (elementId: string) => void;
  readonly onClearSelection: () => void;
  readonly onDismissError: () => void;
}

function refLabel(ref: ElementRef): string {
  return formatElementLabel(ref);
}

function SectionCard({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function DefinitionList({
  items,
}: {
  readonly items: ReadonlyArray<{ label: string; value: string }>;
}) {
  return (
    <dl className="space-y-1.5">
      {items.map((item) => (
        <div key={item.label} className="flex items-start justify-between gap-3">
          <dt className="shrink-0 text-[11px] text-muted">{item.label}</dt>
          <dd className="min-w-0 break-words text-right font-mono text-[11px] text-text">
            {item.value || '—'}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SnapshotDetails({
  selection,
  onInspectElement,
}: {
  readonly selection: ElementSnapshot;
  readonly onInspectElement: (elementId: string) => void;
}) {
  return (
    <div className="space-y-3">
      <SectionCard title="Selected element">
        <div className="space-y-2">
          <p className="break-words font-mono text-[12px] leading-relaxed text-text">
            {refLabel(selection)}
          </p>
          <DefinitionList
            items={[
              { label: 'Tag', value: selection.tagName },
              { label: 'ID', value: selection.domId ?? '—' },
              { label: 'Classes', value: selection.classNames.join(' ') || '—' },
              { label: 'DOM path', value: selection.domPath },
              { label: 'Text preview', value: selection.textPreview || '—' },
            ]}
          />
        </div>
      </SectionCard>

      <SectionCard title="Ancestry">
        <ol className="space-y-1.5">
          {selection.ancestry.map((node, index) => {
            const current = node.elementId === selection.elementId;
            return (
              <li key={`${node.elementId}-${index}`}>
                <button
                  type="button"
                  aria-current={current ? 'true' : undefined}
                  className={
                    'w-full rounded-lg border px-2.5 py-2 text-left transition-colors ' +
                    (current
                      ? 'border-accent/35 bg-accent-soft text-text'
                      : 'border-line bg-bg text-muted hover:bg-raised hover:text-text')
                  }
                  onClick={() => {
                    onInspectElement(node.elementId);
                  }}
                >
                  <span className="block truncate font-mono text-[11px]">{refLabel(node)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {selection.ancestryTruncated ? (
          <p className="mt-2 text-[11px] text-muted">
            Ancestry was truncated to the nearest levels.
          </p>
        ) : null}
      </SectionCard>

      <SectionCard title="Attributes">
        {selection.attributes.length === 0 ? (
          <p className="text-[12px] text-muted">No attributes.</p>
        ) : (
          <dl className="space-y-1.5">
            {selection.attributes.map((attribute) => (
              <div
                key={`${attribute.name}-${attribute.value}`}
                className="flex items-start justify-between gap-3"
              >
                <dt className="shrink-0 font-mono text-[11px] text-muted">{attribute.name}</dt>
                <dd className="min-w-0 break-words text-right font-mono text-[11px] text-text">
                  {attribute.value}
                  {attribute.truncated ? <span className="text-muted"> (truncated)</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {selection.attributesTruncated ? (
          <p className="mt-2 text-[11px] text-muted">Additional attributes were omitted.</p>
        ) : null}
      </SectionCard>

      <SectionCard title="Box model">
        <BoxModelDiagram boxModel={selection.boxModel} />
      </SectionCard>

      <SectionCard title="Computed styles">
        {selection.computedStyles.length === 0 ? (
          <p className="text-[12px] text-muted">No computed styles captured.</p>
        ) : (
          <dl className="space-y-1.5">
            {selection.computedStyles.map((entry) => (
              <div key={entry.name} className="flex items-start justify-between gap-3">
                <dt className="shrink-0 font-mono text-[11px] text-muted">{entry.name}</dt>
                <dd className="min-w-0 break-words text-right font-mono text-[11px] text-text">
                  {entry.value}
                  {entry.truncated ? <span className="text-muted"> (truncated)</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </SectionCard>
    </div>
  );
}

export function InspectorView({
  sessionState,
  inspector,
  onStartPicker,
  onStopPicker,
  onStepPicker,
  onConfirmPicker,
  onInspectElement,
  onClearSelection,
  onDismissError,
}: InspectorViewProps) {
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const wasPickingRef = useRef(false);

  useEffect(() => {
    if (inspector.picking && !wasPickingRef.current) {
      statusRef.current?.focus();
    }
    wasPickingRef.current = inspector.picking;
  }, [inspector.picking]);

  const connected = sessionState.phase === 'connected';
  const guidance = getSessionGuidance(sessionState);
  const candidateText = inspector.candidate ? refLabel(inspector.candidate) : 'No candidate';

  useEffect(() => {
    if (!inspector.picking) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (inspector.busy) return;
      const target = event.target;
      const isInteractive =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName));

      switch (event.key) {
        case 'ArrowUp':
          event.preventDefault();
          onStepPicker('parent');
          break;
        case 'ArrowDown':
          event.preventDefault();
          onStepPicker('first-child');
          break;
        case 'ArrowLeft':
          event.preventDefault();
          onStepPicker('previous-sibling');
          break;
        case 'ArrowRight':
          event.preventDefault();
          onStepPicker('next-sibling');
          break;
        case 'Enter':
          if (!isInteractive) {
            event.preventDefault();
            onConfirmPicker();
          }
          break;
        case 'Escape':
          event.preventDefault();
          onStopPicker();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [inspector.busy, inspector.picking, onConfirmPicker, onStepPicker, onStopPicker]);

  return (
    <div>
      <ViewHeader
        eyebrow="Phase 2 — Element inspector"
        title="Inspector"
        description="Pick an element on the connected page to inspect its structure, box model, and computed styles."
      />

      <div className="space-y-3">
        <section
          aria-labelledby="inspector-session-heading"
          className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
            <h2
              id="inspector-session-heading"
              className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted"
            >
              Inspection session
            </h2>
            <StatusBadge state={sessionState} className="shrink-0" />
          </div>
          {connected && sessionState.page ? (
            <p className="mt-2 truncate text-[12px] text-muted" title={sessionState.page.url}>
              {sessionState.page.title}
            </p>
          ) : null}
        </section>

        {!connected ? (
          <Banner tone={guidance.tone} title={guidance.title}>
            {guidance.description}
          </Banner>
        ) : (
          <>
            <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                {inspector.picking ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onStopPicker}
                    disabled={inspector.busy}
                  >
                    <Square aria-hidden="true" className="h-3.5 w-3.5" />
                    Stop picking
                  </Button>
                ) : (
                  <Button size="sm" onClick={onStartPicker} disabled={inspector.busy}>
                    <Crosshair aria-hidden="true" className="h-3.5 w-3.5" />
                    Pick element
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={onClearSelection}
                  disabled={inspector.busy || inspector.selection === null}
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                  Clear selection
                </Button>
              </div>

              <p
                ref={statusRef}
                tabIndex={-1}
                role="status"
                aria-live="polite"
                className="mt-3 rounded-lg border border-line bg-bg px-2.5 py-2 text-[12px] text-muted outline-none"
              >
                {inspector.picking ? (
                  <>
                    <span className="font-semibold text-text">Picking:</span>{' '}
                    <span className="font-mono text-[11px] text-text">{candidateText}</span>
                    <span className="mt-1 block text-[11px]">
                      Use arrow keys to move, Enter to confirm, Escape to cancel.
                    </span>
                  </>
                ) : inspector.selection ? (
                  <>
                    <span className="font-semibold text-text">Selected:</span>{' '}
                    <span className="font-mono text-[11px] text-text">
                      {refLabel(inspector.selection)}
                    </span>
                  </>
                ) : (
                  <>
                    <MousePointerClick
                      aria-hidden="true"
                      className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]"
                    />
                    Start picking, then click an element on the page.
                  </>
                )}
              </p>
            </section>

            {inspector.error ? (
              <Banner
                tone="danger"
                title="Inspector action failed"
                action={
                  <Button size="sm" variant="secondary" onClick={onDismissError}>
                    Dismiss
                  </Button>
                }
              >
                {inspector.error.message}
              </Banner>
            ) : null}

            {inspector.selection ? (
              <SnapshotDetails
                selection={inspector.selection}
                onInspectElement={onInspectElement}
              />
            ) : (
              <section className="rounded-2xl border border-dashed border-line bg-elevated p-4 text-center shadow-sm">
                <p className="text-[13px] font-semibold text-text">No element selected</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  Pick an element to see its DOM path, attributes, box model, and computed styles.
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
