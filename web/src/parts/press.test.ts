import { expect, test } from 'vitest'
import { lineOf } from './press.ts'

/** As much of an element as `lineOf` asks: what it is, and what it stands in. */
class One {
  dataset: Record<string, string>
  role: string
  within: One | undefined
  constructor(role: string, key: string | null, within?: One) {
    this.role = role
    this.within = within
    this.dataset = key === null ? {} : { key }
  }
  closest(asked: string): One | null {
    expect(asked.startsWith('[data-key]:not(')).toBe(true)
    const isLeftOut = asked.includes(`[role=${this.role}]`)
    return this.dataset['key'] !== undefined && !isLeftOut ? this : (this.within?.closest(asked) ?? null)
  }
}
const line = (one: One) => lineOf(one as unknown as Element)

test('the line of a cell in a table is its row, and not the cell', () => {
  const row = new One('row', 'TST-14', new One('grid', null))
  const cell = new One('gridcell', 'TST-14:due', row)
  expect(line(cell)).toBe('TST-14')
  expect(line(new One('textbox', null, cell))).toBe('TST-14')
  expect(line(new One('rowheader', 'TST-14:title', row))).toBe('TST-14')
  expect(line(row)).toBe('TST-14')
})

test('a heading is in no line, and a line of a menu is one itself', () => {
  expect(line(new One('columnheader', 'due', new One('row', null, new One('grid', null))))).toBeNull()
  expect(line(new One('menuitemradio', '10', new One('menu', null)))).toBe('10')
  expect(lineOf(null)).toBeNull()
})
