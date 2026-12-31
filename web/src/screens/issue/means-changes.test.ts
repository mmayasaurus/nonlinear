import { afterEach, expect, test, vi } from 'vitest'
import { Refused } from '../../store/carrier.ts'
import { Listed, row, type Held } from '../../store/listed.ts'
import { Store, type Unsaved } from '../../store/store.ts'
import type { Op } from '../../wire/Op.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { Change } from '../../wire/Change.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import { changeMeans, listWith, Outdated, type MeansOf } from './means-changes.ts'
import type { MeansChange } from './props.ts'
import { sendAgain } from './sent.ts'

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
  expect(why({ do: 'tick', id: 1 }, seen('It is red'))).toEqual(['Someone else changed this requirement to “It is dyed”.', false])
  expect(why({ do: 'take_away', id: 2 }, seen('It is dry'))).toEqual(['Someone else already marked this requirement as met.', false])
  expect(why({ do: 'reword', id: 2, from: 'It is dry', text: 'Dry', stillMet: null }, seen('It is dry'))).toEqual(['Someone else already marked this requirement as met.', true])
  expect(why({ do: 'tick', id: 9 }, seen('It is red'))).toEqual(['This requirement was removed while you were editing.', false])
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
    subscribe: () => () => undefined,
    send: (op: { edit: { changes: Change[] }[] }, then: (events: number[]) => void) => {
      const key = sent.length + 1
      sent.push(op.edit[0]?.changes[0] as Change)
      const isRight = JSON.stringify((sent.at(-1)?.from as { id: number }[]).map(({ id }) => id)) === JSON.stringify(there.map(({ id }) => id))
      const answer = new Promise<number[]>((kept, broken) => {
        answers.push(() => {
          if (isRight) {
            kept([key])
            then([key])
          } else {
            unsaved = [{ first: key, state: 'changed', needsYou: true, drop: () => { unsaved = []; return () => undefined } }]
            broken(new Error('Changed'))
          }
        })
      })
      return { key, answer }
    },
  }
  return {
    of: { store: store as unknown as Store, issue: 'TST-1', shown: first, attach: () => Promise.reject(new Error('No file')), sent: () => undefined } satisfies MeansOf,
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

// ---- With the real store, on a server that says what it did, or doesn't ----

/** Waits for something, and never for a time. */
async function until(what: string, so: () => boolean) {
  const began = Date.now()
  while (!so()) {
    if (Date.now() - began > 4_000) throw new Error(`waited too long for: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}
const stores: Store[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.close()
})
const FAULT = 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.'

/** The issue `id` on a server that has its lines, and that says no as the core does if they aren't
    those that a change names. Each test has an issue of its own: the window remembers what was sent. */
async function aServer(id: string) {
  const server = new Listed([row(id)])
  let there = lines
  const idsOf = (all: JsonValue) => (all as { id?: number }[]).map((one) => one.id).join()
  server.answers['view'] = () => ({ id, done_means: there, links: [], comments: [] })
  server.answers['edit'] = (op: Op) => {
    const { from, to } = (op as { edit: { changes: { from: JsonValue; to: JsonValue }[] }[] }).edit[0]?.changes[0] ?? { from: [], to: [] }
    if (idsOf(from) !== idsOf(there)) {
      const now = there.map(({ id: number, text }) => ({ id: number, text, met: null }))
      throw new Refused(409, { message: 'Somebody else changed the lines first.', detail: { what: id, field: 'done_means', now, changed: { issue: id } }, life: server.life })
    }
    there = (to as { id?: number; text?: string }[]).map((one) => there.find((other) => other.id === one.id) ?? line(Math.max(...there.map((other) => other.id)) + 1, one.text ?? ''))
    server.change(id, {})
    return [server.at]
  }
  server.byHand.add('edit')
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')
  const waiting = async (): Promise<Held> => {
    await until('the change', () => server.held.length > 0)
    return server.held[0] as Held
  }
  return {
    store,
    of: { store, issue: id, shown: lines, attach: () => Promise.reject(new Error('No file')), sent: () => undefined } satisfies MeansOf,
    waiting,
    /** The server runs into a fault, before or after it has saved the change. Gives back the call. */
    fault: async ({ saved }: { saved: boolean }) => {
      const first = await waiting()
      // The window asks again by itself, as the same request, and gets the fault for that.
      if (saved) first.lose({ done: true })
      const held = await waiting()
      expect(held.call).toEqual(first.call)
      held.refuse(500, FAULT)
      await until('the fault', () => store.unsaved().every(({ needsYou }) => needsYou))
      return first.call
    },
    texts: () => there.map(({ text }) => text),
    agentAdds: (text: string) => { there = [...there, line(Math.max(...there.map((other) => other.id)) + 1, text)] },
  }
}
const add = (text: string, place = 'new line'): MeansChange => ({ do: 'add', text, place })
const before = lines.map(({ text }) => text)

test('a fault that came after the line was saved: "Try again" is the same request, and the line is there once', async () => {
  const { store, of, waiting, fault, texts } = await aServer('TST-1')
  const then = vi.fn()
  changeMeans(of, add('It is sent'), then)
  const first = await fault({ saved: true })
  expect(texts()).toEqual([...before, 'It is sent'])
  // Until somebody decides, the window doesn't close over it.
  expect(store.hasUnsaved()).toBe(true)
  expect(then).not.toHaveBeenCalled()
  sendAgain(store, 'TST-1', 'new line')
  const again = await waiting()
  expect(again.call).toEqual(first)
  again.answer()
  await until('the end', () => then.mock.calls.length > 0)
  expect(texts()).toEqual([...before, 'It is sent'])
  expect(then).toHaveBeenCalledExactlyOnceWith([2])
  expect(store.hasUnsaved()).toBe(false)
})

test('a fault that came before: "Try again" saves it, also if an agent has added a line since', async () => {
  for (const [id, isChanged] of [['TST-2', false], ['TST-3', true]] as const) {
    const { store, of, waiting, fault, texts, agentAdds } = await aServer(id)
    const then = vi.fn()
    changeMeans(of, add('It is sent'), then)
    const first = await fault({ saved: false })
    if (isChanged) agentAdds('From an agent')
    sendAgain(store, id, 'new line')
    const again = await waiting()
    expect(again.call).toEqual(first)
    again.answer()
    if (isChanged) {
      // Now it is known that it wasn't done. So it is made anew, from the lines as they are.
      const anew = await waiting()
      expect(anew.call.request_id).not.toBe(first.request_id)
      anew.answer()
    }
    await until('the end', () => then.mock.calls.length > 0)
    expect(texts()).toEqual([...before, ...(isChanged ? ['From an agent'] : []), 'It is sent'])
    expect(then).toHaveBeenCalledOnce()
    expect(store.hasUnsaved()).toBe(false)
  }
})

test('the next change asks for the one before first, if nobody knows whether that was done', async () => {
  const { store, of, waiting, fault, texts } = await aServer('TST-4')
  const [then, next] = [vi.fn(), vi.fn()]
  changeMeans(of, add('It is sent'), then)
  const first = await fault({ saved: true })
  changeMeans(of, add('It is paid', 'new line 2'), next)
  const again = await waiting()
  expect(again.call).toEqual(first)
  again.refuse(500, FAULT)
  await until('the second fault', () => store.unsaved()[0]?.needsYou === true)
  // The words of the first are in no draft of another name, as they are once a newer list takes its place.
  expect(store.unsaved().filter(({ needsYou }) => needsYou)).toHaveLength(1)
  expect(store.allDrafts()).toEqual([])
  sendAgain(store, 'TST-4', 'new line');
  (await waiting()).answer()
  await until('the first', () => then.mock.calls.length > 0)
  const second = await waiting()
  expect(second.call.request_id).not.toBe(first.request_id)
  second.answer()
  await until('the second', () => next.mock.calls.length > 0)
  expect(texts()).toEqual([...before, 'It is sent', 'It is paid'])
  expect([then.mock.calls.length, next.mock.calls.length]).toEqual([1, 1])
})

test('once somebody has let go of one that may be saved, the next one goes', async () => {
  const { store, of, waiting, fault, texts } = await aServer('TST-5')
  const [then, next] = [vi.fn(), vi.fn()]
  changeMeans(of, add('It is sent'), then)
  await fault({ saved: true })
  store.unsaved()[0]?.drop()
  await new Promise((done) => setTimeout(done))
  // Nothing stands there any more that could be tried again.
  sendAgain(store, 'TST-5', 'new line')
  changeMeans({ ...of, shown: [] }, { do: 'take_away', id: 1 }, next);
  (await waiting()).answer()
  await until('the next one', () => next.mock.calls.length > 0)
  expect(texts()).toEqual(['It is dry', 'It is packed', 'It is sent'])
  expect(then).not.toHaveBeenCalled()
})

test('a yes that is too old to say what was done is a yes', async () => {
  for (const [id, isFirst] of [['TST-6', true], ['TST-7', false]] as const) {
    const { store, of, waiting, fault, texts } = await aServer(id)
    const then = vi.fn()
    changeMeans(of, add('It is sent'), then)
    if (isFirst) (await waiting()).lose({ done: true })
    else {
      await fault({ saved: true })
      sendAgain(store, id, 'new line')
    }
    (await waiting()).refuse(409, 'This was done on 1 December.', { done: true })
    await until('the end', () => then.mock.calls.length > 0)
    expect(then).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(store.hasUnsaved()).toBe(false)
    // It is no refusal either, so nothing is there to be tried again.
    sendAgain(store, id, 'new line')
    const next = vi.fn()
    // The page has loaded the lines anew by then.
    changeMeans({ ...of, shown: [] }, add('It is paid', 'new line 2'), next);
    (await waiting()).answer()
    await until('the next one', () => next.mock.calls.length > 0)
    expect(texts()).toEqual([...before, 'It is sent', 'It is paid'])
  }
})

test('other words from the same place don’t push out one that may be saved: that is asked for first', async () => {
  const { store, of, waiting, fault, texts } = await aServer('TST-8')
  const [then, next] = [vi.fn(), vi.fn()]
  const answers: Promise<void>[] = []
  const told = { ...of, sent: (answer: Promise<void>) => { answers.push(answer) } }
  changeMeans(told, add('It is sent'), then)
  const call = await fault({ saved: true })
  // ⌘Z doesn't wait for what nobody knows.
  await expect(answers[0]).rejects.toThrow()
  changeMeans(told, add('It is paid'), next)
  const again = await waiting()
  expect(again.call).toEqual(call)
  again.answer()
  await until('the first', () => then.mock.calls.length > 0);
  (await waiting()).answer()
  await until('the second', () => next.mock.calls.length > 0)
  await answers[1]
  expect(texts()).toEqual([...before, 'It is sent', 'It is paid'])
  expect(store.unsaved()).toEqual([])
})
