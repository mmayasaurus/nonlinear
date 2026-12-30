import { expect, test } from 'vitest'
import type { Estimates } from '../planning/made-of.ts'
import { isOnScale, isTooBig, sizeName, stepsOf, summedUp } from './scale.ts'

const of = (more: Partial<Estimates>): Estimates => ({ scale: 'fibonacci', longer: false, zero: false, split_above: null, ...more })
const names = (more: Partial<Estimates>) => stepsOf(of(more)).map(({ name }) => name).join(' ')

test('each scale has its steps, two more if the team wants them, and a 0', () => {
  expect(names({})).toBe('1 2 3 5 8')
  expect(names({ scale: 'doubling', longer: true })).toBe('1 2 4 8 16 32 64')
  expect(names({ scale: 'even', zero: true })).toBe('0 1 2 3 4 5')
  expect(names({ scale: 'shirts', longer: true })).toBe('XS S M L XL XXL XXXL')
  expect([names({ scale: 'any' }), names({ scale: 'off' })]).toEqual(['', ''])
})

test('a size is written as the team writes it, and one from another scale stays its number', () => {
  expect(sizeName(5, of({ scale: 'shirts' }))).toBe('L')
  expect(sizeName(13, of({ scale: 'shirts' }))).toBe('XXL')
  expect(sizeName(7, of({ scale: 'shirts' }))).toBe('7')
  expect(sizeName(0.5, of({ scale: 'any' }))).toBe('0.5')
})

test('a number that isn’t one of the steps is told apart', () => {
  expect([5, 7, 13, 0].map((value) => isOnScale(value, of({})))).toEqual([true, false, false, false])
  expect(isOnScale(13, of({ longer: true }))).toBe(true)
  expect([0.5, 700, -1].map((value) => isOnScale(value, of({ scale: 'any' })))).toEqual([true, true, false])
})

test('too big is only what is above what the team set', () => {
  const eight = of({ split_above: 8 })
  expect([8, 13, null].map((value) => isTooBig(value, eight))).toEqual([false, true, false])
  expect(isTooBig(100, of({}))).toBe(false)
  // While estimates are off, nothing is said about one that is kept.
  expect(isTooBig(13, of({ scale: 'off', split_above: 8 }))).toBe(false)
})

test('added up, no estimate and 0 are two things', () => {
  const all = new Map([['TST-1', 5], ['TST-2', 3], ['TST-3', 0], ['TST-4', 0.5]])
  expect(summedUp(['TST-1', 'TST-2', 'TST-9'], all)).toEqual({ points: '8 points', without: '1 without an estimate' })
  expect(summedUp(['TST-3'], all)).toEqual({ points: '0 points', without: '' })
  expect(summedUp(['TST-3', 'TST-4'], all).points).toBe('0.5 points')
  expect(summedUp(['TST-8', 'TST-9'], all)).toEqual({ points: '', without: '2 without an estimate' })
  expect(summedUp([], all)).toEqual({ points: '', without: '' })
})
