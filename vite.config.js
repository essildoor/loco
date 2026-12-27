import { defineConfig } from 'vite'
// hmr is off and out/ is unwatched: screenshots and other agents' edits must not reload a page that is being captured.
export default defineConfig({
  server: { host: '127.0.0.1', port: 5180, strictPort: true, hmr: false, watch: { ignored: ['**/out/**', '**/vendor/**', '**/.git/**'] } },
  build: { target: 'esnext', chunkSizeWarningLimit: 6000 },
})
