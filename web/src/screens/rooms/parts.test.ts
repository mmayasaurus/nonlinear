import { afterEach, expect, test } from 'vitest'
import { Listed } from '../../store/listed.ts'
import { callName } from '../../store/calls.ts'
import { Store, type Answered } from '../../store/store.ts'
import type { RoomPage } from '../../wire/RoomPage.ts'
import { roomGoesBy, roomInParts, type Part } from './parts.ts'

const stores: Store[] = []
afterEach(() => { for (const store of stores.splice(0)) store.close() })

async function until(what: string, so: () => boolean) {
  const began = Date.now()
  while (!so()) {
    if (Date.now() - began > 10_000) throw new Error(`waited too long for: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}

test('a new message in a long room asks for the newest part alone, and a change further up still arrives', async () => {
  const server = new Listed([])
  const messages = new Map(Array.from({ length: 1_000 }, (_, i) => [i + 1, `Message ${String(i + 1)}`]))
  server.answers['room_page'] = (op) => {
    const { before, limit } = (op as Part).window.room_page
    const under = before && 'message' in before ? before.message : Infinity
    const all = [...messages].filter(([id]) => id < under).sort(([a], [b]) => b - a)
    return {
      lines: all.slice(0, limit).map(([id, text]) => ({ said: { id: { message: id }, by: 'agent-a', at: id, text, outside: false, answers: null, names: [], files: [] } })),
      more: all.length > limit, unread: null, read_by: [], participants: [], decisions: [],
    }
  }
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')

  // What the screen does: it watches each part that is asked for.
  const read = roomInParts((part) => store.answered(part) as Answered<RoomPage>)
  let [asked, ends] = ['', [] as (() => void)[]]
  const look = (count: number) => {
    const now = read('everyone', store.whichData(), 'everyone', count)
    if (JSON.stringify(now.parts) !== asked) {
      asked = JSON.stringify(now.parts)
      const old = ends
      ends = now.parts.map((part) => store.watch(part, roomGoesBy(part)))
      for (const end of old) end()
    }
    return now
  }
  const texts = () => look(1_000).lines.map(({ said }) => said.text)
  const expected = () => [...messages].sort(([a], [b]) => b - a).map(([, text]) => text)
  /** At least as many as were asked for, and none of them is missing or there twice. */
  const isRight = () => {
    const now = texts()
    return now.length >= 1_000 && JSON.stringify(now) === JSON.stringify(expected().slice(0, now.length))
  }
  const calls = async (change: () => void) => {
    const before = server.sent.length
    change()
    await until('the room as it is now', isRight)
    // Whatever else it might ask for has gone out by then.
    await new Promise((resolve) => setTimeout(resolve, 3))
    expect(isRight()).toBe(true)
    return server.sent.slice(before).filter(({ op }) => callName(op) === 'room_page').length
  }
  expect(look(50).lines).toHaveLength(0)
  await until('the newest messages', () => look(50).lines.length === 50)
  await until('all of them', () => texts().length === 1_000)
  const further = () => look(1_000).lines.find(({ said }) => said.text === 'Message 200')
  const line = further()

  const costs = []
  for (let id = 1_001; id <= 1_120; id++) costs.push(await calls(() => { messages.set(id, `Message ${String(id)}`); server.changePart('rooms', {}) }))
  // About once in fifty the newest part has become too full, and the one below it begins further up.
  expect(costs.filter((one) => one > 1)).toEqual([2, 2])
  // What didn't change is the same object, so nothing draws it again.
  expect(line).toBeDefined()
  expect(further()).toBe(line)

  expect(await calls(() => { messages.set(500, 'Edited'); server.changePart('rooms', {}, [{ message: 500 }]) })).toBe(2)
  await calls(() => { messages.delete(700); server.changePart('trash', {}) })
  await calls(() => { messages.set(700, 'Back again'); server.changePart('trash', {}) })
  // Many at once, as after the Mac has slept.
  await calls(() => { for (let id = 1_121; id <= 1_500; id++) messages.set(id, `Message ${String(id)}`); server.changePart('rooms', {}) })
})
