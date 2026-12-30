import { expect, test } from 'vitest'
import { problemOf } from './font-file.ts'

const first = (...bytes: number[]) => new Uint8Array(bytes)
const TTF = first(0, 1, 0, 0)
const OTF = first(0x4f, 0x54, 0x54, 0x4f)
const WOFF2 = first(0x77, 0x4f, 0x46, 0x32)

test('a font that ends in .ttf or .otf is taken', () => {
  expect(problemOf('Hand.ttf', TTF)).toBeNull()
  expect(problemOf('HAND.OTF', OTF)).toBeNull()
  expect(problemOf('Old Mac.ttf', first(0x74, 0x72, 0x75, 0x65))).toBeNull()
})

test('a font for websites says so, whatever it is called', () => {
  const says = 'It is a font for websites. Nonlinear takes fonts that end in .ttf or .otf. The place you got it from often has one of those, too.'
  expect(problemOf('Handwriting.woff2', WOFF2)).toBe(says)
  expect(problemOf('Handwriting.woff', first(0x77, 0x4f, 0x46, 0x46))).toBe(says)
  expect(problemOf('Handwriting.ttf', WOFF2)).toBe(says)
})

test('several fonts in one file, something else, and nothing at all', () => {
  expect(problemOf('All.ttc', first(0x74, 0x74, 0x63, 0x66))).toBe('It has several fonts in it. Nonlinear takes them one by one, in files that end in .ttf or .otf.')
  expect(problemOf('notes.txt', first(0x48, 0x69, 0x21, 0x21))).toBe('It isn’t a font. Nonlinear takes fonts that end in .ttf or .otf.')
  expect(problemOf('Hand.ttf', first(0x48, 0x69, 0x21, 0x21))).toBe('It is called a font, but there is none in it. It may be damaged. Try to get it again.')
  expect(problemOf('Hand.ttf', first())).toBe('It is empty. Try to get it again.')
})
