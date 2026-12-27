import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import { defineConfig } from 'vite';
import manifest from './manifest.config.ts';

const outDir = process.env.PIXELSYNC_OUT_DIR ?? 'dist';
const isE2E = process.env.PIXELSYNC_E2E === '1';

export default defineConfig({
  plugins: [react(), tailwindcss(), crx({ manifest })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    __PIXELSYNC_E2E__: JSON.stringify(isE2E),
  },
  build: {
    outDir,
    emptyOutDir: true,
    sourcemap: false,
    target: 'chrome116',
  },
});
