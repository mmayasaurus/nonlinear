import { expect, test } from 'vitest'
import { inNumbers, readNumber } from './number.ts'

const FORM = { wrong: 'Write a number, such as 4 or 2.5.' }
const LONG = { wrong: 'That number has too many digits to be kept exactly.' }

test('a comma before each three digits is a thousand, as Americans write it', () => {
  for (const [typed, value] of [['1,000', 1000], ['12,500', 12_500], ['1,000,000.5', 1_000_000.5], ['-2,000', -2000], ['+3,000', 3000], ['999,999', 999_999], [' 7 ', 7], ['1000', 1000]] as const) {
    expect([typed, readNumber(typed)]).toEqual([typed, { value }])
  }
})

test('any other comma is a point', () => {
  for (const [typed, value] of [['12,5', 12.5], ['0,125', 0.125], ['1,25', 1.25], ['1,2345', 1.2345], ['1234,5', 1234.5], [',5', 0.5], [',125', 0.125], ['-0,125', -0.125], ['2.5', 2.5], ['.5', 0.5], ['1.000', 1]] as const) {
    expect([typed, readNumber(typed)]).toEqual([typed, { value }])
  }
})

test('what could be either, or is none, isn’t guessed', () => {
  for (const typed of ['many', '1,00,000', '1234,500', '00,125', '1,000,00', '1.000,5', '1.000.000', '1,000,5', '1 000', '1e5', '4 h', '-', ',', '.', '0,000,000', '012,500']) {
    expect([typed, readNumber(typed)]).toEqual([typed, FORM])
  }
})

test('what can’t be held exactly is refused, and what can is taken however long it is', () => {
  for (const typed of ['12345678901234567890', '9,007,199,254,740,993', '0.12345678901234567890123', '3.14159265358979323846', '9'.repeat(400)]) expect([typed, readNumber(typed)]).toEqual([typed, LONG])
  expect(readNumber('9007199254740991')).toEqual({ value: 9_007_199_254_740_991 })
  expect(readNumber('100000000000000000000')).toEqual({ value: 1e20 })
  expect(readNumber('0.0000001')).toEqual({ value: 1e-7 })
  expect(readNumber('2.50')).toEqual({ value: 2.5 })
  expect(readNumber('007')).toEqual({ value: 7 })
})

test('nothing below zero that is nothing', () => {
  expect(readNumber('-0')).toEqual({ value: 0 })
})

test('a number says itself with commas, and what it says is read as the same number', () => {
  expect([1000, 12_500, 1_000_000.5, 0.1, -2000, 0, 1e-7, 1234.5678].map(inNumbers)).toEqual(['1,000', '12,500', '1,000,000.5', '0.1', '-2,000', '0', '0.0000001', '1,234.5678'])
  let seed = 7
  const chance = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
  for (let i = 0; i < 3_000; i++) {
    const much = Number(((chance() - 0.5) * 10 ** Math.floor(chance() * 15)).toFixed(Math.floor(chance() * 6)))
    expect(readNumber(inNumbers(much))).toEqual({ value: much === 0 ? 0 : much })
  }
})

test('the smallest and the biggest have all their digits, and are read as the same number', () => {
  expect([1e-21, -1e-25, 1.5e-9, 1e21, 0.1234567890123456, 9_007_199_254_740_991, -0].map(inNumbers)).toEqual([
    `0.${'0'.repeat(20)}1`, `-0.${'0'.repeat(24)}1`, '0.0000000015', '1,000,000,000,000,000,000,000', '0.1234567890123456', '9,007,199,254,740,991', '0',
  ])
  for (const much of [5e-324, 2.2250738585072014e-308, 1.2345678901234567e-9, 1.7976931348623157e308, 1.2345678901234567e25, 1e23, 1 / 3, -1234567.891]) {
    expect(inNumbers(much)).not.toContain('e')
    expect([much, readNumber(inNumbers(much))]).toEqual([much, { value: much }])
  }
  expect(readNumber(`0.${'0'.repeat(400)}1`)).toEqual(LONG)
})
