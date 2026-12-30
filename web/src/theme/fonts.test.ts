import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { codeFonts, fonts } from './fonts.ts'

const folder = join(import.meta.dirname, '../../fonts')
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
const fontFiles = files.filter((name) => /\.(woff2?|ttf|otf)$/.test(name)).sort()
const sheet = readFileSync(join(import.meta.dirname, 'fonts.css'), 'utf8')

test('every font file is the one that its maker released', () => {
  const table = readFileSync(join(folder, 'README.md'), 'utf8')
  const rows = [...table.matchAll(/^\| (\S+) \| (\S+) \| (https:\S+), .* \| ([0-9a-f]{64}) \|$/gm)]
  expect(rows.map(([, file]) => file).sort()).toEqual(fontFiles)
  for (const [, file = '', , , sum] of rows) {
    const found = createHash('sha256').update(readFileSync(join(folder, file))).digest('hex')
    expect(`${file} ${found}`).toBe(`${file} ${sum ?? ''}`)
  }
})

test('every font has its license beside it', () => {
  for (const file of fontFiles) {
    const own = file.split('/')[0] ?? ''
    const license = files.find((name) => name.startsWith(`${own}/`) && name.endsWith('.txt'))
    expect(license, own).toBeDefined()
    expect(readFileSync(join(folder, license ?? ''), 'utf8')).toContain(
      'SIL OPEN FONT LICENSE Version 1.1',
    )
  }
})

test('every font file is used, and every font that can be picked is there', () => {
  const used = [...sheet.matchAll(/url\('\.\.\/\.\.\/fonts\/([^']+)'\)/g)].map(([, file]) => file)
  expect(used.sort()).toEqual(fontFiles)
  const there = [...sheet.matchAll(/@font-face \{\s+font-family: '([^']+)'/g)].map(([, name]) => name)
  expect(there).toHaveLength(fontFiles.length)
  for (const { id, name } of fonts) if (id !== 'mac') expect(there).toContain(name)
  // The first one is what the page has without a choice, so it has no block of its own.
  for (const { id, name } of fonts.slice(1)) {
    const block = new RegExp(`\\[data-font='${id}'\\] \\{\\s+--font-app: ([^;]+);`).exec(sheet)
    expect(block?.[1], id).toContain(id === 'mac' ? 'system-ui' : `'${name}'`)
  }
})

test('every font can be given to one part of the app alone, in the same way as to all of it', () => {
  for (const { id, name } of [...fonts, ...codeFonts]) {
    const stack = new RegExp(`--stack-${id}: ([^;]+);`).exec(sheet)?.[1]
    expect(stack, id).toContain(id === 'mac' ? 'system-ui' : `'${name}'`)
    const whole = new RegExp(`\\[data-font='${id}'\\] \\{\\s+--font-app: ([^;]+);`).exec(sheet)?.[1]
    if (whole !== undefined) expect(stack, id).toBe(whole)
  }
})
