# ADR 0005 — Design system, themes, and accessibility

- **Status:** Accepted
- **Date:** 2026-12-27
- **Phase:** 1

## Context

PixelSync Inspector lives in Chrome's side panel, where usable width ranges from roughly 320px to 600px. The product brief requires a premium, minimal developer-tool aesthetic using official PixelSync tokens, fonts, and icons; Abyss (dark) as the default theme and Paper (light) as the alternative; and full keyboard, screen-reader, reduced-motion, and contrast support with no horizontal scrolling.

The existing PixelSync Studio token source (`pixelsync/assets/tokens.css`, v1.0, December 2026) and brand assets live outside this repository and must not be modified. The inspector needs an adaptation that maps semantic tokens into Tailwind v4 utilities without fetching anything at runtime.

## Decision

### Tokens and theming

- Adapt the official PixelSync palette and semantic tokens into `src/styles/tokens.css`:
  - Raw palette (Abyss `#0b0d0f`, Surface, Raised, Line, Snow, Ash, Smoke, Signal `#00e5a0`, Forest, Paper, White, Ink, Slate, Warning, Danger, Info, Violet).
  - Semantic variables for dark (`:root`, `[data-theme='dark']`) and light (`[data-theme='light']`), including `color-scheme` per theme.
- Map semantic variables to Tailwind v4 theme colors, fonts, radii, and shadows with `@theme inline` in `src/styles/globals.css`.
- Disable Tailwind's automatic repository-wide source detection (`@import 'tailwindcss' source(none)`) and declare `@source '../**/*.ts'` / `@source '../**/*.tsx'` so only application source contributes utility classes. Docs and tests cannot accidentally change the shipped CSS.
- `sidepanel.html` starts with `<html lang="en" data-theme="dark">` and `<meta name="color-scheme" content="dark light">` to avoid a light flash; `applyTheme(theme, documentElement)` updates `data-theme` from the settings store.
- Fix contrast at the token-usage level rather than weakening checks. For example, secondary text formerly using `text-faint` was moved to `text-muted` in Overview and Settings; `text-faint` remains only on the decorative header Globe icon.

### Typography and icons

- Bundle variable fonts locally via Fontsource packages (`@fontsource-variable/space-grotesk`, `inter`, `jetbrains-mono`) imported from `src/styles/fonts.css`. Display text uses Space Grotesk, body uses Inter, and code/IDs use JetBrains Mono.
- Use `lucide-react` for interface icons; brand marks come from local PNG assets in `public/brand/` and extension icons from `public/icons/` (16/24/32/48/128).
- No remote fonts, stylesheets, scripts, or images are permitted; `verify-dist` enforces this.

### Shell and responsive layout

- `SidePanelShell` composes a fixed header, a 48px icon navigation rail with accessible names and tooltips, a scrollable `<main id="main-content">` region, and a footer.
- Header: brand monogram, "PixelSync Inspector" title, scope label (host or connection guidance), status badge, and settings icon button with accessible label.
- Footer: Export button (disabled until Phase 4, with title/accessible name explaining this), Settings button, and a `Free` tier badge.
- Eight primary destinations (Overview, Inspector, Colors, Typography, Spacing, Assets, Tokens, Collections) plus Settings. Destination buttons use `aria-current="page"`; the document title updates to `<View> · PixelSync Inspector`.
- Views use fluid widths, `min-w-0`, wrapping/truncation, and grid/flex layouts that were verified with a DOM-box overflow measurement at 320px and 600px for every destination and Settings.

### Honest states

- Overview shows the live session card (status-specific guidance, page title/URL/session line when connected, Reconnect/Connect/Check active tab actions) plus Phase 1 foundation notes and the six-phase roadmap.
- Inspector, Colors, Typography, Spacing, Assets, Tokens, and Collections render `PlannedFeatureView` with phase number, planned capabilities, and "Nothing here is simulated." No mock extraction data is shown.
- Loading, empty/permission, unsupported, and error states are rendered through shared `Banner`, `Spinner`, `StatusBadge`, `Button`, and `ViewHeader` primitives.

### Accessibility

- A skip link is the first focusable element; activating it focuses `<main id="main-content" tabindex="-1">`.
- Navigating with the keyboard or a pointer moves focus to the newly displayed view's main region, and resets scroll position.
- Semantic landmarks (`banner`, `navigation` with `aria-label="Primary"`, `main`, `contentinfo`), visible `:focus-visible` outlines, compact controls sized for a desktop side panel with clear hover/active states, and descriptive labels on icon-only buttons.
- Theme choice uses a native radio-group pattern (`role="radiogroup"`, native radio inputs inside styled labels) so arrow keys, Space, and checked state work without custom key handlers.
- `@media (prefers-reduced-motion: reduce)` collapses animation/transition durations and removes pulsing indicators; spinners remain labeled/aria-hidden as appropriate.
- Accessibility is verified in real Chromium with `@axe-core/playwright` across both themes, planned view, Settings, 320px layout, and reset banner, including `color-contrast`.

## Consequences

### Positive

- The UI matches PixelSync Studio's visual language while fitting a narrow side panel.
- Tokens are centralized: theme changes happen through CSS variables, not per-component conditionals.
- Offline privacy is structural (bundled fonts/assets) and continuously verified.
- Accessibility failures such as contrast regressions are caught by the real-browser E2E axe scans.

### Costs and risks

- Token CSS duplicates values from the external Studio source rather than importing it; changes to Studio tokens require manual synchronization until a shared package exists.
- Tailwind v4 `@theme inline` means utility names depend on the variable mapping; contributors must add both the raw/semantic variable and the `@theme` entry for new tokens.
- Axe catches many mechanical issues but not all cognitive or focus-order problems; keyboard E2E tests and the manual Chrome 159 smoke remain necessary.
- Full 600px width is an upper bound for the side panel; Chrome's native panel width is user-controlled. The layout is tested at 320px and 600px with overflow measured in DOM boxes.

## Alternatives considered

| Alternative                                  | Why not chosen                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| CSS-in-JS or component library (MUI, Chakra) | Heavier runtime and visual language mismatch; tokens + Tailwind keeps the shell small and brand-accurate.                               |
| System fonts or Google Fonts CDN             | Remote fonts violate the offline/local-first requirement; system fonts lose the PixelSync typography.                                   |
| Auto dark/light via `prefers-color-scheme`   | Brief specifies dark Abyss as default with explicit persisted choice; auto-switching can surprise users.                                |
| Custom tablist/radio widgets                 | Native radio inputs provide better built-in keyboard and screen-reader behavior with less code.                                         |
| Disabling color-contrast in E2E axe          | Would hide real contrast bugs; contrast was fixed instead, and only jsdom component tests exclude it due to lack of a rendering engine. |

## Follow-ups

- When extraction views arrive, reuse existing primitives and tokens first; add new tokens only through `tokens.css` + `globals.css`.
- Re-run overflow and axe checks for every new view in both themes at 320px and 600px (extend E2E loops).
- Consider a shared tokens package with PixelSync Studio only if both repos can consume it without violating the no-remote-code rule.
