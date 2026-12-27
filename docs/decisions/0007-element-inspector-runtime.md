# ADR 0007 — Element inspector runtime

- **Status:** Accepted (Phase 2)
- **Date:** 2026-12-27

## Context

Phase 2 adds an element picker and inspection snapshot. The inspected page is untrusted, the content runtime must stay local and permission-scoped, and the side panel must remain responsive on a 320–600px layout.

## Decisions

- **Opaque element IDs.** The content runtime assigns stable `el_<24-hex>` IDs per document using a `WeakMap<Element,string>` + `Map<string,Element>` registry. IDs are never derived from DOM attributes. Detached/unknown IDs return `ELEMENT_DETACHED`.
- **Content-owned picker.** The content script owns hover candidate tracking, keyboard stepping, selection confirmation, and the highlight overlay. The panel sends typed commands; it does not inspect the DOM directly.
- **Isolated overlay.** Highlights render in a closed Shadow DOM host (`data-pixelsync-overlay`) appended to `document.documentElement` with fixed-position boxes and `pointer-events: none`, so page CSS cannot restyle the overlay and the overlay does not capture page input.
- **Bounded snapshots.** `buildElementSnapshot()` reads native `getComputedStyle`, `getBoundingClientRect`, attributes, ancestry, and text preview. Domain rules strip control chars, collapse text, cap lengths/counts, and round/normalize box-model values before Zod validation.
- **Selection events are state reports.** Content reports `content/report-selection` on picking/selection changes; background authenticates sender/tab/frame/session and forwards `inspector/selection` to the owning panel. Hover candidate moves are returned only by command responses, not broadcast as events.
- **Session safety.** Inspector commands require an active leased session owned by the requesting panel. `ELEMENT_DETACHED` is recoverable and does not retire the session. Other content command failures retire the session as `content-unavailable`.

## Consequences

- The panel can render deterministic inspection data without direct DOM access.
- Overlay and snapshot code must be kept small and defensive; limits prevent large payloads.
- Keyboard picker behavior exists both in-page (content) and in-panel (service commands) for accessibility.
