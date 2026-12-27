# ADR 0010 — Phase 5 assets and local collections

- **Status:** Accepted (Phase 5)
- **Date:** 2026-12-27

## Context

Phase 5 adds a local asset explorer and saved design collections. Both must be local-first, real (no fake data), and fit the existing typed runtime/storage boundaries.

## Decisions

- **Asset discovery from DOM/CSSOM.** The content runtime scans <img>, inline <svg>, and computed ackground-image: url(...) values. It records metadata (kind, name/label, URL when present, dimensions when known, usage/context) without fetching remote resources.
- **Bounded asset inventory.** Asset scans are capped (MAX_SCAN_ASSET_ELEMENTS=1500, MAX_ASSET_ITEMS=80) and deduped by kind+URL+name+dimensions.
- **Collections are versioned local snapshots.** Collections store named token-export snapshots (schemaVersion: 1) in chrome.storage.local under pixelsync.collections. Invalid/future data is not overwritten; load falls back to empty state with an error.
- **No cloud sync.** Collections stay local to the browser profile; no accounts, analytics, or remote sync.

## Consequences

- Asset URLs may be remote references discovered in DOM/CSS; the extension does not download or proxy them.
- Collections currently snapshot token exports (not full multi-kind design snapshots) and are limited to 50 records.
- Storage quota/errors are surfaced to the user; saves fail safely without corrupting existing records.
