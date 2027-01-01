import { beforeAll, expect, test, vi } from 'vitest'
import type { Store } from '../../store/store.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasWants } from '../../wire/CanvasWants.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { screenKey, targetsOf } from './called.ts'
import { answerTo } from './for-agents.tsx'
import { inFrame } from './frames.ts'
import { Sync, type Shape } from './sync.ts'
import { partsOf } from './take.tsx'
import { insideOf, nameOf } from './said.ts'

// With the real Excalidraw, and only as much of a page as it asks for while it is loaded.

let toWhole: typeof import('./excalidraw.ts').toWhole
let near: typeof import('./excalidraw.ts').near
beforeAll(async () => {
  const letters = { font: '', measureText: (text: string) => ({ width: text.length * 10 }) }
  const one = (): unknown => new Proxy(() => undefined, { get: (_, name) => (name === 'getContext' ? () => letters : name === Symbol.toPrimitive ? () => '' : one()), apply: one, construct: () => ({}) })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { body: one(), createElement: one, documentElement: {}, addEventListener: () => undefined, fonts: new Set(), querySelector: () => null })
  vi.stubGlobal('location', new URL('http://127.0.0.1/'))
  vi.stubGlobal('devicePixelRatio', 1)
  for (const name of ['FontFace', 'Element', 'HTMLElement']) vi.stubGlobal(name, function () { /* only its name is asked for */ })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }))
  ;({ near, toWhole } = await import('./excalidraw.ts'))
}, 30_000)

const thing = (n: number, body: { id: string } & Record<string, JsonValue>, more: Partial<CanvasThing> = {}): CanvasThing => ({ id: body.id, n, name: '', body, whole: false, by: 'agent-a', change: 1, gone: false, ...more })
const by = (shapes: readonly Shape[], id: string) => shapes.find((shape) => shape.id === id) as unknown as Record<string, unknown>

test('Play only knows unique, filled local screens, never an address or a duplicate', () => {
  const screen = { html: 1, version: 1, by: 'agent-a', waits_for: null }
  const one = thing(1, { id: 'one' }, { name: 'First', screen })
  const next = thing(2, { id: 'two' }, { name: 'Quiet hours', screen })
  const targets = targetsOf([one, next, { ...next, name: 'QUIET  HOURS', n: 3 }, { ...one, gone: true }, { ...one, name: 'Waiting', screen: { ...screen, html: null } }, { ...one, name: 'javascript:no()' }])
  expect(targets.get(screenKey('first'))).toBe(one)
  expect(targets.get(screenKey('Quiet hours'))).toBeNull()
  expect(targets.size).toBe(2)
})

test('what an agent wrote in short becomes whole shapes, with words and arrows', () => {
  const things = [
    thing(1, { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, label: 'One' }),
    thing(2, { id: 'b', type: 'ellipse', x: 300, y: 0, width: 100, height: 60, text: 'Two' }, { name: 'The second' }),
    thing(3, { id: 'c', type: 'arrow', x: 110, y: 30, width: 180, height: 0, start: '#1', end: 'the   second' }),
    thing(4, { id: 'd', type: 'frame', x: -20, y: -20, width: 500, height: 200, customData: { screen: { id: 7, version: 2 } } }, { name: 'All' }),
  ]
  const all = toWhole(things, [], things)
  expect(all.map(({ id, type }) => `${id} ${type}`).sort()).toEqual(['a rectangle', 'a:label text', 'b ellipse', 'b:label text', 'c arrow', 'd frame'])
  expect(by(all, 'a:label')).toMatchObject({ text: 'One', containerId: 'a' })
  expect(by(all, 'c')).toMatchObject({ startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } })
  expect(by(all, 'd')).toMatchObject({ name: 'All', width: 500, customData: { screen: { id: 7, version: 2 } } })
  // The same each time: else a shape would look another way in each window.
  expect(by(toWhole(things, [], things), 'a')['seed']).toBe(by(all, 'a')['seed'])
})

test('an area has all that lies in it, whichever way it was drawn', () => {
  const things = [
    thing(1, { id: 'left', type: 'arrow', x: 600, y: 200, width: 400, height: 0, points: [[0, 0], [-400, 0]] }),
    thing(2, { id: 'turned', type: 'rectangle', x: 0, y: 0, width: 100, height: 20, angle: Math.PI / 2 }),
  ]
  const all = toWhole(things, [], things)
  const inside = (x: number, y: number, w: number, h: number) => near(all, { x, y, w, h }).map(({ id }) => id)
  expect(inside(250, 150, 200, 100)).toEqual(['left'])
  expect(inside(700, 150, 200, 100)).toEqual([])
  expect(inside(250, 200, 200, 100)).toEqual(['left'])
  expect(inside(45, 50, 10, 5)).toEqual(['turned'])
})

test('an agent moves a box that was drawn by hand: its words go along, also after a new start', () => {
  const box = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, boundElements: [{ type: 'text', id: 'w' }] }
  const words = thing(2, { id: 'w', type: 'text', x: 30, y: 17, width: 40, height: 25, text: 'Four', originalText: 'Four', fontSize: 20, fontFamily: 5, containerId: 'a' }, { whole: true })
  const before = toWhole([thing(1, box, { whole: true }), words], [], [])
  expect(by(before, 'w')).toMatchObject({ x: 30 })
  expect(by(toWhole([words], [], [words]), 'w')).toMatchObject({ text: 'Four', containerId: null })
  const renamed = thing(1, { ...box, label: 'New' }, { whole: true, change: 2 })
  for (const all of [toWhole([renamed], before, []), toWhole([renamed, words], [], [])]) {
    expect(all.filter(({ type }) => type === 'text')).toMatchObject([{ id: 'w', text: 'New', containerId: 'a' }])
    expect(by(all, 'a')['boundElements']).toEqual([{ type: 'text', id: 'w' }])
  }
  // A live update replaces only the shapes it returns. Clearing the words must remove the old text too.
  const cleared = thing(1, { ...box, label: '' }, { whole: true, change: 3 })
  expect(by(toWhole([cleared], before, []), 'w')).toMatchObject({ isDeleted: true })
  expect(toWhole([cleared, words], [], []).some((shape) => shape.id === 'w' && !shape.isDeleted)).toBe(false)
  // The preview and the list should agree with the drawing, including after another edit to the text.
  expect(insideOf([renamed, words]).get('a')).toBe('New')
  expect(nameOf(cleared, insideOf([words, cleared]).get('a')).isNamed).toBe(false)
  expect(nameOf(renamed, insideOf([renamed, { ...words, change: 4 }]).get('a')).name).toBe('“Four”')
  const moved = thing(1, { ...box, x: 1000 }, { whole: true, change: 2 })
  for (const all of [toWhole([moved], before, []), toWhole([moved, words], [], [])]) {
    expect(all.filter(({ id }) => id === 'w')).toHaveLength(1)
    expect(Number(by(all, 'w')['x'])).toBeGreaterThan(1000)
  }
})

test('a screen can have the ID of a choice without becoming the whole canvas or the selection', () => {
  const screens = ['all', 'selected', 'other'].map((id, n) => thing(n + 1, { id, type: 'frame' }))
  const parts = partsOf(screens, screens.slice(2), insideOf(screens))
  expect(new Set(parts.map(({ id }) => id)).size).toBe(parts.length)
})

test('the words of a box fit in a saved ID and never take the place of another shape', async () => {
  const long = 'x'.repeat(256)
  const things = [
    thing(1, { id: 'a', type: 'rectangle', label: 'One' }),
    thing(2, { id: 'a:label', type: 'ellipse' }),
    thing(3, { id: long, type: 'rectangle', label: 'Two' }),
  ]
  const shapes = toWhole(things, [], things)
  expect(by(shapes, 'a:label')['type']).toBe('ellipse')
  expect(new Set(shapes.map(({ id }) => id)).size).toBe(5)
  expect(shapes.every(({ id }) => new TextEncoder().encode(id).length <= 256)).toBe(true)

  const { boardOf } = await import('./excalidraw.ts')
  let all: readonly Shape[] = []
  const board = boardOf({
    getSceneElementsIncludingDeleted: () => all, getAppState: () => ({}),
    updateScene: ({ elements }: { elements: readonly Shape[] }) => { all = elements },
  } as unknown as Parameters<typeof boardOf>[0])
  const sync = new Sync(1, { draw: vi.fn() }, { drawn: vi.fn(), overtook: vi.fn() })
  sync.open(board, things.slice(0, 1), 1)
  sync.take(things.slice(1), 2)
  expect(by(all, 'a:label')['type']).toBe('ellipse')
  expect(all.find(({ containerId }) => containerId === 'a')).toMatchObject({ text: 'One' })
  sync.take([thing(1, { id: 'a', type: 'rectangle' }, { change: 3, gone: true })], 3)
  expect(by(all, 'a:label')['isDeleted']).toBe(false)
  expect(all.find(({ containerId }) => containerId === 'a')?.isDeleted).toBe(true)
})

test('a screen takes its parts along, and a deleted one leaves them on the canvas', async () => {
  const { change, copy, takeAway, tidy } = await import('./excalidraw.ts')
  const one = (id: string, more: Record<string, unknown>) => ({ id, type: 'rectangle', x: 10, y: 10, version: 1, versionNonce: 1, isDeleted: false, index: null, ...more })
  let all: readonly Shape[] = [
    one('screen', { type: 'frame', x: 0, width: 200, height: 200 }), one('box', { frameId: 'screen' }),
    one('words', { type: 'text', containerId: 'box' }), one('beside', { x: 500 }),
    // An agent only says where it is.
    one('drawn', { width: 50, height: 50 }),
  ]
  const api = { getSceneElementsIncludingDeleted: () => all, getSceneElements: () => all, updateScene: ({ elements }: { elements: readonly Shape[] }) => { all = elements } } as unknown as Parameters<typeof change>[0]
  change(api, ['screen'], (shape) => ({ x: Number(shape['x']) + 5 }))
  expect(all.map((shape) => shape['x'])).toEqual([5, 15, 15, 500, 15])
  copy(api, 'screen')
  const copied = all.slice(5)
  expect(copied.map((shape) => shape['x'])).toEqual([29, 39, 39, 39])
  expect(copied.filter((shape) => shape['frameId'] === copied[0]?.id)).toHaveLength(3)
  // The lower screen was stacked between the two above, and is wider than either.
  all = [...copied, one('lower', { type: 'frame', x: 60, y: 250, width: 500, height: 90 }), ...all.slice(0, 5)]
  const fixed = one('ordinary', { type: 'frame', x: 310, y: 80, width: 120, height: 140 })
  all = [...all, fixed]
  tidy(api, new Set(['screen', 'lower', ...copied.slice(0, 1).map(({ id }) => id)]))
  expect(by(all, 'ordinary')).toBe(fixed)
  expect(by(all, 'lower')).toMatchObject({ x: 5, y: 360 })
  expect(all.map((shape) => shape['x'])).toEqual([510, 520, 520, 520, 5, 5, 15, 15, 500, 15, 310])
  all = all.slice(5, -1)
  takeAway(api, 'screen')
  expect(all.map(({ isDeleted }) => isDeleted)).toEqual([true, false, false, false, false])
  expect(by(all, 'box')['frameId']).toBeNull()
  takeAway(api, 'box')
  expect(all.map(({ isDeleted }) => isDeleted)).toEqual([true, true, true, false, false])
})

test('a question that nobody waits for anymore stops its work and lets the next one in', async () => {
  const things = [1, 2].map((n) => thing(n, { id: `s${String(n)}`, type: 'frame', x: n * 500, y: 0, width: 390, height: 844 }, { screen: { version: 1, html: n, parts: 0, by: 'agent-a', waits_for: null } as unknown as NonNullable<CanvasThing['screen']> }))
  // None of these frames ever loads, as with a screen that takes very long.
  const questions: CanvasWants[] = [{ picture: { thing: null, area: null, large: false } }, { check: { thing: 1, after: 0 } }]
  for (const wants of questions) {
    const pages: unknown[] = []
    const call = (op: object) => {
      if ('canvas' in op) return Promise.resolve({ canvas: { change: 1 }, things, changes: [] })
      pages.push(op)
      return Promise.resolve({ html: '<p>Slow</p>', version: 1, parts: [], versions: [] })
    }
    const over = new AbortController()
    const answer = answerTo({ call } as unknown as Store, { id: 'a', canvas: 1, wants, look: null }, over.signal)
    await vi.waitFor(() => { expect(pages).toHaveLength(1) })
    await new Promise((done) => { setTimeout(done, 20) })
    over.abort()
    await expect(answer).rejects.toThrow()
    // The second screen of the picture isn't even asked for.
    expect(pages).toHaveLength(1)
    const next = new AbortController()
    const began = vi.spyOn(document, 'createElement')
    const after = inFrame('', '', false, 1, 1, next.signal, () => undefined)
    await vi.waitFor(() => { expect(began).toHaveBeenCalledWith('iframe') })
    next.abort()
    await expect(after).rejects.toThrow()
    began.mockRestore()
  }
})
