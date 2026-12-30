import { expect, test } from 'vitest'
import { howMuch, readText } from './content.ts'

const bytes = (text: string) => new TextEncoder().encode(text).buffer

test('only as much is fetched as is shown', () => {
  const MB = 1024 * 1024
  expect(howMuch('notes.txt', 50 * MB)).toBe('beginning')
  expect(howMuch('page.svg', 1)).toBe('beginning')
  expect(howMuch('photo.png', 50 * MB)).toBe('all')
  expect(howMuch('film.mov', 200 * MB)).toBe('all')
  expect(howMuch('film.mov', 200 * MB + 1)).toBe('nothing')
  expect(howMuch('old.zip', 1)).toBe('nothing')
  expect(howMuch('paper.pdf', 500 * MB)).toBe('all')
})

test('the lines are counted if all of it is here, as the numbers beside them count them', () => {
  expect(readText(bytes('one\ntwo\n'), true)).toEqual({ state: 'text', text: 'one\ntwo\n', whole: true, lines: 2 })
  expect(readText(bytes('one'), true)).toMatchObject({ lines: 1 })
  expect(readText(bytes(''), true)).toMatchObject({ lines: 0 })
  expect(readText(bytes('one\ntwo'), false)).toMatchObject({ whole: false, lines: null })
})

test('a letter that is cut in two at the end isn’t shown as a wrong one', () => {
  const cut = bytes('wool ü').slice(0, -1)
  expect(readText(cut, false)).toMatchObject({ text: 'wool ' })
  expect(readText(cut, true)).toMatchObject({ text: 'wool \ufffd' })
})

test('a text from Windows can be read', () => {
  expect(readText(new Uint8Array([0xff, 0xfe, 0x68, 0, 0x69, 0]).buffer, true)).toMatchObject({ text: 'hi' })
})
