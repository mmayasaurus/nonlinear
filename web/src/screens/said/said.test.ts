import { expect, test } from 'vitest'
import { counted, listed, sizeInWords } from './said.ts'

test('a size is said as the Finder says it', () => {
  expect(sizeInWords(0)).toBe('0 KB')
  expect(sizeInWords(2_100_000_000)).toBe('2.1 GB')
  expect(sizeInWords(999_600)).toBe('1 MB')
  expect(sizeInWords(48_300_000)).toBe('48 MB')
  expect(sizeInWords(123_400_000_000)).toBe('123 GB')
})

test('words are listed as one says them', () => {
  expect(listed(['today'])).toBe('today')
  expect(listed(['today', 'Friday'])).toBe('today and Friday')
  expect(listed(['today', 'Friday', 'Thursday'])).toBe('today, Friday and Thursday')
  expect(counted(1, 'other change')).toBe('1 other change')
  expect(counted(1200, 'comment')).toBe('1,200 comments')
})
