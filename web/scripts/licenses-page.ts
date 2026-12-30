// Makes the page "Licenses" of the Mac app: the text of every license of what is inside, from
// the lists that cargo-about, cargo and Vite wrote. Whatever is inside and has no text is a
// problem, and then there is no page. scripts/build-app.sh starts it, by make-licenses-page.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

export interface Lists {
  /** What cargo-about says, as JSON, for each program in the app. */
  about: string[]
  /** What `cargo tree` says is inside: a name and a version on each line. */
  ships: string
  /** The folder with the texts that we keep, and kept.json. */
  kept: string
  /** The folder of the page, after `npm ci` and `npm run build`. */
  web: string
  /** What Rust says about its own library, from the toolchain. */
  rust: string
  /** Our own license. */
  ours: string
}

interface Crate {
  name: string
  version: string
  /** Null for our own. */
  source: string | null
  authors: string[]
  repository: string | null
  manifest_path: string
}
interface About {
  licenses: { id: string; text: string; source_path: string | null; used_by: { crate: Crate }[] }[]
}
interface Kept {
  file: string
  from: string
  /** It says which license it is, and has no text of it. */
  only_names_it?: boolean
  packages: string[]
}

/** One text, and everything that it is for. */
interface Entry {
  text: string
  names: Set<string>
  /** Sentences for below the names. */
  notes: Set<string>
}

const KEPT = 'crates/app/licenses/kept.json'
const NOTICE = /^(notice|copyright)/i
const LICENSE = /^(licen[sc]e|copying)/i
const FONT = /\.(woff2?|ttf|otf)$/i
/** How a file of ours says that something in it was copied by hand, and where its license is. */
const COPIED = /\bweb\/([\w/-]+)\/LICENSE\.txt\b/g

export function make(lists: Lists): { page: string; problems: string[] } {
  const problems: string[] = []
  const entries = new Map<string, Entry>()
  const add = (text: string, name: string, note?: string) => {
    const words = text.replaceAll('\r\n', '\n').trim()
    const entry = entries.get(words) ?? { text: words, names: new Set(), notes: new Set() }
    entry.names.add(name)
    if (note !== undefined) entry.notes.add(note)
    entries.set(words, entry)
  }
  const addNotices = (folder: string, name: string, which: RegExp): boolean => {
    const files = filesIn(folder).filter((file) => which.test(file))
    for (const file of files) add(read(join(folder, file)), name)
    return files.length > 0
  }

  const kept = JSON.parse(read(join(lists.kept, 'kept.json'))) as Kept[]
  const used = new Set<string>()
  /** Takes the text that we keep for a package, if there is one. */
  const addKept = (name: string, usual?: string, authors: string[] = []) => {
    const one = kept.find(({ packages }) => packages.includes(name))
    if (!one) {
      problems.push(
        `${name} is inside, but comes without the text of its license. Look for it where the ` +
          'package is made, put it into crates/app/licenses and name it in kept.json there.',
      )
      return
    }
    used.add(name)
    add(read(join(lists.kept, one.file)), name, `From ${one.from}`)
    if (one.only_names_it === true && usual !== undefined) {
      const people = authors.map((author) => author.replace(/\s*<.*>$/, '')).join(', ')
      add(usual, name, people === '' ? undefined : `Made by ${people}.`)
    }
  }

  // ---- What is in the programs ----

  const inside = new Set(
    read(lists.ships)
      .split('\n')
      .map((line) => /^(\S+) v(\S+)/.exec(line))
      .filter((found) => found !== null)
      .map(([, name = '', version = '']) => `${name} ${version}`),
  )
  if (inside.size === 0) problems.push('The list of packages that are inside is empty.')

  const known = new Set<string>()
  for (const file of lists.about) {
    for (const { id, text, source_path, used_by } of (JSON.parse(read(file)) as About).licenses) {
      for (const { crate } of used_by) {
        const name = `${crate.name} ${crate.version}`
        if (!inside.has(name)) continue
        const isNew = !known.has(name)
        known.add(name)
        if (isNew && crate.name === 'nonlinear-core') {
          add(read(join(dirname(crate.manifest_path), 'key-forms/LICENSE.txt')), 'Gitleaks key forms')
        }
        if (crate.source === null) continue // ours
        if (source_path === null) {
          if (!used.has(name)) addKept(name, text, crate.authors)
        } else {
          const { repository } = crate
          const places = [`https://crates.io/crates/${crate.name}/${crate.version}`, repository]
          const source = `Its source is at ${places.filter((one) => one !== null).join(' and ')}`
          add(text, name, id.startsWith('MPL') ? source : undefined)
        }
        if (isNew) addNotices(dirname(crate.manifest_path), name, NOTICE)
      }
    }
  }
  for (const name of inside) {
    if (known.has(name)) continue
    problems.push(
      `${name} is inside, but cargo-about says nothing about it. ` +
        'Look at crates/app/licenses/about.toml.',
    )
  }

  // ---- What is in the page ----

  const parts = JSON.parse(read(join(lists.web, 'dist/.vite/parts.json'))) as string[]
  if (parts.length === 0) problems.push('The list of what the page is made of is empty.')
  const packages = new Set<string>()
  const fonts = new Map<string, string>()
  const addCopied = (part: string) => {
    for (const [file, folder = ''] of read(join(lists.web, part)).matchAll(COPIED)) {
      const text = join(lists.web, folder, 'LICENSE.txt')
      if (existsSync(text)) add(read(text), `Copied: ${folder}`, `In web/${part}.`)
      else problems.push(`web/${part} names ${file}, but that is not there.`)
    }
  }
  for (const part of parts) {
    const path = /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(part)?.[0]
    if (path !== undefined) {
      packages.add(path)
      if (/^LICENSE(?:_|$)/.test(basename(part))) add(read(join(lists.web, part)), part.replace(/^.*node_modules\//, ''))
    } else if (FONT.test(part)) fonts.set(dirname(part), part)
    else addCopied(part)
  }
  for (const path of packages) {
    const folder = join(lists.web, path)
    const { version } = JSON.parse(read(join(folder, 'package.json'))) as { version: string }
    const name = `${path.replace(/^.*node_modules\//, '')} ${version}`
    if (!addNotices(folder, name, LICENSE)) addKept(name)
    addNotices(folder, name, NOTICE)
  }
  for (const [folder, font] of fonts) {
    const name = `Font: ${folder.replace(/^.*\//, '')}`
    if (addNotices(join(lists.web, folder), name, /^(ofl|license)\.txt$/i)) continue
    problems.push(
      `web/${font} is inside, but there is no OFL.txt or LICENSE.txt beside it.`,
    )
  }

  for (const name of kept.flatMap((one) => one.packages)) {
    if (used.has(name)) continue
    problems.push(
      `${KEPT} names ${name}, and nothing like that is inside without a text. ` +
        'Take it off the list.',
    )
  }
  const made = page(read(lists.ours), [...entries.values()], read(lists.rust))
  return { page: made, problems: [...new Set(problems)] }
}

function page(ours: string, entries: Entry[], rust: string): string {
  // Texts that are for the same packages stand below one line.
  const lines = new Map<string, string[]>()
  for (const { text, names, notes } of entries) {
    const line = [...names].sort((one, other) => one.localeCompare(other, 'en')).join(', ')
    const below = [...notes].map((note) => `<p>${escaped(note)}</p>\n`).join('')
    lines.set(line, [...(lines.get(line) ?? []), `${below}<pre>${escaped(text)}</pre>`])
  }
  const all = [...lines]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([line, texts]) => {
      return `<details>\n<summary>${escaped(line)}</summary>\n${texts.join('\n')}\n</details>`
    })
    .join('\n')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>Licenses</title>
    <link rel="stylesheet" href="page.css" />
  </head>
  <body class="licenses">
<main>
<h1>Licenses</h1>
<p>Nonlinear itself:</p>
<pre>${escaped(ours.trim())}</pre>
<h2>What is inside</h2>
<p>Others made these, and each comes with its own words. Click on a line to read them.</p>
${all}
<h2>Rust’s own library</h2>
<p>These are the words of the Rust project about the library that is part of every program.</p>
<details>
<summary>The Rust Standard Library</summary>
${plain(rust)}
</details>
</main>
  </body>
</html>
`
}

/** The inside of a page, without its styles, its programs and its links. Its headings go two steps
 *  down, because they come below one of ours. */
function plain(html: string): string {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1]
  if (body === undefined) throw new Error('What Rust says about its library is not a page.')
  return body
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<\/?a\b[^>]*>/g, '')
    .replace(/\s(?:style|class|id|on\w+)="[^"]*"/g, '')
    .replace(/<(\/?)h([1-6])\b/gi, (_, end: string, step: string) => {
      return `<${end}h${String(Math.min(Number(step) + 2, 6))}`
    })
    .trim()
}

function escaped(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
function filesIn(folder: string): string[] {
  return existsSync(folder) ? readdirSync(folder).sort() : []
}
function read(file: string): string {
  return readFileSync(file, 'utf8')
}
