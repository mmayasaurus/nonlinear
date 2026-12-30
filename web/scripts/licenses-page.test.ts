import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { make } from './licenses-page.ts'

// One of them reads every file of the page. On a busy Mac that takes more than the usual limit.
vi.setConfig({ testTimeout: 60_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'licenses-page-'))
  write('LICENSE', 'Our own words')
  write('rust.html', '<html><style>x {}</style><body><h1>Rust</h1><p>Its <a href="x">notices</a></p></body>')
  put('kept/kept.json', [])
  put('web/dist/.vite/parts.json', ['src/main.tsx'])
  write('web/src/main.tsx', '')
  ships(['app 0.1.0'])
  about([{ text: 'generic', crate: { name: 'app', version: '0.1.0', source: null } }])
})
afterEach(() => {
  rmSync(folder, { recursive: true })
})

function write(name: string, content: string): string {
  const file = join(folder, name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
  return file
}
function put(name: string, content: unknown) {
  write(name, JSON.stringify(content))
}
function ships(all: string[]) {
  write('ships.txt', all.map((one) => `${one.replace(' ', ' v')} (/somewhere)\n`).join(''))
}
interface Said {
  id?: string
  text: string
  found?: boolean
  crate: { name: string; version: string; source?: string | null; authors?: string[] }
}
function about(all: Said[]) {
  const licenses = all.map(({ id = 'MIT', text, found = false, crate }) => ({
    id,
    text,
    source_path: found ? '/somewhere/LICENSE' : null,
    used_by: [
      {
        crate: {
          source: 'registry',
          authors: [],
          repository: `https://example.com/${crate.name}`,
          manifest_path: join(folder, 'crates', crate.name, 'Cargo.toml'),
          ...crate,
        },
      },
    ],
  }))
  put('about.json', { licenses })
}
function made() {
  return make({
    about: [join(folder, 'about.json')],
    ships: join(folder, 'ships.txt'),
    kept: join(folder, 'kept'),
    web: join(folder, 'web'),
    rust: join(folder, 'rust.html'),
    ours: join(folder, 'LICENSE'),
  })
}

const serde = { name: 'serde', version: '1.0.0' }

test('the page has our own license, that of each package, and what Rust says', () => {
  ships(['app 0.1.0', 'serde 1.0.0'])
  about([
    { text: 'generic', crate: { name: 'app', version: '0.1.0', source: null } },
    { text: 'Copyright <Serde> & friends', found: true, crate: serde },
  ])
  const { page, problems } = made()
  expect(problems).toEqual([])
  expect(page).toContain('Our own words')
  expect(page).toContain('serde 1.0.0')
  expect(page).toContain('Copyright &lt;Serde&gt; &amp; friends')
  expect(page).toContain('<p>Its notices</p>')
  expect(page).not.toContain('x {}')
  expect(page).not.toContain('generic')
})

test('what Rust says stands below our heading for it', () => {
  write(
    'rust.html',
    '<body><h1 id="top">Rust</h1><H2>Parts</H2><h4>One</h4><h5>Two</h5><h6>Three</h6><hr></body>',
  )
  const { page } = made()
  expect(page.match(/<h1>/g)).toHaveLength(1)
  expect(page).toContain(
    '<h3>Rust</h3><h4>Parts</h4><h6>One</h6><h6>Two</h6><h6>Three</h6><hr>',
  )
})

test('a package without a text is a problem', () => {
  ships(['serde 1.0.0'])
  about([{ text: 'generic', crate: serde }])
  expect(made().problems).toEqual([
    'serde 1.0.0 is inside, but comes without the text of its license. Look for it where the ' +
      'package is made, put it into crates/app/licenses and name it in kept.json there.',
  ])
})

test('one of two texts that is missing is a problem too', () => {
  ships(['serde 1.0.0'])
  about([
    { text: 'the first', found: true, crate: serde },
    { id: 'Zlib', text: 'generic', crate: serde },
  ])
  expect(made().problems).toHaveLength(1)
})

test('a package that is inside, but in no list, is a problem', () => {
  ships(['serde 1.0.0', 'other 2.0.0'])
  about([{ text: 'words', found: true, crate: serde }])
  expect(made().problems).toEqual([
    'other 2.0.0 is inside, but cargo-about says nothing about it. Look at crates/app/licenses/about.toml.',
  ])
})

test('what only helps to build is left out', () => {
  ships(['serde 1.0.0'])
  about([
    { text: 'words', found: true, crate: serde },
    { text: 'generic', crate: { name: 'helper', version: '3.0.0' } },
  ])
  const { page, problems } = made()
  expect(problems).toEqual([])
  expect(page).not.toContain('helper')
})

test('a text that is kept here is taken, and only for that version', () => {
  ships(['serde 1.0.0'])
  about([{ text: 'generic', crate: serde }])
  write('kept/serde.txt', 'from its makers')
  const kept = { file: 'serde.txt', from: 'https://example.com/LICENSE' }
  put('kept/kept.json', [{ ...kept, packages: ['serde 1.0.0'] }])
  const { page, problems } = made()
  expect(problems).toEqual([])
  expect(page).toContain('from its makers')
  expect(page).toContain('https://example.com/LICENSE')
  expect(page).not.toContain('generic')

  put('kept/kept.json', [{ ...kept, packages: ['serde 1.0.1'] }])
  expect(made().problems).toEqual([
    expect.stringContaining('serde 1.0.0 is inside, but comes without'),
    'crates/app/licenses/kept.json names serde 1.0.1, and nothing like that is inside without a ' +
      'text. Take it off the list.',
  ])
})

test('where the makers only name the license, its usual text and their names follow', () => {
  ships(['serde 1.0.0'])
  about([{ text: 'the usual text', crate: { ...serde, authors: ['One <one@example.com>'] } }])
  write('kept/serde.txt', 'it is MIT')
  const kept = { file: 'serde.txt', from: 'https://example.com', only_names_it: true }
  put('kept/kept.json', [{ ...kept, packages: ['serde 1.0.0'] }])
  const { page } = made()
  expect(page).toContain('it is MIT')
  expect(page).toContain('the usual text')
  expect(page).toContain('One')
  expect(page.match(/<summary>serde 1.0.0</g)).toHaveLength(1)
  expect(page).not.toContain('one@example.com')
})

test('a notice that lies beside the license is there as well', () => {
  ships(['serde 1.0.0'])
  about([{ text: 'words', found: true, crate: serde }])
  write('crates/serde/NOTICE.txt', 'please note')
  write('crates/serde/COPYRIGHT', 'by them all')
  const { page } = made()
  expect(page).toContain('please note')
  expect(page).toContain('by them all')
})

test('where the source has to be offered, its address is there', () => {
  ships(['serde 1.0.0'])
  about([{ id: 'MPL-2.0', text: 'words', found: true, crate: serde }])
  const { page } = made()
  expect(page).toContain('https://crates.io/crates/serde/1.0.0')
  expect(page).toContain('https://example.com/serde')
})

test('the same text is there once, with everything that it is for', () => {
  ships(['serde 1.0.0', 'serde_core 1.0.0'])
  about([
    { text: 'said twice\n', found: true, crate: { name: 'serde_core', version: '1.0.0' } },
    { text: 'said twice', found: true, crate: serde },
  ])
  const { page } = made()
  expect(page.match(/said twice/g)).toHaveLength(1)
  expect(page).toContain('serde 1.0.0, serde_core 1.0.0')
})

test('packages of the page are there with their texts', () => {
  put('web/dist/.vite/parts.json', ['node_modules/@one/two/index.js', 'node_modules/@one/two/b.js', 'node_modules/@one/two/wasm/LICENSE_CODEC'])
  write('web/node_modules/@one/two/wasm/LICENSE_CODEC', 'for the decoder')
  put('web/node_modules/@one/two/package.json', { version: '2.0.0', license: 'MIT' })
  expect(made().problems).toEqual([
    expect.stringContaining('@one/two 2.0.0 is inside, but comes without the text'),
  ])
  write('web/node_modules/@one/two/LICENSE.md', 'for the page')
  const { page, problems } = made()
  expect(problems).toEqual([])
  expect(page).toContain('for the page')
  expect(page).toContain('for the decoder')
  expect(page).toContain('@one/two 2.0.0')
})

test('a font of the page needs its text beside it', () => {
  put('web/dist/.vite/parts.json', ['fonts/some/Some.woff2'])
  write('web/fonts/some/Some.woff2', '')
  expect(made().problems).toEqual([
    'web/fonts/some/Some.woff2 is inside, but there is no OFL.txt or LICENSE.txt beside it.',
  ])
  write('web/fonts/some/OFL.txt', 'the open font license')
  const { page, problems } = made()
  expect(problems).toEqual([])
  expect(page).toContain('the open font license')
  expect(page).toContain('Font: some')
})

test('what was copied by hand into a file of ours is there with its text', () => {
  put('web/dist/.vite/parts.json', ['src/a.ts', 'src/b.css', 'node_modules/one/index.js'])
  write('web/src/a.ts', '/** From them. The text is in `web/numbers/LICENSE.txt`. */')
  write('web/src/b.css', '/* Theirs too, see web/numbers/LICENSE.txt. */')
  write('web/src/not-inside.ts', '// See web/other/LICENSE.txt.')
  put('web/node_modules/one/package.json', { version: '1.0.0' })
  write('web/node_modules/one/LICENSE', 'for one')
  write('web/node_modules/one/index.js', '// See web/its-own/LICENSE.txt.')
  expect(made().problems).toEqual([
    'web/src/a.ts names web/numbers/LICENSE.txt, but that is not there.',
    'web/src/b.css names web/numbers/LICENSE.txt, but that is not there.',
  ])
  write('web/numbers/LICENSE.txt', 'the numbers are theirs')
  const { page, problems } = made()
  expect(problems).toEqual([])
  expect(page.match(/the numbers are theirs/g)).toHaveLength(1)
  expect(page).toContain('<summary>Copied: numbers</summary>')
  expect(page).toContain('<p>In web/src/a.ts.</p>')
  expect(page).toContain('<p>In web/src/b.css.</p>')
})

test('each text that we keep for something copied is named by a file of the page', () => {
  const web = join(import.meta.dirname, '..')
  const texts = globSync('*/LICENSE.txt', { cwd: web, exclude: ['node_modules'] })
  const files = globSync('src/**/*.{ts,tsx,css}', { cwd: web, exclude: ['**/*.test.*'] })
  const ours = files.map((file) => readFileSync(join(web, file), 'utf8')).join('\n')
  expect(texts).toContain('unicode/LICENSE.txt')
  expect(texts.filter((text) => !ours.includes(`web/${text}`))).toEqual([])
})

test('nothing is made of lists that say nothing', () => {
  write('ships.txt', '')
  expect(made().problems).toContain('The list of packages that are inside is empty.')
  put('web/dist/.vite/parts.json', [])
  expect(made().problems).toContain('The list of what the page is made of is empty.')
})
