import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  build: {
    // Which packages are in the page, for scripts/licenses.ts.
    license: { fileName: '.vite/licenses.json' },
  },
  test: {
    // The files in tests/ belong to Playwright.
    include: ['{src,scripts}/**/*.test.{ts,tsx}'],
  },
})
