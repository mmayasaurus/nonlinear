import { expect, test } from 'vitest'
import { changed, isSameTuning, settings } from './wish.ts'

const has = { tuning: { effort: 'medium', fast: true }, instructions: 'Old' }

test('a change names only what was changed, and null takes a setting back', () => {
  expect(settings.after(has, { tuning: { effort: 'high' } })).toEqual({ tuning: { effort: 'high', fast: true }, instructions: 'Old' })
  expect(settings.after(has, { tuning: { effort: null }, instructions: '' })).toEqual({ tuning: { fast: true }, instructions: '' })
  expect(changed({ a: 1 }, { a: null, b: false })).toEqual({ b: false })
})

test('of two changes the last word counts for each setting', () => {
  const both = settings.both({ tuning: { effort: 'high', fast: false }, instructions: 'New' }, { tuning: { effort: null } })
  expect(both).toEqual({ tuning: { effort: null, fast: false }, instructions: 'New' })
  expect(settings.after(has, both)).toEqual({ tuning: { fast: false }, instructions: 'New' })
})

test('what is so already isn’t sent', () => {
  expect(settings.left(has, { tuning: { effort: 'medium', fast: false, answers: null }, instructions: 'Old' })).toEqual({ tuning: { fast: false } })
  expect(settings.left(has, { tuning: {}, instructions: 'New' })).toEqual({ tuning: {}, instructions: 'New' })
  expect(settings.left(has, { tuning: { effort: 'medium', answers: null } })).toBeUndefined()
})

test('two tunings are the same whatever comes first in them, and nothing isn’t something', () => {
  expect(isSameTuning({ a: 1, b: 'x' }, { b: 'x', a: 1 })).toBe(true)
  expect(isSameTuning({ a: 1 }, { a: 1, b: false })).toBe(false)
  expect(isSameTuning({ a: 1 }, { a: '1' })).toBe(false)
})
