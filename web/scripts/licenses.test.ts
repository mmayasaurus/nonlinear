import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { check } from './licenses.ts'

// Some tests start a program or two. On a busy Mac that takes more than the usual limit.
vi.setConfig({ testTimeout: 60_000 })

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'licenses-'))
  rules({ ships: ['MIT', 'Zlib'], tools: [] })
  parts(['src/main.tsx'])
  write('src/main.tsx', '')
})
afterEach(() => {
  rmSync(folder, { recursive: true })
})

function put(name: string, content: unknown) {
  write(name, JSON.stringify(content))
}
function write(name: string, content: string) {
  const file = join(folder, name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}
function rules(content: object) {
  put('licenses.json', content)
}
function lock(packages: Record<string, object>) {
  put('package-lock.json', { lockfileVersion: 3, packages: { '': { name: 'window' }, ...packages } })
}
function installed(path: string, manifest: object) {
  put(join(path, 'package.json'), manifest)
}
function parts(files: string[]) {
  put('dist/.vite/parts.json', files)
}

test('a license on the list may ship', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  expect(check(folder)).toEqual([])
})

test('any other license may not ship', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'GPL-3.0-only' } })
  expect(check(folder)).toEqual([
    'one@1.0.0 ships inside the app, and its license (GPL-3.0-only) isn\'t on the list. ' +
      'Use another package, or ask the owner.',
  ])
})

test('with AND every license has to be on the list, with OR one is enough', () => {
  lock({
    'node_modules/both': { version: '1.0.0', license: '(MIT AND Zlib)' },
    'node_modules/half': { version: '1.0.0', license: '(MIT AND GPL-3.0-only)' },
    'node_modules/either': { version: '1.0.0', license: '(GPL-3.0-only OR MIT)' },
  })
  const found = check(folder)
  expect(found).toHaveLength(1)
  expect(found[0]).toContain('half@1.0.0')
})

test('an exception to a license is another license', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT WITH Classpath-exception-2.0' } })
  expect(check(folder)).toHaveLength(1)
})

test('the old ways to name a license are read from the installed package', () => {
  lock({
    'node_modules/list': { version: '1.0.0' },
    'node_modules/object': { version: '1.0.0' },
    'node_modules/bad': { version: '1.0.0' },
  })
  installed('node_modules/list', { licenses: [{ type: 'MIT', url: '' }, { type: 'Zlib' }] })
  installed('node_modules/object', { license: { type: 'MIT' } })
  installed('node_modules/bad', { licenses: [{ type: 'MIT' }, { type: 'GPL-3.0-only' }] })
  const found = check(folder)
  expect(found).toHaveLength(1)
  expect(found[0]).toContain('bad@1.0.0')
  expect(found[0]).toContain('MIT and GPL-3.0-only')
})

test('a package that names no license, or in no known way, may not ship', () => {
  lock({
    'node_modules/silent': { version: '1.0.0' },
    'node_modules/away': { version: '1.0.0' },
    'node_modules/empty': { version: '1.0.0' },
    'node_modules/words': { version: '1.0.0', license: 'SEE LICENSE IN LICENSE' },
  })
  installed('node_modules/silent', { name: 'silent' })
  installed('node_modules/empty', { licenses: [{ type: 'MIT' }, {}] })
  const found = check(folder)
  expect(found).toHaveLength(4)
  expect(found[0]).toContain('silent@1.0.0')
  expect(found[1]).toContain('away@1.0.0')
  expect(found[1]).toContain('npm ci')
})

test('the lock file can\'t say something better than the package itself', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  installed('node_modules/one', { license: 'GPL-3.0-only' })
  expect(check(folder)).toHaveLength(1)
})

test('a package inside another one is looked at too, under its own name', () => {
  lock({
    'node_modules/one': { version: '1.0.0', license: 'MIT' },
    'node_modules/one/node_modules/@scope/two': { version: '2.0.0', license: 'GPL-3.0-only' },
    'node_modules/alias': { name: 'three', version: '3.0.0', license: 'GPL-3.0-only' },
  })
  const found = check(folder)
  expect(found).toHaveLength(2)
  expect(found[0]).toMatch(/^@scope\/two@2\.0\.0 /)
  expect(found[1]).toMatch(/^three@3\.0\.0 /)
})

const tool = { names: ['one'], license: 'MPL-2.0', reason: 'Tests use it.' }

test('a tool with another license has to be named', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MPL-2.0', dev: true } })
  expect(check(folder)).toEqual([
    'one@1.0.0 only helps to build or to test, but its license (MPL-2.0) isn\'t on the list. ' +
      'Name it under "tools" in licenses.json, with its license and the reason.',
  ])
  rules({ ships: ['MIT'], tools: [tool] })
  expect(check(folder)).toEqual([])
})

test('a tool that is named may not ship', () => {
  rules({ ships: ['MIT'], tools: [tool] })
  for (const flags of [{}, { devOptional: true }, { optional: true }, { peer: true }]) {
    lock({ 'node_modules/one': { version: '1.0.0', license: 'MPL-2.0', ...flags } })
    expect(check(folder)[0]).toContain('one@1.0.0 ships inside the app')
  }
})

test('a tool that changed its license has to be looked at again', () => {
  rules({ ships: ['MIT'], tools: [tool] })
  lock({ 'node_modules/one': { version: '2.0.0', license: 'GPL-3.0-only', dev: true } })
  expect(check(folder)[0]).toContain('one@2.0.0')
})

test('a name that isn\'t needed has to go, and each one needs a reason', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT', dev: true } })
  rules({ ships: ['MIT'], tools: [tool] })
  expect(check(folder)).toEqual([
    'licenses.json names one as a tool with the license MPL-2.0, and there is no such tool. ' +
      'Take the name off the list.',
  ])
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MPL-2.0', dev: true } })
  rules({ ships: ['MIT'], tools: [{ ...tool, reason: ' ' }] })
  expect(check(folder)).toEqual(['licenses.json gives no reason for one. Write down what it is for.'])
})

test('a tool that ends up in the page has to move', () => {
  lock({
    'node_modules/one': { version: '1.0.0', license: 'MIT', dev: true },
    'node_modules/two': { version: '1.0.0', license: 'MIT' },
    'node_modules/two/node_modules/@scope/one': { version: '3.0.0', license: 'MIT', dev: true },
  })
  parts([
    'src/main.tsx',
    'node_modules/one/a.js',
    'node_modules/one/b.js',
    'node_modules/two/a.js',
    'node_modules/two/node_modules/@scope/one/a.js',
  ])
  expect(check(folder)).toEqual([
    'one@1.0.0 is part of the page, but package.json doesn\'t have it under "dependencies". ' +
      'Move it there.',
    '@scope/one@3.0.0 is part of the page, but package.json doesn\'t have it under ' +
      '"dependencies". Move it there.',
  ])
})

test('what the lock file doesn\'t know, or lies elsewhere, may not be in the page', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  parts(['node_modules/two/a.woff2', '../../node_modules/one/a.js'])
  expect(check(folder)).toEqual([
    '../../node_modules/one/a.js is part of the page, but lies outside this folder. ' +
      'If it belongs to a package, add that with `npm install`. If it is ours, move it here.',
    'node_modules/two is part of the page, but package-lock.json doesn\'t know it. ' +
      'Add it with `npm install`, or take it out of the page.',
  ])
})

test('our style sheets may not bring in one of a package', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  const refused = (sheet: string, name: string) =>
    `${sheet} brings in ${name}, and this check can't see what comes in that way. ` +
    `Take it out there, and write \`import '${name}'\` in a TypeScript file.`
  parts(['index.html', 'src/a.css', 'src/b.module.css', 'node_modules/one/a.css'])
  write('index.html', '<style>@import "one/page.css";</style><script>import x from "one"</script>')
  write('src/a.css', '/* @import "one/no.css" */ @import "./c.css"; @import url( one/a.css ) print;')
  write('src/c.css', '@import"../node_modules/one/c.css"; @import "/src/d"; @import "a.css";')
  write('src/d.css', 'a { color: rgb(from red r g b) } b { src: url("one/a.woff2") }')
  write(
    'src/b.module.css',
    `:import("one/e.css") { x: y } :import(one/f.css) { x: y } :import('./d.css') { x: y }
     .a { composes: x y from "one/b.css"; composes: z from "./d.css" }`,
  )
  write('node_modules/one/a.css', '@import "one/fine.css";')
  write('node_modules/one/c.css', '')
  expect(check(folder)).toEqual([
    refused('index.html', 'one/page.css'),
    refused('src/a.css', 'one/a.css'),
    refused('src/b.module.css', 'one/b.css'),
    refused('src/b.module.css', 'one/e.css'),
    refused('src/b.module.css', 'one/f.css'),
    refused('src/c.css', '../node_modules/one/c.css'),
  ])
})

test('a style sheet that brings in a folder is told so', () => {
  lock({})
  parts(['src/a.css'])
  write('src/a.css', '@import "one";')
  write('src/one/b.css', '')
  expect(check(folder)).toEqual([
    'src/a.css brings in one, and that is a folder here. Name the style sheet in it. ' +
      'If you mean a package, write `import \'one\'` in a TypeScript file.',
  ])
})

test('a file of a package may not be put into ours with ?inline', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  const refused = (part: string, name: string) =>
    `${part} takes in ${name}, and this check can't see what comes in that way. ` +
    'Take away the "inline", and it can.'
  parts(['index.html', 'src/a.css', 'src/b.tsx', 'src/c.mjs', 'src/our.svg', 'src/d.ts'])
  write('index.html', '<link rel="icon" href="/node_modules/one/a.svg?inline">')
  write(
    'src/a.css',
    `a { src: url(one/a.woff2?inline), url( "one/b.woff2?x&inline#c" ), url('our.svg?inline') }
     b { background: image-set("one/c.png?inline" 1x) } /* url(one/no.png?inline) */`,
  )
  write('src/our.svg', '')
  write(
    'src/b.tsx',
    `new URL('../node_modules/one/a.js?inline', import.meta.url)
     new  URL( /* here */ \`one/b.js?inline\`, import.meta.url)
     new URL('./our.svg?inline', import.meta.url)
     new URL('one/seen.js', import.meta.url)`,
  )
  write('src/c.mjs', 'const all = "src/*.ts"; new URL("one/c.js?inline", import.meta.url) /* */')
  write('src/d.ts', 'import seen from "one/a.css?inline"')
  expect(check(folder)).toEqual([
    refused('index.html', '/node_modules/one/a.svg?inline'),
    refused('src/a.css', 'one/a.woff2?inline'),
    refused('src/a.css', 'one/b.woff2?x&inline'),
    refused('src/a.css', 'one/c.png?inline'),
    refused('src/b.tsx', '../node_modules/one/a.js?inline'),
    refused('src/b.tsx', 'one/b.js?inline'),
    refused('src/c.mjs', 'one/c.js?inline'),
  ])
})

test('`npm run licenses` prints what is wrong, and fails', () => {
  const web = join(import.meta.dirname, '..')
  const { scripts } = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>
  }
  // What it starts after the build, with this folder in place of our own.
  const [program = '', ...args] = (scripts['licenses']?.split(' && ').at(-1) ?? '').split(' ')
  const run = () => spawnSync(program, [...args, folder], { cwd: web, encoding: 'utf8' })

  lock({ 'node_modules/one': { version: '1.0.0', license: 'GPL-3.0-only' } })
  const bad = run()
  expect(bad.stderr).toContain('one@1.0.0 ships inside the app')
  expect(bad.status).toBe(1)

  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  const good = run()
  expect(good.stderr).not.toContain('one@1.0.0')
  expect(good.status).toBe(0)
})

test('a file that can\'t be used is named, with what to do', () => {
  const good = { 'node_modules/one': { version: '1.0.0', license: 'MIT' } }
  const files: [string, string[], string][] = [
    ['licenses.json', ['', '{}', '{"ships":["MIT"],"tools":[{"names":"one"}]}'], 'git diff'],
    ['package-lock.json', ['', '[]', '{"packages":[]}', '{"packages":{"a":null}}'], 'git diff'],
    ['dist/.vite/parts.json', ['', '{}', '[]', '[1]'], 'npm run build'],
    ['node_modules/one/package.json', ['', '[]'], 'npm ci'],
  ]
  for (const [name, bad, next] of files) {
    for (const content of bad) {
      lock(good)
      rules({ ships: ['MIT'], tools: [] })
      parts(['src/main.tsx'])
      installed('node_modules/one', {})
      expect(check(folder)).toEqual([])
      write(name, content)
      const found = check(folder)
      expect(found, `${name}: ${content}`).toHaveLength(1)
      expect(found[0]).toContain(`${name} is missing, or not what it should be.`)
      expect(found[0]).toContain(next)
    }
  }
  installed('node_modules/one', {})
  parts(['src/main.tsx', 'src/gone.tsx'])
  expect(check(folder)).toEqual([
    'src/gone.tsx is missing, or not what it should be. Run `npm run build` again.',
  ])
  rmSync(join(folder, 'dist'), { recursive: true })
  expect(check(folder)[0]).toContain('npm run build')
})

test('a package for another kind of computer can\'t be asked, and npm ci won\'t help', () => {
  rules({ ships: ['MIT'], tools: [tool] })
  lock({ 'node_modules/one': { version: '1.0.0', dev: true, cpu: ['x64'], os: ['win32'] } })
  expect(check(folder)).toEqual([
    'one@1.0.0 doesn\'t say what its license is, and it is for another kind of computer. ' +
      'Look the license up on npmjs.com, and ask the owner.',
  ])
})

/** A page that takes something from a package in every way that needs no `import`. */
function page(imported: string, code = '') {
  const some = { version: '1.0.0', license: 'MIT', dev: true }
  for (const name of ['kept', 'worker', 'inner', 'script', 'font', 'small', 'late', 'style']) {
    installed(`node_modules/${name}`, { name, version: '1.0.0', license: 'MIT' })
    write(`node_modules/${name}/index.js`, `export const name = '${name}'`)
    write(`node_modules/${name}/style.css`, `body { --${name}: 1 }`)
    write(`node_modules/${name}/small.woff2`, name)
    write(`node_modules/${name}/large.woff2`, name.repeat(2000))
  }
  write('index.html', '<!doctype html><script type="module" src="/src/main.ts"></script>')
  write(
    'src/main.ts',
    `import { name } from 'kept'
     import './own.css'
     new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
     document.title = name + new URL('../node_modules/script/index.js', import.meta.url).href
     void import('late/style.css')
     ${code}`,
  )
  write(
    'src/worker.ts',
    `import { name } from 'worker'
     new Worker(new URL('./inner.ts', import.meta.url), { type: 'module' })
     postMessage(name)`,
  )
  write('src/inner.ts', 'import { name } from \'inner\'; postMessage(name)')
  write(
    'src/own.css',
    `${imported}
     @font-face { font-family: a; src: url('font/large.woff2') }
     @font-face { font-family: b; src: url('small/small.woff2') }`,
  )
  return some
}
function build() {
  const web = join(import.meta.dirname, '..')
  const vite = join(web, 'node_modules/vite/bin/vite.js')
  execFileSync(process.execPath, [vite, 'build', folder, '--config', join(web, 'vite.config.ts')], {
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: 'pipe',
  })
}

test('the built page cannot include the Liberation fonts that come with PDF.js, even outside the list of parts', () => {
  lock({})
  for (const style of ['Regular', 'Italic', 'Bold', 'BoldItalic']) {
    write(`dist/assets/standard_fonts/LiberationSans-${style}.ttf`, 'font')
  }
  expect(check(folder).filter((problem) => problem.includes('LiberationSans'))).toHaveLength(4)
})

test('a real build: tools are found in workers, styles, fonts and files', { timeout: 60_000 }, () => {
  const some = page(
    '@import \'style/style.css\'; @font-face { font-family: c; src: url(\'style/a.svg?inline\') }',
    'document.body.append(new URL(\'style/index.js?inline\', import.meta.url).href)',
  )
  write('node_modules/style/a.svg', '<svg/>')
  const tools = ['inner', 'late', 'script', 'small', 'style', 'worker']
  lock({
    'node_modules/kept': { ...some, dev: false },
    ...Object.fromEntries(tools.map((name) => [`node_modules/${name}`, some])),
  })
  build()
  expect(check(folder).map((problem) => problem.replace(/, (but|and) .*/, ''))).toEqual([
    'src/main.ts takes in style/index.js?inline',
    'src/own.css brings in style/style.css',
    'src/own.css takes in style/a.svg?inline',
    'node_modules/font is part of the page',
    'inner@1.0.0 is part of the page',
    'late@1.0.0 is part of the page',
    'script@1.0.0 is part of the page',
    'small@1.0.0 is part of the page',
    'worker@1.0.0 is part of the page',
  ])
})

test('a folder with no Vite build can name its shipped files directly', () => {
  rmSync(join(folder, 'dist'), { recursive: true })
  write('src/worker.ts', 'export default {}')
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT', dev: true } })
  expect(check(folder, { parts: ['src/worker.ts'] })).toEqual([])

  lock({ 'node_modules/one': { version: '1.0.0', license: 'LGPL-3.0-or-later', dev: true } })
  expect(check(folder, { parts: ['src/worker.ts'] })).toHaveLength(1)
})

test('an empty list of shipped files is no clean answer', () => {
  write('src/worker.ts', 'export default {}')
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT', dev: true } })
  expect(check(folder, { parts: [] })).toEqual([
    'No shipped file was named, so nothing was looked at. Name at least one.',
  ])
})

test('a real build: what is under "dependencies" is fine by every way', { timeout: 60_000 }, () => {
  const some = page('')
  const names = ['kept', 'worker', 'inner', 'script', 'font', 'small', 'late']
  lock(Object.fromEntries(names.map((name) => [`node_modules/${name}`, { ...some, dev: false }])))
  build()
  expect(check(folder)).toEqual([])
})
