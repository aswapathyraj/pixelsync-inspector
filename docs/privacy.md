# Privacy

PixelSync Inspector is **local-first by design**. Phase 1 has no backend, no accounts, no analytics, no telemetry, no cloud sync, and no remote code or remote fonts. All processing happens inside the user's browser profile.

## Data processed in Phase 1

| Data                     | Where it lives                                                    | Lifetime                                                                        | Notes                                                                                                                                                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme preference         | `chrome.storage.local` under `pixelsync.settings`                 | Until the user clears extension storage or uninstalls                           | `{schemaVersion: 1, theme: "dark" \| "light"}`. No identifiers, timestamps, or history.                                                                                                                                                                    |
| Inspection session state | Service worker and side-panel memory                              | Until the session resets, the panel closes, or the service worker is terminated | Session ID, target tab ID, window ID, page identity, instance/document IDs. Not persisted.                                                                                                                                                                 |
| Page identity            | In-memory only, returned to the panel after handshake             | Same as session state                                                           | Sanitized origin, pathname, and title of the inspected page. Query strings, hashes, and credentials are dropped; pathnames are capped at 512 characters; titles are whitespace-normalized and capped at 160 characters with a fallback of `Untitled page`. |
| Random IDs               | In-memory only                                                    | Per request, session, content instance, or document                             | 96 bits of randomness from `crypto.getRandomValues` with typed prefixes (`req_`, `sess_`, `inst_`, `doc_`). Used for correlation and authorization checks, not tracking.                                                                                   |
| Content runtime guard    | A `Symbol.for(...)` property on the inspected page's `globalThis` | Until the page document unloads                                                 | A boolean guard so re-injection reuses the existing runtime; no user data.                                                                                                                                                                                 |
| Settings error state     | Side-panel memory                                                 | Until dismissed or reloaded                                                     | An `AppError` value explaining a failed load/save. Not persisted.                                                                                                                                                                                          |

Phase 1 does **not** collect, persist, or transmit DOM snapshots, element attributes, computed styles, colors, typography, spacing, assets, tokens, collections, screenshots, or browsing history. Those features are planned for later phases and will require their own data-flow and privacy review before implementation.

## Storage rules

- Only `chrome.storage.local` is used. `chrome.storage.sync` and remote storage are not used.
- The settings area is restricted at service-worker startup with `chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })`, keeping it available only to extension pages and the service worker. Content scripts on web pages and ordinary web pages cannot read or write it.
- Loading corrupt or future-version data returns defaults and reports `STORAGE_CORRUPT` **without overwriting** the stored value. This avoids silently destroying data written by a newer version.
- Saves validate the schema first and check the projected usage against Chrome's 10 MiB local storage quota when `getBytesInUse` is available. A failed save rolls back the optimistic theme change in the UI and surfaces an error banner.
- Storage is local to the browser profile and is not encrypted by PixelSync. Anyone with access to the unlocked browser profile or the browser's profile files can read extension storage; this is a property of local browser storage, not a PixelSync cloud service.

## Message and sender security

All cross-context communication is validated with strict Zod schemas and protocol version `1`.

- **Panel → background**: the service worker accepts a panel port only from `chrome-extension://<extension-id>/sidepanel.html` with port name `pixelsync/panel`. Other senders or names are disconnected.
- **Background → content**: the content runtime accepts commands only when `sender.id === chrome.runtime.id` and `sender.tab === undefined`, i.e. from the extension's own service worker or extension pages, not from web pages or other content scripts. Replies are synchronous and request IDs must match.
- **Content → background**: lease-expiry reports are accepted only from frame 0 of a tab belonging to this extension (`sender.id === chrome.runtime.id`, numeric `sender.tab.id`, `sender.frameId === 0`). The report must match the live session's `sessionId`, `instanceId`, and `documentId`; mismatches are rejected or ignored.
- **Request correlation**: every request carries a random `requestId`. Responses with a different request ID or invalid envelope are rejected as `INVALID_MESSAGE`.
- **Fail closed**: unknown message types, malformed payloads, unsupported pages, missing permissions, and stale sessions produce explicit `AppError` values and never fall back to broader access.

## What leaves the browser

Nothing. In Phase 1 the extension makes no network requests:

- No remote scripts, stylesheets, fonts, or images are loaded by `sidepanel.html`, the service worker, or `content.js`.
- Fonts (Space Grotesk, Inter, JetBrains Mono variable families) are bundled locally from Fontsource packages and emitted as `.woff2` assets.
- Brand marks and toolbar icons are local PNG assets.
- There is no analytics SDK, crash reporter, remote logger, or `fetch`/`XMLHttpRequest` call to an external origin.

`pnpm verify:dist` enforces the offline property on every production build by rejecting remote script/style/font references in built HTML, CSS, and JS, rejecting unresolved `@import` rules, and verifying that the manifest does not loosen the default extension content security policy.

The E2E test suite loads only a local fixture server (`http://127.0.0.1:4173`) serving static pages from `tests/fixtures/site/`. That server is test infrastructure, not part of the extension.

## Permissions and data minimization

The extension requests only `activeTab`, `scripting`, `storage`, and `sidePanel`. It has no standing host access. Page access is granted by the user's toolbar invocation through `activeTab` and ends with the tab's lifecycle. See [permissions.md](permissions.md) for the full permission rationale.

## Future phases

When extraction features arrive (Phases 2–5), this document must be updated before those features ship. At minimum, each new data type must document:

- what is read from the page and why,
- whether it stays in memory or is persisted locally,
- which storage key and schema version hold it,
- how the user can clear it,
- confirmation that no remote transmission was added.

## Contact and changes

This is a proprietary, unreleased project (`UNLICENSED`). Any material change to data handling, permissions, or network behavior requires an update to this document, the relevant ADR, and the Phase gate report.
