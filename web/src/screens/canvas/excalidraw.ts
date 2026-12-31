import { CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, exportToCanvas, getCommonBounds } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { AppState, BinaryFileData, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types'
import type { Area } from '../../wire/Area.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { screensOf } from './said.ts'
import { labelOf, type Board, type Shape } from './sync.ts'

// The only file that calls Excalidraw, because its next version changes these calls. It is loaded once a
// canvas opens: `import type` from anywhere else is fine, and nothing more.
export default Excalidraw
export type Api = ExcalidrawImperativeAPI
export type { AppState, ExcalidrawProps }

/** What `updateScene` takes. We hand it shapes as they come from the server, and it looks at them itself. */
type Elements = ReturnType<Api['getSceneElementsIncludingDeleted']>
const asElements = (shapes: readonly Shape[]) => shapes as unknown as Elements
const asShapes = (elements: Elements) => elements as unknown as readonly Shape[]

/** A number that is always the same for the same thing: how the lines of a shape shake. */
const seedOf = (id: string) => Array.from({ length: id.length }, (_, i) => id.charCodeAt(i)).reduce((sum, code) => (Math.imul(sum, 31) + code) >>> 1, 7) || 1
const bodyOf = ({ body }: CanvasThing) => ({ ...(body as Record<string, unknown>) })
const textIn = (label: unknown): { text: string } | undefined => {
  if (typeof label === 'string') return { text: label }
  return typeof label === 'object' && label !== null && 'text' in label && typeof label.text === 'string' ? { ...label, text: label.text } : undefined
}
/** The boxes that words can stand in. */
const boxes = new Set(['rectangle', 'ellipse', 'diamond', 'arrow'])

/** The full shapes for what the server has. What an agent wrote is short: a type, a place, a size and
    some words. `around`: the shapes that are there already, for an arrow that leads to one of them, and
    `all` says what their things are called. */
export function toWhole(things: readonly CanvasThing[], around: readonly Shape[], all: readonly CanvasThing[]): Shape[] {
  const given = new Map(things.map((thing) => [thing.id, thing]))
  const there = new Map(around.filter((shape) => !shape.isDeleted).map((shape) => [shape.id, shape]))
  const names = new Map<string, string>()
  for (const { id, n, name, gone } of all) {
    if (gone) continue
    names.set(`#${String(n)}`, id)
    if (name !== '') names.set(name.trim().toLowerCase(), id)
  }
  const aroundWords = new Map(around.flatMap((shape) => {
    const box = shape['containerId']
    return !shape.isDeleted && typeof box === 'string' ? [[box, shape] as const] : []
  }))
  /** What an agent calls a thing: by its ID, by `#3` or by its name. */
  const idOf = (named: unknown): string | undefined => {
    const name = typeof named === 'object' && named !== null && 'id' in named ? named.id : named
    if (typeof name !== 'string') return undefined
    if (given.has(name) || there.has(name)) return name
    return names.get(name.trim().toLowerCase())
  }
  /** The words that are things of their own, by the box that they stand in. */
  const wordsIn = new Map(things.flatMap((thing) => {
    const { containerId } = bodyOf(thing)
    return typeof containerId === 'string' ? [[containerId, thing] as const] : []
  }))
  /** Words that are laid out anew, instead of as the server has them. */
  const anew = new Set<string>()
  const whole: Shape[] = []
  const short: Record<string, unknown>[] = []
  for (const thing of things) {
    const { version, label: said, start, end, ...body } = bodyOf(thing)
    delete body['name']
    // An agent can remove just the box. Its separate text stays editable.
    const box = body['containerId']
    if (typeof box === 'string' && !given.has(box) && !there.has(box)) body['containerId'] = null
    const type = String(body['type'])
    const base = { ...body, id: thing.id, seed: body['seed'] ?? seedOf(thing.id), ...(type === 'frame' && { name: thing.name === '' ? null : thing.name }) }
    const isBox = boxes.has(type)
    // On anything but a text, an agent means the words inside of it.
    const label = isBox && (wordsIn.get(thing.id)?.change ?? 0) <= thing.change ? textIn(said) ?? (typeof body['text'] === 'string' && !thing.whole ? { text: body['text'] } : undefined) : undefined
    /** An agent that moves a box says nothing of its words. So they go along, unless they are as new as the box. */
    const its = wordsIn.get(thing.id)
    const words = its ? ({ ...bodyOf(its), id: its.id } as unknown as Shape) : aroundWords.get(thing.id)
    const areOld = words !== undefined && (!its || its.change < thing.change)
    if (thing.whole && label === undefined) {
      whole.push({ boundElements: null, isDeleted: false, ...base, version: Number(version ?? 1) } as unknown as Shape)
      if (isBox && areOld) {
        short.push(boxOf(base, words))
        anew.add(words.id)
      }
      continue
    }
    const bare: Record<string, unknown> = { ...base }
    if (isBox) delete bare['text']
    if (label && words) {
      anew.add(words.id)
      if (Array.isArray(bare['boundElements'])) bare['boundElements'] = bare['boundElements'].filter((one: { type: string }) => one.type !== 'text')
    }
    const [from, to] = [idOf(start), idOf(end)]
    short.push({
      ...bare,
      // Excalidraw makes a frame only around shapes that it is given with it. So it is made as a box.
      ...(type === 'frame' && { type: 'rectangle', customData: { ...(body['customData'] as object | undefined), frame: thing.name } }),
      ...(label && label.text.trim() !== '' && { label: { ...label, id: words?.id ?? labelOf(thing.id) } }),
      ...(from !== undefined && { start: { id: from } }),
      ...(to !== undefined && { end: { id: to } }),
    })
  }
  if (short.length === 0) return whole
  // An arrow is laid out by what it leads to, so those come along, and are not taken from the answer.
  const wanted = new Set(short.flatMap(({ start, end }) => [start, end].flatMap((one) => (one ? [(one as { id: string }).id] : []))))
  for (const { id } of short) wanted.delete(String(id))
  const byId = new Map(whole.map((shape) => [shape.id, shape]))
  const targets = [...wanted].flatMap((id) => byId.get(id) ?? there.get(id) ?? [])
  const isTarget = new Set(targets.map(({ id }) => id))
  const made = asShapes(convertToExcalidrawElements([...targets, ...short] as Parameters<typeof convertToExcalidrawElements>[0], { regenerateIds: false }))
  const isWhole = new Set(whole.flatMap(({ id }) => (anew.has(id) ? [] : [id])))
  const added = made.filter(({ id }) => !isTarget.has(id) && !isWhole.has(id))
  /** What leads to a target has to be known there, or it stays behind when the target is moved. */
  const bound = made.filter(({ id }) => isTarget.has(id)).map((shape) => {
    const was = byId.get(shape.id) ?? there.get(shape.id)
    const its = [...((was?.['boundElements'] as { id: string }[] | null) ?? []), ...((shape['boundElements'] as { id: string }[] | null) ?? [])]
    return { ...was, boundElements: [...new Map(its.map((one) => [one.id, one])).values()] } as unknown as Shape
  })
  const isBound = new Set(bound.map(({ id }) => id))
  return [...whole.filter(({ id }) => !isBound.has(id) && !anew.has(id)), ...bound, ...added.map(asFrame)]
}
function asFrame(shape: Shape): Shape {
  const { customData, ...rest } = shape
  const { frame: name, ...own } = (customData ?? {}) as { frame?: string }
  if (name === undefined) return shape
  // What else stands there names the HTML of a screen.
  return { ...rest, type: 'frame', name: name === '' ? null : name, ...(Object.keys(own).length > 0 && { customData: own }) }
}
/** A box again with the words that it has, so that they are laid out inside of it anew. */
function boxOf(box: Record<string, unknown>, words: Shape): Record<string, unknown> {
  const { originalText, text, fontSize, fontFamily, strokeColor, textAlign, verticalAlign, id } = words
  return { ...box, label: { id, text: originalText ?? text, fontSize, fontFamily, strokeColor, textAlign, verticalAlign } }
}

/** The order they lie in. What an agent wrote has no place of its own there, so it lies on top of
    everything that is older. */
function inOrder(shapes: readonly Shape[]): Shape[] {
  return shapes.map((shape, i) => ({ shape, i })).sort((one, other) => {
    const [a, b] = [one.shape.index, other.shape.index]
    if (a === b || a === null || b === null || typeof a !== 'string' || typeof b !== 'string') return one.i - other.i
    return a < b ? -1 : 1
  }).map(({ shape }) => shape)
}

export function boardOf(api: Api): Board {
  const shapes = () => asShapes(api.getSceneElementsIncludingDeleted())
  return {
    shapes,
    put: (news) => {
      if (news.length === 0) return
      const by = new Map(news.map((shape) => [shape.id, shape]))
      const next = shapes().map((shape) => {
        const now = by.get(shape.id)
        by.delete(shape.id)
        return now ? { ...now, index: now.index ?? shape.index } : shape
      })
      api.updateScene({ elements: asElements(inOrder([...next, ...by.values()])), captureUpdate: CaptureUpdateAction.NEVER })
    },
    whole: toWhole,
    busy: () => {
      const { cursorButton, newElement, multiElement, resizingElement, isRotating, selectedElementsAreBeingDragged, editingTextElement } = api.getAppState()
      if (editingTextElement) return 'words'
      return cursorButton === 'down' || newElement || multiElement || resizingElement || isRotating || selectedElementsAreBeingDragged ? 'hand' : null
    },
  }
}

const nextPicture = () => new Promise((done) => { requestAnimationFrame(done) })
/** Waits until Excalidraw has begun: before that it puts its own empty drawing over whatever it is given,
    and its letters aren't on the page. */
export async function begun(api: Api): Promise<void> {
  const until = performance.now() + 3_000
  while (performance.now() < until && (api.getAppState().isLoading || ![...document.fonts].some(({ family }) => /Excalifont/.test(family)))) await nextPicture()
}

/** The names of screens stand above them in our own letters, with who made them, and their edge is ours too. */
// eslint-disable-next-line no-restricted-syntax -- `outline` is a setting of Excalidraw, and no color
export const quietFrames = (api: Api) => { api.updateFrameRendering({ enabled: true, clip: true, name: false, outline: false }) }

/** Brings some shapes into sight, or all of them. A screen has its name above it and a button below it, and
    the tools stand at the bottom. */
export function show(api: Api, those?: readonly Shape[], maxZoom = 1): void {
  const hasScreen = (those ?? asShapes(api.getSceneElements())).some(({ type }) => type === 'frame')
  api.scrollToContent(those && asElements(those), { fitToContent: true, animate: false, maxZoom, ...(hasScreen && { canvasOffsets: { top: 62, right: 16, bottom: 112, left: 16 } }) })
}

/** Waits for the letters of these texts: before that they would be measured in others, and cut off. */
export async function lettersFor(things: readonly CanvasThing[]): Promise<void> {
  const families: Record<number, string> = { 1: 'Virgil', 3: 'Cascadia', 5: 'Excalifont', 6: 'Nunito', 7: 'Lilita One', 8: 'Comic Shanns' }
  const all = new Map<string, string>()
  for (const thing of things) {
    const { text, label, fontFamily } = bodyOf(thing)
    const words = `${typeof text === 'string' ? text : ''}${textIn(label)?.text ?? ''}`
    const family = families[Number(fontFamily ?? 5)] ?? 'Excalifont'
    if (words !== '') all.set(family, (all.get(family) ?? '') + words)
  }
  // Without them it is drawn in the Mac's own letters, and nothing is lost.
  await Promise.allSettled([...all].map(([family, words]) => document.fonts.load(`16px "${family}"`, [...new Set(words)].join(''))))
}

/** Puts something in as if a hand had drawn it: an undo takes it back. */
export function draw(api: Api, shapes: readonly Record<string, unknown>[], select = true): void {
  const made = convertToExcalidrawElements(shapes as Parameters<typeof convertToExcalidrawElements>[0], { regenerateIds: false })
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...made],
    ...(select && { appState: { selectedElementIds: Object.fromEntries(made.map(({ id }) => [id, true as const])) } }),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

/** An empty screen to draw on. Whatever is drawn on it belongs to it from then on. */
export function addScreen(api: Api, name: string, { x, y, w, h }: Area): void {
  const made = asShapes(convertToExcalidrawElements([{ type: 'rectangle', x, y, width: w, height: h, customData: { frame: name } }])).map(asFrame)
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...asElements(made)],
    appState: { selectedElementIds: Object.fromEntries(made.map(({ id }) => [id, true as const])) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

/** Zooms around the middle of what is in sight. */
export function zoomTo(api: Api, zoom: number, room: { w: number; h: number }): void {
  const next = Math.min(30, Math.max(0.1, zoom))
  const { scrollX, scrollY, zoom: now } = api.getAppState()
  const off = (size: number) => size / 2 / next - size / 2 / now.value
  api.updateScene({ appState: { zoom: { value: next as AppState['zoom']['value'] }, scrollX: scrollX + off(room.w), scrollY: scrollY + off(room.h) }, captureUpdate: CaptureUpdateAction.NEVER })
}

/** Which screen each shape is on, by the same rule as in the list of things. */
const onScreens = (shapes: readonly Shape[]) => screensOf(shapes.filter(({ isDeleted }) => !isDeleted).map((shape) => ({ id: shape.id, body: shape }) as unknown as CanvasThing))

/** Changes shapes as a hand would. What stands in a box moves with it, and what is on a screen too. */
export function change(api: Api, ids: readonly string[], to: (shape: Shape) => Partial<Shape>): void {
  const all = new Set(ids)
  const shapes = asShapes(api.getSceneElementsIncludingDeleted())
  for (const [part, screen] of onScreens(shapes)) if (all.has(screen)) all.add(part)
  for (const shape of shapes) if (typeof shape['containerId'] === 'string' && all.has(shape['containerId'])) all.add(shape.id)
  api.updateScene({
    elements: asElements(shapes.map((shape) => {
      if (!all.has(shape.id) || shape.isDeleted) return shape
      return { ...shape, ...to(shape), version: shape.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
    })),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

/** Takes one away, with the words in it. What was drawn on a screen stays, as when Excalidraw deletes one. */
export function takeAway(api: Api, id: string): void {
  api.updateScene({
    elements: asElements(asShapes(api.getSceneElementsIncludingDeleted()).map((shape) => {
      const goes = shape.id === id || shape['containerId'] === id
      if (shape.isDeleted || (!goes && shape['frameId'] !== id)) return shape
      return { ...shape, ...(goes ? { isDeleted: true } : { frameId: null }), version: shape.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
    })),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

export function addPicture(api: Api, picture: { sha: string; type: string; data: string }) {
  const file = { id: picture.sha, dataURL: picture.data, mimeType: picture.type, created: 0 }
  api.addFiles([file as unknown as BinaryFileData])
}

/** A picture of one spot, `margin` around it, with the mark drawn on it. `under` draws the screens, which
    lie below everything else. */
export async function pictureOf(api: Api, area: Area, margin: number, mark: (on: CanvasRenderingContext2D) => void, under: (on: CanvasRenderingContext2D, area: Area) => Promise<void> = () => Promise.resolve()): Promise<Blob | null> {
  const [x, y, w, h] = [area.x - margin, area.y - margin, area.w + 2 * margin, area.h + 2 * margin]
  const near = api.getSceneElements().filter((one) => {
    const [left, top, right, bottom] = getCommonBounds([one])
    return right >= x && left <= x + w && bottom >= y && top <= y + h
  })
  const scale = Math.min(2, 1568 / Math.max(w, h))
  const drawn = document.createElement('canvas')
  drawn.width = Math.max(1, Math.round(w * scale))
  drawn.height = Math.max(1, Math.round(h * scale))
  const on = drawn.getContext('2d')
  if (!on) return null
  on.fillStyle = 'white'
  on.fillRect(0, 0, drawn.width, drawn.height)
  on.save()
  on.scale(scale, scale)
  on.translate(-x, -y)
  await under(on, { x, y, w, h })
  on.restore()
  if (near.length > 0) {
    const [left, top] = getCommonBounds(near)
    // Its types name a file that isn't in the package, so TypeScript knows nothing of it.
    const all = await (exportToCanvas as (of: object) => Promise<HTMLCanvasElement>)({
      elements: near, files: api.getFiles(), exportPadding: 0, appState: { exportBackground: false, exportWithDarkMode: false },
      getDimensions: (width: number, height: number) => ({ width: width * scale, height: height * scale, scale }),
    })
    on.drawImage(all, (left - x) * scale, (top - y) * scale)
  }
  on.scale(scale, scale)
  on.translate(-x, -y)
  mark(on)
  return new Promise((done) => { drawn.toBlob(done, 'image/png') })
}

/** A copy beside it, with the words that stand in it. */
export function copy(api: Api, id: string): void {
  const all = asShapes(api.getSceneElements())
  const on = onScreens(all)
  const parts = new Set([id, ...all.filter((shape) => on.get(shape.id) === id).map((shape) => shape.id)])
  const its = all.filter((shape) => parts.has(shape.id) || (typeof shape['containerId'] === 'string' && parts.has(shape['containerId'])))
  const names = new Map(its.map((shape) => [shape.id, crypto.randomUUID()]))
  const made = its.map((shape) => ({
    ...structuredClone(shape), id: names.get(shape.id), index: null, version: 1,
    x: Number(shape['x']) + 24, y: Number(shape['y']) + 24,
    ...(typeof shape['containerId'] === 'string' && { containerId: names.get(shape['containerId']) }),
    // The copy lies partly on the first screen. Its parts say which one is theirs.
    ...(on.get(shape.id) === id && { frameId: names.get(id) }),
    // An arrow leads to the first one, and not to its copy.
    boundElements: ((shape['boundElements'] as { id: string; type: string }[] | null) ?? []).flatMap((one) => (names.has(one.id) ? [{ ...one, id: names.get(one.id) }] : [])),
  }))
  api.updateScene({ elements: [...api.getSceneElementsIncludingDeleted(), ...made] as unknown as Elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
}
