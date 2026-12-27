# Architecture

PixelSync Inspector is a Chrome Manifest V3 extension split into independent runtime contexts: the **side panel** (React UI), the **background service worker** (session broker), and an on-demand **content script** (`content.js` in frame 0 of the inspected tab). They communicate only through versioned, Zod-validated messages.

This document describes the Phase 1 implementation. Later phases add extraction services and views inside the existing layers without changing the boundary rules.

## Layers and zones

```text
┌──────────────────────────────────────────────────────────────────────┐
│ app/                    composition root, routing, store hooks       │
│   bootstrap.ts · App.tsx · store/hooks.ts · routing/views.ts        │
├───────────────────────────────┬──────────────────────────────────────┤
│ sidepanel/                    │ features/                            │
│   layout, navigation, shell   │   overview, planned, settings        │
│   (entry: sidepanel/main.tsx) │                                      │
├───────────────────────────────┴──────────────────────────────────────┤
│ shared/                 UI primitives, session-status copy, theme    │
├──────────────────────────────────────────────────────────────────────┤
│ infrastructure/         Chrome adapters: messaging, storage          │
├──────────────────────────────────────────────────────────────────────┤
│ background/             SessionManager, content client, page errors  │
│ content/                Singleton runtime + SessionLease             │
├──────────────────────────────────────────────────────────────────────┤
│ core/application/       InspectionSessionService, SettingsStore,     │
│                         ports (PanelSessionPort, SettingsRepository) │
├──────────────────────────────────────────────────────────────────────┤
│ core/contracts/         Zod schemas: messages, errors, ids, protocol,│
│                         page, settings                               │
├──────────────────────────────────────────────────────────────────────┤
│ core/domain/            Pure page identity rules (no Chrome, no Zod) │
└──────────────────────────────────────────────────────────────────────┘
```

| Zone               | Path                   | Responsibility                                                | May import                       |
| ------------------ | ---------------------- | ------------------------------------------------------------- | -------------------------------- |
| `core/domain`      | `src/core/domain`      | Pure rules such as URL support and page identity sanitization | itself only                      |
| `core/contracts`   | `src/core/contracts`   | Versioned schemas, error contracts, IDs, protocol timing      | contracts, domain                |
| `core/application` | `src/core/application` | UI-agnostic session state machine, settings store, ports      | application, contracts, domain   |
| `infrastructure`   | `src/infrastructure`   | Chrome messaging and storage adapters                         | infrastructure, core             |
| `background`       | `src/background`       | Service-worker orchestration and content transport            | background, infrastructure, core |
| `content`          | `src/content`          | Injected runtime, lease timer, page handshake data            | content, core                    |
| `shared`           | `src/shared`           | React-free helpers, shared services context, UI primitives    | shared, core                     |
| `features`         | `src/features`         | Feature views (Overview, planned views, Settings)             | features, shared, core           |
| `sidepanel`        | `src/sidepanel`        | Shell, header, footer, navigation rail                        | sidepanel, shared, core          |
| `app`              | `src/app`              | Composition root, routing, `useSyncExternalStore` hooks       | app + all lower zones            |

### Rules enforced by `scripts/check-boundaries.mjs`

- Imports must follow the zone allow-list above. The only exception is `src/sidepanel/main.tsx`, the runtime entrypoint, which may import `app` to mount `<App />`.
- Circular dependencies across the resolved source graph are rejected.
- `core/domain`, `core/contracts`, `core/application`, `shared`, `features`, and `sidepanel` must not reference the global `chrome` API. Chrome access belongs in `infrastructure`, `background`, `content`, or the entrypoint wiring.
- `core/domain` must not import React, React DOM, Lucide, or Zod. `core/contracts`, `core/application`, `infrastructure`, `background`, and `content` must not import React, React DOM, or Lucide.

Current check result: **45 modules, 115 internal edges, 0 cycles**.

## Runtime contexts

### Side panel (`sidepanel.html` → `src/sidepanel/main.tsx`)

- `src/app/bootstrap.ts` is the composition root. It constructs `ChromePanelSessionClient`, `InspectionSessionService`, `ChromeSettingsKeyValueStore`, `ChromeSettingsRepository`, and `SettingsStore`, and exposes them through `AppServicesProvider`.
- `App.tsx` mounts `SidePanelShell`, starts settings loading and an automatic session connect once per service instance, applies the theme to `<html data-theme>`, and updates `document.title` per view. The mount effect deliberately has no cleanup so React StrictMode's development remount does not tear down a live session.
- `useSyncExternalStore` hooks subscribe to the two application stores. React components never touch `chrome.*` directly.

### Background service worker (`src/background/index.ts`)

The service worker wires Chrome events to a single `SessionManager`:

- `chrome.runtime.onConnect` → authenticated panel ports.
- `chrome.runtime.onMessage` → content-originated lease-expiry reports; replies synchronously.
- `chrome.tabs.onActivated` / `onUpdated` / `onRemoved` → retire affected sessions and notify their panel.
- `chrome.action.onClicked` → `chrome.sidePanel.open({ tabId })`, then broadcast the `panel/action-invoked` signal so an already-open panel reconnects.
- On startup it calls `chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` so content scripts and web pages cannot read or write extension settings.

### Content runtime (`dist/content.js`)

- Built as a standalone classic IIFE and injected with `chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ['content.js'] })`.
- A `Symbol.for('pixelsync.inspector.content.runtime')` guard on `globalThis` makes re-injection idempotent per document. The instance keeps one generated `instanceId` and `documentId`.
- It accepts commands only when `sender.id === chrome.runtime.id` and `sender.tab === undefined` (extension service worker/pages, not another content script).
- Commands are handled synchronously and replies are sent with `sendResponse`; no async response channel is left open.
- Lease expiry triggers a `content/report-lease-expired` runtime message to the service worker; delivery errors are swallowed because the document may be gone.

## Session handshake and leases

```text
Panel                    Service worker                    Content (frame 0)
  │  port connect          │                                     │
  │  session/start         │                                     │
  ├───────────────────────►│  authenticate sender URL            │
  │  {windowId}            │  resolve active tab in window       │
  │                        │  reject non-http(s) URLs            │
  │                        ├──── executeScript(content.js) ─────►│
  │                        ├──── content/handshake ────────────►│
  │                        │◄─── {instanceId, documentId, page} ─┤
  │                        ├──── content/activate-session ─────►│
  │                        │                                     │ arms lease timer
  │◄── {sessionId, page} ──┤                                     │
  │                        │                                     │
  │  session/heartbeat     │                                     │
  ├───────────────────────►├──── content/renew-lease ───────────►│
  │◄── {renewed: true} ────┤                                     │ re-arms lease timer
  │                        │ re-arms watchdog                    │
```

### Timing constants (`src/core/contracts/protocol.ts`)

| Constant                                | Value          | Meaning                                                                                              |
| --------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------- |
| `REQUEST_TIMEOUT_MS`                    | 8000 ms        | Content request timeout; a timeout becomes a recoverable `TIMEOUT` error.                            |
| `SESSION_LEASE_TTL_MS`                  | 6000 ms        | Content-side lease lifetime; also the watchdog base interval.                                        |
| `HEARTBEAT_INTERVAL_MS`                 | 2000 ms        | Panel heartbeat cadence.                                                                             |
| `WATCHDOG_GRACE_MS`                     | 2000 ms        | Extra grace before the background watchdog retires a silent session (8 s total without a heartbeat). |
| `MIN_LEASE_TTL_MS` / `MAX_LEASE_TTL_MS` | 250 / 60000 ms | Accepted lease TTL bounds in the message schema.                                                     |

### Session start guarantees

- Panel requests are serialized through a start queue. Each new `session/start` bumps a per-connection attempt counter; stale attempts are cancelled and cannot publish a session.
- Before injection, the service worker resolves the active tab in the panel's window. Known non-`http(s)` URLs are rejected immediately with `UNSUPPORTED_PAGE`. Injection failures are classified into `PERMISSION_REQUIRED`, `UNSUPPORTED_PAGE`, `NO_RECEIVER`, or `INTERNAL_ERROR` based on the browser error message and target URL.
- Starting a session on a tab that already has a session retires the old session first. If another panel owned it, that panel receives `session/reset` with reason `session-replaced`.
- Only one session per tab and one session per panel connection can be live at a time.

### Reset reasons and browser hooks

| Reason                | Trigger                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `tab-activated`       | Another tab became active in the session's window (skipped in E2E fixture mode).          |
| `tab-navigated`       | `tabs.onUpdated` reports `status: "loading"` or a URL change for the inspected tab.       |
| `tab-closed`          | `tabs.onRemoved` for the inspected tab.                                                   |
| `lease-expired`       | Content lease expired and reported, or the background watchdog fired after `TTL + grace`. |
| `content-unavailable` | A heartbeat could not reach the content runtime.                                          |
| `session-replaced`    | Another panel started a session on the same tab.                                          |

When a session is retired with a reason, the owning panel receives an event `{type: "session/reset", payload: {reason}}` and the UI leaves the connected state with the matching guidance copy.

## Messaging protocol (version 1)

Every message carries `protocolVersion: 1`; schemas use `z.strictObject` so unknown fields are rejected. `requestId` values are generated with prefixes (`req_`, `sess_`, `inst_`, `doc_`).

| Kind     | Shape                                                                                         | Used for                                                                         |
| -------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Request  | `{protocolVersion, kind: "request", requestId, type, payload}`                                | Panel → background commands, content commands, lease-expiry reports              |
| Response | `{protocolVersion, kind: "response", requestId, ok: true, data}` or `{..., ok: false, error}` | Replies to requests; `error` is a validated `AppError`                           |
| Event    | `{protocolVersion, kind: "event", sessionId, seq, type: "session/reset", payload: {reason}}`  | Background → panel session reset notifications (`seq` increments per connection) |
| Signal   | `{protocolVersion, kind: "signal", type: "panel/action-invoked"}`                             | Service worker → open panel after a toolbar click                                |

| Direction            | Type                           | Payload                               | Data                             |
| -------------------- | ------------------------------ | ------------------------------------- | -------------------------------- |
| Panel → background   | `session/start`                | `{windowId}`                          | `{sessionId, page}`              |
| Panel → background   | `session/heartbeat`            | `{sessionId}`                         | `{renewed: true}`                |
| Background → content | `content/handshake`            | `{}`                                  | `{instanceId, documentId, page}` |
| Background → content | `content/activate-session`     | `{sessionId, leaseTtlMs}`             | `{active: true}`                 |
| Background → content | `content/renew-lease`          | `{sessionId, leaseTtlMs}`             | `{renewed: true}`                |
| Background → content | `content/release`              | `{sessionId}`                         | `{released: true}`               |
| Content → background | `content/report-lease-expired` | `{sessionId, instanceId, documentId}` | `{acknowledged: true}`           |

### Sender authentication

- **Panel port**: `SessionManager` accepts only ports whose sender is `chrome-extension://<runtimeId>/sidepanel.html` and whose port name is `pixelsync/panel`. Invalid ports are disconnected immediately.
- **Lease-expiry reports**: accepted only when `sender.id === chrome.runtime.id`, `sender.tab.id` is present, `sender.frameId === 0`, and the report's `sessionId`, `instanceId`, and `documentId` match the live session. Duplicate reports for already-retired sessions are acknowledged idempotently.
- **Content commands**: only extension-context senders (`sender.id === chrome.runtime.id && sender.tab === undefined`). Commands from web pages or other content scripts are ignored.
- **E2E fixture mode**: only when the compile-time `__PIXELSYNC_E2E__` flag is `true`, the background accepts `pixelsync/panel#<tabId>` and `session/start` resolves that tab via `tabs.get`. Production builds replace the flag with `false`, and `verify-dist` asserts no fixture markers remain in `dist/`.

## Panel session state machine

`InspectionSessionService` is UI-agnostic and exposes `subscribe`, `getState`, and `connect(force?)`.

| Phase                 | Meaning                                                 | UI status / guidance                                            |
| --------------------- | ------------------------------------------------------- | --------------------------------------------------------------- |
| `idle`                | Initial state before connect                            | Idle · "Ready when you are"                                     |
| `connecting`          | Port open, awaiting `session/start`                     | Connecting · "Connecting to the active tab"                     |
| `connected`           | Lease active; heartbeats running                        | Connected · "Session active"                                    |
| `permission-required` | `PERMISSION_REQUIRED`/`STALE_SESSION`, or a reset event | Permission needed · reconnect copy (reason-specific for resets) |
| `unsupported`         | `UNSUPPORTED_PAGE`                                      | Unsupported page · "This page can’t be inspected"               |
| `error`               | Any other failure or unexpected port disconnect         | Connection error · "Connection interrupted"                     |

- `connect(true)` (Reconnect button, action signal) always disconnects the current port before starting a new attempt and tears down stale attempts via a generation counter.
- A `session/reset` event only applies while `connected` or `connecting`; it moves the panel to `permission-required` and preserves the reason for copy.
- An unexpected port disconnect while active moves the panel to `error` with `NO_RECEIVER`; intentional disconnects are ignored.
- Heartbeats are single-flight. Failures surface as errors unless the attempt is already stale.

## Persistence and settings

- Storage key: `pixelsync.settings` in `chrome.storage.local`.
- Version 1 schema: `{schemaVersion: 1, theme: "dark" | "light"}`; default is `dark`.
- `ChromeSettingsRepository.load()` returns defaults without overwriting stored data when the value is corrupt or has an unsupported version, accompanied by `STORAGE_CORRUPT`.
- `save()` validates first, projects the expected byte usage against the 10 MiB local quota using `getBytesInUse` when available, writes a versioned payload, and maps quota failures to `STORAGE_QUOTA_EXCEEDED`.
- `SettingsStore` applies theme changes optimistically, serializes writes by generation, and rolls back to the previous value on failure. The UI renders a dismissible "Theme wasn’t saved" banner.
- `sidepanel.html` defaults `<html data-theme="dark">` so first paint is dark; the persisted value is applied after load.

## Build outputs

`pnpm build` runs two Vite builds that write into `dist/`:

1. **Extension build** (`vite.config.ts` + `@crxjs/vite-plugin` + React + Tailwind v4): `manifest.json`, `sidepanel.html`, service worker loader/module, UI assets, bundled icons/brand assets.
2. **Content build** (`vite.content.config.ts`, library mode, IIFE): `content.js`, a self-contained classic script with a `globalThis`-based runtime guard. It shares contracts with the extension build but not the React runtime.

`pnpm verify:dist` checks the production artifact: manifest keys and exact permissions, absence of host permissions or loosened CSP, icon dimensions, local-only references, bundled fonts/brand assets, parseable classic `content.js`, and no E2E fixture markers.

`pnpm test:e2e` builds a separate `dist-e2e/` via `scripts/build-e2e.mjs` with `PIXELSYNC_E2E=1`. That adds test-only `host_permissions` for `http://127.0.0.1/*` and `http://localhost/*` and enables the fixture tab selector in background code. It is never written into `dist/`.

## Design decisions

Architecture choices and trade-offs are recorded in [docs/ADR/](ADR/):

- [0001 — Vite, CRXJS, and a separate content bundle](ADR/0001-vite-crxjs.md)
- [0002 — Layered feature architecture](ADR/0002-layered-architecture.md)
- [0003 — Typed messaging and session leases](ADR/0003-typed-messaging-and-session-leases.md)
- [0004 — Versioned storage and settings](ADR/0004-versioned-storage-and-settings.md)
- [0005 — Design system, themes, and accessibility](ADR/0005-design-system-and-accessibility.md)
- [0006 — Testing strategy](ADR/0006-testing-strategy.md)

## Phase 2 — Element inspector

Phase 2 adds the inspector on top of the Phase 1 session runtime:

- **Content**: `element-registry.ts` assigns opaque `el_` IDs; `dom-candidates.ts` resolves picker targets; `dom-snapshot.ts` builds bounded snapshots (DOM path, ancestry, attributes, text preview, rect, box model, curated computed styles); `selection-overlay.ts` renders hover/selection boxes in a Shadow DOM host; `element-inspector.ts` owns picker/selection state and page listeners; `command-handler.ts` validates active lease and dispatches content commands.
- **Messages**: panel commands `inspector/start-picker|stop-picker|step-picker|confirm-picker|inspect-element|clear-selection`; content commands `content/*` equivalents; content report `content/report-selection`; panel event `inspector/selection`.
- **Background**: `SessionManager` routes inspector commands to the owning session's tab, forwards authenticated selection reports as panel events, passes through `ELEMENT_DETACHED`, and retires sessions on other content failures.
- **Panel**: `PanelInspectorPort` + `ElementInspectorService` manage busy/selection state; `InspectorView` renders picker controls, candidate status, ancestry/attributes/box model/computed-style details.

The DOM is never read by the panel; the panel receives only validated snapshots.
