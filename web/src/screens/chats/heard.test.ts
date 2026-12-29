import { expect, test } from 'vitest'
import { plainWords } from './heard.ts'

test('an answer is read out without its signs, and a long one only at its beginning', () => {
  expect(plainWords('# Head\n\n**Two** of `three`, see [this](https://example.com).\n\n```js\nconst a = 1\n```')).toBe('Head\nTwo of three, see this.\nconst a = 1')
  const long = plainWords('word '.repeat(50_000))
  expect(long).toMatch(/word… The rest is in the chat\.$/)
  expect(long.length).toBeLessThan(1100)
})
