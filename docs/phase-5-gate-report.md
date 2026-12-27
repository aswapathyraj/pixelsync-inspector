# Phase 5 Gate Report — Assets & Collections

Date: 2026-12-27
Branch: `main`
Commits: `ed63c55` (assets scan/view), `5259f70` (collections storage/UI)

## Scope

Phase 5 adds a local asset explorer and saved design collections. Assets are discovered from the inspected page DOM/CSSOM. Collections save token snapshots locally with versioned storage.

## Implemented

- **Assets (domain/contracts/content/background/panel):**
  - `src/core/domain/assets/asset-inventory.ts` — bounded asset normalization/dedupe (image, inline svg, background-image).
  - `src/core/contracts/assets.ts` + message contracts for `assets/get-inventory` / `content/get-assets-inventory`.
  - `src/content/asset-scanner.ts` + command handler routing — scans img/src, inline svg labels/dimensions, and computed background-image URLs.
  - background content client + session manager routing; panel port/service/client; `AssetsView` with scan/refresh/loading/error/empty/results.
- **Collections (domain/contracts/storage/app/UI):**
  - `src/core/domain/collections/collection.ts` — versioned collection record/snapshot helpers.
  - `src/core/contracts/collections.ts` — Zod schema for persisted collections (v1) and storage key `pixelsync.collections`.
  - `src/infrastructure/storage/chrome-collections-repository.ts` — versioned load/save with corrupt-data fallback and quota handling.
  - `src/core/application/collections/collections-service.ts` — load/save/remove/notice state.
  - `src/features/collections/CollectionsView.tsx` — save current token export as named local snapshot, list, remove, persist across reload.
- **Roadmap/UI:** Assets and Collections are real destinations; Phase 5 marked done; no planned-feature placeholders remain.

## Verification

- `corepack pnpm format` — pass
- `corepack pnpm exec tsc --noEmit` — pass
- `corepack pnpm verify` — pass (tsc, eslint, prettier --check, boundary check, vitest, Vite build, content build, verify-dist; `dist/ · 18 files · 881.7 KiB · 49 checks passed`)
- `corepack pnpm test:e2e` — pass (12 Playwright tests), including assets scan flow and collections save/persist/remove flow.

## Not Fully Automated / Limitations

- **Manual native Chrome 159 smoke not run in this environment.** E2E ran in Playwright bundled Chromium with `dist-e2e/`.
- Asset scan is metadata-only (DOM/CSSOM). It does not download assets, capture binary content, or rewrite asset URLs.
- Asset discovery is bounded (1500 elements / 80 items) and may miss assets injected in ways not visible to the DOM/CSS scan (e.g. canvas-drawn images).
- Collections store token-export snapshots (v1) only; they do not yet store full asset inventories or multiple snapshot kinds.
- Collections are local to the browser profile (chrome.storage.local), capped at 50 records, with no cloud sync/accounts.

## Status

Phase 5 (assets & collections) is **implemented** for the planned local-first slice. No Phase 6 hardening/release work was started beyond normal verification.
