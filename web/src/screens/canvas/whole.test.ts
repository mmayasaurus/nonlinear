import { beforeAll, expect, test, vi } from 'vitest'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { Shape } from './sync.ts'

// With the real Excalidraw, and only as much of a page as it asks for while it is loaded.

let toWhole: typeof import('./excalidraw.ts').toWhole
beforeAll(async () => {
  const letters = { font: '', measureText: (text: string) => ({ width: text.length * 10 }) }
  const one = (): unknown => new Proxy(() => undefined, { get: (_, name) => (name === 'getContext' ? () => letters : name === Symbol.toPrimitive ? () => '' : one()), apply: one, construct: () => ({}) })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { createElement: one, documentElement: {}, addEventListener: () => undefined, fonts: new Set(), querySelector: () => null })
  vi.stubGlobal('location', new URL('http://127.0.0.1/'))
  vi.stubGlobal('devicePixelRatio', 1)
  for (const name of ['FontFace', 'Element', 'HTMLElement']) vi.stubGlobal(name, function () { /* only its name is asked for */ })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }))
  ;({ toWhole } = await import('./excalidraw.ts'))
}, 30_000)

const thing = (n: number, body: { id: string } & Record<string, JsonValue>, more: Partial<CanvasThing> = {}): CanvasThing => ({ id: body.id, n, name: '', body, whole: false, by: 'agent-a', change: 1, gone: false, ...more })
const by = (shapes: readonly Shape[], id: string) => shapes.find((shape) => shape.id === id) as unknown as Record<string, unknown>

test('what an agent wrote in short becomes whole shapes, with words and arrows', () => {
  const things = [
    thing(1, { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, label: 'One' }),
    thing(2, { id: 'b', type: 'ellipse', x: 300, y: 0, width: 100, height: 60, text: 'Two' }, { name: 'The second' }),
    thing(3, { id: 'c', type: 'arrow', x: 110, y: 30, width: 180, height: 0, start: '#1', end: 'the second' }),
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
  const moved = thing(1, { ...box, x: 1000 }, { whole: true, change: 2 })
  for (const all of [toWhole([moved], before, []), toWhole([moved, words], [], [])]) {
    expect(all.filter(({ id }) => id === 'w')).toHaveLength(1)
    expect(Number(by(all, 'w')['x'])).toBeGreaterThan(1000)
  }
})

test('a screen takes its parts along, and a deleted one leaves them on the canvas', async () => {
  const { change, copy, takeAway } = await import('./excalidraw.ts')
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
  all = all.slice(0, 5)
  takeAway(api, 'screen')
  expect(all.map(({ isDeleted }) => isDeleted)).toEqual([true, false, false, false, false])
  expect(by(all, 'box')['frameId']).toBeNull()
  takeAway(api, 'box')
  expect(all.map(({ isDeleted }) => isDeleted)).toEqual([true, true, true, false, false])
})
