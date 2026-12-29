import { expect, test, vi } from 'vitest'
import type { Store, Unsaved } from '../../store/store.ts'
import type { Change } from '../../wire/Change.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import { changeMeans, listWith, Outdated, type MeansOf } from './means-changes.ts'
import type { MeansChange } from './props.ts'

const line = (id: number, text: string, met_at: number | null = null): DoneMeans => ({ id, text, met_at, proof: null, by: met_at === null ? null : 'agent-a', attachment: null, gone_file: null })
const lines = [line(1, 'It is dyed'), line(2, 'It is dry', 5), line(3, 'It is packed')]
const seen = (text: string, isMet = false) => ({ text, isMet })

test('a change names the other lines only by their numbers, so nothing that somebody does to them is lost', () => {
  expect(listWith(lines, { do: 'add', text: 'It is sent', place: 'new line' }, null))
    .toEqual({ field: 'done_means', from: [{ id: 1 }, { id: 2 }, { id: 3 }], to: [{ id: 1 }, { id: 2 }, { id: 3 }, { text: 'It is sent' }] })
  expect(listWith(lines, { do: 'reword', id: 1, from: 'It is dyed', text: 'It is blue', stillMet: null }, seen('It is dyed')))
    .toEqual({ field: 'done_means', from: [{ id: 1, text: 'It is dyed', met: null }, { id: 2 }, { id: 3 }], to: [{ id: 1, text: 'It is blue' }, { id: 2 }, { id: 3 }] })
  expect(listWith(lines, { do: 'take_away', id: 1 }, seen('It is dyed')).to).toEqual([{ id: 2 }, { id: 3 }])
  expect(listWith(lines, { do: 'move', id: 3, to: 0 }, seen('any other words')).to).toEqual([{ id: 3 }, { id: 1 }, { id: 2 }])
})

test('new words for a line that was shown say whether that still counts', () => {
  const reword = (stillMet: boolean): MeansChange => ({ do: 'reword', id: 2, from: 'It is dry', text: 'It is quite dry', stillMet })
  expect(listWith(lines, reword(true), seen('It is dry', true)).to).toContainEqual({ id: 2, text: 'It is quite dry', still_met: true })
  expect(listWith(lines, reword(false), seen('It is dry', true)).to).toContainEqual({ id: 2, text: 'It is quite dry', still_met: false })
})

test('what shows a line is the words, the file, or neither', () => {
  const to = (change: MeansChange, file: { id: number; version: number } | null = null) => (listWith(lines, change, seen('It is dyed'), file).to as unknown[])[0]
  const show = (text: string): MeansChange => ({ do: 'show', id: 1, line: 1, text, file: null })
  expect(to({ do: 'tick', id: 1 })).toEqual({ id: 1, met: {} })
  expect(to(show(' I saw it '))).toEqual({ id: 1, met: { proof: 'I saw it' } })
  expect(to(show(''), { id: 7, version: 2 })).toEqual({ id: 1, met: { attachment: 7, version: 2 } })
  expect(listWith(lines, { do: 'untick', id: 2 }, seen('It is dry', true)).to).toContainEqual({ id: 2, still_met: false })
})

test('a line that says something else by now, was shown or is gone, isn’t changed behind anybody’s back', () => {
  const why = (change: MeansChange, saw: ReturnType<typeof seen>) => {
    try {
      return listWith(lines, change, saw)
    } catch (one) {
      return one instanceof Outdated ? [one.message, one.asks] : one
    }
  }
  expect(why({ do: 'tick', id: 1 }, seen('It is red'))).toEqual(['Somebody else changed this line meanwhile. It says “It is dyed” now.', false])
  expect(why({ do: 'take_away', id: 2 }, seen('It is dry'))).toEqual(['Somebody else showed meanwhile that this line works.', false])
  expect(why({ do: 'reword', id: 2, from: 'It is dry', text: 'Dry', stillMet: null }, seen('It is dry'))).toEqual(['Somebody else showed meanwhile that this line works.', true])
  expect(why({ do: 'tick', id: 9 }, seen('It is red'))).toEqual(['This line was taken away meanwhile.', false])
})

/** A store whose server has these lines, and that says yes or `changed`. */
function madeUp(first: readonly DoneMeans[]) {
  let there = first
  const sent: Change[] = []
  let answers: (() => void)[] = []
  let unsaved: Partial<Unsaved>[] = []
  const store = {
    calledNow: (id: string) => id,
    keepsBeside: () => ({ key: -1, is: () => undefined }),
    showsItself: () => () => undefined,
    call: () => Promise.resolve({ done_means: there }),
    unsaved: () => unsaved,
    send: (op: { edit: { changes: Change[] }[] }) => {
      const key = sent.length + 1
      sent.push(op.edit[0]?.changes[0] as Change)
      const isRight = JSON.stringify((sent.at(-1)?.from as { id: number }[]).map(({ id }) => id)) === JSON.stringify(there.map(({ id }) => id))
      const answer = new Promise<number[]>((kept, broken) => {
        answers.push(() => {
          if (isRight) kept([key])
          else {
            unsaved = [{ first: key, state: 'changed', needsYou: true, drop: () => { unsaved = []; return () => undefined } }]
            broken(new Error('Changed'))
          }
        })
      })
      return { key, answer }
    },
  }
  return {
    of: { store: store as unknown as Store, issue: 'TST-1', shown: first, attach: () => Promise.reject(new Error('No file')) } satisfies MeansOf,
    sent,
    become: (now: readonly DoneMeans[]) => (there = now),
    answer: async () => {
      const [now, ...later] = answers
      answers = later
      now?.()
      await new Promise((done) => setTimeout(done))
    },
  }
}
const nothing = () => undefined

test('the second change waits for the first, and is made from what is there then', async () => {
  const { of, sent, become, answer } = madeUp(lines)
  changeMeans(of, { do: 'add', text: 'It is sent', place: 'new line' }, nothing)
  changeMeans(of, { do: 'add', text: 'It is paid', place: 'new line 2' }, nothing)
  await new Promise((done) => setTimeout(done))
  expect(sent).toHaveLength(1)
  become([...lines, line(4, 'It is sent')])
  await answer()
  expect(sent.map(({ to }) => to)).toEqual([
    [{ id: 1 }, { id: 2 }, { id: 3 }, { text: 'It is sent' }],
    [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { text: 'It is paid' }],
  ])
  await answer()
})

test('if an agent added a line right before, the change is made once more, and the line stays', async () => {
  const { of, sent, become, answer } = madeUp(lines)
  become([...lines, line(4, 'From an agent')])
  let isThere = false
  changeMeans(of, { do: 'take_away', id: 1 }, () => { isThere = true })
  await new Promise((done) => setTimeout(done))
  await answer()
  expect(sent.at(-1)?.to).toEqual([{ id: 2 }, { id: 3 }, { id: 4 }])
  expect(isThere).toBe(false)
  await answer()
  expect(isThere).toBe(true)
})

test('a new line notes which lines said the same already, also when it is tried again', async () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: (key: string, value: string) => { kept.set(key, value) }, removeItem: (key: string) => { kept.delete(key) } })
  try {
    const { of, answer } = madeUp(lines)
    changeMeans(of, { do: 'add', text: 'It is dry ', place: 'new line' }, nothing)
    expect(JSON.parse([...kept.values()].join(''))).toMatchObject([{ place: 'new line', words: 'It is dry ', had: [2] }])
    await new Promise((done) => setTimeout(done))
    await answer()
    expect(kept.size).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

test('a line that is moved goes past the one that it was to pass, whatever an agent adds or takes away meanwhile', async () => {
  for (const [change, now, order] of [
    // One came between them, and one above both.
    [{ do: 'move', id: 3, to: 1 }, [line(8, 'New'), line(1, 'It is dyed'), line(9, 'Newer'), line(2, 'It is dry', 5), line(3, 'It is packed')], [8, 1, 9, 3, 2]],
    [{ do: 'move', id: 1, to: 1 }, [line(8, 'New'), line(1, 'It is dyed'), line(9, 'Newer'), line(2, 'It is dry', 5), line(3, 'It is packed')], [8, 9, 2, 1, 3]],
    // One above both went.
    [{ do: 'move', id: 3, to: 1 }, [line(2, 'It is dry', 5), line(3, 'It is packed')], [3, 2]],
    // The one that it was to pass went, so it stands above that already.
    [{ do: 'move', id: 3, to: 1 }, [line(1, 'It is dyed'), line(3, 'It is packed')], [1, 3]],
  ] as const) {
    const { of, sent, become, answer } = madeUp(lines)
    become(now)
    changeMeans(of, change, nothing)
    await new Promise((done) => setTimeout(done))
    await answer()
    await answer()
    expect((sent.at(-1)?.to as { id: number }[]).map(({ id }) => id)).toEqual(order)
    expect(sent).toHaveLength(2)
  }
})
