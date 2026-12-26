import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// What the server lets the page load, and nothing else. The tests look at the built pages
// under the same rules.
const allowed = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build: {
    // Which packages are in the page, for scripts/licenses.ts.
    license: { fileName: '.vite/licenses.json' },
    // The gallery shows every part in every state, for us only. It is built to a place
    // that nothing ships from: `vite build --mode gallery`.
    ...(mode === 'gallery' && {
      outDir: 'node_modules/.gallery',
      rolldownOptions: { input: 'gallery.html' },
    }),
  },
  preview: { headers: { 'Content-Security-Policy': allowed } },
  test: {
    // The files in tests/ belong to Playwright.
    include: ['{src,scripts}/**/*.test.{ts,tsx}'],
  },
}))
