import { expect, test, vi } from 'vitest'
import type * as Ago from '../../parts/ago.tsx'
import { untilDay } from './words.ts'

// Some versions of `Intl` put a narrow space before AM and PM, as ago.test.ts says, and others don't.
vi.mock('../../parts/ago.tsx', async (load) => {
  const real = await load<typeof Ago>()
  return { ...real, when: (...asked: Parameters<typeof Ago.when>) => real.when(...asked).replace(/\s(?=[AP]M$)/, '\u202f') }
})

test('a day behind “until” has no time, whichever space stands before AM', () => {
  const now = new Date(2026, 11, 29, 14, 55).getTime()
  expect(untilDay(new Date(2027, 0, 9, 8).getTime(), now)).toBe('January 9')
  expect(untilDay(new Date(2026, 11, 30, 8).getTime(), now)).toBe('tomorrow')
})
