import { expect, test } from 'vitest'
import { isPrefix, prefixFrom } from './prefix.ts'

test('a prefix is what the core takes', () => {
  for (const good of ['T', 'TST', 'tst', 'A1', 'ABCDEFG']) expect(isPrefix(good), good).toBe(true)
  for (const bad of ['', '1A', 'ABCDEFGH', 'A-B', 'A B', 'Ä']) expect(isPrefix(bad), bad).toBe(false)
})

test('a prefix is made from the name, and is one that the core takes, or nothing', () => {
  expect(prefixFrom('Website')).toBe('WEB')
  expect(prefixFrom('Recipe book')).toBe('REC')
  expect(prefixFrom('My app')).toBe('MYA')
  expect(prefixFrom('Äpfel')).toBe('APF')
  expect(prefixFrom('2nd try')).toBe('NDT')
  for (const none of ['', '2026', '本']) expect(prefixFrom(none), none).toBe('')
})
