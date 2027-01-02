import { describe, expect, it } from 'vitest'
import { heardSaid, nearlyLine, numberLines, stepSaid, typedNumber } from './talk-numbers.ts'

describe('what a step means', () => {
  const little = { talk: 'little', numbers: { an_hour: 6, rounds: 3 } } as const
  it('says the usual numbers', () => {
    expect((['off', 'little', 'more', 'free'] as const).map((step) => stepSaid(step, little))).toEqual([
      'An agent hears only from you. What others write waits until it looks.',
      'Up to 6 times an hour. After 3 times back and forth, two agents decide or ask you.',
      'Up to 20 times an hour, and 6 times back and forth.',
      'Nothing is held back. Two agents can use up a plan this way.',
    ])
  })
  it('says one’s own numbers at the step that is on, and only there', () => {
    const own = { talk: 'little', numbers: { an_hour: 1, rounds: null } } as const
    expect(stepSaid('little', own)).toBe('Up to once an hour, and back and forth without an end.')
    expect(stepSaid('more', own)).toBe('Up to 20 times an hour, and 6 times back and forth.')
  })
})

it('each number has its own words, and words for no limit', () => {
  const said = (count: number) => [...numberLines, nearlyLine].map(({ say }) => say(count))
  expect(said(1)).toEqual(['once an hour', 'once', '1', '1 letter', 'Once, after 1 minute', '1 hour', '1% used'])
  expect(said(2000)[3]).toBe('2,000 letters')
  expect(new Set(numberLines.map(({ none }) => none))).toEqual(new Set(['No limit', 'Never']))
})

it('takes a whole number from 1 on, and nothing else', () => {
  expect(['8', ' 12 ', '2,000', '1,000,000'].map((text) => typedNumber(text))).toEqual([8, 12, 2000, 1_000_000])
  expect(['', '0', '-1', '1.5', '2,00', '1e3', 'six'].map((text) => typedNumber(text))).toEqual(Array(7).fill(undefined))
  expect([typedNumber('100', 100), typedNumber('101', 100)]).toEqual([100, undefined])
})

it('how often one was told, and what it read', () => {
  expect([[4, 4], [1, 1], [1, 0], [6, 5], [3, 0]].map(([told = 0, read = 0]) => heardSaid({ told, read }))).toEqual([
    'Told 4 times, read 4', 'Told once, read it', 'Told once, didn’t read it', 'Told 6 times, read 5', 'Told 3 times, read none',
  ])
})
