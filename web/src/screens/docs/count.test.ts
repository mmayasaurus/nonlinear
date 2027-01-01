import { expect, test, vi } from 'vitest'
import { renderHooks, resetHooks, runEffects } from '../../../scripts/hooks.tsx'
import { useCount } from './use-count.ts'
import { Counter, type Asked, type Numbers } from './count.ts'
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

  // A shared prefix or suffix doesn't make part of the replaced word ours.
  const replace = (shown: string, typed: string) => new Counter('X old').count(typed, [{ shown, typed }])
  expect(replace('X theirs', 'X yours')).toMatchObject({ mine: 'X yours', added: 1, removed: 1 })
  expect(replace('X ol', 'X new')).toMatchObject({ mine: 'X new', added: 1, removed: 1 })
  expect(replace('X other', 'X old')).toMatchObject({ mine: 'X old', added: 0, removed: 0 })
  expect(replace('X their own words', 'X their new words')).toMatchObject({ lost: true, total: 4 })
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

test('a failed count can restart without losing edits or taking credit for another writer', ({ onTestFinished }) => {
  vi.useFakeTimers()
  onTestFinished(() => {
    resetHooks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  vi.stubGlobal('document', new EventTarget())
  const workers: Reader[] = []
  class Reader {
    onmessage?: (event: { data: Numbers }) => void
    onerror?: () => void
    terminate = vi.fn()
    request?: Asked
    constructor() { workers.push(this) }
    postMessage(request: Asked) { this.request = request }
  }
  vi.stubGlobal('Worker', Reader)
  const session = new Editing('First.')
  const root = { current: null }
  const draw = (shown: string, on = true) => {
    const result = renderHooks(() => useCount(session, root, shown, on))
    runEffects()
    vi.advanceTimersByTime(100)
    return result
  }
  session.write(session.start, 'First. Mine.')
  const together = 'First. Mine. Theirs.'
  draw(together)
  const first = workers[0]
  if (!first) throw new Error('No count started')
  first.onmessage?.({ data: new Counter(session.start).count(together, first.request?.updates) })
  const next = 'First. Mine again. Theirs.'
  session.write(together, next)
  draw(next)
  first.onerror?.()
  expect(first.terminate).toHaveBeenCalledOnce()
  expect(draw(next).failed).toBe(true)
  draw(next, false)
  draw(next)
  const second = workers[1]
  if (second?.request?.start === undefined) throw new Error('No count restarted')
  const { start, resume, text, updates } = second.request
  const result = new Counter(start, resume).count(text, updates)
  expect(result).toMatchObject({ total: 4, added: 2, removed: 0, mine: 'First. Mine again.' })
  second.onmessage?.({ data: result })
  expect(draw(next)).toMatchObject({ failed: false, numbers: { total: 4 }, compare: undefined })
})
