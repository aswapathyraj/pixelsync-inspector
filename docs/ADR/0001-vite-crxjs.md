# ADR 0001 — Vite, CRXJS, and a separate content bundle

- **Status:** Accepted
- **Date:** 2026-12-27
- **Phase:** 1

## Context

PixelSync Inspector is a Chrome Manifest V3 extension with three different build targets:

1. A React + Tailwind v4 side-panel page (`sidepanel.html`).
2. A module service worker (`src/background/index.ts`).
3. A content runtime that is injected on demand with `chrome.scripting.executeScript({ files: ['content.js'] })`.

Chrome executes injected files as classic scripts, not ES modules. The extension also needs a typed manifest, hashed local assets, bundled fonts and icons, and a strict production artifact that can be verified to contain no remote code or test-only permissions.

The pinned toolchain is Vite 8.4.6, React 19.3.1, TypeScript 6.0.3, Tailwind 4.3.5, and `@crxjs/vite-plugin` 3.0.0.

## Decision

Use **Vite + CRXJS + React + Tailwind v4** for the extension build, and a **second, standalone Vite library build** for the content script.

- `manifest.config.ts` is the single typed manifest source. It enables test-only host permissions only when `PIXELSYNC_E2E === '1'`.
- `vite.config.ts` builds the extension into `dist/` (or `PIXELSYNC_OUT_DIR`), using `@vitejs/plugin-react`, `@tailwindcss/vite`, and `crx({ manifest })`. The target is `chrome116` with source maps off.
- `vite.content.config.ts` builds `src/content/index.ts` as a self-contained **IIFE** named `content.js` into the same output directory with `emptyOutDir: false` and a global runtime guard (`Symbol.for('pixelsync.inspector.content.runtime')`).
- `pnpm build` runs both builds in order. `scripts/build-e2e.mjs` runs the same two builds with `PIXELSYNC_E2E=1` and `PIXELSYNC_OUT_DIR=dist-e2e`.
- The compile-time flag `__PIXELSYNC_E2E__` is `true` only in the E2E build, allowing fixture-only branches to be dead-code eliminated from production.
- `scripts/verify-dist.mjs` validates the production `dist/` after every build: manifest keys/permissions, local assets, classic-script parseability of `content.js`, bundled fonts, and absence of E2E markers.

## Consequences

### Positive

- One toolchain (Vite) for UI, service worker, and content script; the content build reuses the `@` path alias and TypeScript contracts.
- The content artifact is guaranteed to be a classic script, independent of CRXJS's handling of declared content scripts, and is injected only when a session starts.
- Production and E2E builds differ only through explicit environment flags; test-only permissions never enter `dist/`.
- The manifest remains reviewable TypeScript and is verified again at the artifact level.

### Costs and risks

- Two build passes must stay in sync. Running `pnpm build` (not `vite build` alone) is required; `verify` encodes the correct sequence.
- Content and panel bundles do not share chunks at runtime, so shared contract code is duplicated in `content.js` (about 98 kB minified, 28 kB gzip in Phase 1). That is acceptable for an on-demand frame-0 runtime and keeps the content script self-contained.
- Upgrading Vite, CRXJS, or Chrome's manifest requirements may require coordinated changes to both configs and `verify-dist`.
- HMR via `pnpm dev` is not part of the Phase 1 verification gate; releases are validated from built artifacts.

## Alternatives considered

| Alternative                                                         | Why not chosen                                                                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Hand-written `manifest.json` plus esbuild scripts                   | More bespoke build code to maintain, and loses CRXJS's manifest-driven bundling of the side panel and service worker.                        |
| CRXJS-declared content script only                                  | Static content scripts would require host permissions or broad injection and would not be genuinely on-demand via `activeTab` + `scripting`. |
| WXT or Plasmo framework                                             | Additional framework abstraction and conventions beyond the agreed stack; Phase 1 needs a small, inspectable build.                          |
| Single Vite build emitting an IIFE named `content.js` through CRXJS | Less explicit control over classic-script format and output naming than a dedicated library config.                                          |

## Follow-ups

- Revisit shared chunking only if the content bundle grows materially in later phases.
- Keep `verify-dist` checks in lockstep with every new asset type or manifest field.
- If a third runtime bundle is added, keep the same pattern: explicit config, explicit output, artifact verification.
