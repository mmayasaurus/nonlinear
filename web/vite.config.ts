import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin, ViteDevServer } from 'vite'
import { defineConfig } from 'vitest/config'
import { diagram } from './scripts/diagram.ts'
import { canvasParts } from './scripts/canvas-parts.ts'
import { guide } from './scripts/guide/plugin.ts'
import { FRAME_POLICY, POLICY } from './scripts/policy.ts'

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
      // PDF.js looks up these files by name, beside its worker. The phone and builds
      // without a PDF reader need none of them.
      const pdf = 'node_modules/pdfjs-dist'
      if (parts.has(`${pdf}/legacy/build/pdf.mjs`)) {
        for (const folder of ['wasm', 'cmaps', 'iccs', 'standard_fonts']) {
          const path = `${pdf}/${folder}`
          for (const name of readdirSync(resolve(this.environment.config.root, path))) {
            if (/quickjs/i.test(name)) continue
            // With system fonts, only Symbol and ZapfDingbats still ask for a file.
            if (folder === 'standard_fonts' && !['FoxitSymbol.pfb', 'FoxitDingbats.pfb', 'LICENSE_FOXIT'].includes(name)) continue
            const part = `${path}/${name}`
            parts.add(part)
            // Their texts go into the app's Licenses page.
            if (name.startsWith('LICENSE')) continue
            this.emitFile({ type: 'asset', fileName: `assets/pdf/${folder}/${name}`, source: readFileSync(resolve(this.environment.config.root, part)) })
          }
        }
      }
      const source = JSON.stringify([...parts].sort(), null, 2)
      this.emitFile({ type: 'asset', fileName: '.vite/parts.json', source })
    },
  },
})

/** The empty page for a screen of a canvas, which the server has at `/frame`: for the gallery and its tests. */
const frame = (): Plugin => {
  const serve = ({ middlewares }: Pick<ViteDevServer, 'middlewares'>) => {
    middlewares.use('/frame', (_asked, answer) => {
      answer.setHeader('Content-Security-Policy', FRAME_POLICY)
      answer.setHeader('Content-Type', 'text/html; charset=utf-8')
      answer.end('<!DOCTYPE html><title>Screen</title>')
    })
  }
  return { name: 'frame', configureServer: serve, configurePreviewServer: serve }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), guide(), noteParts(), canvasParts((part) => parts.add(part)), writeParts(), frame(), diagram(noteParts)],
  worker: { plugins: () => [noteParts()] },
  build: {
    // A small file stays a file. Put into the code as text, it would be in no list.
    assetsInlineLimit: 0,
    // The gallery shows every part in every state, for us only. It is built to a place
    // that nothing ships from: `vite build --mode gallery`.
    ...(mode === 'gallery' && {
      outDir: 'node_modules/.gallery',
      // The phone's page stands beside it, so that the tests can open that too.
      rolldownOptions: { input: ['gallery.html', 'phone.html'] },
    }),
    // The same with the page that tries out the store: `vite build --mode dev`.
    ...(mode === 'dev' && {
      outDir: 'node_modules/.dev',
      rolldownOptions: { input: 'dev.html' },
    }),
    // And with the window around screens that are made up: `vite build --mode shell`.
    ...(mode === 'shell' && {
      outDir: 'node_modules/.shell',
      rolldownOptions: { input: 'shell.html' },
    }),
    // The phone's page is another app: `vite build --mode phone`. Nothing of it ever goes into
    // `dist/`, which the server hands out on the Mac.
    ...(mode === 'phone' && {
      outDir: 'dist-phone',
      rolldownOptions: { input: 'phone.html' },
    }),
  },
  preview: { headers: { 'Content-Security-Policy': POLICY } },
  test: {
    // The files in tests/ belong to Playwright.
    include: ['{src,scripts}/**/*.test.{ts,tsx}'],
    // Vitest hands out empty style sheets, also where the page takes one as a text.
    css: { include: [/\.css\?raw$/] },
    // It names files of others without their ending, which Vite finds and Node doesn't.
    server: { deps: { inline: [/@excalidraw\/excalidraw/] } },
  },
}))
