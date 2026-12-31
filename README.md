# PixelSync Inspector

PixelSync Inspector is a local-first Chrome Manifest V3 side-panel extension for inspecting live web pages and extracting design-system signals (DOM/CSS, colors, typography, spacing, assets, and tokens) with local export and collection support.

Repository: https://github.com/aswapathyraj/pixelsync-inspector

## Overview

PixelSync Inspector runs as a Chrome side panel (no popup) and connects to a page through a Manifest V3 service worker + content script session. It lets a developer inspect elements, scan computed styles, generate design tokens, discover page assets, save local token snapshots, and export results as CSS variables, JSON, or a Tailwind snippet. The project is built with a layered, feature-oriented TypeScript/React architecture and local-only storage (no backend, no accounts, no cloud sync).

## Screenshots

| Overview (Abyss / dark, 600px) | Inspector (selected element, 600px) |
| --- | --- |
| ![Overview dark 600](docs/screenshots/overview-dark-600.png) | ![Inspector selected 600](docs/screenshots/inspector-selected-600.png) |

| Overview (320px) | Inspector (320px) |
| --- | --- |
| ![Overview dark 320](docs/screenshots/overview-dark-320.png) | ![Inspector selected 320](docs/screenshots/inspector-selected-320.png) |

| Settings (Paper / light, 600px) | Navigation reset (600px) |
| --- | --- |
| ![Settings paper 600](docs/screenshots/settings-paper-600.png) | ![Navigation reset 600](docs/screenshots/navigation-reset-600.png) |

## Problem

When inspecting or recreating UI patterns from a live website, useful design details are spread across DevTools panels: DOM structure, computed styles, repeated colors, typography, spacing, and asset URLs. Collecting those into reusable tokens or exports is manual and fragmented.

## Solution

PixelSync Inspector brings those inspection and extraction workflows into one side-panel extension. It uses native browser/extension APIs (MV3 service worker, Side Panel API, DOM/CSSOM access via content scripts, `chrome.storage.local`) to inspect the active page, run bounded scans, generate deterministic tokens from observed styles, and keep saved collections/export data local to the browser profile.

## Key Features

- **Element inspector:** pick/hover/select elements, view DOM ancestry, attributes, text preview, box model, and curated computed styles.
- **Design extraction scans:** bounded scans for colors, typography, and spacing from computed page styles.
- **Token generation & export:** deterministic token generation from scanned inventory, editable token names, and export as CSS variables, JSON, or Tailwind snippet.
- **Assets discovery:** local metadata-only discovery of images, inline SVGs, and `background-image` URLs (no binary download/capture/proxy).
- **Local collections:** save/load/remove versioned token-snapshot collections in `chrome.storage.local` with quota/corruption handling.
- **MV3 runtime/session handling:** module service worker, typed Zod-validated messaging, leased content session, heartbeats/reset handling, and local versioned settings.
- **UI/UX:** branded Abyss (dark, default) and Paper (light) themes, self-hosted fonts, responsive 320–600px layout, keyboard/focus support, reduced-motion support, and axe-clean automated checks.
- **Quality gates:** typecheck, lint, format check, boundary/cycle checks, unit tests, build, dist verification, and Playwright E2E.

## Tech Stack

- **Language:** TypeScript (strict)
- **UI:** React 19, Tailwind CSS v4
- **Extension platform:** Chrome Manifest V3, Side Panel API, service worker, content scripts, `chrome.storage.local`
- **Validation / utilities:** Zod, culori, lucide-react
- **Build/tooling:** Vite, `@crxjs/vite-plugin`, pnpm
- **Testing/quality:** Vitest, Testing Library, Playwright, axe-core, ESLint, Prettier
- **Fonts:** self-hosted fontsource variable fonts (Inter, JetBrains Mono, Space Grotesk)

## Architecture / Flow

Layered, feature-oriented structure (boundaries enforced by `scripts/check-boundaries.mjs`):

1. **User opens a page and clicks the extension icon** -> Chrome opens the native side panel (toolbar action, no popup).
2. **Side panel UI (React)** (`src/app`, `src/sidepanel`, `src/features`, `src/shared`) sends typed requests for inspect/scan/token/asset/collection actions.
3. **Background service worker** (`src/background`) coordinates MV3 runtime messaging and session lifecycle.
4. **Content runtime** (`src/content`) runs on the inspected page to read DOM/CSSOM, handle selection/hover, and return scan results.
5. **Core contracts/application/domain** validate and process data:
   - `src/core/contracts`: versioned Zod schemas/types for messages, settings, storage payloads
   - `src/core/application`: use-case services and ports
   - `src/core/domain`: pure rules/models (no Zod/React/Chrome)
6. **Infrastructure adapters** (`src/infrastructure`) handle Chrome/storage/messaging integration.
7. **Local persistence/export** stores settings/collections in `chrome.storage.local` and generates CSS/JSON/Tailwind export output locally.

## Database / Storage

- **Database:** None (no external DB).
- **Local browser storage:** `chrome.storage.local`
  - `pixelsync.settings` (versioned local settings)
  - `pixelsync.collections` (versioned local token-snapshot collections)
- **Storage behavior:** local-only, with quota/corruption handling; no cloud sync.

## Auth / Permissions

- **Authentication:** None (no accounts).
- **Permissions model:** Chrome extension permissions / MV3 runtime access required for side panel, active-page inspection, and local storage.
- **Privacy model:** local-first only; no backend, analytics, cloud sync, billing, screenshots, remote code/fonts, or `eval`.

## Challenges & Decisions

- **MV3 runtime reliability:** content-session leasing, heartbeats, and reset handling were used to manage service-worker/page-session behavior.
- **Typed boundaries:** Zod contracts and layered architecture boundaries were enforced to keep domain/application/UI/infrastructure responsibilities separate.
- **Performance/safety limits:** design scans and asset discovery are bounded; asset scanning is metadata-only.
- **Local-first export model:** tokens are derived from computed-style scans (not authored source tokens/CSS variables), which keeps the tool useful on any page but requires clear scope limits.
- **Testability in extension context:** includes unit tests and Playwright E2E (Playwright bundled Chromium) plus dist verification; manual desktop Chrome smoke was also reported as passing.

## Outcome

- Implemented Phases 1–5 feature slices (runtime, inspector, design extraction, tokens/export, assets/collections) with Phase 6 hardening/release verification in place.
- Automated checks reported in the repo: `pnpm verify` passes; Vitest (349 tests / 28 files) and Playwright E2E (12 tests) pass in the documented local run.

## Setup (Development)

### Requirements
- Node.js `>=24.15.0 <25`
- pnpm `12.31.0` (Corepack)
- Chrome `116+`

### Install & build

```powershell
corepack pnpm install
corepack pnpm build
```

### Load in Chrome
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the generated `dist/` directory
5. Pin **PixelSync Inspector** and open it on a regular `http://` or `https://` page

> Load only `dist/` for normal use. `dist-e2e/` is test-only.

## Scripts

```powershell
corepack pnpm dev              # Vite dev
corepack pnpm build            # production build (UI + content script)
corepack pnpm verify           # full gate (typecheck/lint/format/boundaries/tests/build/dist verify)
corepack pnpm test             # Vitest
corepack pnpm test:e2e         # build dist-e2e and run Playwright
corepack pnpm check:boundaries # enforce layer boundaries/cycles
```

## Notes / Scope Limits

- No backend, AI, accounts, analytics, cloud sync, billing, screenshots, remote code/fonts, or `eval`.
- Exports/tokens are derived from computed-style scans (not source-authored tokens).
- Asset scan is metadata-only and bounded for performance.
