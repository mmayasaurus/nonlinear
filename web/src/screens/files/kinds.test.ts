import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { fileKind, LONGEST_LINE, MOST, opensOnMac, pastedName, pasteNamer, pieces, plainName, plainSize, playsFor, sentOf, textParts, tooBig, typed } from './kinds.ts'

const MB = 1024 * 1024

test('a file is shown by its ending', () => {
  const kinds = Object.fromEntries(['a.PNG', 'a.heic', 'a.pdf', 'a.m4a', 'a.mov', 'a.mkv', 'a.csv', 'a.b.log', 'a.html', 'a.svg', 'a.zip', 'a', '.png', 'a.', 'a.constructor'].map((name) => [name, fileKind(name)]))
  expect(kinds).toEqual({
    'a.PNG': 'picture', 'a.heic': 'picture', 'a.pdf': 'pdf', 'a.m4a': 'sound', 'a.mov': 'film', 'a.mkv': 'film', 'a.csv': 'text',
    'a.b.log': 'text', 'a.html': 'page', 'a.svg': 'page', 'a.zip': 'other', a: 'other', '.png': 'other', 'a.': 'other', 'a.constructor': 'other',
  })
})

test('what was said about a file doesn’t count, only its name', () => {
  const page = new Blob(['<script></script>'], { type: 'text/html' })
  expect(typed(page, 'a.png').type).toBe('image/png')
  expect(typed(page, 'a.html').type).toBe('application/octet-stream')
  expect(typed(page, 'a.mov').type).toBe('video/quicktime')
})

test('"Open" is there for exactly what the server opens', () => {
  const kinds = readFileSync(new URL('../../../../crates/server/src/kinds.rs', import.meta.url), 'utf8')
  const table = kinds.slice(kinds.indexOf('const OPENED'), kinds.indexOf('type Begins'))
  const endings = [...table.matchAll(/\(\s*&\[([^\]]+)\]/g)].flatMap(([, list = '']) => [...list.matchAll(/"(\w+)"/g)].map(([, ending = '']) => ending))
  expect(endings.length).toBeGreaterThan(20)
  for (const ending of endings) expect(opensOnMac(`a.${ending}`), ending).toBe(true)
  for (const ending of ['webm', 'mkv', 'csv', 'md', 'html', 'svg', 'zip', 'command', 'app', 'webloc']) {
    expect(endings).not.toContain(ending)
    expect(opensOnMac(`a.${ending}`), ending).toBe(false)
  }
})

test('sizes, as the server says them', () => {
  expect([0, 1, 1023, 1024, 84 * 1024, 2.4 * MB, 120 * MB, 1023.99 * MB, 3 * 1024 * MB].map(plainSize)).toEqual(
    ['0 bytes', '1 byte', '1023 bytes', '1 KB', '84 KB', '2.4 MB', '120 MB', '1 GB', '3 GB'])
  expect(sentOf(31 * MB, 120 * MB)).toBe('31 of 120 MB')
  expect(sentOf(300 * 1024, 120 * MB)).toBe('300 KB of 120 MB')
  expect(sentOf(130 * MB, 120 * MB)).toBe('120 of 120 MB')
})

test('too big says how big, and never that 500 MB is more than 500 MB', () => {
  expect(tooBig(620 * MB)).toMatch(/^620 MB is too big, so it wasn’t sent\. A file can have 500 MB at most\./)
  expect(tooBig(MOST + 1)).toMatch(/^A little more than 500 MB is too big/)
})

test('two pictures that are pasted don’t become versions of each other', () => {
  const at = new Date(2026, 11, 26, 14, 46, 5).getTime()
  expect(pastedName('image.png', at, 0)).toBe('Pasted 2026-12-26 at 14.46.05.png')
  expect(pastedName('image.PNG', at, 1)).toBe('Pasted 2026-12-26 at 14.46.05 (2).png')
  expect(pastedName('my image.png', at, 0)).toBe('my image.png')
  // Two pastes in the same second, and one in the next.
  const name = pasteNamer()
  expect([name('image.png', at), name('notes.txt', at), name('image.png', at + 400), name('image.png', at + 1000)]).toEqual([
    'Pasted 2026-12-26 at 14.46.05.png', 'notes.txt', 'Pasted 2026-12-26 at 14.46.05 (2).png', 'Pasted 2026-12-26 at 14.46.06.png',
  ])
})

test('how long it plays', () => {
  expect([0.2, 14.3, 60, 125, 3725, NaN, Infinity, 0].map(playsFor)).toEqual(['1 second', '14 seconds', '1 min', '2 min 5 sec', '1 hr 2 min', undefined, undefined, undefined])
})

test('a text in parts keeps every line, and says if one is cut', () => {
  const { parts, isCut } = textParts(Array.from({ length: 1_001 }, (_, i) => `line ${String(i + 1)}`).join('\r\n') + '\n')
  expect(parts.map(({ from, lines }) => [from, lines.length])).toEqual([[1, 500], [501, 500], [1_001, 1]])
  expect(parts[2]?.lines).toEqual(['line 1001'])
  // Of long lines fewer go together, so that no part has more letters than can be drawn at once.
  const longOnes = textParts(`${'a'.repeat(LONGEST_LINE)}\n`.repeat(120)).parts
  expect(longOnes.map(({ from, lines }) => [from, lines.length])).toEqual([[1, 50], [51, 50], [101, 20]])
  // 10,000 parts took WebKit many seconds, however little was in each.
  expect(textParts('a\n'.repeat(500_000)).parts).toHaveLength(1_000)
  expect(isCut).toBe(false)
  expect(textParts('')).toEqual({ parts: [{ from: 1, lines: [''] }], isCut: false })
  const long = textParts('a'.repeat(LONGEST_LINE + 1))
  expect(long.isCut).toBe(true)
  expect(long.parts[0]?.lines[0]).toHaveLength(LONGEST_LINE + 1)
})

test('pieces of a text are short, and none of it is lost', () => {
  expect(pieces([])).toEqual([])
  expect(pieces([''])).toEqual([''])
  for (const long of [0, 1, 70, 499, 500, 501, LONGEST_LINE]) {
    const lines = Array.from({ length: 50 }, (_, i) => String(i % 10).repeat(long))
    const made = pieces(lines)
    expect(made.join('\n').split('\n')).toEqual(lines)
    expect(Math.max(...made.map((piece) => piece.length))).toBeLessThanOrEqual(LONGEST_LINE)
  }
  expect(pieces(Array.from({ length: 50 }, () => 'a'))).toHaveLength(1)
})

test('names without an ending that are known to be text are shown as text', () => {
  const texts = ['README', 'readme', 'LICENSE', 'LICENSE-MIT', 'COPYING', 'Makefile', 'Dockerfile', 'CHANGELOG', '.env', '.env.local', '.gitignore', '.editorconfig', '.npmrc']
  expect(texts.filter((name) => fileKind(name) !== 'text')).toEqual([])
  // What only looks like one of them stays what it is.
  const others = ['READMEX', 'data', '.png', '.envelope', 'env', 'license.zip', 'Makefile.exe']
  expect(others.filter((name) => fileKind(name) !== 'other')).toEqual([])
})

test('a name can’t turn its letters around to look like another kind', () => {
  // With the mark in it, this is drawn as "invoiceexe.txt".
  expect(plainName('invoice\u202etxt.exe')).toBe('invoicetxt.exe')
  expect(plainName('a\u2066b\u2069\u200f\u061c.png')).toBe('ab.png')
  expect(plainName('שלום.txt')).toBe('שלום.txt')
})

test('every line that the web view begins has its number', () => {
  // WebKit begins a new line at each of these two as well.
  const { parts } = textParts('one\u2028two\u2029three\nfour')
  expect(parts[0]?.lines).toEqual(['one', 'two', 'three', 'four'])
})

test('a line is never cut in the middle of a letter', () => {
  const family = '👨‍👩‍👧‍👦'
  const flag = '🇦🇹'
  for (const [last, before] of [[family, 3], [flag, 1], ['é', 1], ['𝒳', 1], [family, family.length]] as const) {
    // The letter lies across the place where the line would be cut.
    const line = 'a'.repeat(LONGEST_LINE - before) + last + 'b'.repeat(50)
    const [cut = ''] = textParts(line).parts[0]?.lines ?? []
    const kept = cut.slice(0, -1)
    expect(cut.endsWith('…'), last).toBe(true)
    expect(kept === 'a'.repeat(LONGEST_LINE - before) || kept === 'a'.repeat(LONGEST_LINE - before) + last, `${last} after ${String(before)}`).toBe(true)
    expect(kept.length).toBeLessThanOrEqual(LONGEST_LINE)
  }
})
