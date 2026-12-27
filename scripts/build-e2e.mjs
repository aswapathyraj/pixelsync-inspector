import { build } from 'vite';

process.env.PIXELSYNC_E2E = '1';
process.env.PIXELSYNC_OUT_DIR = 'dist-e2e';

await build({ configFile: 'vite.config.ts' });
await build({ configFile: 'vite.content.config.ts' });

console.log('E2E extension built at dist-e2e/ (test-only manifest, never for release).');
