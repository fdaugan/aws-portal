import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

// The server's fixed addresses, as in python/aws_sessions/config.py (a Python test checks they match).
const HOST = '127.0.0.1'
const DEFAULT_PORT = 47820
const DEV_PORT = 47821

export default defineConfig({
  plugins: [vue(), vuetify({ autoImport: true })],
  // dist/.vite/license.md: the licenses of the bundled packages, shipped in the release archive.
  build: { license: true },
  server: {
    host: HOST,
    port: DEV_PORT,
    strictPort: true,
    proxy: {
      // changeOrigin makes the Host header match the server's canonical host in dev.
      '/api': { target: `http://${HOST}:${DEFAULT_PORT}`, changeOrigin: true },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Component tests mount Vuetify, whose components import their own CSS.
    server: { deps: { inline: ['vuetify'] } },
    // Vitest empties CSS imports; the style tests read our own stylesheet as text.
    css: { include: [/src\/styles\/cloudscape\.css/] },
  },
})
