import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CanvasServer } from '../../gallery/canvas-server.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import { Sync, type Board, type Shape } from './sync.ts'

// Whatever goes wrong here loses what somebody drew, and nobody sees it happen.

/** A drawing without Excalidraw. As there, a hand changes shapes in place and counts their versions up. */
class Paper implements Board {
  all: Shape[] = []
  hand: 'hand' | 'words' | null = null
  shapes = () => this.all
  busy = () => this.hand
  put = (news: readonly Shape[]) => {
    const by = new Map(news.map((shape) => [shape.id, shape]))
    this.all = [...this.all.map((shape) => by.get(shape.id) ?? shape), ...news.filter(({ id }) => !this.all.some((one) => one.id === id))]
  }
  whole = (things: readonly CanvasThing[]) => things.map(({ id, body }) => ({ index: null, version: 1, versionNonce: 0, isDeleted: false, ...(body as object), id }) as unknown as Shape)
  /** Undone by `NEVER`: only what a hand did comes back. */
  draw(id: string, more: Record<string, unknown>) {
    const was = this.all.find((one) => one.id === id)
    const now = { type: 'rectangle', x: 0, y: 0, index: null, version: 0, versionNonce: 0, isDeleted: false, ...was, ...more, id } as unknown as Shape
    this.put([{ ...now, version: now.version + 1, versionNonce: Math.random() }])
  }
  x = (id: string) => this.all.find((one) => one.id === id && !one.isDeleted)?.['x']
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
const settled = () => vi.runAllTimersAsync()
function open(server: CanvasServer) {
  const paper = new Paper()
  const overtook: Overtaken[] = []
  const sync = new Sync(7, server, { drawn: () => undefined, overtook: (things) => { overtook.push(...things) } })
  const first = server.view()
  sync.open(paper, first.things, first.canvas.change)
  const hear = () => { const now = server.view(first.canvas.change); sync.take(now.things, now.canvas.change) }
  return { paper, sync, overtook, hear, draw: (id: string, more: Record<string, unknown>) => { paper.draw(id, more); sync.changed() } }
}

test('an agent changes what is under the hand: nothing jumps, the hand wins, and it is said', async () => {
  const server = new CanvasServer('A', () => undefined)
  server.save('agent-a', 0, '', [{ add: { type: 'rectangle', id: 'a', x: 1 } }, { add: { type: 'rectangle', id: 'b', x: 1 } }])
  const { paper, sync, overtook, hear } = open(server)
  // Excalidraw counts every step of a drag, so the version here is far ahead of the server's.
  paper.hand = 'hand'
  for (let i = 0; i < 40; i++) paper.draw('a', { x: 100 + i })
  sync.changed()
  server.save('agent-a', 1, '', [{ change: { thing: 'a', to: { x: 5 } } }, { change: { thing: 'b', to: { x: 6 } } }])
  hear()
  expect([paper.x('a'), paper.x('b'), server.draws.length]).toEqual([139, 1, 0])
  paper.hand = null
  sync.changed()
  await settled()
  hear()
  expect([paper.x('a'), paper.x('b'), server.things.get('a')?.body]).toMatchObject([139, 6, { x: 139 }])
  expect(overtook.map(({ by }) => by)).toEqual(['agent-a'])
  // The server's version is a small number. By that, an agent's next change would look older and be lost.
  server.save('agent-a', server.row.change, '', [{ change: { thing: 'a', to: { x: 7 } } }])
  hear()
  await settled()
  expect([paper.x('a'), server.draws.length, sync.state().unsaved]).toEqual([7, 1, 0])

  // The Mac can ask to close before the hand lets go. No unmount follows a "done" answer.
  paper.hand = 'hand'
  paper.draw('a', { x: 8 })
  sync.changed()
  sync.flush()
  expect(sync.state().unsaved).toBe(1)
  await settled()
  expect(server.things.get('a')?.body).toMatchObject({ x: 8 })
  paper.hand = null

  // The drag keeps its place, but the server kept the newer HTML. Copy needs that mark now.
  const mark = (id: number) => ({ screen: { id, version: id } })
  paper.draw('screen', { type: 'frame', x: 30, customData: mark(1) })
  const saved = server.save('owner', server.row.change, '', [{ whole: { id: 'screen', type: 'frame', x: 30, customData: mark(2) } }])
  vi.spyOn(server, 'draw').mockResolvedValueOnce({ ...saved, corrected: server.view(saved.change - 1).things })
  sync.changed()
  await settled()
  expect(paper.shapes().find(({ id }) => id === 'screen')).toMatchObject({ x: 30, customData: mark(2) })
})

test('typing stays unsaved through another change until the window flushes it', async () => {
  const server = new CanvasServer('A', () => undefined)
  server.save('agent-a', 0, '', [{ add: { type: 'text', id: 'a', text: 'Before' } }])
  const { paper, sync, hear, draw } = open(server)
  paper.hand = 'words'
  draw('a', { text: 'After' })
  server.save('agent-a', 1, '', [{ add: { type: 'rectangle', id: 'b', x: 20 } }])
  hear()
  expect(sync.state().unsaved).toBe(1)
  sync.flush()
  expect(server.draws).toHaveLength(1)
  await settled()
  expect(server.things.get('a')?.body).toMatchObject({ text: 'After' })
  expect([paper.x('b'), sync.state().unsaved]).toEqual([20, 0])
  // The summary goes in the same request as the drawing. A split pair breaks the request.
  const words = 'x'.repeat(58) + '😀 more'
  draw('a', { text: words })
  await settled()
  expect(server.draws.at(-1)?.say).not.toMatch(/[\ud800-\udfff]/u)
  expect(server.things.get('a')?.body).toMatchObject({ text: words })
})

test('what is drawn while the server is away, or says no, is saved later, also after the page was left', async () => {
  const server = new CanvasServer('A', () => undefined)
  const one = open(server)
  server.hold(true)
  one.draw('a', { x: 1 })
  one.draw('b', { x: 2 })
  // Another window can move the canvas to Trash in the middle of a drag.
  one.paper.hand = 'hand'
  one.draw('a', { x: 3 })
  one.sync.close(one.paper)
  expect(one.sync.state().unsaved).toBe(2)
  // Somebody comes back to the canvas before it is saved: it is all there.
  const paper = new Paper()
  one.sync.open(paper, server.view().things, server.row.change)
  expect([paper.x('a'), paper.x('b')]).toEqual([3, 2])
  server.hold(false)
  await settled()
  await settled()
  expect([...server.things.values()].map(({ body }) => (body as { x: number }).x)).toEqual([3, 2])
  // The refusal comes before the live update for the last successful save.
  server.says = 'No.'
  paper.draw('b', { isDeleted: true })
  one.sync.changed()
  await settled()
  expect(one.sync.state()).toEqual({ unsaved: 1, refused: 'No.' })
  const undo = one.sync.drop()
  expect(one.sync.state()).toEqual({ unsaved: 0, refused: null })
  expect(paper.x('b')).toBe(2)
  undo()
  expect(paper.x('b')).toBeUndefined()
  server.says = null
  one.sync.again()
  await settled()
  expect(server.things.get('b')?.gone).toBe(true)
  expect(one.sync.state()).toEqual({ unsaved: 0, refused: null })
  // An agent deletes what somebody was about to delete, while the canvas is closed. That stops nothing.
  server.says = 'No.'
  paper.draw('a', { isDeleted: true })
  one.sync.changed()
  await settled()
  one.sync.close(paper)
  server.says = null
  server.save('agent-a', server.row.change, '', [{ remove: { thing: 'a' } }])
  const again = new Paper()
  one.sync.open(again, server.view().things, server.row.change)
  expect(one.sync.things()).toEqual([])
  expect(one.sync.state()).toEqual({ unsaved: 0, refused: null })
  again.draw('c', { x: 9 })
  one.sync.changed()
  await settled()
  expect([one.sync.state(), server.things.get('c')?.gone]).toEqual([{ unsaved: 0, refused: null }, false])
})

test('a name that is still on its way is taken: the next screen comes without it, and nothing is refused', async () => {
  const server = new CanvasServer('A', () => undefined)
  const { paper, sync, draw } = open(server)
  draw('a', { type: 'frame', name: 'Phone' })
  draw('b', { type: 'frame', name: 'phone' })
  paper.draw('c', { type: 'frame', name: 'Café' })
  draw('d', { type: 'frame', name: 'Cafe\u0301' })
  const placed = sync.saved().then(() => server.things.size)
  await settled()
  expect(await placed).toBe(4)
  expect(sync.state()).toEqual({ unsaved: 0, refused: null })
  expect([...server.things.values()].map(({ name }) => name)).toEqual(['Phone', '', 'Café', ''])
})

test('a pick names the change that saved what was just drawn, also before the news of it arrive', async () => {
  const server = new CanvasServer('A', () => undefined)
  const { draw, sync, hear } = open(server)
  draw('a', { x: 1 })
  const change = sync.savedAs()
  await settled()
  // While somebody still writes why they pick it, an agent draws on.
  server.save('agent-a', server.row.change, '', [{ add: { type: 'rectangle', id: 'b', x: 1 } }])
  hear()
  expect([await change, sync.seen()]).toEqual([1, 2])
  draw('a', { x: 2 })
  await settled()
  expect([await sync.savedAs(), sync.seen()]).toEqual([3, 2])
})

test('deleting a new shape before its first save is refused leaves the other shapes free to save', async () => {
  const server = new CanvasServer('A', () => undefined)
  const { draw, sync } = open(server)
  server.says = 'No.'
  draw('a', { x: 1 })
  draw('a', { isDeleted: true })
  draw('b', { x: 2 })
  await settled()
  server.says = null
  sync.again()
  await settled()
  expect(sync.state()).toEqual({ unsaved: 0, refused: null })
  expect([...server.things.keys()]).toEqual(['b'])
})

test('two windows and an agent change the same things at once, and all end up the same', async () => {
  const server = new CanvasServer('A', () => undefined)
  const windows = [open(server), open(server)]
  let seed = 7
  const chance = (most: number) => { seed = (seed * 48271) % 2147483647; return seed % most }
  for (let i = 0; i < 400; i++) {
    const id = `t${String(chance(20))}`
    const its = windows[chance(3)]
    if (its) {
      if (chance(4) === 0) its.paper.hand = its.paper.hand === null ? 'hand' : null
      its.draw(id, { x: i, isDeleted: chance(9) === 0 })
    } else {
      const old = server.things.get(id)
      if (!old) server.save('agent-a', server.row.change, '', [{ add: { type: 'rectangle', id, x: i } }])
      else if (!old.gone) server.save('agent-a', server.row.change, '', [chance(5) === 0 ? { remove: { thing: id } } : { change: { thing: id, to: { x: i } } }])
    }
    if (chance(3) === 0) windows[chance(2)]?.hear()
    if (chance(5) === 0) await vi.advanceTimersByTimeAsync(chance(30))
  }
  for (const { paper, sync } of windows) {
    paper.hand = null
    sync.changed()
  }
  for (let i = 0; i < 6; i++) {
    await settled()
    for (const { hear } of windows) hear()
  }
  const there = Object.fromEntries([...server.things.values()].filter(({ gone }) => !gone).map(({ id, body }) => [id, (body as { x: number }).x]))
  for (const { paper, sync } of windows) {
    expect(sync.state()).toEqual({ unsaved: 0, refused: null })
    expect(Object.fromEntries(paper.all.filter(({ isDeleted }) => !isDeleted).map(({ id }) => [id, paper.x(id)]))).toEqual(there)
  }
  expect(Object.keys(there).length).toBeGreaterThan(5)
})
