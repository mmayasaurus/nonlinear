import { existsSync, realpathSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Every file that the page is made of, for scripts/licenses.ts. This is our own only
// because Vite's license plugin leaves out workers, and files such as fonts.
const parts = new Set<string>()

const noteParts = (): Plugin => ({
  name: 'note-parts',
  generateBundle: {
    order: 'pre', // later Vite takes out the pieces that held only styles
    handler(_options, bundle) {
      const { root } = this.environment.config
      for (const made of Object.values(bundle)) {
        for (const part of made.type === 'chunk' ? made.moduleIds : made.originalFileNames) {
          const file = resolve(root, part.replace(/^\0/, '').replace(/\?.*$/, ''))
          // What Vite and Rolldown put in by themselves has no file.
          if (existsSync(file)) parts.add(relative(realpathSync(root), realpathSync(file)))
        }
      }
    },
  },
})

const writeParts = (): Plugin => ({
  name: 'write-parts',
  generateBundle: {
    order: 'post',
    handler() {
      const source = JSON.stringify([...parts].sort(), null, 2)
      this.emitFile({ type: 'asset', fileName: '.vite/parts.json', source })
    },
  },
})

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
  plugins: [react(), noteParts(), writeParts()],
  worker: { plugins: () => [noteParts()] },
  build: {
    // A small file stays a file. Put into the code as text, it would be in no list.
    assetsInlineLimit: 0,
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
