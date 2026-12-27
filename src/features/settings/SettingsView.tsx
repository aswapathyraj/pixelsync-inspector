import { LockKeyhole, Moon, Sun } from 'lucide-react';
import type { SettingsState } from '@/core/application/settings/settings-store';
import type { Theme } from '@/core/contracts/settings';
import { cn } from '@/shared/lib/cn';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { ViewHeader } from '@/shared/ui/ViewHeader';

export interface SettingsViewProps {
  readonly state: SettingsState;
  readonly onSelectTheme: (theme: Theme) => void;
  readonly onDismissSaveError: () => void;
}

interface ThemeOption {
  readonly value: Theme;
  readonly title: string;
  readonly tag: string | null;
  readonly description: string;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    value: 'dark',
    title: 'Abyss',
    tag: 'Default',
    description: 'Dark, low-glare workspace for long inspection sessions.',
  },
  {
    value: 'light',
    title: 'Paper',
    tag: null,
    description: 'Bright workspace for daylight reviews and screenshots.',
  },
];

export function SettingsView({ state, onSelectTheme, onDismissSaveError }: SettingsViewProps) {
  const isLoading = state.status !== 'ready';
  const controlsDisabled = isLoading || state.saving;

  return (
    <div>
      <ViewHeader
        eyebrow="Preferences"
        title="Settings"
        description="Appearance and storage preferences for this browser only."
      />

      <div className="space-y-3">
        {state.saveError !== null ? (
          <Banner
            tone="danger"
            title="Theme wasn’t saved"
            action={
              <Button variant="secondary" size="sm" onClick={onDismissSaveError}>
                Dismiss
              </Button>
            }
          >
            {state.saveError.message} Your previous theme is still active.
          </Banner>
        ) : null}

        {state.loadError !== null ? (
          <Banner tone="warning" title="Stored settings were unreadable">
            {state.loadError.message}
          </Banner>
        ) : null}

        <section
          aria-labelledby="appearance-heading"
          className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm"
        >
          <h2
            id="appearance-heading"
            className="font-display text-[15px] font-semibold leading-tight tracking-[-0.01em] text-text"
          >
            Appearance
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Pick a theme. It is saved locally the moment you choose it.
          </p>

          {isLoading ? (
            <div
              className="mt-3 flex items-center gap-2.5 rounded-xl border border-line bg-bg px-3 py-3"
              role="status"
            >
              <Spinner />
              <span className="text-[12px] text-muted">Loading local settings…</span>
            </div>
          ) : (
            <fieldset className="mt-3 min-w-0 border-0 p-0" disabled={controlsDisabled}>
              <legend className="sr-only">Theme</legend>
              <div className="space-y-2">
                {THEME_OPTIONS.map((option) => {
                  const selected = state.settings.theme === option.value;
                  const Icon = option.value === 'dark' ? Moon : Sun;
                  return (
                    <label
                      key={option.value}
                      className={cn(
                        'ps-theme-option flex items-start gap-3 rounded-xl border p-3 transition-colors duration-150',
                        selected
                          ? 'border-accent bg-accent-soft'
                          : 'border-line bg-bg hover:bg-raised',
                        controlsDisabled && 'cursor-not-allowed opacity-60',
                      )}
                    >
                      <input
                        className="sr-only"
                        type="radio"
                        name="theme"
                        value={option.value}
                        checked={selected}
                        onChange={() => {
                          onSelectTheme(option.value);
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex h-10 w-10 flex-none flex-col justify-between rounded-[10px] border p-1.5',
                          option.value === 'dark'
                            ? 'border-[#262B30] bg-[#0B0D0F]'
                            : 'border-[#E2E6EA] bg-[#F5F6F8]',
                        )}
                      >
                        <span className="flex items-center justify-between">
                          <span
                            className={cn(
                              'h-2 w-2 rounded-full',
                              option.value === 'dark' ? 'bg-[#00E5A0]' : 'bg-[#007A50]',
                            )}
                          />
                          <span
                            className={cn(
                              'h-1 w-3 rounded-full',
                              option.value === 'dark' ? 'bg-[#262B30]' : 'bg-[#E2E6EA]',
                            )}
                          />
                        </span>
                        <span className="block space-y-1">
                          <span
                            className={cn(
                              'block h-1 w-full rounded-full',
                              option.value === 'dark' ? 'bg-[#9BA3AB]' : 'bg-[#5A646E]',
                            )}
                          />
                          <span
                            className={cn(
                              'block h-1 w-2/3 rounded-full',
                              option.value === 'dark' ? 'bg-[#262B30]' : 'bg-[#E2E6EA]',
                            )}
                          />
                        </span>
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-text">
                            <Icon aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
                            {option.title}
                          </span>
                          {option.tag !== null ? (
                            <span className="rounded-full border border-line bg-bg px-1.5 py-0.5 text-[9px] font-semibold uppercase leading-none tracking-[0.08em] text-muted">
                              {option.tag}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1 block text-[11.5px] leading-relaxed text-muted">
                          {option.description}
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border',
                          selected ? 'border-accent' : 'border-line',
                        )}
                      >
                        {selected ? <span className="h-2 w-2 rounded-full bg-accent" /> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div aria-live="polite" className="mt-2.5 min-h-4">
            {state.saving ? (
              <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
                <Spinner className="h-3 w-3" />
                Saving to local storage…
              </p>
            ) : null}
          </div>
        </section>

        <section
          aria-labelledby="privacy-heading"
          className="rounded-2xl border border-line bg-elevated p-3.5 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-accent"
            >
              <LockKeyhole className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <h2
                id="privacy-heading"
                className="font-display text-[14px] font-semibold leading-tight tracking-[-0.01em] text-text"
              >
                Local by design
              </h2>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                Settings are stored in{' '}
                <span className="font-mono text-[11px]">chrome.storage.local</span> and restricted
                to extension pages. There is no backend, account, analytics, or remote code —
                nothing leaves this browser.
              </p>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                Phase 1 stores appearance only. Saved inspections, assets, and collections arrive in
                later phases.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
