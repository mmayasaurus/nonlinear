import { expect, test } from 'vitest'
import { counted, sizeInWords } from './said.ts'

test('a size is said as the Finder says it', () => {
  expect(sizeInWords(0)).toBe('0 KB')
  expect(sizeInWords(2_100_000_000)).toBe('2.1 GB')
  expect(sizeInWords(999_600)).toBe('1 MB')
  expect(sizeInWords(3_140_000)).toBe('3.1 MB')
  expect(sizeInWords(48_300_000)).toBe('48 MB')
  expect(sizeInWords(123_400_000_000)).toBe('123 GB')
})

test('one of a thing, and several', () => {
  expect(counted(1, 'other change')).toBe('1 other change')
  expect(counted(1200, 'comment')).toBe('1,200 comments')
})
