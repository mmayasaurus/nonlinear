import { expect, test } from 'vitest'
import { isSameTuning, sinceThen } from './wish.ts'

test('after a no only what was refused goes back, and what was set since stays', () => {
  const has = { tuning: { effort: 'medium', fast: true }, instructions: 'Old' }
  const refused = { tuning: { effort: 'high', fast: true }, instructions: 'New' }
  expect(sinceThen(has, refused, refused)).toEqual(has)
  expect(sinceThen(has, refused, { tuning: { effort: 'high', fast: false, answers: 'long' }, instructions: 'New' })).toEqual({
    tuning: { effort: 'medium', fast: false, answers: 'long' }, instructions: 'Old',
  })
  // Set again since, and also taken away since.
  expect(sinceThen(has, refused, { tuning: { effort: 'low' }, instructions: 'Newer' })).toEqual({ tuning: { effort: 'low' }, instructions: 'Newer' })
})

test('two tunings are the same whatever comes first in them, and nothing isn’t something', () => {
  expect(isSameTuning({ a: 1, b: 'x' }, { b: 'x', a: 1 })).toBe(true)
  expect(isSameTuning({ a: 1 }, { a: 1, b: false })).toBe(false)
  expect(isSameTuning({ a: 1 }, { a: '1' })).toBe(false)
})
