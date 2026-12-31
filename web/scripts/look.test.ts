import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { iconSets } from '../src/icons/ink.tsx'
import { codeFonts, fonts } from '../src/theme/fonts.ts'
import { usualLook } from '../src/theme/look.ts'
import { themes } from '../src/theme/palettes.ts'

const server = join(import.meta.dirname, '../../crates/server/src/look.rs')

test.skipIf(!existsSync(server))('the server knows the same themes, fonts and icons as the page, and the same usual ones', () => {
  const code = readFileSync(server, 'utf8')
  const list = (name: string) =>
    [...(new RegExp(`const ${name}: [^=]*= \\[([^\\]]*)\\]`).exec(code)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map(([, id]) => id)
  expect(list('THEMES')).toEqual(themes.map(({ id }) => id))
  expect(list('FONTS')).toEqual(fonts.map(({ id }) => id))
  expect(list('MODES').sort()).toEqual(['dark', 'light', 'mac'])
  expect(list('MODES')[0]).toBe(usualLook.mode)
  expect(list('CODE_FONTS')).toEqual(codeFonts.map(({ id }) => id))
  expect(list('ICONS')).toEqual(iconSets)
})
