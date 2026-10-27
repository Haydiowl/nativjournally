import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': __dirname + '/src',
    },
  },
  // Admin panel (Phase 1): /api/admin endpoints must reach the real server
  // even in `vite dev` (whose /api routes otherwise stay on local mocks).
  // Run `node server.mjs` alongside `vite dev`; the port follows server.mjs.
  server: {
    proxy: {
      '/api/admin': {
        target: `http://localhost:${process.env.PORT || 3000}`,
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
