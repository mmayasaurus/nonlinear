import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { blocksIn } from './blocks.ts'
import { colors, themes } from './palettes.ts'
import sheet from './themes.css?raw'

test('the page can read the colors of the themes out of the style sheet', () => {
  expect(sheet).toBe(readFileSync(join(import.meta.dirname, 'themes.css'), 'utf8'))
  const blocks = blocksIn(sheet)
  expect([...blocks.keys()]).toEqual(themes.flatMap(({ id }) => [`${id}-light`, `${id}-dark`]))
  for (const [name, block] of blocks) {
    expect(Object.keys(block), name).toEqual([...colors])
    for (const [color, value] of Object.entries(block)) expect(value, `${name}, ${color}`).toMatch(/^#[0-9a-f]{6}$/)
  }
  expect(blocks.get('madder-light')?.acc).toBe('#9c2f2c')
})
