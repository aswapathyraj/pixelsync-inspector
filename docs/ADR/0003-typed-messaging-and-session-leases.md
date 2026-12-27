# ADR 0003 — Typed messaging and session leases

- **Status:** Accepted
- **Date:** 2026-12-27
- **Phase:** 1

## Context

The side panel, service worker, and content script run in separate contexts with different lifetimes:

- The side panel can close or reload at any time.
- The MV3 service worker can be suspended and restarted by Chrome.
- The inspected page can navigate, reload, close, or lose its extension context.
- A content script can be re-injected into the same document.
- A page could be targeted by more than one panel.

The foundation needs reliable correlation, validation, sender authentication, and staleness detection, without pretending that an inspection session can outlive its page or panel. Phase 1 does not transfer bulk page data yet, but the protocol must be safe to extend.

## Decision

Use a **versioned, strictly validated message protocol** with **leased, single-owner sessions**.

### Protocol

- `PROTOCOL_VERSION = 1`; every request, response, event, and signal includes `protocolVersion`.
- All schemas are Zod `strictObject` definitions: unknown fields are rejected.
- Four kinds: `request`, `response`, `event`, and `signal`.
- Panel ↔ background uses a long-lived `chrome.runtime.Port` named `pixelsync/panel`; background ↔ content uses one-shot `chrome.tabs.sendMessage(tabId, request, { frameId: 0 })`.
- Panel requests: `session/start` and `session/heartbeat`.
- Content commands: `content/handshake`, `content/activate-session`, `content/renew-lease`, `content/release`.
- Content report: `content/report-lease-expired`.
- Background event: `session/reset` with one of six reasons (`tab-activated`, `tab-navigated`, `tab-closed`, `lease-expired`, `content-unavailable`, `session-replaced`) and a per-connection `seq`.
- Signal: `panel/action-invoked`, broadcast by the service worker after the toolbar action opens the panel.

### IDs and authentication

- IDs (`req_`, `sess_`, `inst_`, `doc_`) are 96-bit random values from `crypto.getRandomValues`, validated by regex.
- Panel ports are accepted only from `chrome-extension://<id>/sidepanel.html` with the exact port name.
- Content runtimes accept commands only from extension-context senders (`sender.id === chrome.runtime.id && sender.tab === undefined`).
- Lease-expiry reports are accepted only from frame 0 of the matching tab and must match the session's `sessionId`, `instanceId`, and `documentId`.
- Errors are serializable `AppError` objects with a stable code set, message, recoverability flag, and optional details.

### Timing and leases

| Constant                  | Value                                               |
| ------------------------- | --------------------------------------------------- |
| Request timeout           | 8,000 ms                                            |
| Content lease TTL         | 6,000 ms                                            |
| Panel heartbeat interval  | 2,000 ms                                            |
| Background watchdog grace | 2,000 ms (watchdog fires at TTL + grace = 8,000 ms) |
| Accepted lease TTL bounds | 250–60,000 ms                                       |

- The content `SessionLease` allows one active session per content instance. Activation replaces any prior lease; renewals succeed only for the active session ID; expiry clears the lease before reporting so duplicate reports are not sent.
- The background arms a watchdog per session; every successful heartbeat renews the content lease and re-arms the watchdog.
- The panel heartbeats are single-flight. A rejected heartbeat or `session/reset` event moves the panel out of `connected` with reset-specific guidance.
- Starting a session on a tab that already has one retires the old session first and notifies the other panel with `session-replaced`.
- Forced reconnects disconnect the current port exactly once before starting and tear down stale attempts with a generation counter.

## Consequences

### Positive

- Every cross-context payload is validated at both ends; malformed or mismatched responses cannot silently become trusted data.
- A dead panel, dead content runtime, navigation, or crashed service worker cannot leave a zombie session indefinitely.
- Reset reasons map to specific, testable user guidance instead of a generic error.
- The content runtime is safe to re-inject (singleton guard) and returns synchronous responses, avoiding leaked `sendResponse` channels.

### Costs and risks

- Timing constants are fixed in Phase 1. Browsers may throttle timers in background tabs, though the inspected tab is normally active; the 2 s heartbeat / 6 s TTL / 2 s grace margin makes occasional jitter tolerable. Tests cover timer behavior with fake timers and real E2E waits past the TTL.
- One-shot `tabs.sendMessage` with an 8 s timeout is appropriate for small handshake/lease commands. Large extraction payloads in later phases may need chunking, cancellation, or a different streaming strategy rather than relaxing this timeout.
- Content messages do not use a long-lived port to the background, so unsolicited content→background communication is limited to the explicit lease-expiry report.
- The fixture-only port suffix (`pixelsync/panel#<tabId>`) exists behind the compile-time E2E flag; production builds are checked to remove it.

## Alternatives considered

| Alternative                                                   | Why not chosen                                                                                                                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Untyped `chrome.runtime.sendMessage` with `any` payloads      | Fails the typed-contract requirement and makes sender/shape validation fragile.                                                                                     |
| Long-lived port from service worker to content script         | More lifecycle states to manage across service-worker restarts, and Chrome may terminate a dormant worker; a lease plus on-demand commands is simpler and explicit. |
| No lease/heartbeat; rely only on `tabs.onUpdated`/`onRemoved` | Misses content runtime loss, panel crashes, and service-worker watchdog scenarios.                                                                                  |
| Shared session state in `chrome.storage.session`              | Adds persistence and cross-panel coordination complexity; Phase 1 sessions are intentionally panel-owned and ephemeral.                                             |
| JSON Schema or manual validators                              | Zod is already the agreed contract stack and provides TypeScript inference from the same schema.                                                                    |

## Follow-ups

- Revisit message framing if Phase 2+ element payloads approach message-size or latency limits; add new request types rather than mutating v1 schemas.
- If multiple panels must observe one session cooperatively, introduce an explicit shared-session design instead of loosening single-owner rules.
- Keep the reset-reason union and UI copy in sync when new lifecycle events are added.
