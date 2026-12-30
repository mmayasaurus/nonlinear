import { expect, test } from 'vitest'
import { pullPage } from './live-asks.ts'

test('a pull request leads to its page at GitHub', () => {
  const pull = { repo: 'somebody/some.thing', number: 33, state: 'open', from_outside: false } as const
  expect(pullPage(pull)).toBe('https://github.com/somebody/some.thing/pull/33')
})
