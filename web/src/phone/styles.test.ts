import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const src = join(import.meta.dirname, '..')
const sheets = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.css'))
const classesOf = (file: string) => new Set(Array.from(readFileSync(join(src, file), 'utf8').matchAll(/\.([a-z][a-z0-9-]*)/g), ([, name]) => name ?? ''))
/** What the phone changes about the parts that both have. */
const parts = ['mark', 'portrait', 'markdown', 'title', 'refused', 'field-box', 'nothing', 'field-hint', 'were-writing', 'were-writing-where', 'button', 'icon-button', 'toasts', 'toast', 'toast-words', 'goes', 'outside-mark']

test('no style of the phone has the name of one of the Mac’s: in the gallery both are on one page', () => {
  const macs = new Set(sheets.filter((file) => !file.includes('phone')).flatMap((file) => [...classesOf(file)]))
  const phones = sheets.filter((file) => file.startsWith('phone')).flatMap((file) => [...classesOf(file)])
  expect(phones.length).toBeGreaterThan(100)
  expect([...new Set(phones)].filter((name) => macs.has(name) && !parts.includes(name))).toEqual([])
})
