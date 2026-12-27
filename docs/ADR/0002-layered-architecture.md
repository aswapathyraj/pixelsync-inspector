# ADR 0002 — Layered feature architecture

- **Status:** Accepted
- **Date:** 2026-12-27
- **Phase:** 1

## Context

PixelSync Inspector will grow from a foundation shell into DOM/CSS inspection, color/typography/spacing extraction, token generation, collections, and exporters. Those features must remain testable without Chrome and must not collapse into a single side-panel or service-worker module.

Constraints from the project brief:

- Pure domain logic with no Chrome or React dependencies.
- Application services talking to ports, with infrastructure adapters implementing those ports.
- Zod contracts between runtimes.
- Background, content, and side-panel runtimes as thin wiring layers.
- No circular dependencies, no monolithic files, versioned persisted data.

## Decision

Adopt a **feature-based layered architecture** with ten explicitly checked zones:

```text
core/domain → core/contracts → core/application → infrastructure → background/content
                                                   ↘ shared → features / sidepanel → app
```

- `src/core/domain`: pure domain rules (for example page identity sanitization and supported-URL rules). No Zod, React, or Chrome.
- `src/core/contracts`: Zod schemas and types for messages, errors, IDs, protocol constants, page identity, and settings.
- `src/core/application`: UI-agnostic state machines and stores (`InspectionSessionService`, `SettingsStore`) plus port interfaces (`PanelSessionPort`, `SettingsRepository`).
- `src/infrastructure`: Chrome adapters for messaging and storage.
- `src/background` and `src/content`: extension runtime wiring; they may use Chrome APIs and core layers.
- `src/shared`: React-free helpers, shared UI primitives, and the `AppServices` context.
- `src/features`: feature views (Overview, planned feature screens, Settings).
- `src/sidepanel`: shell, layout, navigation, and the runtime entrypoint.
- `src/app`: composition root, routing constants, store hooks.

The rules are enforced mechanically by `scripts/check-boundaries.mjs`, run by `pnpm verify`:

1. Each file resolves to a zone; imports must target an allowed zone.
2. `core/domain` may import only itself; `core/contracts` may import contracts/domain; `core/application` adds only itself.
3. `infrastructure`, `shared`, `features`, `sidepanel`, and `app` follow the allow-list in the script.
4. `background`, `infrastructure`, and `content` may use Chrome APIs; all other zones are scanned for any reference to the global identifier `chrome` and rejected.
5. React/React DOM/Lucide are forbidden in core, infrastructure, background, and content; Zod is forbidden in `core/domain`.
6. The resolved local import graph is checked with DFS for cycles.

Two deliberate exceptions are encoded:

- `src/sidepanel/main.tsx` may import `app/bootstrap` and `App` because it is the runtime composition entrypoint. No other `sidepanel` module may import `app`.
- `src/shared/services/app-services.tsx` uses React context to inject `AppServices`; it does not access Chrome APIs.

## Consequences

### Positive

- Domain and application logic can be unit-tested in Node with fake ports; current V8 coverage over the core/selected adapters is above 99% statements.
- Runtime wiring stays replaceable: `SessionManager` receives `tabs`, `injector`, and `contentClient` through constructor dependencies; `InspectionSessionService` receives a `PanelSessionPort`.
- Cycles and layering drift fail CI-style verification with file-and-import error messages.
- Later extraction features can add domain modules, contracts, and application services in the same zones and new feature views without bypassing boundaries.

### Costs and risks

- Adapter indirection adds files for small operations (for example `ChromeSettingsKeyValueStore`).
- The boundary checker is a custom TypeScript-AST script; it intentionally checks static import/export declarations and literal dynamic imports, not runtime service-locator patterns.
- Zone rules are coarse at the feature level: `features` may import other feature internals. Phase 1 keeps features independent by convention and review until multiple features exist.

## Alternatives considered

| Alternative                                      | Why not chosen                                                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| ESLint `import/no-restricted-paths` only         | Good for path rules but does not cover Chrome global usage, forbidden packages per zone, or cycle reporting in one pass. |
| Nx / Turborepo module boundary tooling           | Heavyweight for a single extension package and adds a toolchain not required by the brief.                               |
| Feature-sliced design with dozens of micro-zones | More ceremony than Phase 1 warrants; the current zones already isolate pure logic from runtime.                          |
| Single `src/lib` and `src/components` split      | Would mix Chrome adapters, domain rules, and UI concerns as features grow.                                               |

## Follow-ups

- When a second feature imports shared UI or logic, add explicit sub-boundaries instead of allowing `features/a → features/b` imports.
- Extend `check-boundaries.mjs` if new top-level zones are introduced; never add silent exceptions.
- Keep the ADR updated if entrypoints or the allowed-zone matrix change.
