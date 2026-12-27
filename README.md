# PixelSync Inspector

A local-first Chrome Manifest V3 side-panel extension for inspecting DOM and CSS, extracting colors/typography/spacing, discovering page assets, generating design tokens, saving local collections, and exporting CSS/JSON/Tailwind.

**Current milestone: Phase 6 (Hardening & release).** Phases 1–5 feature slices are implemented and verified by automated gates. Manual desktop Chrome 159 smoke was reported as passing by the user (see gate reports).

![Overview in the default Abyss (dark) theme at 600px](docs/screenshots/overview-dark-600.png)

## What’s implemented

- **MV3 runtime (Phase 1):** module service worker, native Side Panel API, toolbar action (no popup), typed Zod-validated messaging, leased content session, heartbeats/reset handling, local versioned settings (`pixelsync.settings`) in `chrome.storage.local`.
- **Element inspector (Phase 2):** pick/hover/select elements, DOM ancestry/attributes/text preview, box model, and curated computed styles via native DOM/CSSOM APIs.
- **Design extraction (Phase 3):** bounded scans for colors, typography, and spacing from computed styles.
- **Tokens & export (Phase 4):** deterministic token generation from scanned inventory, editable token names, and export as CSS variables / JSON / Tailwind snippet.
- **Assets & collections (Phase 5):** local asset discovery (images, inline SVGs, background-image URLs) and versioned local token-snapshot collections (`pixelsync.collections`) with load/save/remove and quota/corruption handling. No cloud sync/accounts/analytics.
- **UI/UX:** branded Abyss (dark, default) and Paper (light) themes, self-hosted fonts, responsive 320–600px layout, keyboard/focus support, reduced-motion support, and axe-clean automated checks.

## Scope and limits

- Local-first only: no backend, AI, accounts, analytics, cloud sync, billing, screenshots, remote code/fonts, or `eval`.
- Exports/tokens are derived from computed-style scans (not authored source tokens/CSS variables).
- Asset scan is metadata-only (no binary download/capture/proxy) and bounded for performance.
- Collections currently store token-export snapshots (v1), local to the browser profile.
- Automated E2E runs in Playwright’s bundled Chromium; manual desktop Chrome 159 load-unpacked smoke was also reported as passing by the user.

See gate reports: [Phase 1](docs/phase-1-gate-report.md), [Phase 2](docs/phase-2-gate-report.md), [Phase 3](docs/phase-3-gate-report.md), [Phase 4](docs/phase-4-gate-report.md), [Phase 5](docs/phase-5-gate-report.md).

## Requirements

- **Node.js** `>=24.15.0 <25` (developed on Node 24.x).
- **pnpm** `12.31.0` through Corepack (`corepack pnpm ...`). Dependency versions are pinned in `package.json` and `pnpm-lock.yaml`.
- **Chrome** `116` or newer for normal use.

## Quick start

```powershell
corepack pnpm install
corepack pnpm build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the generated `dist/` directory.
3. Pin **PixelSync Inspector** to the toolbar.
4. Open a regular `http://` or `https://` page and click the toolbar icon.
5. Use the side panel to inspect elements, scan colors/typography/spacing/assets, generate/export tokens, and save local collections.

> Load only `dist/` for normal use. `dist-e2e/` is a test-only build that adds local fixture host permissions and a fixture tab selector; it must never be loaded for real browsing or published.

## Commands

| Command                                 | Purpose                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `corepack pnpm build`                   | Production build: CRXJS UI/service worker bundle plus standalone IIFE `content.js`, written to `dist/`.                                  |
| `corepack pnpm verify`                  | Full static and unit gate: typecheck, ESLint, Prettier check, boundary/cycle check, Vitest, production build, distribution verification. |
| `corepack pnpm test`                    | Run Vitest tests once.                                                                                                                   |
| `corepack pnpm test:watch`              | Run Vitest in watch mode.                                                                                                                |
| `corepack pnpm test:coverage`           | Run Vitest with V8 coverage thresholds.                                                                                                  |
| `corepack pnpm test:e2e`                | Build the test-only extension into `dist-e2e/` and run Playwright against the local fixture server.                                      |
| `corepack pnpm typecheck`               | `tsc --noEmit` with strict TypeScript settings.                                                                                          |
| `corepack pnpm lint`                    | ESLint across the repository.                                                                                                            |
| `corepack pnpm format` / `format:check` | Prettier write / check.                                                                                                                  |
| `corepack pnpm check:boundaries`        | Enforce layer import rules and report circular dependencies.                                                                             |
| `corepack pnpm verify:dist`             | Verify production `dist/` manifest/assets/offline constraints and absence of test markers.                                               |

The first E2E run needs Playwright's Chromium once:

```powershell
corepack pnpm exec playwright install chromium
```

## Verification status (automated)

- `corepack pnpm verify` passes (typecheck, lint, format check, boundaries, Vitest, build, content build, dist verification).
- Vitest: 349 tests / 28 files (current local run).
- Playwright E2E: 12 tests (current local run).

Manual Chrome 159 load-unpacked smoke: reported passing by user (native side panel / toolbar action / restricted pages / core flows).

## Screenshots

All screenshots are captured by the Playwright suite from the built extension and fixture pages.

| View                           | Screenshot                                                             |
| ------------------------------ | ---------------------------------------------------------------------- |
| Overview, Abyss, 600px         | ![Overview dark 600](docs/screenshots/overview-dark-600.png)           |
| Overview, Abyss, 320px         | ![Overview dark 320](docs/screenshots/overview-dark-320.png)           |
| Inspector, selected, 600px     | ![Inspector selected 600](docs/screenshots/inspector-selected-600.png) |
| Inspector, selected, 320px     | ![Inspector selected 320](docs/screenshots/inspector-selected-320.png) |
| Settings, Paper (light), 600px | ![Settings paper 600](docs/screenshots/settings-paper-600.png)         |
| Navigation reset, 600px        | ![Navigation reset 600](docs/screenshots/navigation-reset-600.png)     |

## Architecture

Layered, feature-oriented structure (boundaries enforced by `scripts/check-boundaries.mjs`):

- `src/core/domain` — pure rules/models (no Zod/React/Chrome).
- `src/core/contracts` — versioned Zod schemas/types for messages/settings/storage payloads.
- `src/core/application` — use-cases/services/ports.
- `src/infrastructure` — Chrome/storage/messaging adapters.
- `src/background` / `src/content` — MV3 service worker and page runtime.
- `src/app` / `src/sidepanel` / `src/features` / `src/shared` — React side-panel UI.

## Docs

- [Phase 1 gate report](docs/phase-1-gate-report.md)
- [Phase 2 gate report](docs/phase-2-gate-report.md)
- [Phase 3 gate report](docs/phase-3-gate-report.md)
- [Phase 4 gate report](docs/phase-4-gate-report.md)
- [Phase 5 gate report](docs/phase-5-gate-report.md)
- [Decisions (ADRs)](docs/decisions/)
