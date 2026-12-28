import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { type Server, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

// Each test starts at least one program, sometimes several in turn.
vi.setConfig({ testTimeout: 60_000 })

// The real npm asks a registry that these tests make up, on this computer.
let folder = ''
let registry: Server
let asked: string[] = []
let holes: Record<string, object[]> | null = {}

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'holes-'))
  asked = []
  holes = {}
  put('package.json', { name: 'window', version: '0.0.0', dependencies: { one: '1.0.0' } })
  put('package-lock.json', {
    name: 'window',
    version: '0.0.0',
    lockfileVersion: 3,
    packages: {
      '': { name: 'window', version: '0.0.0', dependencies: { one: '1.0.0' } },
      'node_modules/one': { version: '1.0.0', dependencies: { two: '2.0.0' } },
      'node_modules/two': { version: '2.0.0' },
    },
  })
  put('known-holes.json', [])
  registry = createServer((request, response) => {
    asked.push(`${request.method ?? ''} ${request.url ?? ''}`)
    const packages: Record<string, object> = {
      '/one': { '1.0.0': { name: 'one', version: '1.0.0', dependencies: { two: '2.0.0' } } },
      '/two': { '2.0.0': { name: 'two', version: '2.0.0' } },
    }
    const versions = packages[request.url ?? '']
    const answer = versions ? { name: (request.url ?? '').slice(1), versions } : holes
    request.resume().on('end', () => {
      response.writeHead(answer ? 200 : 503, { 'content-type': 'application/json' })
      response.end(JSON.stringify(answer ?? { error: 'closed today' }))
    })
  })
  await new Promise<void>((listens) => registry.listen(0, '127.0.0.1', listens))
})
afterEach(async () => {
  rmSync(folder, { recursive: true })
  await new Promise((closed) => registry.close(closed))
})

function put(name: string, content: unknown) {
  writeFileSync(join(folder, name), JSON.stringify(content))
}

/** What `npm run holes` prints about the folder, and its exit code. */
function look(at = `http://127.0.0.1:${String((registry.address() as AddressInfo).port)}/`, path = process.env.PATH) {
  const environment = {
    ...process.env,
    PATH: path,
    npm_config_registry: at,
    npm_config_cache: join(folder, 'cache'),
    npm_config_fetch_retries: '0',
  }
  // Not in one go: the registry answers in this same program.
  const script = join(import.meta.dirname, 'check-holes.ts')
  const looks = spawn(process.execPath, [script, folder], { env: environment })
  let said = ''
  looks.stderr.setEncoding('utf8').on('data', (more: string) => (said += more))
  return new Promise<{ code: number | null; said: string }>((ends) => {
    looks.on('close', (code) => {
      ends({ code, said })
    })
  })
}

const hole = {
  id: 1,
  url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
  title: 'It can be opened from outside',
  severity: 'high',
  vulnerable_versions: '<2.1.0',
}
const until = (day: string) => [{ id: 'GHSA-aaaa-bbbb-cccc', reason: 'We never open it.', until: day }]

test('without a known hole all is well', async () => {
  expect(await look()).toEqual({ code: 0, said: '' })
  expect(asked).toContain('POST /-/npm/v1/security/advisories/bulk')
})

test('a hole is named once, with what to do, also if it is deep inside', async () => {
  holes = { two: [hole] }
  const { code, said } = await look()
  expect(code).toBe(1)
  expect(said).toBe(
    'two (<2.1.0) has a known hole, GHSA-aaaa-bbbb-cccc, high: It can be opened from outside. ' +
      'https://github.com/advisories/GHSA-aaaa-bbbb-cccc\n' +
      "Take a version without it. If there is none yet and it can't hurt us, let it through in known-holes.json, " +
      'with the reason and a day.\n',
  )
})

test('a hole is let through by its name for as long as it says', async () => {
  holes = { two: [hole] }
  put('known-holes.json', until('9999-12-31'))
  const { code, said } = await look()
  expect(code).toBe(0)
  expect(said).toContain('Let through until 9999-12-31: two (<2.1.0)')
  expect(said).toContain('Why: We never open it.')
  // Another one beside it isn't.
  holes = { two: [hole, { ...hole, id: 2, url: 'https://github.com/advisories/GHSA-dddd-eeee-ffff' }] }
  const both = await look()
  expect(both.code).toBe(1)
  expect(both.said).toContain('has a known hole, GHSA-dddd-eeee-ffff')
})

test('after that day it counts again', async () => {
  holes = { two: [hole] }
  put('known-holes.json', until('2026-01-31'))
  const { code, said } = await look()
  expect(code).toBe(1)
  expect(said).toContain('It was let through until 2026-01-31: We never open it.')
})

test('one that is gone is only a word, and stops nobody', async () => {
  put('known-holes.json', until('2026-01-31'))
  const { code, said } = await look()
  expect(code).toBe(0)
  expect(said).toBe('GHSA-aaaa-bbbb-cccc is in known-holes.json, and no package has it any more. Take it out there.\n')
})

test('if npm gets no answer, that is said, and it isn’t taken for a yes', async () => {
  holes = null
  const refused = await look()
  expect(refused.code).toBe(1)
  expect(refused.said).toContain('so nobody knows. That is no hole by itself. Try again.')
  const away = await look('http://127.0.0.1:1/')
  expect(away.code).toBe(1)
  expect(away.said).toContain('so nobody knows')
})

test('an answer of npm that is none is said in words, also if npm says nothing about it', async () => {
  const bin = join(folder, 'bin')
  mkdirSync(bin)
  for (const printed of ['null', '7', '"well"', '[]', '{}', '']) {
    writeFileSync(join(bin, 'npm'), `#!/bin/sh\nprintf '%s' '${printed}'\n`, { mode: 0o755 })
    const { code, said } = await look(undefined, `${bin}:${process.env.PATH ?? ''}`)
    expect(code).toBe(1)
    expect(said).toMatch(/^npm couldn’t say whether there are known holes, so nobody knows\./)
  }
  expect(asked).toEqual([])
})

test('each one that is let through needs a reason and a day', async () => {
  for (const one of [
    { id: 'GHSA-aaaa-bbbb-cccc', until: '2027-01-31' },
    { id: 'GHSA-aaaa-bbbb-cccc', reason: ' ', until: '2027-01-31' },
    { id: 'GHSA-aaaa-bbbb-cccc', reason: 'We never open it.' },
    { id: 'GHSA-aaaa-bbbb-cccc', reason: 'We never open it.', until: 'soon' },
    // No such day would ever be over.
    { id: 'GHSA-aaaa-bbbb-cccc', reason: 'We never open it.', until: '2027-99-99' },
    { id: 'GHSA-aaaa-bbbb-cccc', reason: 'We never open it.', until: '2027-02-30' },
  ]) {
    put('known-holes.json', [one])
    const { code, said } = await look()
    expect(code).toBe(1)
    expect(said).toContain('known-holes.json has to be a list.')
  }
  expect(asked).toEqual([])
})

test('a list that can’t be read is said in words', async () => {
  for (const written of ['[{ "id": "GHSA-aaaa-bbbb-cccc", }]', '']) {
    writeFileSync(join(folder, 'known-holes.json'), written)
    const { code, said } = await look()
    expect(code).toBe(1)
    expect(said).toMatch(/^known-holes\.json has to be a list\. [^\n]*\n$/)
  }
  rmSync(join(folder, 'known-holes.json'))
  expect((await look()).said).toMatch(/^known-holes\.json has to be a list\. [^\n]*\n$/)
  expect(asked).toEqual([])
})

test('npm asks also if somebody has told it to ask nobody', async () => {
  holes = { two: [hole] }
  writeFileSync(join(folder, '.npmrc'), 'offline=true\naudit=false\n')
  expect((await look()).code).toBe(1)
})

test('our own list can be read', async () => {
  copyFileSync(join(import.meta.dirname, '../known-holes.json'), join(folder, 'known-holes.json'))
  expect((await look()).code).toBe(0)
})
