# ADR 0004 — Versioned local storage and settings

- **Status:** Accepted
- **Date:** 2026-12-27
- **Phase:** 1

## Context

The first persisted data in PixelSync Inspector is the user's theme preference (Abyss dark by default, Paper light optional). Later phases will persist larger, more complex records (collections, tokens), so the storage approach established now must be versioned, quota-aware, corruption-safe, and strictly local.

Chrome's `chrome.storage.local` area is asynchronous, limited to about 10 MiB without `unlimitedStorage`, and by default accessible to content scripts. The extension does not request `unlimitedStorage` and must not add `chrome.storage.sync` or remote persistence.

## Decision

Persist settings in `chrome.storage.local` under a single versioned key through ports and adapters:

- **Key and schema:** `pixelsync.settings` → `{schemaVersion: 1, theme: "dark" | "light"}`, validated by a Zod `strictObject`. Defaults: `{schemaVersion: 1, theme: "dark"}`.
- **Ports:** `SettingsRepository` (`load`, `save`) is the application boundary. `SettingsKeyValueStore` isolates raw key/value access and optional `getBytesInUse` from repository logic. `ChromeSettingsKeyValueStore` wraps `chrome.storage.local`.
- **Load behavior:**
  - Missing key → defaults, no error.
  - Valid v1 value → that value.
  - Corrupt, wrong-shape, or future-version value → defaults plus `AppError('STORAGE_CORRUPT')`; the stored value is **left untouched** so newer-version data is not silently destroyed.
  - Storage read failure → defaults plus `INTERNAL_ERROR`.
- **Save behavior:**
  - Validate the input schema and write a freshly projected v1 payload.
  - When `getBytesInUse` is available, compute projected usage (`total - existingKey + projectedKeyBytes`) and reject over 10 MiB (`STORAGE_QUOTA_BYTES = 10_485_760`) with `STORAGE_QUOTA_EXCEEDED` before writing.
  - If usage cannot be checked, fail with `INTERNAL_ERROR` rather than writing blindly. If the API is absent (`getBytesInUse` returns null), skip the pre-check and rely on Chrome's write-time quota error, mapped by message inspection.
- **Application state:** `SettingsStore` is UI-agnostic, compatible with `useSyncExternalStore`, applies theme changes optimistically, serializes writes with a generation counter, and rolls back to the previous settings on failure while exposing `saveError` for a dismissible banner.
- **Access control:** at service-worker startup, `chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` restricts the area to extension pages and the service worker.
- **Rendering:** `sidepanel.html` sets `data-theme="dark"` initially; `App.tsx` applies the loaded theme to `<html>` and updates `color-scheme`.

## Consequences

### Positive

- Only one permission (`storage`) and one small local record in Phase 1; no identifiers or history stored.
- Corrupt/future data never causes a destructive reset loop.
- Quota exhaustion is predicted before writes when Chrome exposes usage, and handled gracefully with rollback if it still occurs.
- The repository can be unit-tested against a fake key-value store; the Chrome adapter is thin and covered separately.
- Versioning and the `left untouched` rule set a precedent for collections/tokens in later phases.

### Costs and risks

- A user whose stored data is corrupt sees defaults and an error state, but PixelSync does not auto-repair the record; a future Settings affordance could offer an explicit reset.
- `getBytesInUse` behavior on a missing key or across Chrome versions is handled defensively (nullable), and the write-time fallback relies on matching Chrome's quota error message.
- `TRUSTED_CONTEXTS` access level is set asynchronously on worker startup; until it resolves, default access applies. Content scripts never read storage in Phase 1, and web pages cannot access extension storage regardless.
- There is no cross-context live settings sync: an already-open panel updates its own theme; other extension pages would read storage on load. Multiple panels changing theme simultaneously follow last-write-wins at the storage layer, with each panel's optimistic state independent.

## Alternatives considered

| Alternative                               | Why not chosen                                                                                                                |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `localStorage` in the side-panel document | Not shared with the service worker, synchronous, and less appropriate for extension-wide persisted data.                      |
| `chrome.storage.sync`                     | Would move settings through Google sync/network, conflicting with the local-first brief, and requires extra quota handling.   |
| Unversioned flat `{theme}` record         | No migration path; future schema changes would be guesswork.                                                                  |
| Auto-resetting corrupt data to defaults   | Destroys data written by newer versions and hides bugs; rejected in favor of returning `STORAGE_CORRUPT` without overwriting. |
| Requesting `unlimitedStorage`             | Unnecessary for a v1 settings record and expands permissions.                                                                 |

## Follow-ups

- Add explicit migration functions when `schemaVersion` increments; never validate old records by mutating them in place during load.
- Reuse the key-value adapter and quota patterns for collections/tokens, but give each record family its own key namespace and schema.
- Document any new stored field in [privacy.md](../privacy.md) before shipping.
