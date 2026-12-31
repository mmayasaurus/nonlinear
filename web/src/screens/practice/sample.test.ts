import { expect, test } from 'vitest'
import type { PracticeProgress } from '../../wire/PracticeProgress.ts'
import { progressPercent, waitCountdown } from './practice.tsx'
import { sample } from './sample.ts'

test('the same issue can be in both lists, and the last issue can be picked first', () => {
  const ids = Array.from({ length: 5000 }, (_, i) => `TST-${String(i + 1)}`)
  const picked = sample([...ids, ...ids], () => 0.99999)
  expect(picked[0]).toBe('TST-5000')
  expect(picked).toHaveLength(20)
  expect(new Set(picked).size).toBe(20)
  expect(sample(['TST-1', 'TST-1'])).toEqual(['TST-1'])
})

test('practice progress percent stays bounded and wait countdown rounds up to minutes', () => {
  const steps = (): PracticeProgress['steps'] => [
    { done: false, counts: {} },
    { done: false, counts: {} },
    { done: false, counts: {} },
    { done: false, counts: {} },
    { done: false, counts: {} },
  ]
  const start: PracticeProgress = { phase: 'fetching', teams: ['a'], steps: steps(), current: 0, doing: 'teams', waits_until: null, wait_ms: null, problem: null, choose: null }
  const mid: PracticeProgress = {
    ...start,
    current: 1,
    doing: 'issues',
    steps: [{ done: true, counts: { teams: 1 } }, { done: false, counts: { issues: 500 } }, { done: false, counts: {} }, { done: false, counts: {} }, { done: false, counts: {} }],
  }
  const done: PracticeProgress = { ...mid, phase: 'done' }
  expect(progressPercent(start)).toBeGreaterThanOrEqual(2)
  expect(progressPercent(mid, 1000)).toBeGreaterThan(progressPercent(start))
  expect(progressPercent(mid, 1000)).toBeLessThan(100)
  expect(progressPercent(done)).toBe(100)
  expect(waitCountdown(1_000_000 + 30_000, 1_000_000)).toBe('in under a minute')
  expect(waitCountdown(1_000_000 + 24 * 60_000, 1_000_000)).toBe('in 24 minutes')
})
