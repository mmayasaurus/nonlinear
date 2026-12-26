import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { check } from './licenses.ts'

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'licenses-'))
  rules({ ships: ['MIT', 'Zlib'], tools: [] })
  bundled([])
})
afterEach(() => {
  rmSync(folder, { recursive: true })
})

function put(name: string, content: unknown) {
  const file = join(folder, name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(content))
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
function bundled(packages: object[]) {
  put('dist/.vite/licenses.json', packages)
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
  })
  bundled([
    { name: 'one', version: '1.0.0' },
    { name: 'two', version: '1.0.0' },
  ])
  expect(check(folder)).toEqual([
    'one@1.0.0 is part of the page, but package.json doesn\'t have it under "dependencies". ' +
      'Move it there.',
  ])
})

test('without a built page it says what to do', () => {
  lock({ 'node_modules/one': { version: '1.0.0', license: 'MIT' } })
  rmSync(join(folder, 'dist'), { recursive: true })
  expect(check(folder)).toEqual([
    'The page isn\'t built yet. Run `npm run build`, then try again.',
  ])
})
