import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Locations } from './check.tsx'
import type { Shown } from './screens.tsx'
import { expect, test, vi } from 'vitest'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { checkedNotes, together, type Report } from './findings.ts'
import * as frames from './frames.ts'
import { projectStyles, replacement } from './project-styles.ts'
import { checkScreen, contrastOn, inkOf, inksOf, measure } from './measure.ts'

test('the contrast of a text goes by all that lies below it, and isn’t guessed', () => {
  const [white, black, half, none] = ['rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.5)', 'rgba(0, 0, 0, 0)'].map(inkOf) as [ReturnType<typeof inkOf>, ReturnType<typeof inkOf>, ReturnType<typeof inkOf>, ReturnType<typeof inkOf>]
  expect(contrastOn(black, [none, white])).toBe(21)
  // A gray that shines through, and a text that does.
  expect(contrastOn(white, [half, white])).toBeCloseTo(3.95, 1)
  expect(contrastOn(half, [white])).toBeCloseTo(3.95, 1)
  expect(inkOf('color(srgb 1 0.5 0 / 50%)')).toEqual([255, 127.5, 0, 0.5])
  // A picture or a way to write a color that nobody reads here, above the first ground without a hole.
  expect(contrastOn(black, [half, null, white])).toBeNull()
  expect(contrastOn(black, [white, null])).toBe(21)
  expect(inkOf('color(display-p3 1 0 0)')).toBeNull()
  expect(contrastOn(black, [none])).toBeNull()
  // A tint on a dark card hardly changes it. What a filter or a faded group does to a color isn't known.
  const [ink, card] = [inkOf('rgb(34, 34, 34)'), { ink: inkOf('rgb(17, 17, 17)'), opacity: 1, isMixed: false }]
  const on = (tint: object) => contrastOn(ink, inksOf([{ ink: white, opacity: 0.05, isMixed: false, ...tint }, card]))
  expect(on({})).toBeLessThan(1.1)
  expect(on({ isMixed: true })).toBeNull()
  expect(on({ isMixed: true, opacity: 0 })).toBe(contrastOn(ink, inksOf([card])))
})

test('a text that stands in the page itself, and in nothing else, is measured too', () => {
  // As much of a page as is asked for: white words on a white ground.
  const look = { color: 'rgb(255, 255, 255)', backgroundColor: 'rgb(255, 255, 255)', outlineColor: 'rgb(255, 255, 255)', visibility: 'visible', opacity: '1', filter: 'none', mixBlendMode: 'normal', backgroundImage: 'none', backdropFilter: 'none', backgroundClip: 'border-box', boxShadow: 'none', textShadow: 'none', overflowX: 'visible', overflowY: 'visible', fontSize: '16px', fontWeight: '400', content: 'none' }
  const box = { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }
  const style = { getPropertyValue: () => '', getPropertyPriority: () => '', setProperty: () => undefined, removeProperty: () => '' }
  const one = { style, scrollHeight: 20, scrollWidth: 100, clientWidth: 100, matches: () => false, closest: () => null, querySelectorAll: () => [], getBoundingClientRect: () => box }
  const documentElement = { ...one, parentElement: null }
  const body = { ...one, parentElement: documentElement }
  const texts = [{ textContent: 'Nobody reads this', parentElement: body }]
  const walk = { currentNode: texts[0], nextNode: () => texts.pop() ?? null }
  const doc = { documentElement, body, defaultView: { getComputedStyle: () => look }, createTreeWalker: () => walk, createRange: () => ({ selectNodeContents: () => undefined, getClientRects: () => [box] }), elementsFromPoint: () => [body, documentElement] }
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 })
  expect(measure(doc as unknown as Document, new Map(), 1, 390, 844, false)).toMatchObject({ total: 1, unknown: 0, findings: [{ part: null, what: { contrast: { is: 1, needs: 4.5 } } }] })
})

test('a project value is compared as rendered, including dark colors, relative sizes and font stacks', () => {
  const styles = projectStyles({
    colors: [{ name: 'ink', light: '#000', dark: '#fffa' }, { name: 'text', light: '#fff', dark: '#222222' }],
    fonts: [{ name: 'text', value: 'System, sans-serif' }],
    sizes: [{ name: 'body', value: '1rem' }, { name: 'title', value: '150%' }], corners: [],
    spacing: [{ name: 'row', value: '8px', dark: '1em' }],
  }, true, 16)
  expect(styles.color('background', [255, 255, 255, 2 / 3])).toBeUndefined()
  const choice = styles.color('color', [32, 34, 36, 1])
  expect(choice).toMatchObject({ name: 'text', expected: '#222222' })
  if (!choice) throw new Error('No project color')
  const withColor = (color: string) => replacement(choice, { getPropertyValue: () => color } as unknown as CSSStyleDeclaration)
  expect(withColor('#000')).toBeUndefined()
  expect(withColor('#222222')).toEqual({ text_color: 'var(--text)' })
  expect(styles.font('"System",sans-serif')).toBeUndefined()
  expect(styles.font('serif')?.name).toBe('text')
  expect(styles.distance('gap', '20px', 20)).toBeUndefined()
  expect(styles.distance('padding', '8px 20px', 20)).toBeUndefined()
  const gap = styles.distance('gap', '8px', 20)
  expect(gap?.expected).toBe('1em')
  if (gap) expect(replacement(gap, { getPropertyValue: () => '1em' } as unknown as CSSStyleDeclaration)).toEqual({ style: { property: 'gap', value: 'var(--space-row)' } })
  expect(styles.size('16px', 20)).toBeUndefined()
  expect(styles.size('30px', 20)).toBeUndefined()
  expect(styles.size('28px', 20)?.name).toBe('title')
})

test('a fix needs a visible measurement at the original widths and in the original look', () => {
  const preview = { version: 1, width: 390, finding: 'cut-width', dark: true, look: 'a' }
  const pin = { canvas: { spot: { on: [{ thing: 1, html: 2, part: { path: '0' }, preview }] } } }
  const note = { state: 'open', author: 'owner', found: 'sure', pin } as CanvasNote
  const thing = { n: 1, id: 's', screen: { html: 2, version: 2 } } as CanvasThing
  const report: Report = { key: '', draft: null, agentVersion: 2, unknown: false, rows: [], layouts: [] }
  const state = () => checkedNotes([note], [{ thing }], new Map([['s', report]]))[0]?.state
  const seen = new Set<string>()
  const measured = { width: 390, version: 2, dark: true, height: 844, unknown: 0, findings: [], total: 0 }
  report.layouts.push({ measured, tested: new Map([['0', seen]]), uncertain: new Set(), appearance: 'a', markers: new Map(), missing: new Map(), sources: [], stamps: [] })
  expect(state()).toBe('open')
  seen.add('cut')
  measured.dark = false
  expect(state()).toBe('open')
  measured.dark = true
  measured.width = 768
  expect(state()).toBe('open')
  measured.width = 390
  const [layout] = report.layouts
  if (!layout) throw new Error('No measurements')
  layout.measured.findings.push({ part: { path: '0', role: 'text', text: '', name: null, id: null, hidden: false, at: { x: 0, y: 0, w: 50, h: 20 } }, what: { cut_off: { side: 'height', shows: 20, needs: 30 } } })
  expect(state()).toBe('open')
  layout.measured.findings.pop()
  expect(state()).toBe('did')
})

// Two identical controls. Exercise the real measurement and dismissal paths with
// just the geometry that the browser supplies.
function controls(top: number, partner = '') {
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 })
  const style = { getPropertyValue: () => '', getPropertyPriority: () => '', setProperty: () => undefined, removeProperty: () => '' }
  const paint = { outlineColor: 'rgb(255, 255, 255)', visibility: 'visible', opacity: '1', display: 'block', overflowX: 'visible', overflowY: 'visible', fontSize: '16px' }
  const body = { style, matches: () => false, getAttribute: () => null, parentElement: null, scrollHeight: top + 40, scrollWidth: 390, children: [] as unknown[],
    querySelectorAll: (selector: string) => selector === '*' ? body.children : [] }
  const doc = { body, documentElement: body, fonts: { ready: Promise.resolve() }, images: [],
    createTreeWalker: () => ({ nextNode: () => null }), createRange: () => ({}),
    defaultView: { getComputedStyle: () => paint }, querySelectorAll: () => body.children }
  body.children = ['same', 'same'].map((name, i) => ({
    parentElement: body, ownerDocument: doc, contains: () => false, outerHTML: `<button data-name="${name}">${i ? '' : partner}</button>`,
    matches: (selector: string) => selector.includes(',button,'), getAttribute: () => name,
    getBoundingClientRect: () => ({ x: i * 8, y: top, left: i * 8, top, width: 20, height: 20, right: i * 8 + 20, bottom: top + 20 }),
  }))
  vi.spyOn(frames, 'inFrame').mockImplementation((_html, _css, _dark, _w, _h, _signal, work) => Promise.resolve(work(doc as unknown as Document)))
  const read = (width: number, dark = false) => checkScreen({ version: 1, change: 1, html: '', thing: 1, name: '', parts: [], versions: [] },
    null, dark, width, 500, new Map(), new AbortController().signal)
  return Object.assign(read, { doc })
}

test('a dismissal belongs to one copy, width, mode and overlap partner', async () => {
  try {
    const check = controls(20)
    const first = await check(768)
    const hidden = new Set(first.stamps.slice(0, 1))
    expect(together([first], hidden).filter((one) => 'small' in one.what)).toHaveLength(1)
    for (const other of [await check(1280), await check(768, true)]) {
      expect(together([other], hidden).filter((one) => 'small' in one.what)).toHaveLength(2)
    }
    const another = await controls(20, 'other')(768)
    expect(together([another], new Set(first.stamps)).some((one) => 'overlap' in one.what)).toBe(true)
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

test('overlaps remain measurable below the first viewport', async () => {
  try {
    const check = controls(600)
    const result = await check(390)
    expect(result.measured.findings.map((one) => one.what)).toContainEqual({ overlap: { w: 12, h: 20 } })
    // Neither control has a saved part. The overflow of the whole screen has no spot.
    const rows = together([result], new Set())
    const report = { rows, layouts: [result], key: '', draft: null, agentVersion: 1, unknown: false }
    const html = renderToStaticMarkup(createElement(Locations, { report, screen: { doc: check.doc } as unknown as Shown,
      at: { x: 0, y: 0 }, width: 390, zoom: 1, selected: undefined }))
    expect(html.match(/canvas-location/g)).toHaveLength(3)
    expect(html).toContain('left:20px;top:600px')
    expect(html).toContain('left:28px;top:600px')
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

test('styles skip fully clipped words and backgrounds but include those below the first viewport', () => {
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 })
  try {
    const style = { getPropertyValue: () => '', getPropertyPriority: () => '', setProperty: () => undefined, removeProperty: () => '' }
    const paint = { outlineColor: 'rgb(255, 255, 255)', visibility: 'visible', opacity: '1', display: 'block', overflowX: 'visible', overflowY: 'visible',
      backgroundImage: 'none', backgroundColor: 'rgb(255, 255, 255)', color: 'rgb(90, 90, 90)', fontSize: '18px', fontFamily: 'serif' }
    const box = { left: 0, top: 700, right: 100, bottom: 720, width: 100, height: 20 }
    const children: unknown[] = []
    const body = { style, matches: () => false, parentElement: null, getClientRects: () => [], querySelectorAll: (s: string) => s === '*' ? children : [] }
    const parent = { parentElement: body, getBoundingClientRect: () => ({ ...box, top: 0, bottom: 20 }) }
    const child = { parentElement: parent, matches: () => false, closest: () => null, getClientRects: () => [box], getBoundingClientRect: () => box }
    let clipped = true
    const doc = { body, documentElement: body, defaultView: { getComputedStyle: (el: unknown) => el === parent && clipped ? { ...paint, overflowY: 'hidden' } : paint },
      createTreeWalker: () => { const text = { textContent: 'Next', parentElement: child }; const nodes = [text]; return { currentNode: text, nextNode: () => nodes.pop() } },
      createRange: () => ({ selectNodeContents: () => undefined, getClientRects: () => [box] }), elementsFromPoint: () => [] }
    children.push(child)
    Object.assign(body, { children: [parent] })
    Object.assign(parent, { ownerDocument: doc, children: [child] })
    Object.assign(child, { ownerDocument: doc })
    const look = { colors: [{ name: 'ink', light: '#000', dark: '#fff' }], fonts: [{ name: 'body', value: 'sans-serif' }], sizes: [{ name: 'body', value: '16px' }], corners: [] }
    const styles = () => measure(doc as unknown as Document, new Map(), 1, 390, 500, false, { look }).findings.flatMap(({ what }) => 'look' in what ? [what.look.property] : [])
    expect(styles()).toEqual([])
    clipped = false
    expect(styles()).toEqual(['background', 'color', 'font-family', 'font-size'])
    box.left = 400
    box.right = 500
    expect(styles()).toEqual([])
  } finally {
    vi.unstubAllGlobals()
  }
})
