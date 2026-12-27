# Permissions

PixelSync Inspector requests the smallest permission set that can support a local, on-demand page inspection session. The production manifest declares exactly:

```json
{
  "permissions": ["activeTab", "scripting", "storage", "sidePanel"],
  "minimum_chrome_version": "116"
}
```

No other manifest keys grant access. This is verified on every production build by `scripts/verify-dist.mjs`.

## Why each permission exists

| Permission  | What it enables                                                                                                       | Why it is required                                                                                                | What it does not grant                                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | Temporary access to the active tab after the user invokes the extension (for example, by clicking the toolbar icon).  | Lets the extension inspect the page the user explicitly chose without requesting persistent access to every site. | No standing access to browsing history or arbitrary tabs. The grant ends when the tab navigates or closes, or when the user switches away under Chrome's `activeTab` rules. |
| `scripting` | `chrome.scripting.executeScript` to inject the bundled `content.js` into frame 0 of the target tab.                   | The content runtime is injected on demand instead of being declared as a static content script on every page.     | Does not bypass host permissions. Injection still depends on an `activeTab` grant or test-only host permission, and fails on restricted browser surfaces.                   |
| `storage`   | `chrome.storage.local` for the versioned `pixelsync.settings` record (`schemaVersion`, `theme`).                      | Persists the user's Abyss/Paper theme locally across panel reloads and browser restarts without remote storage.   | No `unlimitedStorage`, no `sync` storage, no network transfer. Access is restricted to trusted extension contexts at runtime.                                               |
| `sidePanel` | The Side Panel API entry in `side_panel.default_path` and `chrome.sidePanel.open({ tabId })` from the toolbar action. | PixelSync is a side-panel-first tool; the action has no popup.                                                    | Does not read page content by itself.                                                                                                                                       |

`minimum_chrome_version` is **116** because `chrome.sidePanel.open()` — used to open the panel from the toolbar action — requires Chrome 116 or newer.

## What the manifest deliberately does not request

The production `manifest.json` contains none of the following, and `verify-dist` fails the build if any appear:

- `host_permissions`, `optional_host_permissions`, or `optional_permissions`
- static `content_scripts` or `web_accessible_resources`
- `externally_connectable`
- a custom or loosened `content_security_policy`
- `tabs`, `webNavigation`, `cookies`, `history`, `downloads`, `clipboardRead`, `management`, `nativeMessaging`, or any other API permission
- `action.default_popup` (the toolbar action opens the side panel instead)

The background reads active-tab URL/title only through the `activeTab` grant associated with the user's invocation. When Chrome hides a tab's URL or denies access on restricted surfaces, the session fails closed with `PERMISSION_REQUIRED` or `UNSUPPORTED_PAGE` rather than attempting broader access.

## Restricted surfaces

Chrome does not allow extensions to inject scripts into browser-owned or protected pages, including `chrome://` pages, the Chrome Web Store, `devtools://`, `view-source:`, `about:`, and extension pages. PixelSync:

1. Pre-rejects any target URL the background can read that is not `http:` or `https:` and returns `UNSUPPORTED_PAGE`.
2. Classifies injection failures from Chrome into `PERMISSION_REQUIRED` or `UNSUPPORTED_PAGE` so the panel can show specific guidance.
3. Never retries with broader permissions or injects into frames other than frame 0.

On pages where the `activeTab` grant is missing or expired, the panel shows **Permission needed** and instructs the user to click the PixelSync toolbar icon and reconnect. Clicking the toolbar icon both opens/keeps the side panel and emits the `panel/action-invoked` signal that makes an already-open panel reconnect.

## Storage access level

At service-worker startup, PixelSync calls:

```ts
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
```

This restricts the settings area to extension pages and the service worker. Content scripts injected into web pages cannot read or write `pixelsync.settings`. Failure to set the access level is non-fatal for the session runtime, but the setting is attempted on every service-worker start.

## Test-only permissions

The production manifest has no host permissions. The **test-only** build (`PIXELSYNC_E2E=1`, output `dist-e2e/`) adds:

```json
{
  "host_permissions": ["http://127.0.0.1/*", "http://localhost/*"]
}
```

These origins allow the Playwright suite to load deterministic local fixture pages and resolve their tab IDs without a user gesture. The same build enables the `pixelsync/panel#<tabId>` fixture port suffix and the `?e2eTabId=<tabId>` panel URL parameter used by `tests/e2e/fixtures.ts`.

Safeguards:

- The E2E build writes to `dist-e2e/`, never `dist/`.
- `vite.config.ts` and `manifest.config.ts` branch only on `PIXELSYNC_E2E === '1'`.
- Production code compiles `__PIXELSYNC_E2E__` to `false`, allowing dead-code elimination.
- `pnpm verify:dist` rejects any production build containing `e2eTabId`, `pixelsync/panel#`, or `PIXELSYNC_E2E`, and asserts that `host_permissions` and the other keys above are absent.

Never load `dist-e2e/` for normal browsing or distribute it.

## Permission review checklist

When reviewing a change that touches `manifest.config.ts` or Chrome API calls:

- Confirm no new manifest permission or host permission is introduced without an ADR update and explicit approval.
- Confirm every new Chrome API call is behind an adapter in `infrastructure`, `background`, or `content`, not in `core`, `features`, `shared`, or `sidepanel`.
- Confirm `pnpm verify:dist` still reports that permissions are exactly `activeTab`, `scripting`, `storage`, `sidePanel`.
- Confirm `pnpm test:e2e` and `pnpm verify` both pass, and update [privacy.md](privacy.md) if the data model changes.
