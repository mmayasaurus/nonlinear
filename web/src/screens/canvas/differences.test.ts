import { expect, test } from 'vitest'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { partsLeftOut, screenDifferences, thingDifferences, toRestore, type Page } from './differences.ts'
import { Looked, restOf } from './drawn.ts'
import { versionMarks, versionSaid, withMark } from './versions.ts'

const at = { x: 0, y: 0, w: 0, h: 0 }
interface Node { words?: string; size?: [number, number]; at?: [number, number]; style?: Record<string, string>; children?: Node[]; svg?: string }
/** As a browser answers: by the name in CSS, and with nothing for what isn't set here. */
const asked = (style: Record<string, string>) => ({ ...style, getPropertyValue: (name: string) => style[name.replace(/-(\w)/gu, (_, letter: string) => letter.toUpperCase())] ?? '' })
const usual = { color: 'black', fontSize: '16px', fontWeight: '400', fontFamily: 'serif', backgroundColor: 'white', backgroundImage: 'none', borderTopLeftRadius: '0px', borderTopWidth: '0px', borderTopStyle: 'none', borderTopColor: 'black', boxShadow: 'none' }
/** As much of a page as is read of one. Nothing lays anything out here, so each says how big it is. */
function page(children: Node[], parts: Partial<ScreenPart>[], beside?: (string | null)[]): Page {
  const element = ({ words = '', size: [width, height] = [100, 20], at: [x, y] = [0, 0], style, children: inside = [], svg }: Node): object => ({
    localName: svg === undefined ? 'div' : 'svg', attributes: [], ...(svg !== undefined && { children: [{ nodeType: 1, localName: 'path', childNodes: [], attributes: [{ name: 'd', value: svg }], style: asked({ fill: 'red', strokeWidth: '0px' }) }] }),
    ...(svg === undefined && { children: inside.map(element) }), childNodes: words === '' ? [] : [{ nodeType: 3, nodeValue: words }], getAttribute: () => null,
    getBoundingClientRect: () => ({ x, y, width, height }), style: asked({ ...usual, ...style }),
  })
  const doc = { body: element({ children }), documentElement: { clientWidth: 390 }, defaultView: { getComputedStyle: (one: { style: object }, which?: string) => (which === undefined ? one.style : asked({})) } }
  const all = parts.map((part) => ({ name: null, id: null, role: 'button', text: '', path: '', at, hidden: false, ...part }))
  return { doc: doc as unknown as Document, view: { thing: 1, name: 'Big', change: 1, version: 1, html: '', parts: all, versions: [], ...(beside && { beside }) } }
}

test('what was added, moved, reworded, resized or taken away is said once, at the outermost part', () => {
  const before = page(
    [{ size: [300, 90], children: [{ words: 'All replies' }, { words: 'Save' }] }, { words: 'Open the app' }, { words: 'one' }, { words: 'two' }],
    [{ path: '0', role: 'section' }, { path: '0/0', role: 'text', text: 'All replies' }, { path: '0/1', text: 'Save' }, { path: '1', role: 'link', text: 'Open the app' }, { path: '2', role: 'text', text: 'one' }, { path: '3', role: 'text', text: 'two' }],
  )
  const after = page(
    [{ size: [300, 130], children: [{ words: 'Replies to you' }, { words: 'Save changes', size: [100, 50], style: { borderTopLeftRadius: '12px' } }] }, { words: 'two' }, { words: 'one' }, { children: [{ words: '8 min ago' }] }],
    [{ path: '0', role: 'section' }, { path: '0/0', role: 'text', text: 'Replies to you' }, { path: '0/1', text: 'Save changes' }, { path: '1', role: 'text', text: 'two' }, { path: '2', role: 'text', text: 'one' }, { path: '3', role: 'box', name: 'since' }, { path: '3/0', role: 'text', text: '8 min ago' }],
    ['0', '0/0', '0/1', '3', '2', null, null],
  )
  expect(screenDifferences(before, after).map(({ says }) => says)).toEqual([
    '“All replies” became “Replies to you”.',
    'Button “Save”: taller, rounder corners, now reads “Save changes”.',
    'Text “one”: moved.',
    'New: area since.',
    'Removed: link “Open the app”.',
  ])
  expect(screenDifferences(before, { ...before, view: { ...before.view, beside: before.view.parts.map(({ path }) => path) } })).toEqual([])
})

test('a part that went somewhere else is a difference, and what went along with its box or only grew isn’t', () => {
  const parts = [{ path: '0', role: 'section', name: 'card' }, { path: '0/0', name: 'save', text: 'Save' }, { path: '1', name: 'skip', text: 'Skip' }]
  const at = (card: [number, number], save: [number, number], size: [number, number] = [100, 20]) =>
    [{ at: card, size: [300, 90], children: [{ at: save, size, words: 'Save' }] }, { at: [0, 400], words: 'Skip' }] satisfies Node[]
  const before = page(at([0, 0], [20, 20]), parts)
  const says = (now: Node[]) => screenDifferences(before, page(now, parts, ['0', '0/0', '1'])).map((one) => one.says)
  expect(says(at([0, 0], [150, 20]))).toEqual(['Button “Save”: moved.'])
  expect(says(at([0, 50], [20, 70]))).toEqual(['Area card: moved.'])
  // It is still there, but nobody sees it.
  const [card, skip] = at([0, 0], [20, 20])
  expect([{ visibility: 'hidden' }, { opacity: '0' }].map((style) => says([card, { ...skip, style }] as Node[]))).toEqual([['Button “Skip”: now hidden.'], ['Button “Skip”: now hidden.']])
  // It got wider around its middle.
  expect(says(at([0, 0], [10, 20], [120, 20]))).toEqual(['Button “Save”: wider.'])
})

test('nobody claims that nothing changed where something is drawn in another way', () => {
  const clock = [{ path: '0', role: 'picture', name: 'clock' }]
  const says = (svg: string, style = {}) => screenDifferences(page([{ svg: 'M0 0h9' }], clock), page([{ svg, style }], clock, ['0'])).map((one) => one.says)
  expect(says('M0 0v9')).toEqual(['Picture clock may have changed.'])
  expect(says('M0 0h9', { filter: 'blur(2px)' })).toEqual(['Picture clock may have changed.'])
  expect(says('M0 0v9', { borderLeftWidth: '1px', borderLeftStyle: 'solid', borderLeftColor: 'red' })).toEqual(['Picture clock: a new border.'])
  expect(says('M0 0h9', { borderLeftWidth: '0px', borderLeftStyle: 'solid', borderLeftColor: 'red' })).toEqual([])
})

test('a picture in which each piece uses the next one twice is compared once for each piece', () => {
  const [height, view] = [60, { getComputedStyle: (one: { style?: object }) => one.style ?? asked({}) }]
  /** As an SVG with sixty pieces: to follow each use would take longer than anybody lives. */
  const picture = (last: string) => {
    const ids = new Map<string, object>()
    const ownerDocument = { defaultView: view, getElementById: (id: string) => ids.get(id) ?? null }
    const element = (localName: string, attributes: Record<string, string>, children: object[] = []) =>
      ({ nodeType: 1, localName, ownerDocument, children, childNodes: children, attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })), getAttribute: (name: string) => attributes[name] ?? null, parentElement: null, style: asked({ fill: 'red' }) })
    for (let i = 1; i <= height; i++) ids.set(`p${String(i)}`, element('g', {}, i === height ? [element('path', { d: last })] : [0, 1].map(() => element('use', { href: `#p${String(i + 1)}` }))))
    return element('svg', {}, [element('use', { href: '#p1' })]) as unknown as Element
  }
  const isSame = (one: string, other: string) => {
    const looked = new Looked()
    const [was, is] = [one, other].map((last) => restOf(picture(last), new Set(), view as unknown as Window, looked).looks)
    return was !== undefined && is !== undefined && looked.isSame(was, is, 'black', 'black')
  }
  expect([isSame('M0 0h9', 'M0 0h9'), isSame('M0 0h9', 'M0 0v9')]).toEqual([true, false])
})

test('a list of parts that ends before its screen does says how much was compared', () => {
  const short = { ...page([], Array.from({ length: 400 }, (_, i) => ({ path: String(i) }))).view, more_parts: true }
  expect(partsLeftOut({ ...short, more_parts: false })).toBeUndefined()
  expect(partsLeftOut(page([], [{ path: '0' }]).view, short)).toBe('Only the first 400 parts of this screen were compared.')
})

const thing = (n: number, change: number, body: object, name = ''): CanvasThing => ({ id: `s${String(n)}`, n, name, body: body as CanvasThing['body'], whole: true, by: 'owner', change, gone: false })

test('two states of a canvas name each thing once, and the words in a box with the box', () => {
  const box = { type: 'rectangle', x: 0, y: 0, width: 90, height: 40 }
  const words = (text: string) => ({ type: 'text', text, containerId: 's1', x: 5, y: 5 })
  const before = [thing(1, 1, box), thing(2, 1, words('yes')), thing(3, 1, { ...box, type: 'ellipse' }, 'Sun'), thing(4, 1, box, 'Same')]
  const after = [thing(1, 1, box), thing(2, 2, words('no')), thing(4, 1, box, 'Same'), thing(5, 2, box, 'Extra')]
  expect(thingDifferences(before, after).map(({ says }) => says)).toEqual(['Box “yes”: now reads “no”.', 'New: box Extra.', 'Removed: circle Sun.'])
})

test('what lies on top is a difference only where something lies below it', () => {
  const at = (n: number, change: number, x: number, index: string) => thing(n, change, { type: 'rectangle', x, y: 0, width: 50, height: 50, index }, ['', 'Low', 'High', 'Alone'][n])
  const before = [at(1, 1, 0, 'a1'), at(2, 1, 20, 'a2'), at(3, 1, 200, 'a3')]
  const says = (after: CanvasThing[]) => thingDifferences(before, after).map((one) => one.says)
  expect(says([at(1, 2, 0, 'a1V'), at(2, 2, 20, 'a2V'), at(3, 2, 200, 'a0')])).toEqual([])
  expect(says([at(1, 2, 0, 'a4'), at(2, 1, 20, 'a2'), at(3, 1, 200, 'a3')])).toEqual(['Box Low: brought forward or sent back.'])
})

test('what comes back with an earlier canvas is what the core puts back, also when only a label looks different', () => {
  const box = { type: 'rectangle', x: 0, y: 0, width: 90, height: 40, version: 1 }
  const words = { type: 'text', text: 'yes', containerId: 's1', x: 5, y: 5, fontSize: 20, strokeColor: '#111111', version: 1 }
  const before = [thing(1, 1, box), thing(2, 1, words), thing(3, 1, box, 'Plan')]
  const says = (after: CanvasThing[]) => toRestore(before, after).map((row) => row.says)
  const since = (body: object) => [thing(1, 1, box), thing(2, 2, { ...words, ...body, version: 2 }), thing(3, 1, box, 'Plan'), thing(4, 2, box, 'Extra')]
  expect(says(since({ strokeColor: '#ff0000' }))).toEqual(['Box “yes”: label color changed.'])
  expect(says(since({ fontSize: 36 }))).toEqual(['Box “yes”: label font size changed.'])
  // Saved again, and as it was: there is nothing to put back.
  expect(says(since({}))).toEqual([])
})

test('a name or a star of a version leaves everything else in the shape alone', () => {
  const custom = withMark({ screen: { id: 4 }, dark: true }, 2, { name: ' Before the move ', star: true })
  expect(custom).toEqual({ screen: { id: 4 }, dark: true, versions: { 2: { name: 'Before the move', star: true } } })
  expect(versionSaid(2, versionMarks(custom))).toBe('Version 2 · Before the move')
  expect(withMark(custom, 2, {})['versions']).toEqual({})
})
