import { CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, exportToCanvas, exportToSvg, getCommonBounds, restoreElements, serializeAsJSON } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types'
import type { Area } from '../../wire/Area.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { nameKey } from '../files/kinds.ts'
import { anew } from './copies.ts'
import { recolorForDark } from './picture/pixels.ts'
import { isKnown, type Board, type Shape } from './sync.ts'
import { isDark, NotThere, pictureOfScreen, standalone, type ScreensToSave } from './screen-picture.ts'
import { beginningOf, labelIn, screensOf, textIn } from './said.ts'

// The only file that calls Excalidraw, because its next version changes these calls. It is loaded once a
// canvas opens: `import type` from anywhere else is fine, and nothing more.
export default Excalidraw
export type Api = ExcalidrawImperativeAPI
export type { AppState, ExcalidrawProps }

// In the dark Excalidraw turns all colors of a drawing around with CSS, and first those of each picture with
// `filter` of a canvas, so that it looks as it should. WebKit has no such filter, and there every picture was
// a negative. So this does it for that one use, once for each picture.
if (typeof CanvasRenderingContext2D !== 'undefined' && !Reflect.has(CanvasRenderingContext2D.prototype, 'filter')) {
  const turned = new WeakMap<HTMLImageElement, HTMLCanvasElement>()
  const its = CanvasRenderingContext2D.prototype as { drawImage: (this: Omit<CanvasRenderingContext2D, 'filter'> & { filter?: string }, picture: CanvasImageSource, ...where: number[]) => void }
  const { drawImage } = its
  its.drawImage = function (picture, ...where) {
    let from = picture
    if (picture instanceof HTMLImageElement && this.filter?.startsWith('invert(100%)')) {
      const made = turned.get(picture) ?? Object.assign(document.createElement('canvas'), { width: picture.naturalWidth, height: picture.naturalHeight })
      const on = turned.has(picture) ? null : made.getContext('2d', { willReadFrequently: true })
      if (on && made.width > 0 && made.height > 0) {
        drawImage.call(on, picture, 0, 0)
        const pixels = on.getImageData(0, 0, made.width, made.height)
        recolorForDark(pixels)
        on.putImageData(pixels, 0, 0)
        turned.set(picture, made)
      }
      if (turned.has(picture)) from = made
    }
    drawImage.call(this, from, ...where)
  }
}

/** What `updateScene` takes. We hand it shapes as they come from the server, and it looks at them itself. */
type Elements = ReturnType<Api['getSceneElementsIncludingDeleted']>
const asElements = (shapes: readonly Shape[]) => shapes as unknown as Elements
const asShapes = (elements: Elements) => elements as unknown as readonly Shape[]

/** A number that is always the same for the same thing: how the lines of a shape shake. */
const seedOf = (id: string) => Array.from({ length: id.length }, (_, i) => id.charCodeAt(i)).reduce((sum, code) => (Math.imul(sum, 31) + code) >>> 1, 7) || 1
const bodyOf = ({ body }: CanvasThing) => ({ ...(body as Record<string, unknown>) })
/** The boxes that words can stand in. */
const boxes = new Set(['rectangle', 'ellipse', 'diamond', 'arrow'])

/** The full shapes for what the server has. What an agent wrote is short: a type, a place, a size and
    some words. `around`: the shapes that are there already, for an arrow that leads to one of them, and
    `all` says what their things are called. */
export function toWhole(things: readonly CanvasThing[], around: readonly Shape[], all: readonly CanvasThing[]): Shape[] {
  const given = new Map(things.map((thing) => [thing.id, thing]))
  const there = new Map(around.filter((shape) => !shape.isDeleted).map((shape) => [shape.id, shape]))
  const names = new Map<string, string>()
  const ids = new Set<string>()
  for (const { id, n, name, gone } of all) {
    ids.add(id)
    if (gone) continue
    names.set(`#${String(n)}`, id)
    if (name !== '') names.set(nameKey(name), id)
  }
  // The words may later be saved as a shape of their own. Its ID has to
  // fit in 256 bytes and can't take another shape's ID or name.
  const taken = (id: string) => ids.has(id) || given.has(id) || names.has(nameKey(id))
  const labelOf = ({ id, n }: CanvasThing) => {
    let key = `${id}:label`
    if (new TextEncoder().encode(key).length <= 256 && !taken(key)) return key
    let i = 0
    do { key = `label:${String(n)}:${String(i++)}` } while (taken(key))
    return key
  }
  const aroundWords = new Map(around.flatMap((shape) => {
    const box = shape['containerId']
    return !shape.isDeleted && !given.has(shape.id) && typeof box === 'string' ? [[box, shape] as const] : []
  }))
  /** What an agent calls a thing: by its ID, by `#3` or by its name. */
  const idOf = (named: unknown): string | undefined => {
    const name = typeof named === 'object' && named !== null && 'id' in named ? named.id : named
    if (typeof name !== 'string') return undefined
    if (given.has(name) || there.has(name)) return name
    return names.get(nameKey(name))
  }
  /** The words that are things of their own, by the box that they stand in. */
  const wordsIn = new Map(things.flatMap((thing) => {
    const { containerId } = bodyOf(thing)
    return typeof containerId === 'string' ? [[containerId, thing] as const] : []
  }))
  /** Words that are laid out anew, instead of as the server has them. */
  const anew = new Set<string>()
  const cleared: Shape[] = []
  const whole: Shape[] = []
  const short: Record<string, unknown>[] = []
  for (const thing of things) {
    const { version, start, end, ...body } = bodyOf(thing)
    delete body['label']
    delete body['name']
    // An agent can remove just the box. Its separate text stays editable.
    const box = body['containerId']
    if (typeof box === 'string' && !given.has(box) && !there.has(box)) body['containerId'] = null
    const type = String(body['type'])
    const base = { ...body, id: thing.id, seed: body['seed'] ?? seedOf(thing.id), ...(type === 'frame' && { name: thing.name === '' ? null : thing.name }) }
    const isBox = boxes.has(type)
    // On anything but a text, an agent means the words inside of it.
    const its = wordsIn.get(thing.id)
    const label = isBox ? labelIn(thing, its) : undefined
    /** An agent that moves a box says nothing of its words. So they go along, unless they are as new as the box. */
    const words = its ? ({ version: 1, ...bodyOf(its), id: its.id } as unknown as Shape) : aroundWords.get(thing.id)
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
      // The drawing keeps every shape that an update leaves out. An empty label
      // has no replacement text, so take the previous words off the drawing.
      if (label.text.trim() === '') cleared.push({ ...words, isDeleted: true })
      if (Array.isArray(bare['boundElements'])) bare['boundElements'] = bare['boundElements'].filter((one: { type: string }) => one.type !== 'text')
    }
    const [from, to] = [idOf(start), idOf(end)]
    short.push({
      ...bare,
      // Excalidraw makes a frame only around shapes that it is given with it. So it is made as a box.
      ...(type === 'frame' && { type: 'rectangle', customData: { ...(body['customData'] as object | undefined), frame: thing.name } }),
      ...(label && label.text.trim() !== '' && { label: { ...label, id: words?.id ?? labelOf(thing) } }),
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
  return [...whole.filter(({ id }) => !isBound.has(id) && !anew.has(id)), ...bound, ...added.map(asFrame), ...cleared]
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
  // Below a screen stand two lines of buttons, and below those the drawing tools.
  api.scrollToContent(those && asElements(those), { fitToContent: true, animate: false, maxZoom, ...(hasScreen && { canvasOffsets: { top: 62, right: 16, bottom: 152, left: 16 } }) })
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
export function change(api: Api, ids: readonly string[], to: (shape: Shape, parent: string) => Partial<Shape>): void {
  const all = new Map(ids.map((id) => [id, id]))
  const shapes = asShapes(api.getSceneElementsIncludingDeleted())
  for (const [part, screen] of onScreens(shapes)) if (all.has(screen)) all.set(part, screen)
  for (const shape of shapes) {
    const parent = typeof shape['containerId'] === 'string' && all.get(shape['containerId'])
    if (parent) all.set(shape.id, parent)
  }
  api.updateScene({
    elements: asElements(shapes.map((shape) => {
      const parent = all.get(shape.id)
      if (!parent || shape.isDeleted) return shape
      return { ...shape, ...to(shape, parent), version: shape.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
    })),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

/** Read rows from the drawing, independent of which frame was brought to the front.
    Every screen in a row crosses a common horizontal line. A tall screen alone
    can't join two rows. Move the marks with their frames in a single undo. */
export function tidy(api: Api, screens: ReadonlySet<string>): void {
  const all = api.getSceneElements().filter((one) => one.type === 'frame')
  const fixed = all.filter((one) => !screens.has(one.id)).sort((a, b) => a.x - b.x)
  const frames = all.filter((one) => screens.has(one.id)).sort((a, b) => a.y - b.y)
  const first = frames[0]
  if (!first || frames.length < 2) return
  const rows: (typeof frames)[] = []
  let end = -Infinity
  let left = first.x
  for (const frame of frames) {
    left = Math.min(left, frame.x)
    const row = rows.at(-1)
    if (!row || frame.y >= end) {
      rows.push([frame])
      end = frame.y + frame.height
    } else {
      row.push(frame)
      end = Math.min(end, frame.y + frame.height)
    }
  }
  let y = first.y
  const move = new Map<string, { x: number; y: number }>()
  for (const row of rows) {
    let x = left
    let height = 0
    for (const frame of row.sort((a, b) => a.x - b.x)) {
      // Skip ordinary frames from left to right so a shift cannot hit an earlier one.
      for (const other of fixed) {
        if (other.x >= x + frame.width) break
        if (x < other.x + other.width && y < other.y + other.height && other.y < y + frame.height) x = other.x + other.width + 80
      }
      move.set(frame.id, { x: x - frame.x, y: y - frame.y })
      x += frame.width + 80
      height = Math.max(height, frame.height)
    }
    y += height + 150
  }
  if ([...move.values()].every((by) => !by.x && !by.y)) return
  change(api, [...move.keys()], (shape, parent) => {
    const by = move.get(parent)
    return by ? { x: Number(shape['x']) + by.x, y: Number(shape['y']) + by.y } : {}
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
export async function pictureOf(api: Api, area: Area, margin: number, mark: (on: CanvasRenderingContext2D) => void, under: (on: CanvasRenderingContext2D, area: Area) => Promise<void> = () => Promise.resolve(), omit?: readonly string[]): Promise<Blob | null> {
  const [x, y, w, h] = [area.x - margin, area.y - margin, area.w + 2 * margin, area.h + 2 * margin]
  const near = api.getSceneElements().filter((one) => {
    if (omit?.includes(one.id)) return false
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

/** These, with what is on a screen among them and the words in a box. `null` is everything. */
export function shapesOf(all: readonly Shape[], ids: readonly string[] | null): Shape[] {
  const there = all.filter(({ isDeleted }) => !isDeleted)
  if (ids === null) return there
  const parts = new Set(ids)
  const on = onScreens(there)
  for (const [part, screen] of on) if (parts.has(screen)) parts.add(part)
  return there.filter((shape) => parts.has(shape.id) || (typeof shape['containerId'] === 'string' && parts.has(shape['containerId']))).map((shape) => {
    const frameId = on.get(shape.id)
    return frameId && parts.has(frameId) ? { ...shape, frameId } : shape
  })
}

function putIn(api: Api, made: readonly Record<string, unknown>[]) {
  const inside = new Set(made.flatMap((one) => (one['containerId'] ? [one['id']] : [])))
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...made] as unknown as Elements,
    appState: { selectedElementIds: Object.fromEntries(made.flatMap(({ id }) => (inside.has(id) ? [] : [[String(id), true as const]]))) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

/** A copy beside it, with the words that stand in it. */
export function copy(api: Api, id: string): void {
  putIn(api, anew(shapesOf(asShapes(api.getSceneElements()), [id]), { x: 24, y: 24 }, true))
}

/** What a drawing can be saved as, and how its files end. */
export const endings = { png: 'png', svg: 'svg', html: 'html', excalidraw: 'excalidraw' } as const
export interface HowToSave {
  as: keyof typeof endings
  /** How big, for a PNG: 1 is as it stands on the canvas at 100%. */
  scale: 1 | 2
  /** White below it, instead of nothing. */
  hasGround: boolean
  /** Only this place of the canvas, for a PNG. */
  within?: Area | null
  /** Its longer side in pixels, for a PNG that an agent looks at. */
  most?: number
  /** How long each screen may take, if that isn't as long as usual. */
  patience?: number
  /** Nobody waits for it anymore. */
  isOver?: AbortSignal
}
/** Of a picture with this longer side, an agent's model sees at most this share of a square undiminished: 1.2
    megapixels for 1,568 pixels. */
const SHARE = 1_200_000 / 1_568 ** 2
/** No web view makes a picture that is longer. */
const LONGEST = 8_192
/** Around a drawing. A screen fills its picture by itself. */
const EDGE = 16

/** What leaves the app says nothing of ours: not which files the server has, nor what was done to a picture. */
function asGiven(all: readonly Shape[], files: BinaryFiles): { shapes: Shape[]; files: BinaryFiles } {
  const names = new Map<string, string>()
  const nameOf = (id: string) => {
    const name = names.get(id) ?? crypto.randomUUID()
    names.set(id, name)
    return name
  }
  return {
    shapes: all.map((shape) => ({ ...shape, link: null, customData: undefined, ...(typeof shape['fileId'] === 'string' && { fileId: nameOf(shape['fileId']) }) })),
    files: Object.fromEntries(Object.entries(files).filter(([id]) => names.has(id)).map(([id, { dataURL, mimeType }]) => [nameOf(id), { dataURL, mimeType, id: nameOf(id), created: 0 }])) as BinaryFiles,
  }
}

/** Those that lie in a place, or only touch it. An arrow can begin at any of its ends, and a shape can be turned. */
export const near = (shapes: readonly Shape[], { x, y, w, h }: Area): Shape[] => shapes.filter((shape) => {
  const [left, top, right, bottom] = getCommonBounds(asElements([shape]))
  return right >= x && left <= x + w && bottom >= y && top <= y + h
})

/** A file of these shapes. One screen alone is cut off at its edges, with all that lies on it. */
export async function fileOf(all: readonly Shape[], ids: readonly string[] | null, kept: BinaryFiles, how: HowToSave, screens: ScreensToSave): Promise<{ picture: Blob; words: string }> {
  const { within, most = LONGEST } = how
  const those = shapesOf(all, ids)
  const selected = within ? near(those, within) : those
  if (within && selected.length === 0) throw new NotThere('That area is empty. Check the coordinates or choose another area.')
  const { shapes: chosen, files } = asGiven(selected, kept)
  const byId = new Map(screens.things.map((thing) => [thing.id, thing]))
  const images: Shape[] = []
  const text: string[] = []
  for (const frame of selected) {
    if (frame.type !== 'frame') continue
    const thing = byId.get(frame.id)
    if (!thing?.screen?.html) continue
    how.isOver?.throwIfAborted()
    const isAlone = how.as === 'html' && ids?.length === 1 && ids[0] === frame.id
    const page = await screens.getScreen(thing, { toSave: isAlone })
    if (page.version !== thing.screen.version) throw new Error('This screen changed. Reopen the dialog and try again.')
    if (isAlone) {
      return { picture: standalone(page.html, screens.look, isDark(frame)), words: '' }
    }
    const { dataURL, words, ...place } = await pictureOfScreen(frame, page, screens.look, how.scale, how.patience, how.isOver)
    if (words) text.push(words)
    const fileId = crypto.randomUUID()
    files[fileId] = { id: fileId, mimeType: 'image/png', created: 0, dataURL } as unknown as BinaryFileData
    const [image] = asShapes(convertToExcalidrawElements([{ type: 'image', fileId, status: 'saved', ...place }] as Parameters<typeof convertToExcalidrawElements>[0]))
    if (!image) throw new Error('The screen couldn’t be drawn. Reload the canvas and try again.')
    images.push({ ...image, frameId: frame.id })
  }
  if (how.as === 'html') throw new Error('Select a screen with HTML and try again.')
  const words = text.length === 0 ? '' : `Screen text\n> ${beginningOf(text.join('\n\n'), 4000).replaceAll('\n', '\n> ')}`
  const elements = [...images, ...chosen]
  if (chosen.length === 0) throw new Error('There’s nothing here to save. Draw something first.')
  if (how.as === 'excalidraw') {
    // It would say at which address this window was.
    const drawing = JSON.parse(serializeAsJSON(asElements(elements), {}, files, 'local')) as object
    return { picture: new Blob([JSON.stringify({ ...drawing, source: undefined }, null, 2)], { type: 'application/json' }), words }
  }
  const screen = ids?.length === 1 ? chosen.find(({ id, type }) => id === ids[0] && type === 'frame') : undefined
  // Its types name a file that isn't in the package, so TypeScript knows nothing of it.
  const given = {
    elements, files, exportPadding: screen ? 0 : EDGE, exportingFrame: screen ?? null,
    appState: { exportBackground: how.hasGround, viewBackgroundColor: 'white', exportWithDarkMode: false },
  }
  if (how.as === 'svg') {
    const drawn = await (exportToSvg as (of: object) => Promise<SVGSVGElement>)(given)
    return { picture: new Blob([new XMLSerializer().serializeToString(drawn)], { type: 'image/svg+xml' }), words }
  }
  how.isOver?.throwIfAborted()
  // It cuts a picture off at a frame, and needs only its edges. What lies in another frame would be left out.
  const edges = within && asShapes(convertToExcalidrawElements([{ type: 'rectangle', x: within.x, y: within.y, width: within.w, height: within.h }]))[0]
  const drawn = await (exportToCanvas as (of: object) => Promise<HTMLCanvasElement>)({
    ...given,
    ...(edges && { elements: elements.map((one) => ({ ...one, frameId: null })), exportPadding: 0, exportingFrame: edges }),
    getDimensions: (width: number, height: number) => {
      const scale = Math.min(how.scale, LONGEST / Math.max(width, height), most / Math.max(width, height), how.most === undefined ? Infinity : Math.sqrt((most ** 2 * SHARE) / (width * height)))
      return { width: width * scale, height: height * scale, scale }
    },
  })
  const blob = await new Promise<Blob | null>((done) => { drawn.toBlob(done, 'image/png') })
  if (!blob) throw new Error('Couldn’t create the picture. Try a smaller part of the canvas.')
  return { picture: blob, words }
}

/** The same without an open canvas: what the server has, drawn as somebody would see it. */
export async function pictureOfThings(screens: ScreensToSave, ids: readonly string[] | null, getPicture: (sha: string) => Promise<{ type: string; data: string }>, how: Partial<HowToSave> = {}) {
  const { things } = screens
  await lettersFor(things)
  const files: Record<string, unknown> = {}
  await Promise.all(things.map(async ({ body }) => {
    const { fileId: id } = body as { fileId?: unknown }
    if (typeof id !== 'string') return
    // Its place stays empty then, as on the canvas.
    const its = await getPicture(id).catch(() => null)
    if (its) files[id] = { id, dataURL: its.data, mimeType: its.type, created: 0 }
  }))
  return fileOf(toWhole(things, [], things), ids, files as BinaryFiles, { as: 'png', scale: 1, hasGround: true, ...how }, screens)
}

/** The drawing in a file of Excalidraw's. `null`: it is none. */
export function drawingIn(text: string): { shapes: Shape[]; files: { id: string; data: string }[] } | null {
  let read: { type?: unknown; elements?: unknown; files?: Record<string, { id?: unknown; dataURL?: unknown }> | null } | null
  try {
    read = JSON.parse(text) as typeof read
  } catch {
    return null
  }
  if (read?.type !== 'excalidraw' || !Array.isArray(read.elements)) return null
  // Old files lack what was added to a shape since. Excalidraw knows what that is.
  const shapes = asShapes(restoreElements(read.elements as Elements, null, { repairBindings: true }))
    .filter(({ type, isDeleted }) => !isDeleted && isKnown(type))
    .map((shape) => ({ ...shape, link: null, customData: undefined }))
  const files = Object.values(read.files ?? {}).flatMap(({ id, dataURL }) => (typeof id === 'string' && typeof dataURL === 'string' ? [{ id, data: dataURL }] : []))
  return { shapes, files }
}

/** Puts a drawing from a file here, its upper left corner at this spot. `pictures`: what the server calls
    each of its pictures. One that isn't among them stays out. */
export function putDrawing(api: Api, shapes: readonly Shape[], pictures: ReadonlyMap<string, string>, at: { x: number; y: number }): void {
  const here = shapes.flatMap((shape) => {
    if (shape.type !== 'image') return [shape]
    const sha = pictures.get(String(shape['fileId']))
    return sha === undefined ? [] : [{ ...shape, fileId: sha, status: 'saved' }]
  })
  if (here.length === 0) return
  const [left, top] = getCommonBounds(asElements(here))
  putIn(api, anew(here, { x: at.x - left, y: at.y - top }, false))
}
