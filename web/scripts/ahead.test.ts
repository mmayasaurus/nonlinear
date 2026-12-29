import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const web = join(import.meta.dirname, '..')
const ways = /\b(?:preload|preloadModule|preinit|preinitModule)\(|\brel\b\s*[:=]\s*\{?\s*["'`](?:module)?preload/

/** WebKit warns of a file that was asked for ahead and is used late or never. The browser tests
    look away from that warning (`isOnlySlow`), because only the bundler asks ahead: for what an
    `import()` takes at once. One that somebody asks for by hand could be one that nothing uses. */
test('only the bundler asks for files ahead', () => {
  for (const by of ['<link rel="preload" href="a">', "<link rel={'modulepreload'}>", "link.rel = 'preload'", "preload('/a.woff2', { as: 'font' })"]) expect(by).toMatch(ways)
  expect('<video preload="metadata">').not.toMatch(ways)
  const files = [...readdirSync(web).filter((file) => file.endsWith('.html')), ...readdirSync(join(web, 'src'), { recursive: true, encoding: 'utf8' }).filter((file) => /\.(?:tsx?|html)$/.test(file)).map((file) => join('src', file))]
  expect(files.length).toBeGreaterThan(100)
  expect(files.filter((file) => ways.test(readFileSync(join(web, file), 'utf8')))).toEqual([])
})
