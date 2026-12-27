# ADR 0009 — Phase 4 token engine and export

- **Status:** Accepted (Phase 4)
- **Date:** 2026-12-27

## Context

Phase 4 turns extracted design inventory values into reusable tokens and exports deterministic code. The feature must stay local-first, use real scanned values, and avoid fake/simulated export output.

## Decisions

- **Derive tokens from real inventory.** createTokenSetFromInventory() maps the current DesignInventory (colors/typography/spacing) into a versioned token set (schemaVersion: 1, kind: pixelsync-design-tokens).
- **Editable names, deterministic values.** Token names are sanitized and kept unique within a group; values come from the scanned inventory. Typography tokens store structured style fields (family/size/weight/line-height/letter-spacing) without usage counts.
- **Pure exporters.** Domain exporters produce deterministic CSS custom properties, versioned JSON, and a Tailwind config snippet. No network, no remote formatting service.
- **Panel-local state.** TokenService holds the generated token set in panel memory and syncs inventory from DesignInventoryService. Regeneration is explicit. (Persistence/collections remain Phase 5.)
- **Export entry point.** Footer Export navigates to the Tokens view; Tokens view provides format selection and copy of the generated export text.

## Consequences

- Tokens reflect the last scanned inventory, not authored source tokens or CSS variables.
- Renames are in-memory for the panel session; collections/persistent named snapshots are deferred to Phase 5.
- Tailwind export is a deterministic snippet (theme.extend) intended as a starting point, not a full project config merge.
