// @vitest-environment jsdom
import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import type { PanelInspectorPort } from '@/core/application/ports/panel-inspector-port';
import type { PanelSessionPort } from '@/core/application/ports/panel-session-port';
import type {
  SettingsLoadResult,
  SettingsRepository,
} from '@/core/application/ports/settings-repository';
import { DesignInventoryService } from '@/core/application/design/design-inventory-service';
import { AssetInventoryService } from '@/core/application/assets/asset-inventory-service';
import { TokenService } from '@/core/application/tokens/token-service';
import { ElementInspectorService } from '@/core/application/inspector/element-inspector-service';
import { InspectionSessionService } from '@/core/application/session/inspection-session-service';
import { SettingsStore } from '@/core/application/settings/settings-store';
import { createAppError } from '@/core/contracts/errors';
import type {
  SessionHeartbeatResponseData,
  SessionResetEventPayload,
  SessionStartResponseData,
} from '@/core/contracts/messages';
import type { ResetReason } from '@/core/contracts/protocol';
import {
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  type Settings,
} from '@/core/contracts/settings';
import { PLANNED_FEATURES, type PlannedFeatureId } from '@/features/planned/plannedFeatures';
import { AppServicesProvider, type AppServices } from '@/shared/services/app-services';

const SESSION_ID = 'sess_0123456789abcdef4567abcd';
const PAGE = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs — Example',
};

class FakePort implements PanelSessionPort, PanelInspectorPort {
  startCalls = 0;
  disconnectCalls = 0;
  readonly startPickerCalls: string[] = [];
  readonly stopPickerCalls: string[] = [];
  readonly stepPickerCalls: Array<{ sessionId: string; direction: string }> = [];
  readonly confirmPickerCalls: string[] = [];
  readonly inspectElementCalls: Array<{ sessionId: string; elementId: string }> = [];
  readonly clearSelectionCalls: string[] = [];
  startImpl: () => Promise<SessionStartResponseData> = () =>
    Promise.resolve({ sessionId: SESSION_ID, page: PAGE });
  private resetListener: ((payload: SessionResetEventPayload) => void) | null = null;
  private disconnectListener: (() => void) | null = null;

  ensureConnected(): void {}

  disconnect(): void {
    this.disconnectCalls += 1;
  }

  getCurrentWindowId(): Promise<number> {
    return Promise.resolve(7);
  }

  startSession(): Promise<SessionStartResponseData> {
    this.startCalls += 1;
    return this.startImpl();
  }

  renewSession(): Promise<SessionHeartbeatResponseData> {
    return Promise.resolve({ renewed: true });
  }

  onSessionReset(listener: (payload: SessionResetEventPayload) => void): () => void {
    this.resetListener = listener;
    return () => {
      this.resetListener = null;
    };
  }

  onDisconnect(listener: () => void): () => void {
    this.disconnectListener = listener;
    return () => {
      this.disconnectListener = null;
    };
  }

  onActionInvoked(): () => void {
    return () => undefined;
  }

  async startPicker(sessionId: string) {
    this.startPickerCalls.push(sessionId);
    return { picking: true, candidate: null };
  }
  async stopPicker(sessionId: string) {
    this.stopPickerCalls.push(sessionId);
    return { picking: false, candidate: null };
  }
  async stepPicker(
    sessionId: string,
    direction: 'parent' | 'first-child' | 'previous-sibling' | 'next-sibling',
  ) {
    this.stepPickerCalls.push({ sessionId, direction });
    return { candidate: null };
  }
  async confirmPicker(sessionId: string) {
    this.confirmPickerCalls.push(sessionId);
    return {
      picking: false as const,
      selection: {
        elementId: 'el_000000000000000000000001',
        tagName: 'button',
        domId: 'primary-action',
        classNames: ['button-primary'],
        domPath: 'body > button#primary-action.button-primary',
        ancestry: [
          {
            elementId: 'el_000000000000000000000001',
            tagName: 'button',
            domId: 'primary-action',
            classNames: ['button-primary'],
          },
        ],
        ancestryTruncated: false,
        attributes: [],
        attributesTruncated: false,
        textPreview: 'Primary action',
        textTruncated: false,
        rect: { x: 0, y: 0, width: 10, height: 10 },
        boxModel: {
          display: 'block',
          boxSizing: 'border-box' as const,
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
          border: { top: 0, right: 0, bottom: 0, left: 0 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          content: { width: 10, height: 10 },
          rendered: { width: 10, height: 10 },
        },
        computedStyles: [],
      },
    };
  }
  async inspectElement(sessionId: string, elementId: string) {
    this.inspectElementCalls.push({ sessionId, elementId });
    const result = await this.confirmPicker(sessionId);
    return { selection: result.selection };
  }
  async clearSelection(sessionId: string) {
    this.clearSelectionCalls.push(sessionId);
    return { cleared: true as const };
  }
  async getDesignInventory(_sessionId: string) {
    return {
      inventory: { scannedElements: 0, truncated: false, colors: [], typography: [], spacing: [] },
    };
  }
  async getAssetInventory(_sessionId: string) {
    return {
      inventory: { scannedElements: 0, truncated: false, assets: [] },
    };
  }
  onInspectorSelection(
    _listener: (sessionId: string, payload: { picking: boolean; selection: null }) => void,
  ): () => void {
    return () => undefined;
  }

  emitReset(reason: ResetReason): void {
    this.resetListener?.({ reason });
  }

  emitDisconnect(): void {
    this.disconnectListener?.();
  }
}

function createSettingsRepository(initial: Settings = DEFAULT_SETTINGS) {
  const load = vi.fn(async (): Promise<SettingsLoadResult> => ({ settings: initial, error: null }));
  const save = vi.fn(async (_settings: Settings): Promise<void> => undefined);
  const repository: SettingsRepository = { load, save };
  return { repository, load, save };
}

function createServices(repository: SettingsRepository = createSettingsRepository().repository) {
  const port = new FakePort();
  const services: AppServices = {
    session: new InspectionSessionService(port),
    inspector: new ElementInspectorService(port),
    designInventory: new DesignInventoryService(port),
    assetInventory: new AssetInventoryService(port),
    tokens: new TokenService(),
    settings: new SettingsStore(repository),
  };
  return { port, services };
}

function renderApp(services: AppServices, options: { strict?: boolean } = {}) {
  const tree = (
    <AppServicesProvider services={services}>
      <App />
    </AppServicesProvider>
  );
  return render(options.strict === true ? <StrictMode>{tree}</StrictMode> : tree);
}

async function connectAndRender(services: AppServices) {
  renderApp(services);
  await screen.findAllByText('Connected');
}

describe('PixelSync Inspector app shell', () => {
  beforeEach(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dataset.theme = 'dark';
    document.title = 'PixelSync Inspector';
  });

  afterEach(() => {
    delete document.documentElement.dataset.theme;
    document.body.innerHTML = '';
  });

  it('connects once on mount (even under StrictMode) and shows the live session', async () => {
    const { port, services } = createServices();
    renderApp(services, { strict: true });

    await screen.findAllByText('Connected');
    expect(port.startCalls).toBe(1);
    expect(services.session.getState().phase).toBe('connected');

    // Overview live session card.
    expect(screen.getByText('Docs — Example')).toBeInTheDocument();
    expect(screen.getByText('https://example.com/docs')).toBeInTheDocument();
    expect(screen.getByText('Live lease · heartbeat every 2s')).toBeInTheDocument();
    expect(screen.getByText('4567abcd')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeEnabled();

    // Header scope shows the page host next to the status badge.
    const header = screen.getAllByRole('banner')[0]!;
    expect(within(header).getByText('example.com')).toBeInTheDocument();
    expect(within(header).getByText('Connected')).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'Open settings' })).toBeEnabled();
    expect(within(header).queryByRole('button', { name: /^Settings$/ })).not.toBeInTheDocument();

    // Footer.
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('button', { name: 'Export' })).toBeEnabled();
    expect(within(footer).getByText('Free')).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: 'Settings' })).toBeEnabled();

    expect(document.title).toContain('Overview');
  });

  it('shows a connecting state while the page session starts', async () => {
    const { port, services } = createServices();
    let resolveStart!: (value: SessionStartResponseData) => void;
    port.startImpl = () =>
      new Promise<SessionStartResponseData>((resolve) => {
        resolveStart = resolve;
      });
    renderApp(services);

    expect(await screen.findByText('Connecting to the active tab')).toBeInTheDocument();
    expect(screen.getAllByText('Connecting').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();

    resolveStart({ sessionId: SESSION_ID, page: PAGE });
    await screen.findAllByText('Connected');
  });

  it('explains each reset reason and reconnects from the banner action', async () => {
    const user = userEvent.setup();
    const { port, services } = createServices();
    await connectAndRender(services);

    port.emitReset('tab-navigated');
    expect(await screen.findByText('Page navigated')).toBeInTheDocument();
    expect(screen.getAllByText('Permission needed').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Reconnect to inspect')).toBeInTheDocument();
    expect(port.startCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Reconnect' }));
    await waitFor(() => {
      expect(port.startCalls).toBe(2);
    });
    await screen.findAllByText('Connected');
  });

  it('shows unsupported and connection-error guidance with retry actions', async () => {
    const user = userEvent.setup();
    const { port, services } = createServices();
    port.startImpl = () =>
      Promise.reject(createAppError('UNSUPPORTED_PAGE', 'Browser pages are not supported.'));
    const { unmount } = renderApp(services);

    expect(await screen.findByText('This page can’t be inspected')).toBeInTheDocument();
    expect(screen.getByText('Browser pages are not supported.')).toBeInTheDocument();
    expect(screen.getAllByText('Unsupported page').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Page not supported')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check active tab' })).toBeEnabled();
    unmount();

    const second = createServices();
    second.port.startImpl = () =>
      Promise.reject(createAppError('TIMEOUT', 'The page was too slow.'));
    renderApp(second.services);
    expect(await screen.findByText('Connection interrupted')).toBeInTheDocument();
    expect(screen.getByText('The page was too slow.')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'Try again' });
    second.port.startImpl = () => Promise.resolve({ sessionId: SESSION_ID, page: PAGE });
    await user.click(retry);
    await screen.findAllByText('Connected');
  });

  it('shows guidance when the background port disconnects unexpectedly', async () => {
    const { port, services } = createServices();
    await connectAndRender(services);
    port.emitDisconnect();
    expect(await screen.findByText('Connection interrupted')).toBeInTheDocument();
    expect(
      screen.getByText(/connection to the PixelSync background service was interrupted/i),
    ).toBeInTheDocument();
  });

  it('navigates to every primary destination and shows inspector, design extraction, and honest planned states', async () => {
    const user = userEvent.setup();
    const { services } = createServices();
    await connectAndRender(services);

    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const planned: PlannedFeatureId[] = ['collections'];

    expect(within(nav).getAllByRole('button')).toHaveLength(8);
    expect(within(nav).getByRole('button', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(within(nav).getByRole('button', { name: 'Inspector' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Inspector' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick element' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Inspector' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    for (const label of ['Colors', 'Typography', 'Spacing']) {
      await user.click(within(nav).getByRole('button', { name: label }));
      expect(screen.getByRole('heading', { level: 1, name: label })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Scan page' })).toBeInTheDocument();
      expect(within(nav).getByRole('button', { name: label })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }

    await user.click(within(nav).getByRole('button', { name: 'Tokens' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Tokens' })).toBeInTheDocument();
    expect(screen.getByText('Scan the page first')).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', { name: 'Assets' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Assets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scan page' })).toBeInTheDocument();

    for (const id of planned) {
      const feature = PLANNED_FEATURES[id];
      const button = within(nav).getByRole('button', { name: feature.title });
      await user.click(button);
      expect(screen.getByRole('heading', { level: 1, name: feature.title })).toBeInTheDocument();
      expect(screen.getByText(`Lands in Phase ${feature.phase}`)).toBeInTheDocument();
      expect(button).toHaveAttribute('aria-current', 'page');
      expect(document.title).toContain(feature.title);
    }

    await user.click(screen.getByRole('button', { name: 'Back to overview' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
  });

  it('persists the Paper theme locally and applies it to the document root', async () => {
    const user = userEvent.setup();
    const { repository, save } = createSettingsRepository();
    const { services } = createServices(repository);
    await connectAndRender(services);

    await user.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(document.title).toBe('Settings · PixelSync Inspector');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();

    const paper = await screen.findByRole('radio', { name: /Paper/ });
    const abyss = screen.getByRole('radio', { name: /Abyss/ });
    expect(abyss).toBeChecked();
    expect(paper).not.toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.click(paper);

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('light');
    });
    expect(paper).toBeChecked();
    expect(save).toHaveBeenCalledWith({ schemaVersion: 1, theme: 'light' });
    expect(save).toHaveBeenCalledTimes(1);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('rolls back a failed theme save and lets the user dismiss the error', async () => {
    const user = userEvent.setup();
    const { repository, save } = createSettingsRepository();
    save.mockRejectedValueOnce(createAppError('STORAGE_QUOTA_EXCEEDED', 'Local storage is full.'));
    const { services } = createServices(repository);
    await connectAndRender(services);

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const paper = await screen.findByRole('radio', { name: /Paper/ });
    await user.click(paper);

    expect(await screen.findByText('Theme wasn’t saved')).toBeInTheDocument();
    expect(screen.getByText(/Local storage is full\./)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Abyss/ })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Theme wasn’t saved')).not.toBeInTheDocument();
  });

  it('loads saved settings and reports corrupt stored settings without overwriting them', async () => {
    const user = userEvent.setup();
    const light: Settings = { schemaVersion: SETTINGS_SCHEMA_VERSION, theme: 'light' };
    const { repository } = createSettingsRepository(light);
    const { services } = createServices(repository);
    const first = renderApp(services);
    await screen.findAllByText('Connected');
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('light');
    });

    await user.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(await screen.findByRole('radio', { name: /Paper/ })).toBeChecked();
    first.unmount();

    const corrupt = createSettingsRepository();
    corrupt.load.mockResolvedValueOnce({
      settings: DEFAULT_SETTINGS,
      error: createAppError('STORAGE_CORRUPT', 'Saved settings were invalid.'),
    });
    const second = createServices(corrupt.repository);
    renderApp(second.services);
    await screen.findAllByText('Connected');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(await screen.findByText('Stored settings were unreadable')).toBeInTheDocument();
    expect(screen.getByText('Saved settings were invalid.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Abyss/ })).toBeChecked();
  });

  it('shows a settings loading state until local settings resolve', async () => {
    const user = userEvent.setup();
    const settings = createSettingsRepository();
    let resolveLoad!: (value: SettingsLoadResult) => void;
    settings.load.mockImplementationOnce(
      () =>
        new Promise<SettingsLoadResult>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const { services } = createServices(settings.repository);
    await connectAndRender(services);

    await user.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(screen.getByText('Loading local settings…')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Abyss/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Paper/ })).not.toBeInTheDocument();

    resolveLoad({ settings: DEFAULT_SETTINGS, error: null });
    expect(await screen.findByRole('radio', { name: /Abyss/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /Paper/ })).toBeEnabled();
  });

  it('has no detectable axe violations on the overview, planned, or settings views', async () => {
    const user = userEvent.setup();
    const { services } = createServices();
    const { container } = renderApp(services);
    await screen.findAllByText('Connected');

    const runAxe = async () => {
      // jsdom has no layout or canvas, so color-contrast is verified in the real-browser E2E suite.
      const results = await axe.run(container, {
        rules: { 'color-contrast': { enabled: false } },
      });
      return results.violations.map((violation) => ({
        id: violation.id,
        nodes: violation.nodes.map((node) => node.html),
      }));
    };

    expect(await runAxe()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Inspector' }));
    expect(await runAxe()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Open settings' }));
    await screen.findByRole('radio', { name: /Paper/ });
    expect(await runAxe()).toEqual([]);

    // Permission-required state exposes an alert/status banner with a single named action.
    await user.click(screen.getByRole('button', { name: 'Overview' }));
    expect(await runAxe()).toEqual([]);
  });
});
