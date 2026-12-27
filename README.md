# PixelSync Inspector

A local-first Chrome Manifest V3 side-panel extension for inspecting DOM and CSS, extracting colors, typography, spacing, and assets, generating design tokens, saving collections, and exporting CSS, JSON, or Tailwind.

**Current milestone: Phase 1 — Foundation.** The extension shell, real content injection/handshake, typed messaging, local settings, branded UI, and automated gates are implemented. Extraction features and exporters are intentionally not built yet; they land in later phases.

![Overview in the default Abyss (dark) theme at 600px](docs/screenshots/overview-dark-600.png)

## What Phase 1 delivers

- **A real MV3 extension**: module service worker, native Side Panel API entry point, and a toolbar action with no popup.
- **A validated page session**: clicking the toolbar action opens the side panel, injects the bundled content runtime into the active tab, performs a typed handshake, activates a leased session, and renews it with heartbeats. Navigation, tab changes, tab closure, stale heartbeats, and a second click on the toolbar action are handled explicitly.
- **Typed, versioned messaging**: Zod-validated envelopes for panel requests, content commands, session reset events, and the toolbar action signal. Senders are authenticated on both the background and content sides.
- **Local settings**: a versioned `pixelsync.settings` record persisted in `chrome.storage.local`, with quota checks, corruption handling, optimistic rollback, and trusted-context-only access.
- **The branded side-panel shell**: Abyss (dark, default) and Paper (light) themes using PixelSync tokens and self-hosted Space Grotesk, Inter, and JetBrains Mono. Eight primary destinations, header status and scope, footer actions, and Settings. Responsive from 320px to 600px with no horizontal overflow.
- **Honest planned views**: Inspector, Colors, Typography, Spacing, Assets, Tokens, and Collections render clearly labelled "Planned" screens that describe what arrives in which phase. Nothing is simulated.
- **Accessibility and polish**: skip link, keyboard navigation, focus management, reduced-motion support, semantic landmarks, and axe scans in both themes with zero violations.
- **Verification pipeline**: strict TypeScript, ESLint, Prettier, an architecture boundary/cycle checker, 275 Vitest tests, a 49-check production distribution verifier, and 7 Playwright end-to-end tests against the built extension in Chromium.

### Intentionally not in Phase 1

- Element picking, DOM/CSS inspection, color/typography/spacing extraction, asset discovery, token generation, collections, and exporters.
- Export is visible in the footer but disabled until Phase 4.
- AI, backend, accounts, analytics, cloud sync, billing, screenshots, remote code, and remote fonts are out of scope for the product.

See [docs/phase-1-gate-report.md](docs/phase-1-gate-report.md) for the full status report, including the manual Chrome 159 smoke checks that still need a human in a desktop Chrome session.

## Requirements

- **Node.js** `>=24.15.0 <25` (developed on Node 24.x).
- **pnpm** `12.31.0` through Corepack (`corepack pnpm ...`). Dependency versions are pinned in `package.json` and `pnpm-lock.yaml`.
- **Chrome** `116` or newer. Automated E2E runs use Playwright's bundled Chromium; the native side-panel smoke is planned for desktop Chrome 159.

## Quick start

```powershell
corepack pnpm install
corepack pnpm build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the generated `dist/` directory.
3. Pin **PixelSync Inspector** to the toolbar.
4. Open a regular `http://` or `https://` page and click the toolbar icon. The side panel opens and connects to that tab.
5. Click the toolbar icon again while the panel is open to force a reconnect after a reset.

> Load only `dist/` for normal use. `dist-e2e/` is a test-only build that adds local fixture host permissions and a fixture tab selector; it must never be loaded for real browsing or published.

## Commands

| Command                                 | Purpose                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `corepack pnpm build`                   | Production build: CRXJS UI/service worker bundle plus the standalone IIFE `content.js`, written to `dist/`.                              |
| `corepack pnpm verify`                  | Full static and unit gate: typecheck, ESLint, Prettier check, boundary/cycle check, Vitest, production build, distribution verification. |
| `corepack pnpm test`                    | Run unit, component, and integration tests once.                                                                                         |
| `corepack pnpm test:watch`              | Run Vitest in watch mode.                                                                                                                |
| `corepack pnpm test:coverage`           | Run Vitest with V8 coverage thresholds.                                                                                                  |
| `corepack pnpm test:e2e`                | Build the test-only extension into `dist-e2e/` and run the Playwright suite against the local fixture server.                            |
| `corepack pnpm typecheck`               | `tsc --noEmit` with strict TypeScript settings.                                                                                          |
| `corepack pnpm lint`                    | ESLint across the repository.                                                                                                            |
| `corepack pnpm format` / `format:check` | Prettier write / check.                                                                                                                  |
| `corepack pnpm check:boundaries`        | Enforce layer import rules and report circular dependencies.                                                                             |
| `corepack pnpm verify:dist`             | Verify the production `dist/` manifest, assets, offline constraints, and absence of test markers.                                        |
| `corepack pnpm dev`                     | Vite dev server for UI iteration; not part of the Phase 1 verification gate.                                                             |
| `corepack pnpm build:e2e`               | Build the test-only extension into `dist-e2e/`.                                                                                          |

The first E2E run needs Playwright's Chromium once:

```powershell
corepack pnpm exec playwright install chromium
```

## Screenshots

All screenshots are captured by the Playwright suite from the built extension and fixture pages.

| View                           | Screenshot                                                           |
| ------------------------------ | -------------------------------------------------------------------- |
| Overview, Abyss, 600px         | ![Overview dark 600](docs/screenshots/overview-dark-600.png)         |
| Overview, Abyss, 320px         | ![Overview dark 320](docs/screenshots/overview-dark-320.png)         |
| Inspector planned state, 320px | ![Inspector planned 320](docs/screenshots/inspector-planned-320.png) |
| Settings, Paper, 600px         | ![Settings Paper 600](docs/screenshots/settings-paper-600.png)       |
| Navigation reset banner, 600px | ![Navigation reset 600](docs/screenshots/navigation-reset-600.png)   |

## Documentation

- [Architecture](docs/architecture.md) — layers, boundaries, runtime flows, protocol, session lifecycle, and persistence.
- [Permissions](docs/permissions.md) — every manifest permission, why it exists, and what is deliberately absent.
- [Privacy](docs/privacy.md) — local-only data model, message authentication, storage rules, and telemetry stance.
- [Testing](docs/testing.md) — test strategy, fixtures, commands, quality gates, and the manual Chrome 159 smoke checklist.
- [Phase 1 gate report](docs/phase-1-gate-report.md) — implemented / partial / not implemented scope, evidence, and limitations.
- Architecture decision records:
  - [ADR 0001 — Vite, CRXJS, and a separate content bundle](docs/ADR/0001-vite-crxjs.md)
  - [ADR 0002 — Layered feature architecture](docs/ADR/0002-layered-architecture.md)
  - [ADR 0003 — Typed messaging and session leases](docs/ADR/0003-typed-messaging-and-session-leases.md)
  - [ADR 0004 — Versioned local storage and settings](docs/ADR/0004-versioned-storage-and-settings.md)
  - [ADR 0005 — Design system, themes, and accessibility](docs/ADR/0005-design-system-and-accessibility.md)
  - [ADR 0006 — Testing strategy](docs/ADR/0006-testing-strategy.md)

## Roadmap

| Phase | Scope                                                                          | Status                                                              |
| ----- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| 1     | Foundation: runtime shell, typed messaging, local settings, branded side panel | Implemented; automated gates green; manual Chrome 159 smoke pending |
| 2     | Element inspector: picker, DOM ancestry, computed styles, box model            | Planned                                                             |
| 3     | Design extraction: colors, typography, spacing                                 | Planned                                                             |
| 4     | Tokens and export: CSS variables, JSON, Tailwind                               | Planned                                                             |
| 5     | Assets and collections                                                         | Planned                                                             |
| 6     | Hardening and release                                                          | Planned                                                             |

Later phases require approval before work starts.

## License

UNLICENSED — proprietary project. See `package.json`.
