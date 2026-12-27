import { defineManifest } from '@crxjs/vite-plugin';

const isE2E = process.env.PIXELSYNC_E2E === '1';

const icons = {
  16: 'icons/icon-16.png',
  24: 'icons/icon-24.png',
  32: 'icons/icon-32.png',
  48: 'icons/icon-48.png',
  128: 'icons/icon-128.png',
} as const;

export default defineManifest({
  manifest_version: 3,
  name: 'PixelSync Inspector',
  short_name: 'PixelSync',
  version: '0.1.0',
  description:
    'Inspect DOM, CSS, colors, typography, spacing, and design tokens locally in your browser.',
  minimum_chrome_version: '116',
  icons,
  action: {
    default_title: 'Open PixelSync Inspector',
    default_icon: icons,
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  side_panel: {
    default_path: 'sidepanel.html',
  },
  permissions: ['activeTab', 'scripting', 'storage', 'sidePanel'],
  // Test-only host access is scoped to local fixture origins and never present in production builds.
  ...(isE2E ? { host_permissions: ['http://127.0.0.1/*', 'http://localhost/*'] } : {}),
});
