import { expect, test } from 'vitest'
import { lookOf, usualLook, worn } from './look.ts'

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

test('what the server has written into the page is what the owner chose', () => {
  expect(lookOf({ theme: 'black-sheep-dark', mode: 'mac', font: 'lexend' })).toEqual({
    theme: 'black-sheep',
    mode: 'mac',
    font: 'lexend',
  })
  // The page for development and the gallery don't come from the server.
  expect(lookOf({})).toEqual(usualLook)
  expect(lookOf({ mode: 'evening' }).mode).toBe('mac')
})
