import type { AssetInventoryState } from '@/core/application/assets/asset-inventory-service';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import { getSessionGuidance } from '@/shared/lib/session-status';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { ViewHeader } from '@/shared/ui/ViewHeader';

export interface AssetsViewProps {
  readonly sessionState: SessionState;
  readonly assetState: AssetInventoryState;
  readonly onRefresh: () => void;
}

export function AssetsView({ sessionState, assetState, onRefresh }: AssetsViewProps) {
  const connected = sessionState.phase === 'connected';
  const guidance = getSessionGuidance(sessionState);
  const inv = assetState.inventory;

  return (
    <div>
      <ViewHeader
        eyebrow="Phase 5 — Assets & collections"
        title="Assets"
        description="Images, SVGs, and background assets referenced by the current page."
      />
      <div className="space-y-3">
        {!connected ? (
          <Banner tone={guidance.tone} title={guidance.title}>
            {guidance.description}
          </Banner>
        ) : (
          <>
            <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={onRefresh} disabled={assetState.status === 'loading'}>
                  {assetState.status === 'loading' ? 'Scanning…' : inv ? 'Refresh' : 'Scan page'}
                </Button>
                {inv ? (
                  <span className="text-[11px] text-muted">
                    {inv.scannedElements} elements scanned{inv.truncated ? ' (truncated)' : ''}
                  </span>
                ) : null}
              </div>
              {assetState.status === 'error' && assetState.error ? (
                <p className="mt-2 text-[12px] text-danger">{assetState.error.message}</p>
              ) : null}
            </section>

            {!inv ? (
              <section className="rounded-2xl border border-dashed border-line bg-elevated p-4 text-center shadow-sm">
                <p className="text-[13px] font-semibold text-text">No scan yet</p>
                <p className="mt-1 text-[12px] text-muted">
                  Scan the connected page to discover image and SVG assets.
                </p>
              </section>
            ) : inv.assets.length === 0 ? (
              <section className="rounded-2xl border border-line bg-elevated p-4 text-center shadow-sm">
                <p className="text-[13px] font-semibold text-text">No assets found</p>
                <p className="mt-1 text-[12px] text-muted">
                  This page has no discoverable images, inline SVGs, or background-image URLs.
                </p>
              </section>
            ) : (
              <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
                <ul className="space-y-2">
                  {inv.assets.map((asset) => (
                    <li key={asset.id} className="rounded-lg border border-line bg-bg p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-medium text-text">{asset.name}</p>
                          <p className="mt-0.5 text-[10px] text-muted">
                            {asset.kind}
                            {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                            {asset.count > 1 ? ` · ${asset.count} uses` : ''}
                          </p>
                        </div>
                        <span className="rounded-md bg-surface px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.04em] text-muted">
                          {asset.kind === 'background-image' ? 'bg' : asset.kind}
                        </span>
                      </div>
                      {asset.url ? (
                        <p
                          className="mt-1.5 truncate font-mono text-[10px] text-muted"
                          title={asset.url}
                        >
                          {asset.url}
                        </p>
                      ) : null}
                      <p className="mt-1 text-[10px] text-muted">{asset.context}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
