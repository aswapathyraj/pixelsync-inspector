import { useEffect, useState } from 'react';
import type { CollectionsState } from '@/core/application/collections/collections-service';
import type { TokenState } from '@/core/application/tokens/token-service';
import { toTokenExport } from '@/core/domain/tokens/design-tokens';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { ViewHeader } from '@/shared/ui/ViewHeader';

export interface CollectionsViewProps {
  readonly collections: CollectionsState;
  readonly tokenState: TokenState;
  readonly onLoad: () => void;
  readonly onSave: (name: string) => void;
  readonly onRemove: (id: string) => void;
  readonly onClearNotice: () => void;
}

export function CollectionsView({
  collections,
  tokenState,
  onLoad,
  onSave,
  onRemove,
  onClearNotice,
}: CollectionsViewProps) {
  const [name, setName] = useState('');

  useEffect(() => {
    if (collections.status === 'idle') onLoad();
  }, [collections.status, onLoad]);

  const canSave = tokenState.tokenSet !== null;
  const records = collections.data.records;

  return (
    <div>
      <ViewHeader
        eyebrow="Phase 5 — Assets & collections"
        title="Collections"
        description="Save token snapshots locally in this browser. No account, no cloud sync."
      />
      <div className="space-y-3">
        <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            Save token snapshot
          </p>
          {!canSave ? (
            <p className="mt-2 text-[12px] text-muted">
              Generate tokens first, then save a named snapshot here.
            </p>
          ) : (
            <div className="mt-2 flex items-center gap-2">
              <input
                aria-label="Collection name"
                className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1.5 text-[12px] text-text outline-none focus:border-accent"
                placeholder="e.g. Homepage tokens"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
              />
              <Button
                size="sm"
                onClick={() => {
                  const next = name.trim() || 'Untitled collection';
                  onSave(next);
                  setName('');
                }}
              >
                Save
              </Button>
            </div>
          )}
          {canSave && tokenState.tokenSet ? (
            <p className="mt-2 text-[10px] text-muted">
              Will save {toTokenExport(tokenState.tokenSet).groups.color.length} colors,{' '}
              {toTokenExport(tokenState.tokenSet).groups.typography.length} typography,{' '}
              {toTokenExport(tokenState.tokenSet).groups.spacing.length} spacing tokens.
            </p>
          ) : null}
        </section>

        {collections.error ? (
          <Banner
            tone="danger"
            title="Collections error"
            action={
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[10px]"
                onClick={onClearNotice}
              >
                Dismiss
              </Button>
            }
          >
            {collections.error.message}
          </Banner>
        ) : null}
        {collections.notice ? (
          <Banner
            tone="success"
            title="Saved"
            action={
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[10px]"
                onClick={onClearNotice}
              >
                Dismiss
              </Button>
            }
          >
            {collections.notice}
          </Banner>
        ) : null}

        <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              Saved collections
            </p>
            <span className="text-[10px] text-muted">{records.length}</span>
          </div>
          {collections.status === 'loading' ? (
            <p className="mt-3 text-[12px] text-muted">Loading…</p>
          ) : records.length === 0 ? (
            <p className="mt-3 text-[12px] text-muted">No collections saved yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {records.map((record) => (
                <li key={record.id} className="rounded-lg border border-line bg-bg p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-text">{record.name}</p>
                      <p className="mt-0.5 text-[10px] text-muted">
                        {new Date(record.createdAt).toLocaleString()} ·{' '}
                        {record.tokenExport.groups.color.length} colors ·{' '}
                        {record.tokenExport.groups.typography.length} type ·{' '}
                        {record.tokenExport.groups.spacing.length} spacing
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[10px]"
                      onClick={() => onRemove(record.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
