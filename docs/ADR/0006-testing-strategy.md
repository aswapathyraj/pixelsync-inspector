# ADR 0006 — Testing strategy

- **Status:** Accepted
- **Date:** 2026-12-27
- **Phase:** 1

## Context

Chrome extension code is split across contexts that behave differently from a normal web page:

- `chrome.*` APIs exist only in extension contexts.
- The content script is injected into arbitrary pages and must be a classic script.
- `activeTab` grants depend on real user gestures and browser policy.
- React StrictMode remounts can interfere with cleanup logic.
- jsdom cannot verify layout, color contrast, real CSS variables, font loading, or native browser focus behavior.

At the same time, most logic should be fast to test without launching a browser. The brief requires no skipped or failing tests and forbids fake/mock functionality replacing real implementation in the product.

## Decision

Use a **test pyramid with real boundaries at each level**:

1. **Unit tests (Vitest, Node)** for pure domain logic, Zod contracts, application services with fake ports, and adapters with injected Chrome-like doubles.
2. **Component tests (Vitest, jsdom, Testing Library, user-event)** for `App` behavior and accessibility smoke checks, with fake transport/repository objects at the application boundary.
3. **Integration tests (Vitest)** wiring real application services together with fake transports.
4. **End-to-end tests (Playwright)** against the built extension in real Chromium, with deterministic local fixture pages and a temporary browser profile.
5. **Manual Chrome 159 smoke checklist** for native side-panel and toolbar/activeTab behaviors that cannot be faithfully automated in headless Chromium.

### Fakes only at ports; real extension in E2E

- Unit/component/integration tests substitute at explicit application ports (`PanelSessionPort`, `SettingsRepository`, `ContentClient`, `ContentScriptInjector`, `TabsLookup`, runtime ports). They do not replace product logic with mocks.
- E2E tests use the actual built `dist-e2e/` extension: real manifest, service worker, side panel code, `content.js` injection, `chrome.storage.local`, `chrome.tabs` events, and the content lease/heartbeat flow.
- The fixture server (`tests/fixtures/server.mjs`) serves static local HTML/CSS on `127.0.0.1:4173`; it is not part of the extension.

### Test-only E2E build mechanics

- `PIXELSYNC_E2E=1` adds `host_permissions` for `http://127.0.0.1/*` and `http://localhost/*`, enabling tab URL lookup without a user gesture.
- Because Playwright cannot click Chrome's native toolbar action, the panel is opened as `chrome-extension://<id>/sidepanel.html?e2eTabId=<tabId>`. In this build only, `ChromePanelSessionClient` appends `#<tabId>` to the panel port name and `SessionManager` resolves that tab through `tabs.get` instead of the active-tab query. Tab-activation resets are skipped in fixture mode so opening the panel tab does not reset the session.
- The action click is simulated at its message boundary: the service worker broadcasts the same `panel/action-invoked` signal that `chrome.action.onClicked` sends, and the test asserts reconnection through the real panel port.
- Production builds compile `__PIXELSYNC_E2E__` to `false`; `verify-dist` rejects builds containing `e2eTabId`, `pixelsync/panel#`, or `PIXELSYNC_E2E`.

### Real-browser assertions

- Axe scans via `@axe-core/playwright` include `color-contrast` and run in both themes, including 320px layout and reset banner.
- Layout overflow is measured by actual `getBoundingClientRect()` positions for every rendered element, plus document/body/main scroll widths, at 320px and 600px for all destinations and Settings.
- Heartbeat survival is tested by waiting 7.2 s (longer than the 6 s lease TTL) and asserting the session is still connected.
- Reduced-motion is verified by emulating `prefers-reduced-motion: reduce` and checking computed transition duration.
- Screenshots are saved to `docs/screenshots/` for documentation, not baseline pixel comparison.

### Coverage and distribution gates

- V8 coverage thresholds (statements/lines 90%, branches 85%, functions 90%) apply to a deliberately scoped include set: `src/core/**`, `src/content/session-lease.ts`, `src/infrastructure/storage/**`, and `src/background/page-errors.ts`. Latest: 99.48% statements, 98.51% branches, 100% functions.
- `pnpm verify` combines strict typecheck, ESLint, Prettier, boundary/cycle check, Vitest, production builds, and `verify-dist` (49 checks).
- Unit/component tests run in Node/jsdom and are not counted toward the native-browser guarantees; Playwright covers real Chromium and the built artifact.

## Consequences

### Positive

- Fast feedback: 275 Vitest tests complete in roughly 6 seconds.
- High confidence in real extension behavior: 7 E2E specs exercise actual injection, storage, resets, reconnection, responsive layout, keyboard, reduced motion, and axe in Chromium, finishing in about 33 seconds.
- Test-only affordances are narrowly scoped, compile-time gated, and verified absent from production.
- The manual checklist covers the remaining native-only surface honestly instead of claiming automation that does not exist.

### Costs and risks

- The fixture-only port suffix and `?e2eTabId` parameter are production-code branches (dead-code eliminated in `dist/`) that must be kept minimal and audited.
- Playwright E2E requires a downloaded Chromium (`playwright install chromium`) and launches a persistent context with a fresh profile per test; it is slower than unit tests and runs with `workers: 1`.
- Axe in jsdom cannot check `color-contrast` (canvas layout unavailable); the real guarantee comes from the Playwright axe specs.
- The `@axe-core/playwright`/jsdom canvas notice is benign noise in Vitest output.
- Screenshots are environment-dependent artifacts; they are documentation evidence, not pixel-diff assertions.
- Native side panel, real toolbar click, and real `activeTab` UI prompts remain dependent on manual Chrome 159 smoke before release.

## Alternatives considered

| Alternative                                                             | Why not chosen                                                                                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Only unit tests with mocked `chrome`                                    | Would not verify manifest, injection, real messaging, storage, focus, layout, or contrast.                                           |
| Only Playwright E2E                                                     | Slow feedback, hard-to-diagnose failures, and lower branch coverage on pure logic.                                                   |
| Puppeteer/Chrome for Testing custom harness                             | More custom lifecycle/profile code; Playwright's persistent context + fixtures already loads MV3 extensions.                         |
| Native messaging bridge or debugger protocol to simulate toolbar clicks | Complex, brittle, and still not equivalent to Chrome's native side panel UI; reserved for manual smoke.                              |
| Snapshot/pixel-diff tests for screenshots                               | High churn from fonts/rendering and not meaningful for an evolving shell; axe + DOM geometry assertions cover the real requirements. |
| Global 90% coverage across all files                                    | Component/runtime wiring coverage would be noisy and encourage shallow tests; scoped coverage plus E2E is more honest.               |

## Follow-ups

- Extend E2E to new views and interactions in Phases 2–5 (element picker, extraction, export, collections), adding fixture page features as needed.
- Keep the manual Chrome 159 checklist in [testing.md](../testing.md) current and record the Chrome version, OS, and date when smoke is completed.
- Add visual regression testing only if the design stabilizes and a stable font/render environment is available.
- Re-evaluate coverage scope when new pure domain/application modules are added; new core modules should be included automatically by the existing glob.
