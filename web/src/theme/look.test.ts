import { expect, test } from 'vitest'
import { usualLook, worn } from './look.ts'

test('light, dark, or as the Mac is', () => {
  const at = (mode: 'light' | 'dark' | 'mac', macIsDark: boolean) =>
    worn({ theme: 'indigo', mode, font: 'inter' }, macIsDark).theme
  expect(at('light', true)).toBe('indigo-light')
  expect(at('dark', false)).toBe('indigo-dark')
  expect(at('mac', false)).toBe('indigo-light')
  expect(at('mac', true)).toBe('indigo-dark')
})

test('a theme or a font that is not known gives the usual one', () => {
  expect(worn({ theme: 'gone', mode: 'light', font: 'gone' }, false)).toEqual(worn(usualLook, false))
  expect(worn(usualLook, false)).toEqual({ theme: 'fleece-light', font: 'atkinson' })
})
