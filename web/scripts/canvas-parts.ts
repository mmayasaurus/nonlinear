import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'

// What the canvas is drawn with, Excalidraw, as the page may have it. As its makers ship it, it names
// addresses of others: a second place for each of its fonts, its own site, and the players of videos
// that it can put into a page. The page's policy stops all of them. Here they aren't even in the files.

const PACKAGE = 'node_modules/@excalidraw/excalidraw'
/** Where its fonts are in the built page. It asks for them by name, as `fonts/Virgil/…`. */
const FOLDER = 'assets/canvas'
/** Those that somebody can choose for a text. Xiaolai is 12 MB, for Chinese:
    the Mac's own letters stand in for it. Liberation is only for servers, and is under the GPL. */
const FONTS = ['Cascadia', 'ComicShanns', 'Excalifont', 'Lilita', 'Nunito', 'Virgil']

/** Stands in for the part that cuts a font: gives all of the file as a `data:` address. */
export const WHOLE_FONT = '(all=>({Commands:{},subsetToBase64:all,toBase64:all}))(font=>new Promise((done,fail)=>{const reads=new FileReader();reads.onload=()=>done(reads.result);reads.onerror=()=>fail(reads.error);reads.readAsDataURL(new Blob([font],{type:"font/woff2"}))}))'

/** Changes one place in a file. A new version that says it in another way stops the build, so that
    nobody ships an address without a word. */
function instead(code: string, was: RegExp, now: string, what: string): string {
  if (!was.test(code)) throw new Error(`Excalidraw has changed: ${what} isn't where scripts/canvas-parts.ts looks for it.`)
  return code.replace(was, now)
}

/** One file of Excalidraw, without what the page doesn't take. */
export function withoutOthers(file: string, code: string): string {
  let now = code
  if (code.includes('ASSETS_FALLBACK_URL')) {
    now = instead(now, /`https:\/\/esm\.sh\/.*?\/dist\/prod\/`/, `\`\${window.location.origin}/${FOLDER}/\``, 'the second place of its fonts')
    // Ask for none of the 200 files of Xiaolai. The family's name stays, and the Mac has its letters.
    now = instead(now, /("Virgil",\.\.\.[\w$]+\),[\w$]+\([\w$]+),\.\.\.[\w$]+\)/, '$1)', 'the list of its Chinese font')
  }
  // For a drawing saved as SVG it cuts the glyphs out of its fonts, with 1.8 MB of code in a worker. Here each
  // file of a font goes in whole: they are small, and have only some of the letters. If the first of these
  // failed instead, the SVG would name our own address, where its letters are gone once the window is shut.
  if (code.includes('./subset-shared.chunk.js')) {
    now = instead(now, /import\("\.\/subset-shared\.chunk\.js"\)/, `Promise.resolve(${WHOLE_FONT})`, 'what cuts its fonts')
    now = instead(now, /import\("\.\/subset-worker\.chunk\.js"\)/, 'Promise.reject(new Error("Not in this page"))', 'the worker that cuts its fonts')
    now = instead(now, /typeof Worker<"u"/, 'false', 'whether it takes that worker')
  }
  // The window speaks English.
  if (file.includes('/dist/')) now = now.replace(/import\("\.\/locales\/(?!en-|percentages-)[^"]+"\)/g, 'Promise.resolve({default:{}})')
  // Another way to load files, which no browser has. Rolldown writes an address into the page for it.
  if (code.includes('Dynamic require of')) now = now.replace(/\brequire\b(?=[<?:.)])/g, 'noRequire')
  now = now.replace(/"function"\s*===?\s*typeof require\s*&&\s*require/g, 'false')
  // How a video's or a design's address would be known. A canvas shows no page of others: a pasted address stays a text.
  now = now.replace(/(?:https:\\\/\\\/)?(?:vimeo|figma|gist\\\.github)\\\.com/g, 'none\\.invalid')
  // Those whose pages could be put into a drawing, and the parts of the makers' own service.
  now = now.replace(/"(?:[a-z\d-]+\.)+(?:com|be)"/g, '""')
  // Names of formats stay, such as that of SVG: nobody calls them.
  return now.replace(/(?:https?|wss?):\/\/(?!www\.w3\.org\/)[a-z\d-]+(?:\.[a-z\d-]+)+(?:\/[\w@./?=&#-]*)?/gi, 'about:blank')
}

/** `note` gets the name of each file that goes into the page in this way, for the list of licenses. */
export function canvasParts(note: (part: string) => void): Plugin {
  return {
    name: 'canvas-parts',
    // Also while somebody works on the page and in tests: the other build of Excalidraw would ask the
    // address that is taken out here.
    config: () => ({
      resolve: { alias: [{ find: /^@excalidraw\/excalidraw$/, replacement: join(import.meta.dirname, '..', PACKAGE, 'dist/prod/index.js') }] },
      optimizeDeps: { exclude: ['@excalidraw/excalidraw'] },
    }),
    transform: {
      // The other two make pictures smaller for it.
      filter: { id: /node_modules\/(?:@excalidraw\/excalidraw|pica|image-blob-reduce)\/dist\/.*\.m?js$/ },
      handler(code, id) {
        return { code: withoutOthers(id, code), map: null }
      },
    },
    generateBundle(_options, bundle) {
      const { root } = this.environment.config
      const isIn = Object.values(bundle).some((made) => made.type === 'chunk' && made.moduleIds.some((id) => id.includes(PACKAGE)))
      if (!isIn) return
      for (const family of FONTS) {
        const from = `${PACKAGE}/dist/prod/fonts/${family}`
        for (const name of readdirSync(resolve(root, from))) {
          note(`${from}/${name}`)
          this.emitFile({ type: 'asset', fileName: `${FOLDER}/fonts/${family}/${name}`, source: readFileSync(resolve(root, join(from, name))) })
        }
      }
    },
  }
}
