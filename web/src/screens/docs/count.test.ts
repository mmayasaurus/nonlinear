import { expect, test } from 'vitest'
import { Counter } from './count.ts'
import { Editing } from './editing.ts'

test('the comparison keeps the starting page across saves, incoming edits and undo', () => {
  const start = '## One\n\nFirst line.\n\nLast line.'
  const editing = new Editing(start)
  const counter = new Counter(start)
  const count = (text: string) => counter.count(text, editing.take())
  const saved = start.replace('First', 'My first')
  editing.write(start, saved)
  expect(count(saved)).toMatchObject({ added: 2, removed: 1, total: 6 })
  const theirs = 'Above this.\n\n' + saved + '\n\nTheir last line.'
  expect(count(theirs)).toMatchObject({ mine: saved, total: 11, added: 2, removed: 1 })
  const next = theirs.replace('Last line.', 'Last line here.')
  editing.write(theirs, next)
  expect(count(next)).toMatchObject({ mine: saved.replace('Last line.', 'Last line here.'), added: 3, removed: 1 })
  editing.write(next, theirs)
  editing.write(theirs, theirs.replace('My first', 'First'))
  expect(count(theirs.replace('My first', 'First'))).toMatchObject({ mine: start, added: 0, removed: 0 })
  const middle = start.replace('First line.', 'Their replacement.')
  editing.write(middle, 'Above.\n' + middle)
  editing.write('Above.\n' + middle, 'Above.\n' + middle + '\nBelow.')
  expect(count('Above.\n' + middle + '\nBelow.')).toMatchObject({ mine: 'Above.\n' + start + '\nBelow.', added: 2, removed: 0 })
})

test('on a page of 100,000 words, keys queue a single update and only changed words need recounting', () => {
  const half = 'word '.repeat(50_000)
  const start = half + half
  const editing = new Editing(start)
  const counter = new Counter(start)
  const count = (text: string) => counter.count(text, editing.take())
  expect(count(start).total).toBe(100_000)
  let text = start
  for (const letter of 'one more 🐛 ') {
    const next = text.slice(0, -half.length) + letter + half
    editing.write(text, next)
    text = next
  }
  expect(count(text)).toMatchObject({ total: 100_002, added: 2, removed: 0, chars: 500_011 })
  for (let i = 1; i <= 40; i++) {
    const next = text.slice(0, -half.length) + 'more ' + half
    editing.write(text, next)
    text = next
    expect(count(text)).toMatchObject({ total: 100_002 + i, added: 2 + i, removed: 0, chars: 500_011 + 5 * i })
  }
  editing.write(text, start)
  expect(count(start)).toMatchObject({ total: 100_000, added: 0, removed: 0 })
})
