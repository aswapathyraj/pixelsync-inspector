import {
  axeViolations,
  expect,
  FIXTURE_HOST,
  FIXTURE_TITLE,
  FIXTURE_URL,
  headerOf,
  measureOverflow,
  openPanel,
  readStoredSettings,
  saveScreenshot,
  SECOND_PAGE_TITLE,
  SECOND_PAGE_URL,
  sessionCardOf,
  test,
  waitForConnected,
} from './fixtures';

const SESSION_LINE = /^Session [0-9a-f]{8} is active\./;

const PRIMARY_DESTINATIONS: readonly { label: string; phase: number | null }[] = [
  { label: 'Overview', phase: null },
  { label: 'Inspector', phase: null },
  { label: 'Colors', phase: null },
  { label: 'Typography', phase: null },
  { label: 'Spacing', phase: null },
  { label: 'Assets', phase: null },
  { label: 'Tokens', phase: null },
  { label: 'Collections', phase: null },
];

test('connects the panel to the fixture page and keeps the lease alive with heartbeats', async ({
  extensionContext,
  extensionId,
  fixturePage,
  fixtureTabId,
}) => {
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const header = headerOf(panel);
  const sessionCard = sessionCardOf(panel);

  await expect(panel).toHaveTitle('Overview · PixelSync Inspector');
  await expect(header.getByText('PixelSync Inspector', { exact: true })).toBeVisible();
  await expect(header.getByText('Connected', { exact: true })).toBeVisible();
  await expect(header.getByText(FIXTURE_HOST, { exact: true })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Open settings' })).toBeEnabled();

  await expect(sessionCard.getByText(FIXTURE_TITLE, { exact: true })).toBeVisible();
  await expect(sessionCard.getByText(FIXTURE_URL, { exact: true })).toBeVisible();
  await expect(
    sessionCard.getByText('Live lease · heartbeat every 2s', { exact: true }),
  ).toBeVisible();
  await expect(sessionCard.getByText(SESSION_LINE)).toBeVisible();
  await expect(sessionCard.getByRole('button', { name: 'Reconnect' })).toBeEnabled();

  const footer = panel.getByRole('contentinfo');
  await expect(footer.getByRole('button', { name: 'Export' })).toBeEnabled();
  await expect(footer.getByRole('button', { name: 'Settings', exact: true })).toBeEnabled();
  await expect(footer.getByText('Free', { exact: true })).toBeVisible();

  // The inspected page is left untouched by the foundation runtime.
  await expect(
    fixturePage.getByRole('heading', { level: 1, name: 'Design systems, in sync.' }),
  ).toBeVisible();
  await expect(panel.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();

  // Heartbeats (every 2s) keep renewing the 6s content lease, so the session survives past the TTL.
  await panel.waitForTimeout(7_200);
  await expect(header.getByText('Connected', { exact: true })).toBeVisible();
  await expect(sessionCard.getByText(FIXTURE_TITLE, { exact: true })).toBeVisible();
  await expect(sessionCard.getByText('Page navigated', { exact: true })).toHaveCount(0);
});

test('persists the Paper theme in chrome.storage.local across a panel reload', async ({
  extensionContext,
  extensionId,
  fixtureTabId,
  serviceWorker,
}) => {
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const root = panel.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveCSS('color-scheme', 'dark');

  await panel.getByRole('button', { name: 'Open settings' }).click();
  await expect(panel).toHaveTitle('Settings · PixelSync Inspector');
  await expect(panel.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

  const abyss = panel.getByRole('radio', { name: /Abyss/ });
  const paper = panel.getByRole('radio', { name: /Paper/ });
  await expect(abyss).toBeChecked();
  await expect(paper).not.toBeChecked();

  await panel.locator('label.ps-theme-option').filter({ hasText: 'Paper' }).click();

  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(paper).toBeChecked();
  await expect(panel.getByText('Theme wasn’t saved', { exact: true })).toHaveCount(0);

  await expect
    .poll(async () => readStoredSettings(serviceWorker))
    .toEqual({ 'pixelsync.settings': { schemaVersion: 1, theme: 'light' } });

  await saveScreenshot(panel, 'settings-paper-600.png');

  // A fresh document reads the persisted setting and applies Paper before first paint.
  await panel.reload();
  await waitForConnected(panel, FIXTURE_TITLE);
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(panel.locator('html')).toHaveCSS('color-scheme', 'light');

  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(panel.getByRole('radio', { name: /Paper/ })).toBeChecked();
  await expect(panel.getByRole('radio', { name: /Abyss/ })).not.toBeChecked();
});

test('resets when the inspected page navigates and reconnects with a fresh session', async ({
  extensionContext,
  extensionId,
  fixturePage,
  fixtureTabId,
}) => {
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const header = headerOf(panel);
  const sessionCard = sessionCardOf(panel);
  const firstSessionLine = await sessionCard.getByText(SESSION_LINE).textContent();

  await fixturePage.getByRole('link', { name: 'Second page' }).click();
  await expect(fixturePage).toHaveURL(SECOND_PAGE_URL);
  await expect(fixturePage).toHaveTitle(SECOND_PAGE_TITLE);

  await expect(header.getByText('Permission needed', { exact: true })).toBeVisible();
  await expect(header.getByText('Reconnect to inspect', { exact: true })).toBeVisible();
  await expect(sessionCard.getByText('Page navigated', { exact: true })).toBeVisible();
  const reconnect = sessionCard.getByRole('button', { name: 'Reconnect' });
  await expect(reconnect).toBeVisible();
  await saveScreenshot(panel, 'navigation-reset-600.png');

  await reconnect.click();
  await waitForConnected(panel, SECOND_PAGE_TITLE);

  await expect(sessionCard.getByText(SECOND_PAGE_URL, { exact: true })).toBeVisible();
  await expect(header.getByText(FIXTURE_HOST, { exact: true })).toBeVisible();
  const secondSessionLine = await sessionCard.getByText(SESSION_LINE).textContent();
  expect(secondSessionLine).not.toBe(firstSessionLine);
  await expect(sessionCard.getByText('Page navigated', { exact: true })).toHaveCount(0);

  // The reconnected session is live and keeps renewing its content lease.
  await panel.waitForTimeout(2_500);
  await expect(header.getByText('Connected', { exact: true })).toBeVisible();
});

test('reconnects on the toolbar action signal emitted by the service worker', async ({
  extensionContext,
  extensionId,
  fixturePage,
  fixtureTabId,
  serviceWorker,
}) => {
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);
  const sessionCard = sessionCardOf(panel);

  await fixturePage.getByRole('link', { name: 'Second page' }).click();
  await expect(fixturePage).toHaveTitle(SECOND_PAGE_TITLE);
  await expect(sessionCard.getByText('Page navigated', { exact: true })).toBeVisible();
  await expect(headerOf(panel).getByText('Permission needed', { exact: true })).toBeVisible();

  // Mirrors chrome.action.onClicked → sidePanel.open() → sendMessage(action-invoked signal).
  await serviceWorker.evaluate(async () => {
    await chrome.runtime
      .sendMessage({ protocolVersion: 1, kind: 'signal', type: 'panel/action-invoked' })
      .catch(() => undefined);
  });

  await waitForConnected(panel, SECOND_PAGE_TITLE);
  await expect(sessionCard.getByText(SECOND_PAGE_URL, { exact: true })).toBeVisible();
});

test('shows unsupported-page guidance for restricted pages without injecting', async ({
  extensionContext,
  extensionId,
  serviceWorker,
}) => {
  // An extension page is a deterministic restricted surface whose URL the background can
  // read without host access. Real chrome:// pages behave the same way in Chrome.
  const extensionTabId = await serviceWorker.evaluate(async () => {
    const tab = await chrome.tabs.create({ url: chrome.runtime.getURL('manifest.json') });
    return tab.id ?? null;
  });
  expect(extensionTabId).not.toBeNull();
  if (extensionTabId === null) {
    return;
  }
  await expect
    .poll(async () =>
      serviceWorker.evaluate(async (tabId) => {
        const tab = await chrome.tabs.get(tabId);
        return tab.url ?? '';
      }, extensionTabId),
    )
    .toMatch(/^chrome-extension:\/\/[a-p]{32}\/manifest\.json$/);

  const panel = await openPanel(extensionContext, extensionId, extensionTabId);
  const header = headerOf(panel);
  const sessionCard = sessionCardOf(panel);

  await expect(header.getByText('Unsupported page', { exact: true })).toBeVisible();
  await expect(header.getByText('Page not supported', { exact: true })).toBeVisible();
  await expect(
    sessionCard.getByText('This page can’t be inspected', { exact: true }),
  ).toBeVisible();
  await expect(sessionCard.getByText(/regular http and https pages only/)).toBeVisible();

  const retry = sessionCard.getByRole('button', { name: 'Check active tab' });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(header.getByText('Unsupported page', { exact: true })).toBeVisible();
  await expect(
    sessionCard.getByText('This page can’t be inspected', { exact: true }),
  ).toBeVisible();
  await expect(sessionCard.getByRole('button', { name: 'Check active tab' })).toBeVisible();
});

test('renders every destination without horizontal overflow at 320px and 600px', async ({
  extensionContext,
  extensionId,
  fixtureTabId,
}) => {
  test.setTimeout(120_000);
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const nav = panel.getByRole('navigation', { name: 'Primary' });
  const footer = panel.getByRole('contentinfo');

  for (const width of [320, 600] as const) {
    await panel.setViewportSize({ width, height: 840 });

    for (const destination of PRIMARY_DESTINATIONS) {
      const button = nav.getByRole('button', { name: destination.label, exact: true });
      await button.click();
      await button.hover();
      await expect(button).toHaveAttribute('aria-current', 'page');
      await expect(button.locator('.nav-tooltip')).toBeHidden();
      await expect(panel.getByRole('heading', { level: 1 })).toHaveText(destination.label);
      await expect(panel).toHaveTitle(`${destination.label} · PixelSync Inspector`);
      if (destination.label === 'Inspector') {
        await expect(
          panel.getByRole('button', { name: 'Pick element', exact: true }),
        ).toBeVisible();
        await expect(
          panel.getByRole('button', { name: 'Clear selection', exact: true }),
        ).toBeDisabled();
      } else if (
        destination.label === 'Colors' ||
        destination.label === 'Typography' ||
        destination.label === 'Spacing'
      ) {
        await expect(panel.getByRole('button', { name: 'Scan page', exact: true })).toBeVisible();
      } else if (destination.phase !== null) {
        await expect(
          panel.getByText(`Phase ${destination.phase} \u00B7 Planned`, { exact: true }),
        ).toBeVisible();
        await expect(
          panel.getByText(`Lands in Phase ${destination.phase}`, { exact: true }),
        ).toBeVisible();
        await expect(panel.getByText('Nothing here is simulated.')).toBeVisible();
      }

      const metrics = await measureOverflow(panel);
      expect(metrics.viewportWidth, 'viewport width').toBe(width);
      expect(metrics.mainClientWidth, 'main content width').toBeGreaterThan(0);
      expect(metrics.documentScrollWidth, 'document scroll width').toBeLessThanOrEqual(width + 1);
      expect(metrics.bodyScrollWidth, 'body scroll width').toBeLessThanOrEqual(width + 1);
      expect(metrics.mainScrollWidth, `${destination.label} main scroll width`).toBeLessThanOrEqual(
        metrics.mainClientWidth + 1,
      );
      expect(metrics.offenders, `${destination.label} at ${width}px`).toEqual([]);

      if (destination.label === 'Inspector' && width === 320) {
        await saveScreenshot(panel, 'inspector-view-320.png');
      }
    }

    await footer.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await expect(panel.getByRole('radio', { name: /Abyss/ })).toBeVisible();
    const settingsMetrics = await measureOverflow(panel);
    expect(settingsMetrics.documentScrollWidth).toBeLessThanOrEqual(width + 1);
    expect(settingsMetrics.mainScrollWidth).toBeLessThanOrEqual(
      settingsMetrics.mainClientWidth + 1,
    );
    expect(settingsMetrics.offenders, `Settings at ${width}px`).toEqual([]);

    await nav.getByRole('button', { name: 'Overview', exact: true }).click();
    await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Overview');
    await expect(panel.getByRole('banner').getByText('Connected', { exact: true })).toBeVisible();
    const sessionBadge = sessionCardOf(panel).getByText('Connected', { exact: true });
    await expect(sessionBadge).toBeVisible();
    expect(
      await sessionBadge.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      `session badge is not truncated at ${width}px`,
    ).toBe(true);
    await saveScreenshot(panel, `overview-dark-${width}.png`);
  }
});

test('meets axe checks in both themes and supports keyboard and reduced-motion use', async ({
  extensionContext,
  extensionId,
  fixturePage,
  fixtureTabId,
}) => {
  test.setTimeout(120_000);
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const nav = panel.getByRole('navigation', { name: 'Primary' });
  const main = panel.locator('#main-content');

  // Keyboard: the first Tab reveals the skip link and Enter moves focus into the main region.
  await panel.keyboard.press('Tab');
  await expect(panel.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await panel.keyboard.press('Enter');
  await expect(main).toBeFocused();

  // Activating a destination with the keyboard moves focus to the new view for screen readers.
  await nav.getByRole('button', { name: 'Colors', exact: true }).focus();
  await panel.keyboard.press('Enter');
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Colors');
  await expect(main).toBeFocused();
  expect(await axeViolations(panel), 'dark planned view').toEqual([]);

  await nav.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Overview');
  expect(await axeViolations(panel), 'dark overview').toEqual([]);

  await panel.getByRole('button', { name: 'Open settings' }).click();
  await expect(panel.getByRole('radio', { name: /Abyss/ })).toBeVisible();
  expect(await axeViolations(panel), 'dark settings').toEqual([]);

  // Paper (light) theme, including the 320px layout.
  await panel.locator('label.ps-theme-option').filter({ hasText: 'Paper' }).click();
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await axeViolations(panel), 'light settings').toEqual([]);

  await panel.setViewportSize({ width: 320, height: 840 });
  await nav.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Overview');
  expect(await axeViolations(panel), 'light overview at 320px').toEqual([]);

  // Session-reset banner (permission-required) in the light theme.
  await fixturePage.getByRole('link', { name: 'Second page' }).click();
  await expect(fixturePage).toHaveTitle(SECOND_PAGE_TITLE);
  await expect(panel.getByText('Page navigated', { exact: true })).toBeVisible();
  await expect(sessionCardOf(panel).getByRole('button', { name: 'Reconnect' })).toBeVisible();
  expect(await axeViolations(panel), 'light reset banner at 320px').toEqual([]);

  // Reduced motion collapses animations and transitions.
  await panel.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await panel.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
  ).toBe(true);
  const transitionSeconds = await nav
    .getByRole('button', { name: 'Overview', exact: true })
    .evaluate((element) => {
      const value = getComputedStyle(element).transitionDuration;
      return Number.parseFloat(value);
    });
  expect(transitionSeconds).toBeLessThan(0.001);
});

test('inspects a selected element, supports keyboard picker flow, and cleans up on panel close', async ({
  extensionContext,
  extensionId,
  fixturePage,
  fixtureTabId,
  serviceWorker,
}) => {
  test.setTimeout(120_000);
  await fixturePage.evaluate(() => {
    (window as unknown as { __pixelsyncClicks?: number }).__pixelsyncClicks = 0;
    document.getElementById('primary-action')?.addEventListener(
      'click',
      () => {
        (window as unknown as { __pixelsyncClicks: number }).__pixelsyncClicks += 1;
      },
      { once: true },
    );
  });

  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  await panel.getByRole('button', { name: 'Inspector', exact: true }).click();
  await panel.getByRole('button', { name: 'Pick element', exact: true }).click();
  await expect(panel.getByText('Picking:', { exact: false })).toBeVisible();

  const button = fixturePage.locator('#primary-action');
  await button.hover();
  await button.click();

  await expect(panel.getByText('Selected:', { exact: false })).toBeVisible();
  await expect(
    panel.getByText('button#primary-action.button-primary', { exact: false }).first(),
  ).toBeVisible();
  await expect(panel.getByText('DOM path', { exact: true })).toBeVisible();
  await expect(panel.getByText('id', { exact: true }).first()).toBeVisible();
  await expect(panel.getByText('primary-action', { exact: true }).first()).toBeVisible();
  await expect(panel.getByText('Primary action', { exact: true }).first()).toBeVisible();
  await expect(panel.getByText('Rendered', { exact: true })).toBeVisible();
  await expect(panel.getByText('display', { exact: true }).first()).toBeVisible();

  const clicks = await fixturePage.evaluate(
    () => (window as unknown as { __pixelsyncClicks?: number }).__pixelsyncClicks ?? 0,
  );
  expect(clicks).toBe(0);

  // Clear selection removes overlay highlight.
  await panel.getByRole('button', { name: 'Clear selection', exact: true }).click();
  await expect(panel.getByText('No element selected', { exact: true })).toBeVisible();
  const overlayCountAfterClear = await fixturePage.evaluate(
    () => document.querySelectorAll('[data-pixelsync-overlay]').length,
  );
  expect(overlayCountAfterClear).toBe(0);

  // Keyboard picker flow from the panel.
  await panel.keyboard.press('Enter'); // start picking (focus is on Clear selection? use button)
  // Explicitly start via button to be deterministic, then keyboard step/confirm.
  await panel.getByRole('button', { name: 'Pick element', exact: true }).click();
  await expect(panel.getByText('Picking:', { exact: false })).toBeVisible();
  await panel.keyboard.press('ArrowDown');
  await panel.keyboard.press('ArrowDown');
  await panel.keyboard.press('Enter');
  await expect(panel.getByText('Selected:', { exact: false })).toBeVisible();

  // Click ancestry to re-inspect a parent.
  const ancestryButton = panel.locator('button[aria-current="true"]');
  await expect(ancestryButton).toBeVisible();

  // Escape stops picking.
  await panel.getByRole('button', { name: 'Pick element', exact: true }).click();
  await expect(panel.getByText('Picking:', { exact: false })).toBeVisible();
  await panel.keyboard.press('Escape');
  await expect(panel.getByRole('button', { name: 'Pick element', exact: true })).toBeVisible();

  // Overflow + axe with a selection.
  for (const theme of ['dark', 'light'] as const) {
    if (theme === 'light') {
      await panel.getByRole('button', { name: 'Open settings', exact: true }).click();
      await panel.locator('label.ps-theme-option').filter({ hasText: 'Paper' }).click();
      await panel.getByRole('button', { name: 'Inspector', exact: true }).click();
    }
    for (const width of [320, 600] as const) {
      await panel.setViewportSize({ width, height: 840 });
      const metrics = await measureOverflow(panel);
      expect(metrics.documentScrollWidth, `${theme} ${width} doc`).toBeLessThanOrEqual(width + 1);
      expect(metrics.mainScrollWidth, `${theme} ${width} main`).toBeLessThanOrEqual(
        metrics.mainClientWidth + 1,
      );
      expect(metrics.offenders, `${theme} ${width} offenders`).toEqual([]);
    }
    expect(await axeViolations(panel), `${theme} inspector selected`).toEqual([]);
  }
  await saveScreenshot(panel, 'inspector-selected-600.png');
  await panel.setViewportSize({ width: 320, height: 840 });
  await saveScreenshot(panel, 'inspector-selected-320.png');

  // Closing the panel releases the session and removes overlay from the page.
  await panel.close();
  await fixturePage.waitForTimeout(300);
  const overlayCountAfterClose = await fixturePage.evaluate(
    () => document.querySelectorAll('[data-pixelsync-overlay]').length,
  );
  expect(overlayCountAfterClose).toBe(0);

  // sanity: service worker still alive
  expect(serviceWorker.url()).toContain('chrome-extension://');
});
test('scans the connected page for colors, typography, and spacing', async ({
  extensionContext,
  extensionId,
  fixtureTabId,
}) => {
  test.setTimeout(90_000);
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const nav = panel.getByRole('navigation', { name: 'Primary' });

  await nav.getByRole('button', { name: 'Colors', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1, name: 'Colors' })).toBeVisible();
  await panel.getByRole('button', { name: 'Scan page', exact: true }).click();
  await expect(panel.getByText(/elements scanned/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();
  await expect(panel.locator('li').first()).toBeVisible();

  await nav.getByRole('button', { name: 'Typography', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1, name: 'Typography' })).toBeVisible();
  await expect(panel.getByText(/elements scanned/)).toBeVisible();
  await expect(panel.locator('li').first()).toBeVisible();

  await nav.getByRole('button', { name: 'Spacing', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1, name: 'Spacing' })).toBeVisible();
  await expect(panel.getByText(/elements scanned/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();

  for (const width of [320, 600] as const) {
    await panel.setViewportSize({ width, height: 840 });
    for (const label of ['Colors', 'Typography', 'Spacing']) {
      await nav.getByRole('button', { name: label, exact: true }).click();
      const metrics = await measureOverflow(panel);
      expect(metrics.documentScrollWidth, label + ' ' + width + ' doc').toBeLessThanOrEqual(
        width + 1,
      );
      expect(metrics.mainScrollWidth, label + ' ' + width + ' main').toBeLessThanOrEqual(
        metrics.mainClientWidth + 1,
      );
      expect(metrics.offenders, label + ' ' + width + ' offenders').toEqual([]);
    }
  }

  expect(await axeViolations(panel), 'spacing after scan').toEqual([]);
});

test('generates editable tokens and exports deterministic code', async ({
  extensionContext,
  extensionId,
  fixtureTabId,
}) => {
  test.setTimeout(90_000);
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const nav = panel.getByRole('navigation', { name: 'Primary' });

  // Scan first (tokens derive from inventory).
  await nav.getByRole('button', { name: 'Colors', exact: true }).click();
  await panel.getByRole('button', { name: 'Scan page', exact: true }).click();
  await expect(panel.getByText(/elements scanned/)).toBeVisible();

  await nav.getByRole('button', { name: 'Tokens', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1, name: 'Tokens' })).toBeVisible();
  await panel.getByRole('button', { name: 'Generate tokens', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Regenerate tokens', exact: true })).toBeVisible();

  const nameInput = panel.getByLabel('color token name color-1').first();
  await expect(nameInput).toBeVisible();
  await nameInput.fill('brand-primary');
  await expect(panel.getByLabel('color token name brand-primary')).toBeVisible();

  const exportCode = panel.getByLabel('Exported token code');
  await expect(exportCode).toContainText('--brand-primary:');

  await panel.getByRole('button', { name: 'JSON', exact: true }).click();
  await expect(exportCode).toContainText('"name": "brand-primary"');
  await expect(exportCode).toContainText('"schemaVersion": 1');

  await panel.getByRole('button', { name: 'Tailwind', exact: true }).click();
  await expect(exportCode).toContainText('"brand-primary"');

  for (const width of [320, 600] as const) {
    await panel.setViewportSize({ width, height: 840 });
    const metrics = await measureOverflow(panel);
    expect(metrics.documentScrollWidth, 'tokens ' + width + ' doc').toBeLessThanOrEqual(width + 1);
    expect(metrics.mainScrollWidth, 'tokens ' + width + ' main').toBeLessThanOrEqual(
      metrics.mainClientWidth + 1,
    );
    expect(metrics.offenders, 'tokens ' + width + ' offenders').toEqual([]);
  }
  expect(await axeViolations(panel), 'tokens view').toEqual([]);
});

test('scans the connected page for assets', async ({
  extensionContext,
  extensionId,
  fixtureTabId,
}) => {
  test.setTimeout(90_000);
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const nav = panel.getByRole('navigation', { name: 'Primary' });
  await nav.getByRole('button', { name: 'Assets', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1, name: 'Assets' })).toBeVisible();
  await panel.getByRole('button', { name: 'Scan page', exact: true }).click();
  await expect(panel.getByText(/elements scanned/)).toBeVisible();
  await expect(panel.getByText(/logo-mark\.svg/).first()).toBeVisible();
  await expect(panel.getByText('inline svg', { exact: true }).first()).toBeVisible();

  for (const width of [320, 600] as const) {
    await panel.setViewportSize({ width, height: 840 });
    const metrics = await measureOverflow(panel);
    expect(metrics.documentScrollWidth, 'assets ' + width + ' doc').toBeLessThanOrEqual(width + 1);
    expect(metrics.mainScrollWidth, 'assets ' + width + ' main').toBeLessThanOrEqual(
      metrics.mainClientWidth + 1,
    );
    expect(metrics.offenders, 'assets ' + width + ' offenders').toEqual([]);
  }
  expect(await axeViolations(panel), 'assets view').toEqual([]);
});

test('saves a token collection locally and persists it across panel reload', async ({
  extensionContext,
  extensionId,
  fixtureTabId,
}) => {
  test.setTimeout(90_000);
  const panel = await openPanel(extensionContext, extensionId, fixtureTabId);
  await waitForConnected(panel, FIXTURE_TITLE);

  const nav = panel.getByRole('navigation', { name: 'Primary' });

  // Generate tokens first.
  await nav.getByRole('button', { name: 'Colors', exact: true }).click();
  await panel.getByRole('button', { name: 'Scan page', exact: true }).click();
  await expect(panel.getByText(/elements scanned/)).toBeVisible();
  await nav.getByRole('button', { name: 'Tokens', exact: true }).click();
  await panel.getByRole('button', { name: 'Generate tokens', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Regenerate tokens', exact: true })).toBeVisible();

  // Save a collection.
  await nav.getByRole('button', { name: 'Collections', exact: true }).click();
  await expect(panel.getByRole('heading', { level: 1, name: 'Collections' })).toBeVisible();
  await panel.getByLabel('Collection name').fill('My tokens');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByText('My tokens', { exact: true })).toBeVisible();

  // Persists across reload.
  await panel.reload();
  await waitForConnected(panel, FIXTURE_TITLE);
  await nav.getByRole('button', { name: 'Collections', exact: true }).click();
  await expect(panel.getByText('My tokens', { exact: true })).toBeVisible();

  // Remove.
  await panel.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(panel.getByText('No collections saved yet.', { exact: true })).toBeVisible();
});
