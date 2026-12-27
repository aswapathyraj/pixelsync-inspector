# Testing

Phase 1 uses a layered test strategy: fast unit tests for pure logic and adapters, jsdom component tests for the React shell, an integration test that wires real application services to fake transports, and Playwright end-to-end tests against the **built extension** running in Chromium.

## Test suites

| Suite       | Location             | Environment                                | Files             | Tests | What it covers                                                                                                                                                                                                                                                                         |
| ----------- | -------------------- | ------------------------------------------ | ----------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `tests/unit/`        | Vitest + Node                              | 12                | 255   | Contracts and Zod schemas, error normalization, page identity, IDs, `InspectionSessionService`, `SettingsStore`, `ChromeSettingsRepository` / key-value store, `ChromePanelSessionClient`, `SessionManager`, content client, `SessionLease`, page-error classification, shared helpers |
| Component   | `tests/component/`   | Vitest + jsdom + Testing Library           | 1                 | 11    | `App` with fake ports/repositories: StrictMode connect behavior, session reset/error states, reconnect, destination navigation, planned views, Settings theme switching, save rollback, axe scan (excluding `color-contrast`, which requires a real browser)                           |
| Integration | `tests/integration/` | Vitest + Node                              | 1                 | 9     | `InspectionSessionService` + `SettingsStore` wired to fake transports, covering connect/heartbeat/reset/reconnect flows and persistence rollback                                                                                                                                       |
| End-to-end  | `tests/e2e/`         | Playwright + Chromium with built extension | 1 spec + fixtures | 7     | Real `dist-e2e/` extension, real service worker, real `content.js` injection, heartbeat survival, storage persistence, navigation reset, action-signal reconnect, restricted-page guidance, responsive layout, keyboard, reduced motion, axe in real Chromium                          |

**Latest full run:** 14 Vitest files, **275 tests passed**; Playwright **7 passed**.

### Unit tests

The 12 unit files live under `tests/unit/{background,content,core,infrastructure,shared}` and mirror the source zones. They use fake transports, fake clocks/timers, and injected tab/runtime doubles rather than mocking modules. Notable coverage:

- `session-manager.test.ts` exercises panel port authentication, tab resolution, pre-rejection of non-http(s) pages, injection error classification, serialized starts, same-tab replacement, heartbeat renewal, watchdog expiry, tab lifecycle resets, lease-expiry report sender/shape validation, and fixture-mode rejection when `__PIXELSYNC_E2E__` is false.
- `inspection-session-service.test.ts` covers every phase transition, heartbeat single-flight behavior, stale attempt cancellation, intentional vs. unexpected disconnects, reset while idle/connected/connecting, action signals, and `disconnectCalls` expectations for forced reconnects.
- `chrome-settings-repository.test.ts` covers missing data, valid data, corrupt and future-version data left untouched, quota projection, `getBytesInUse` unavailability, and error mapping.
- `contracts.test.ts` checks strict envelopes, protocol version rejection, payload validation, ID formats, and lease TTL bounds.

### Component tests

`tests/component/app.test.tsx` runs in jsdom. Tests provide `FakePort` and fake `SettingsRepository` through `AppServicesProvider`, so no `chrome.*` global is needed. It includes an axe-core scan with `color-contrast` disabled because jsdom has no layout/rendering engine; real contrast is validated by Playwright + `@axe-core/playwright` in Chromium.

The jsdom run prints `Not implemented: HTMLCanvasElement's getContext() method: without installing the @napi-rs/canvas npm package`. This is a benign jsdom notice from axe-core and does not fail tests.

### Integration tests

`tests/integration/session-stack.test.ts` composes the real application services with in-memory transport doubles to verify the service-to-port call sequences and settings rollback behavior across simulated failures.

### End-to-end tests

The E2E suite runs against the built extension, not mocks:

- `scripts/build-e2e.mjs` sets `PIXELSYNC_E2E=1` and `PIXELSYNC_OUT_DIR=dist-e2e`, then runs the extension and content Vite builds.
- `tests/fixtures/server.mjs` serves deterministic static pages from `tests/fixtures/site/` (`fixture.html`, `second.html`, shared CSS) on `http://127.0.0.1:4173`.
- `tests/e2e/fixtures.ts` launches a persistent Chromium context with a fresh temporary profile, loads `dist-e2e/` as an unpacked extension, resolves the extension ID and fixture tab ID from the service worker, and opens the panel as a tab at `chrome-extension://<id>/sidepanel.html?e2eTabId=<tabId>`.

The seven specs in `tests/e2e/extension.spec.ts`:

1. **Connect + heartbeat survival** — panel reaches `Connected`, shows title/URL/host/status/footer, leaves the fixture page untouched, and stays connected after 7.2 s (past the 6 s lease TTL) thanks to 2 s heartbeats.
2. **Theme persistence** — switches to Paper, verifies `data-theme="light"` and `color-scheme`, confirms `chrome.storage.local` holds `{schemaVersion: 1, theme: "light"}`, reloads the panel, and confirms Paper is restored and selected.
3. **Navigation reset + reconnect** — clicks the fixture link to `second.html`; the panel shows `Permission needed`, `Reconnect to inspect`, and `Page navigated`; reconnecting yields a new session ID and the second page title/URL, and heartbeats keep it alive.
4. **Action-signal reconnect** — after a navigation reset, the service worker emits the `panel/action-invoked` signal (mirroring the toolbar click handler) and the panel reconnects to the second page.
5. **Unsupported page guidance** — targets an extension page (`chrome-extension://<id>/manifest.json`), a restricted surface whose URL the background can read deterministically, and asserts `Unsupported page` / `This page can’t be inspected`, plus retry behavior. The background rejects it before injection.
6. **Responsive destinations** — visits all eight primary destinations plus Settings at 320px and 600px; checks `aria-current`, `h1`, `document.title`, planned-phase copy, that the active destination's tooltip stays hidden while hovered (so it cannot cover the page heading), that the session status badge is not truncated, and zero horizontal overflow via `measureOverflow` (document, body, main, and every rendered child box).
7. **Accessibility, keyboard, reduced motion** — first Tab focuses the skip link, Enter moves focus to `#main-content`, keyboard navigation lands focus on the new view; axe scans wait for finite CSS transitions to settle, then run with `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22a`, `wcag22aa` (including `color-contrast`) and report zero violations for dark planned, dark overview, dark settings, light settings, light overview at 320px, and the light reset banner at 320px; `prefers-reduced-motion: reduce` collapses transition duration below 0.001 s.

Screenshots written into `docs/screenshots/` during E2E runs: `overview-dark-600.png`, `overview-dark-320.png`, `inspector-planned-320.png`, `settings-paper-600.png`, `navigation-reset-600.png`. They are captured artifacts for documentation, not pixel-diff snapshots.

## Coverage

`corepack pnpm test:coverage` runs V8 coverage over the configured include set:

- `src/core/**/*.ts`
- `src/content/session-lease.ts`
- `src/infrastructure/storage/**/*.ts`
- `src/background/page-errors.ts`

Latest result:

| Metric     | Result           | Threshold |
| ---------- | ---------------- | --------- |
| Statements | 99.48% (387/389) | 90%       |
| Branches   | 98.51% (199/202) | 85%       |
| Functions  | 100% (84/84)     | 90%       |
| Lines      | 99.48% (385/387) | 90%       |

Coverage thresholds are intentionally scoped to pure logic and adapters with deterministic unit tests. React views, the Chrome-bound session manager wiring, and the content entrypoint are exercised by component, integration, and end-to-end tests rather than V8 coverage instrumentation.

## Quality gates

`corepack pnpm verify` runs, in order:

1. `tsc --noEmit` — strict TypeScript with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noUnusedLocals`, and `noUnusedParameters`.
2. `eslint .` — TypeScript recommended type-checked rules, React Hooks, jsx-a11y, and a targeted override for test doubles/Playwright fixtures.
3. `prettier --check .`
4. `node scripts/check-boundaries.mjs` — currently **45 modules, 115 internal edges, 0 cycles**.
5. `vitest run` — **14 files, 275 tests**.
6. `vite build` + `vite build --config vite.content.config.ts` — production `dist/`.
7. `node scripts/verify-dist.mjs` — currently **18 files, 49 checks passed**.

The distribution verifier checks, among other things: exact manifest keys and permissions, absence of host/optional permissions and static content scripts, PNG icon dimensions, no popup, module service worker with only local imports, local-only side panel assets, default dark theme, no inline scripts or remote references, parseable classic `content.js`, bundled fonts/brand assets, and absence of E2E markers (`e2eTabId`, `pixelsync/panel#`, `PIXELSYNC_E2E`).

## Commands

```powershell
corepack pnpm install
corepack pnpm exec playwright install chromium   # once per machine
corepack pnpm verify
corepack pnpm test:coverage
corepack pnpm test:e2e
```

Useful focused commands:

```powershell
corepack pnpm exec vitest run tests/unit/core/inspection-session-service.test.ts
corepack pnpm exec vitest run tests/component
corepack pnpm exec playwright test -g "navigation"
corepack pnpm test:e2e                         # rebuilds dist-e2e before running all specs
```

`playwright test` alone reuses the existing `dist-e2e/` output; run `pnpm test:e2e` (or `node scripts/build-e2e.mjs`) after source changes.

## Manual Chrome 159 smoke checklist

The automated E2E suite drives the extension as a normal extension tab with a fixture tab selector. It cannot verify the **native** side panel surface, real toolbar clicks, the genuine `activeTab` grant flow, or browser-owned `chrome://` pages. Complete this checklist in desktop Chrome 159 before treating Phase 1 as release-ready:

- [ ] `corepack pnpm verify` passes on the commit being smoked.
- [ ] `corepack pnpm build`, then load `dist/` via `chrome://extensions` → Developer mode → **Load unpacked**.
- [ ] Chrome version is `159.x` (or note the actual version used). Extension shows no load errors and the service worker is active.
- [ ] Extension details → Permissions shows only the expected APIs; no host access ("Read and change your data on…" absent), no site access options.
- [ ] Pin the PixelSync icon. Open a regular `https://` page and click the toolbar icon once.
- [ ] The **native Chrome side panel** opens (not a popup or tab), header shows `Connected`, the page host, and the page title/URL. The page itself is not visibly modified.
- [ ] Side panel can be resized from roughly 320px to 600px with no horizontal scrollbar or clipped controls.
- [ ] Keep the panel open for at least 20 seconds; session stays `Connected` (heartbeats keep the lease alive).
- [ ] Click the page link/navigate to another URL in the inspected tab. Panel shows `Permission needed`, `Reconnect to inspect`, and `Page navigated`.
- [ ] Click the toolbar icon again. Panel reconnects to the new page with a new session line.
- [ ] Switch to another tab in the same window. Panel resets with `Active tab changed`; switch back and reconnect via the toolbar icon.
- [ ] Close the inspected tab. Panel resets with `Tab closed`.
- [ ] Open a restricted page (`chrome://version` or the Chrome Web Store) and click the toolbar icon. Panel shows `Unsupported page` / `This page can’t be inspected` rather than injecting.
- [ ] Open Settings, choose **Paper**. Theme switches immediately, survives closing and reopening the side panel, and `chrome.storage.local` contains `pixelsync.settings` with `theme: "light"` and `schemaVersion: 1`.
- [ ] Switch back to **Abyss**; confirm the default dark theme is restored after reopen.
- [ ] Keyboard-only pass: Tab focuses the skip link, Enter moves focus to main content, every nav destination and Settings can be reached and activated with Enter/Space.
- [ ] Enable OS "reduce motion" (or DevTools rendering emulation); transitions/animations are effectively removed.
- [ ] With DevTools attached to the side panel, service worker, and inspected page, confirm there are no uncaught console errors during connect, navigate/reset, reconnect, and theme change.
- [ ] Network tab shows no requests to remote origins while connecting, navigating, or switching themes.

Automated evidence (Playwright Chromium, fixture pages) and this pending manual checklist are summarized in the [Phase 1 gate report](phase-1-gate-report.md).

## Phase 2 additions

Phase 2 added inspector-focused coverage:

- Unit: `tests/unit/core/element-inspection.test.ts`, `tests/unit/core/element-contracts.test.ts`, `tests/unit/content/dom-candidates.test.ts`, `tests/unit/content/element-registry.test.ts`, `tests/unit/content/dom-snapshot.test.ts`, `tests/unit/content/command-handler.test.ts`, and inspector routing in `tests/unit/background/session-manager.inspector.test.ts`.
- E2E: inspector selection/clearance/keyboard flow, panel-close cleanup, overflow/axe at 320/600, and screenshots `docs/screenshots/inspector-selected-320.png` / `inspector-selected-600.png`.
- Full verify on 2026-12-27: `pnpm verify` passed; `vitest run` passed with 21 files / 325 tests; Playwright E2E passed with 8 tests.
