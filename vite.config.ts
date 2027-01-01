import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // three.js alone is ~600 kB minified; that is expected here.
  build: { chunkSizeWarningLimit: 1200 },
});
