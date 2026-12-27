import { useState } from 'react';
import type { DesignInventoryState } from '@/core/application/design/design-inventory-service';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import type { ExportFormat, TokenState } from '@/core/application/tokens/token-service';
import { getSessionGuidance } from '@/shared/lib/session-status';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { ViewHeader } from '@/shared/ui/ViewHeader';

export interface TokensViewProps {
  readonly sessionState: SessionState;
  readonly inventoryState: DesignInventoryState;
  readonly tokenState: TokenState;
  readonly onGenerate: () => void;
  readonly onRename: (tokenId: string, name: string) => void;
  readonly onFormatChange: (format: ExportFormat) => void;
}

const FORMATS: readonly { id: ExportFormat; label: string }[] = [
  { id: 'css', label: 'CSS' },
  { id: 'json', label: 'JSON' },
  { id: 'tailwind', label: 'Tailwind' },
];

export function TokensView({
  sessionState,
  inventoryState,
  tokenState,
  onGenerate,
  onRename,
  onFormatChange,
}: TokensViewProps) {
  const connected = sessionState.phase === 'connected';
  const guidance = getSessionGuidance(sessionState);
  const inventory = inventoryState.inventory;
  const tokenSet = tokenState.tokenSet;
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!tokenState.exportText) return;
    try {
      await navigator.clipboard.writeText(tokenState.exportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      <ViewHeader
        eyebrow="Phase 4 — Tokens & export"
        title="Tokens"
        description="Turn extracted design values into editable tokens and export deterministic code."
      />
      <div className="space-y-3">
        {!connected ? (
          <Banner tone={guidance.tone} title={guidance.title}>
            {guidance.description}
          </Banner>
        ) : !inventory ? (
          <Banner tone="info" title="Scan the page first">
            Run a scan on Colors, Typography, or Spacing to capture real values, then generate
            tokens here.
          </Banner>
        ) : (
          <>
            <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={onGenerate}>
                  {tokenSet ? 'Regenerate tokens' : 'Generate tokens'}
                </Button>
                <span className="text-[11px] text-muted">
                  {inventory.scannedElements} elements scanned · {inventory.colors.length} colors ·{' '}
                  {inventory.typography.length} type · {inventory.spacing.length} spacing
                </span>
              </div>
              {inventory.truncated ? (
                <p className="mt-2 text-[11px] text-muted">
                  Inventory was truncated on a large page; tokens reflect the captured set.
                </p>
              ) : null}
            </section>

            {!tokenSet ? (
              <section className="rounded-2xl border border-dashed border-line bg-elevated p-4 text-center shadow-sm">
                <p className="text-[13px] font-semibold text-text">No tokens generated</p>
                <p className="mt-1 text-[12px] text-muted">
                  Generate tokens from the current scan to name and export them.
                </p>
              </section>
            ) : (
              <>
                <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                    Token names
                  </p>
                  <div className="mt-3 space-y-3">
                    {(['color', 'typography', 'spacing'] as const).map((group) => {
                      const items = tokenSet.tokens.filter((t) => t.group === group);
                      if (items.length === 0) return null;
                      return (
                        <div key={group}>
                          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">
                            {group}
                          </p>
                          <ul className="space-y-1.5">
                            {items.map((t) => (
                              <li key={t.id} className="flex items-center gap-2">
                                {t.group === 'color' ? (
                                  <span
                                    className="h-5 w-5 flex-none rounded border border-line"
                                    style={{ backgroundColor: t.value }}
                                    aria-hidden="true"
                                  />
                                ) : null}
                                <input
                                  aria-label={`${group} token name ${t.name}`}
                                  className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 font-mono text-[11px] text-text outline-none focus:border-accent"
                                  value={t.name}
                                  onChange={(e) => onRename(t.id, e.target.value)}
                                />
                                <span
                                  className="max-w-[40%] truncate font-mono text-[10px] text-muted"
                                  title={
                                    t.group === 'typography'
                                      ? `${t.value.fontSize} ${t.value.fontFamily}`
                                      : t.value
                                  }
                                >
                                  {t.group === 'typography'
                                    ? `${t.value.fontSize}/${t.value.fontWeight}`
                                    : t.value}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                      Export
                    </p>
                    <div className="flex items-center gap-1">
                      {FORMATS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={tokenState.format === f.id}
                          onClick={() => onFormatChange(f.id)}
                          className={`rounded-md px-2 py-1 text-[10px] font-semibold ${tokenState.format === f.id ? 'bg-accent-soft text-accent' : 'text-muted hover:text-text'}`}
                        >
                          {f.label}
                        </button>
                      ))}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          void handleCopy();
                        }}
                        className="ml-1 h-7 px-2 text-[10px]"
                      >
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                  </div>
                  <textarea
                    readOnly
                    aria-label="Exported token code"
                    value={tokenState.exportText}
                    spellCheck={false}
                    className="mt-3 block max-h-72 min-h-40 w-full min-w-0 resize-y overflow-auto rounded-xl border border-line bg-bg p-3 font-mono text-[10px] leading-relaxed text-text"
                  />
                </section>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
