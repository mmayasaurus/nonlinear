import type { Area } from '../../wire/Area.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import type { Shown } from './screens.tsx'
import { screenKey, type targetsOf } from './called.ts'
import { inMode } from './mode.ts'

// What is done with the page inside of a frame: writing a screen into it, finding the part below a spot, and
// drawing it into a picture. The frame is ours and has no scripts, so this page may look into it.

/** Where the empty page is. It has a policy of its own: see `FRAME_POLICY` in crates/server/src/pages.rs. */
export const FRAME = '/frame'

/** The mode and the look as CSS. Everything in the look was checked by the server when it was saved. */
export function cssOf(look: ProjectLook | null | undefined, isDark: boolean): string {
  const lines = [`color-scheme:${isDark ? 'dark' : 'light'}`]
  if (look) lines.push(
    ...look.colors.map(({ name, light, dark }) => `--${name}:${isDark ? dark : light}`),
    ...look.fonts.map(({ name, value }) => `--font-${name}:${value}`),
    ...look.sizes.map(({ name, value }) => `--size-${name}:${value}`),
    ...look.corners.map(({ name, value }) => `--corner-${name}:${value}`),
  )
  return `:root{${lines.join(';')}}`
}

/** Puts a screen into its frame. The server has taken out of it whatever could run, load or lead somewhere, and
    here it is shown as it is. It is read inside of the frame, which has no scripts and a policy of its own: that
    is the second lock. */
export function fill(doc: Document, html: string, css: string, isDark: boolean): void {
  const root = doc.documentElement
  // Only its first tag is read out here, for what stands in it. The policy of the window would complain of each
  // style in the rest.
  const { attributes } = new DOMParser().parseFromString(html.slice(0, Math.max(0, html.indexOf('<head'))), 'text/html').documentElement
  for (const { name } of [...root.attributes]) root.removeAttribute(name)
  for (const { name, value } of attributes) root.setAttribute(name, value)
  root.innerHTML = html
  // A screen can ask for the mode in its own CSS, with `[data-mode=dark]`, or as every page does.
  const mode = isDark ? 'dark' : 'light'
  root.dataset['mode'] = mode
  for (const one of root.querySelectorAll('style')) {
    const its = inMode(one.textContent, mode)
    if (its !== one.textContent) one.textContent = its
  }
  const sheet = doc.createElement('style')
  sheet.textContent = css
  // First, so that what the screen says itself counts more.
  doc.head.prepend(sheet)
}

// Play and Check lay out one version at these same widths.
export const widths = [{ name: 'Phone', w: 390 }, { name: 'Tablet', w: 768 }, { name: 'Desktop', w: 1280 }]

/** Whether a screen is one of a phone, which has round corners. */
export const isPhone = (w: number, h: number) => w <= 500 && h > 1.5 * w

/** The place of an element among its brothers, from the body down. The server counts the same way. */
export function pathOf(element: Element): string {
  const steps: number[] = []
  for (let one = element; one.parentElement && one !== one.ownerDocument.body; one = one.parentElement) steps.unshift([...one.parentElement.children].indexOf(one))
  return steps.join('/')
}
export function elementOf(doc: Document, path: string): Element | null {
  let one: Element | null = doc.body
  for (const step of path === '' ? [] : path.split('/')) one = one?.children[Number(step)] ?? null
  return one
}

/** Check the whole page, even names beyond the parts list. A normalized
    spelling may make another name ambiguous, but cannot identify a part. */
export function uniqueNames(doc: Document) {
  const names = new Map<string, Element | null>()
  for (const node of doc.querySelectorAll('[data-name]')) {
    const raw = node.getAttribute('data-name') ?? ''
    const key = raw.trim().replace(/\s+/gu, ' ')
    names.set(key, key === raw && !names.has(key) ? node : null)
  }
  return names
}

/** Play and Check must agree about which local links can be followed. */
export function linkOf(node: Element, part: ScreenPart | undefined, names: ReturnType<typeof uniqueNames>, targets: ReturnType<typeof targetsOf>) {
  if (!part?.name || names.get(part.name) !== node) return 'name'
  return targets.get(screenKey(node.getAttribute('data-go') ?? ''))
}

/** A saved path identifies the original node, even when another part has
    moved into its place in the preview. Unsaved copies have no original. */
export function previewPart(screen: Pick<Shown, 'parts' | 'originals'>, path: string, name: string | null) {
  const matches = [...screen.parts.values()].filter((part) => {
    const saved = screen.originals.get(part)
    return saved && (name === null ? saved.path === path && saved.name === null : saved.name === name)
  })
  return matches.length === 1 ? matches[0] : undefined
}

/** The part at a spot of the screen, in its own pixels. */
export function partUnder(doc: Document, parts: ReadonlyMap<string, ScreenPart>, { x, y }: { x: number; y: number }): ScreenPart | null {
  for (let one = doc.elementFromPoint(x, y); one && one !== doc.body; one = one.parentElement) {
    const part = parts.get(pathOf(one))
    if (part) return part
  }
  return null
}
/** The part around another one. */
export function partAround(parts: ReadonlyMap<string, ScreenPart>, path: string): ScreenPart | null {
  for (let cut = path.lastIndexOf('/'); cut > 0; cut = path.lastIndexOf('/', cut - 1)) {
    const part = parts.get(path.slice(0, cut))
    if (part) return part
  }
  return null
}
/** Where a part is on its screen. Nothing if it doesn't show, because it is hidden or was taken away. */
export function areaOfPart(doc: Document, path: string): Area | null {
  const box = elementOf(doc, path)?.getBoundingClientRect()
  return box && box.width > 0 && box.height > 0 ? { x: box.x, y: box.y, w: box.width, h: box.height } : null
}
/** The smallest part that all of an area lies on. */
export function partHolding(doc: Document, parts: ReadonlyMap<string, ScreenPart>, area: Area): { part: ScreenPart; at: Area } | null {
  let best: { part: ScreenPart; at: Area } | null = null
  for (const part of parts.values()) {
    const at = areaOfPart(doc, part.path)
    if (!at || at.x > area.x || at.y > area.y || at.x + at.w < area.x + area.w || at.y + at.h < area.y + area.h) continue
    if (!best || at.w * at.h <= best.at.w * best.at.h) best = { part, at }
  }
  return best
}

/** How long a picture may take. The words of a note count more than its picture. */
const PATIENCE = 3_000

/** The address of a picture of the page in a frame. The page goes into an SVG, which every web view can draw, and
    which runs nothing and loads nothing. It is exactly as big as the screen, or `100vh` would mean something
    else in it. */
function addressOf(doc: Document, w: number, h: number, top = 0): string {
  const all = doc.documentElement.cloneNode(true) as HTMLElement
  const page = doc.createElement('div')
  const styleOf = (one: Element) => doc.defaultView?.getComputedStyle(one)
  const [root, body] = [styleOf(doc.documentElement), styleOf(doc.body)]
  // eslint-disable-next-line no-restricted-syntax -- the ground of a page that has none of its own, as in every browser
  Object.assign(page.style, { width: `${String(w)}px`, height: `${String(h)}px`, overflow: 'hidden', colorScheme: root?.colorScheme, backgroundColor: 'canvas' })
  // The ground of a page covers all of its window, and not only its text. In an SVG nobody does that for us.
  const isBare = (one: CSSStyleDeclaration | undefined) => !one || (one.backgroundImage === 'none' && /^(?:transparent|rgba\(.*, 0\))$/.test(one.backgroundColor))
  const [from, its] = isBare(root) ? [body, all.querySelector('body')] : [root, all]
  if (from && its && !isBare(from)) {
    const { backgroundColor, backgroundImage, backgroundPosition, backgroundRepeat, backgroundSize } = from
    const high = doc.documentElement.getBoundingClientRect().height
    Object.assign(page.style, { backgroundColor, backgroundImage, backgroundPosition, backgroundRepeat, backgroundSize: backgroundSize === 'auto' && backgroundImage.includes('gradient(') ? `${String(w)}px ${String(high)}px` : backgroundSize })
    its.style.setProperty('background', 'none', 'important')
  }
  // The margin of what stands first would else move the page and not what is on it.
  if (root?.display === 'block') all.style.display = 'flow-root'
  if (top) all.style.translate = `0 -${String(top)}px`
  page.append(all)
  const inside = new XMLSerializer().serializeToString(page)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}" height="${String(h)}"><foreignObject width="${String(w)}" height="${String(h)}">${inside}</foreignObject></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** One frame at a time: a list of canvases can have many screens. */
let before: Promise<unknown> = Promise.resolve()
/** Does something with the page of a screen that nobody has opened. It stands in a frame for a moment, out of
    sight: only there it looks as it will. `isOver`: nobody waits for it anymore, so it isn't drawn, and the
    next one takes its turn. `patience`: for somebody who waits for nothing else. */
export function inFrame<T>(html: string, css: string, isDark: boolean, w: number, h: number, isOver: AbortSignal, work: (doc: Document) => T | Promise<T>, patience = PATIENCE): Promise<T> {
  const next = before.then(() => new Promise<T>((done, fail) => {
    isOver.throwIfAborted()
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-same-origin')
    frame.inert = true
    // eslint-disable-next-line no-restricted-syntax -- a frame without a border, and no color of the window
    Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', width: `${String(w)}px`, height: `${String(h)}px`, border: '0', opacity: '0', pointerEvents: 'none', colorScheme: isDark ? 'dark' : 'light' })
    const end = (then: () => void) => {
      clearTimeout(late)
      isOver.removeEventListener('abort', no)
      frame.remove()
      then()
    }
    const no = () => { end(() => { fail(new Error('The screen didn’t load.')) }) }
    const late = setTimeout(no, patience)
    isOver.addEventListener('abort', no)
    frame.onerror = no
    frame.onload = async () => {
      try {
        const doc = frame.contentDocument
        if (!doc) throw new Error('The screen didn’t load.')
        fill(doc, html, css, isDark)
        const made = await work(doc)
        end(() => { done(made) })
      } catch {
        no()
      }
    }
    frame.src = FRAME
    document.body.append(frame)
  }))
  before = next.catch(() => undefined)
  return next
}
/** The address of a picture of such a screen, for the small pictures and for an agent. */
export function pictureOfHtml(html: string, css: string, isDark: boolean, w: number, h: number, isOver: AbortSignal, onText?: (text: string) => void, patience?: number): Promise<string> {
  return inFrame(html, css, isDark, w, h, isOver, (doc) => {
    onText?.(doc.body.innerText)
    return addressOf(doc, w, h)
  }, patience)
}

/** A picture of a screen as it stands in its frame. Nothing comes back if this screen can't be written that way. */
export function drawnScreen(doc: Document, w: number, h: number, top = 0): Promise<HTMLImageElement | null> {
  return imageAt(addressOf(doc, w, h, top))
}

export async function imageAt(address: string, patience = PATIENCE): Promise<HTMLImageElement | null> {
  const picture = new Image()
  const isThere = new Promise<boolean>((done) => {
    picture.onload = () => { done(true) }
    picture.onerror = () => { done(false) }
    setTimeout(() => { done(false) }, patience)
  })
  picture.src = address
  return (await isThere) ? picture : null
}
