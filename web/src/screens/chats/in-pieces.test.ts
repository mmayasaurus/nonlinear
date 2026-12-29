import { expect, test } from 'vitest'
import { inBlocks, inPieces, wholeInPieces } from './in-pieces.ts'

const long = [
  '# A head\n\nSome words of a first part,\nwith a second line.\n\n',
  '1. One\n\n   More about one.\n\n2. Two\n\n   ```js\n   const a = 1\n\n   const b = 2\n   ```\n\n10. Ten\n\n',
  'After the list.\n\n```md\nNot over\n\nstill code\n\n# not a head\n```\n\n',
  '| a | b |\n|---|---|\n| 1 | 2 |\n\n> A quote\n\n- x\n- y\n\n    code in the list\n\n---\n\nThe last words, and they go on',
].join('')

test('an answer is cut at empty lines, but not inside of code or a list', () => {
  const { done, coming } = inPieces(long)
  expect(done).toEqual([
    '# A head\n\n',
    'Some words of a first part,\nwith a second line.\n\n',
    '1. One\n\n   More about one.\n\n2. Two\n\n   ```js\n   const a = 1\n\n   const b = 2\n   ```\n\n10. Ten\n\n',
    'After the list.\n\n',
    '```md\nNot over\n\nstill code\n\n# not a head\n```\n\n',
    '| a | b |\n|---|---|\n| 1 | 2 |\n\n',
    '> A quote\n\n',
    '- x\n- y\n\n    code in the list\n\n',
    '---\n\n',
  ])
  expect(coming).toBe('The last words, and they go on')
})

test('nothing is lost, and a part that is finished never changes, wherever the answer has come to', () => {
  const { done: all } = inPieces(long)
  for (let end = 0; end <= long.length; end++) {
    const { done, coming } = inPieces(long.slice(0, end))
    expect(done.join('') + coming).toBe(long.slice(0, end))
    expect(all.slice(0, done.length)).toEqual(done)
  }
})

test('a list right below its first words stays one list', () => {
  const steps = 'Steps:\n1. One\n\n2. Two\n\n3. Three\n\n'
  expect(inPieces(`${steps}After the list.`)).toEqual({ done: [steps], coming: 'After the list.' })
  const under = '# Head\n- a\n\n- b\n\n'
  expect(inPieces(`${under}Words that go on`)).toEqual({ done: [under], coming: 'Words that go on' })
  // Inside of code it is none.
  expect(inPieces('```\n- a\n```\n\n- b, and more of it').done).toEqual(['```\n- a\n```\n\n'])
  for (let end = 0; end <= steps.length; end++) expect(inPieces(steps.slice(0, end)).done).toEqual([])
})

test('code that never ends stays one part', () => {
  expect(inPieces('```\na\n\nb\n\nc').done).toEqual([])
  // Three backticks inside of four don't end it.
  expect(inPieces('````\na\n```\n\nb\n\nThis is still code.\n').done).toEqual([])
})

test('an answer that is over has no rest, and stays whole if its links are named at another place', () => {
  expect(wholeInPieces('One.\n\nThe second part.')).toEqual(['One.\n\n', 'The second part.'])
  expect(wholeInPieces('')).toEqual([])
  const named = 'See [this][1].\n\nAnd more of it.\n\n[1]: https://example.com\n'
  expect(wholeInPieces(named)).toEqual([named])
  // In code it names nothing, so a long answer with such code is still read in parts.
  const code = '```\n[1]: https://example.com\n```\n\n'
  expect(wholeInPieces(`${code}And more of it.`)).toEqual([code, 'And more of it.'])
  expect(wholeInPieces(`${code}${named}`)).toEqual([`${code}${named}`])
})

test('what is still coming stands in blocks, and only the last one grows', () => {
  const line = 'word '.repeat(40_000)
  const all = inBlocks(line)
  expect(all.join('')).toBe(line)
  expect(Math.max(...all.map((one) => one.length))).toBeLessThanOrEqual(4001)
  for (const end of [3_999, 4_000, 4_001, 50_123, 199_999]) {
    const some = inBlocks(line.slice(0, end))
    expect(some.join('')).toBe(line.slice(0, end))
    expect(all.slice(0, some.length - 1)).toEqual(some.slice(0, -1))
  }
  // No emoji is cut in two.
  for (const block of inBlocks(`a${'😀'.repeat(5_000)}`)) expect(block).not.toMatch(/^[\udc00-\udfff]|[\ud800-\udbff]$/)
})
