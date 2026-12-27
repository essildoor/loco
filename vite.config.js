import { defineConfig } from 'vite'
// hmr is off and out/ is unwatched: screenshots and other agents' edits must not reload a page that is being captured.
// No dependency pre-bundling in dev: with hmr off, a late re-optimisation would leave two copies of three.js in a page.
export default defineConfig({
  // GitHub Pages serves the site under /loco/: its workflow sets BASE_PATH; everywhere else the site is at the root.
  base: process.env.BASE_PATH || '/',
  server: { host: '127.0.0.1', port: 5180, strictPort: true, hmr: false, watch: { ignored: ['**/out/**', '**/vendor/**', '**/.git/**'] } },
  optimizeDeps: { noDiscovery: true, include: [] },
  build: { target: 'esnext', chunkSizeWarningLimit: 6000 },
})
