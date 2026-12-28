import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { fonts } from '../src/theme/fonts.ts'
import { lookPrefs, usualLook } from '../src/theme/look.ts'
import { themes } from '../src/theme/palettes.ts'

const server = join(import.meta.dirname, '../../crates/server/src/look.rs')

test.skipIf(!existsSync(server))('the server knows the same themes and fonts as the page, and the same usual ones', () => {
  const code = readFileSync(server, 'utf8')
  const list = (name: string) =>
    [...(new RegExp(`const ${name}: [^=]*= \\[([^\\]]*)\\]`).exec(code)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map(([, id]) => id)
  expect(list('THEMES')).toEqual(themes.map(({ id }) => id))
  expect(list('FONTS')).toEqual(fonts.map(({ id }) => id))
  expect(list('MODES').sort()).toEqual(['dark', 'light', 'mac'])
  expect(list('MODES')[0]).toBe(usualLook.mode)
  for (const key of Object.values(lookPrefs)) expect(code).toContain(`one_of("${key}"`)
})
