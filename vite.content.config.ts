import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

const outDir = process.env.PIXELSYNC_OUT_DIR ?? 'dist';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    __PIXELSYNC_E2E__: 'false',
  },
  build: {
    outDir,
    emptyOutDir: false,
    sourcemap: false,
    target: 'chrome116',
    lib: {
      entry: fileURLToPath(new URL('./src/content/index.ts', import.meta.url)),
      name: 'PixelSyncContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
});
