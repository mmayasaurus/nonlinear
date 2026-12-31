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
  const says = 'This is a web font. Choose a .ttf or .otf file instead.'
  expect(problemOf('Handwriting.woff2', WOFF2)).toBe(says)
  expect(problemOf('Handwriting.woff', first(0x77, 0x4f, 0x46, 0x46))).toBe(says)
  expect(problemOf('Handwriting.ttf', WOFF2)).toBe(says)
})

test('several fonts in one file, something else, and nothing at all', () => {
  expect(problemOf('All.ttc', first(0x74, 0x74, 0x63, 0x66))).toBe('This file contains several fonts. Add each font as a separate .ttf or .otf file.')
  expect(problemOf('notes.txt', first(0x48, 0x69, 0x21, 0x21))).toBe('Choose a .ttf or .otf font file.')
  expect(problemOf('Hand.ttf', first(0x48, 0x69, 0x21, 0x21))).toBe('This font file may be damaged. Download it again and retry.')
  expect(problemOf('Hand.ttf', first())).toBe('This file is empty. Download the font again.')
})
