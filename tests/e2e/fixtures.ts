import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import {
  chromium,
  expect,
  test as base,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const EXTENSION_PATH = path.join(REPO_ROOT, 'dist-e2e');
export const SCREENSHOTS_DIR = path.join(REPO_ROOT, 'docs', 'screenshots');

export const FIXTURE_ORIGIN = 'http://127.0.0.1:4173';
export const FIXTURE_URL = `${FIXTURE_ORIGIN}/fixture.html`;
export const SECOND_PAGE_URL = `${FIXTURE_ORIGIN}/second.html`;
export const FIXTURE_TITLE = 'PixelSync Fixture — Aurora';
export const SECOND_PAGE_TITLE = 'PixelSync Fixture — Second Page';
export const FIXTURE_HOST = '127.0.0.1:4173';

export const DEFAULT_PANEL_VIEWPORT = { width: 600, height: 840 } as const;

export interface ExtensionFixtures {
  extensionContext: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
  fixturePage: Page;
  fixtureTabId: number;
}

/**
 * Playwright fixtures for the built MV3 extension.
 *
 * Each test launches Chromium with a fresh profile and the E2E build unpacked from
 * `dist-e2e/`, starts the deterministic fixture page, and resolves the extension id from
 * the background service worker. The panel is opened as an extension tab at a fixed
 * viewport so the 320–600px side-panel layout can be verified deterministically.
 */
export const test = base.extend<ExtensionFixtures>({
  // eslint-disable-next-line no-empty-pattern
  extensionContext: async ({}, use) => {
    const userDataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pixelsync-e2e-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      viewport: { ...DEFAULT_PANEL_VIEWPORT },
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });
    try {
      await use(context);
    } finally {
      await context.close();
      await fs.promises.rm(userDataDir, { recursive: true, force: true });
    }
  },

  serviceWorker: async ({ extensionContext }, use) => {
    const [existing] = extensionContext.serviceWorkers();
    const worker = existing ?? (await extensionContext.waitForEvent('serviceworker'));
    await use(worker);
  },

  extensionId: async ({ serviceWorker }, use) => {
    await use(new URL(serviceWorker.url()).host);
  },

  fixturePage: async ({ extensionContext }, use) => {
    const [existing] = extensionContext.pages();
    const page = existing ?? (await extensionContext.newPage());
    await page.goto(FIXTURE_URL);
    await use(page);
  },

  fixtureTabId: async ({ fixturePage, serviceWorker }, use) => {
    // Depending on fixturePage guarantees the fixture tab exists and has finished loading.
    await fixturePage.waitForLoadState('load');
    await use(await findTabIdByUrlPrefix(serviceWorker, FIXTURE_ORIGIN));
  },
});

export { expect };

export async function findTabIdByUrlPrefix(serviceWorker: Worker, prefix: string): Promise<number> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const tabId = await serviceWorker.evaluate(async (urlPrefix) => {
      const tabs = await chrome.tabs.query({});
      return tabs.find((tab) => (tab.url ?? '').startsWith(urlPrefix))?.id ?? null;
    }, prefix);
    if (tabId !== null) {
      return tabId;
    }
    if (Date.now() > deadline) {
      throw new Error(`No browser tab matched ${prefix}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export async function openPanel(
  context: BrowserContext,
  extensionId: string,
  tabId: number,
  viewport: { width: number; height: number } = DEFAULT_PANEL_VIEWPORT,
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html?e2eTabId=${tabId}`);
  return page;
}

export function headerOf(panel: Page) {
  return panel.getByRole('banner');
}

export function sessionCardOf(panel: Page) {
  return panel.locator('section[aria-labelledby="session-heading"]');
}

export async function waitForConnected(panel: Page, expectedTitle?: string): Promise<void> {
  await expect(headerOf(panel).getByText('Connected', { exact: true })).toBeVisible();
  if (expectedTitle !== undefined) {
    await expect(sessionCardOf(panel).getByText(expectedTitle, { exact: true })).toBeVisible();
  }
}

export async function saveScreenshot(page: Page, fileName: string): Promise<void> {
  await fs.promises.mkdir(SCREENSHOTS_DIR, { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({
    path: path.join(SCREENSHOTS_DIR, fileName),
    animations: 'disabled',
  });
}

export interface AxeViolationSummary {
  readonly id: string;
  readonly impact: string | null | undefined;
  readonly help: string;
  readonly nodes: ReadonlyArray<{
    readonly target: string;
    readonly summary: string | null | undefined;
  }>;
}

export async function axeViolations(page: Page): Promise<AxeViolationSummary[]> {
  // Let finite CSS transitions (for example a theme switch) settle before measuring colors.
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((animation) => {
      const timing = animation.effect?.getTiming();
      return timing?.iterations !== Infinity;
    });
    await Promise.all(finite.map((animation) => animation.finished.catch(() => undefined)));
  });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map((node) => ({
      target: node.target.join(' '),
      summary: node.failureSummary,
    })),
  }));
}

export interface OverflowOffender {
  readonly tag: string;
  readonly id: string;
  readonly className: string;
  readonly left: number;
  readonly right: number;
  readonly text: string;
}

export interface OverflowMetrics {
  readonly viewportWidth: number;
  readonly documentScrollWidth: number;
  readonly bodyScrollWidth: number;
  readonly mainClientWidth: number;
  readonly mainScrollWidth: number;
  readonly offenders: readonly OverflowOffender[];
}

/**
 * Measures horizontal overflow for the side panel shell. Hidden tooltips and the fixed
 * skip link are excluded; every other rendered box must stay inside the viewport.
 */
export async function measureOverflow(page: Page): Promise<OverflowMetrics> {
  return page.evaluate(() => {
    const viewportWidth = window.innerWidth;
    const main = document.querySelector<HTMLElement>('#main-content');
    const offenders: Array<{
      tag: string;
      id: string;
      className: string;
      left: number;
      right: number;
      text: string;
    }> = [];

    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element.closest('.ps-skip-link') !== null || element.closest('.nav-tooltip') !== null) {
        continue;
      }
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        continue;
      }
      if (rect.right > viewportWidth + 0.5 || rect.left < -0.5) {
        offenders.push({
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: element.getAttribute('class') ?? '',
          left: Math.round(rect.left * 10) / 10,
          right: Math.round(rect.right * 10) / 10,
          text: (element.textContent ?? '').trim().slice(0, 40),
        });
      }
    }

    return {
      viewportWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      mainClientWidth: main?.clientWidth ?? 0,
      mainScrollWidth: main?.scrollWidth ?? 0,
      offenders: offenders.slice(0, 10),
    };
  });
}

export function readStoredSettings(serviceWorker: Worker): Promise<Record<string, unknown>> {
  return serviceWorker.evaluate(async () => chrome.storage.local.get('pixelsync.settings'));
}
