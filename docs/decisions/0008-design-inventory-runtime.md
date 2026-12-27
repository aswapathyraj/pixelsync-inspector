# ADR 0008 — Phase 3 design inventory extraction

- **Status:** Accepted (Phase 3)
- **Date:** 2026-12-27

## Context

Phase 3 adds local-first design extraction for colors, typography, and spacing. The panel must show real values from the connected page without backend services, screenshots, or stylesheet/network parsing.

## Decisions

- **Computed-style scan.** The content runtime walks candidate DOM elements and reads getComputedStyle for color/font/spacing properties. No remote resources are fetched and no stylesheet source is parsed.
- **Bounded inventory.** Scans are capped (MAX_SCAN_ELEMENTS=1500) and result lists are capped (colors=64, ypography=48, spacing=48) to keep payloads small and deterministic. The response includes scannedElements and runcated.
- **Normalization in domain.** core/domain/design normalizes colors via culori (hex8 output, transparent colors dropped) and spacing via px parsing/rules. Invalid values are ignored.
- **Typed request path.** Panel sends design/get-inventory to background; background routes to content content/get-design-inventory for the owned leased session. Content returns { inventory } validated by contracts.
- **Panel-owned refresh.** The side panel stores inventory state per active session and exposes a manual Scan/Refresh action. Inventory is cleared when the session changes.

## Consequences

- Values reflect computed styles (including inherited/resolved values), not authored tokens or stylesheet variables.
- Large pages may be truncated; the UI reports the truncation.
- The scan is synchronous work in content; caps limit cost but very heavy pages may still feel slower than the inspector snapshot path.
