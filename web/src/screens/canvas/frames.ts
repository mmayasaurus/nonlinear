import type { Area } from '../../wire/Area.ts'
import type { Look } from '../../wire/Look.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { clean } from './clean.ts'

// What is done with the page inside of a frame: writing a screen into it, finding the part below a spot, and
// drawing it into a picture. The frame is ours and has no scripts, so this page may look into it.

/** Where the empty page is. It has a policy of its own: see `FRAME_POLICY` in crates/server/src/pages.rs. */
export const FRAME = '/frame'

/** The look as CSS. Everything in it was checked by the server when it was saved. */
export function cssOf(look: Look | null | undefined, isDark: boolean): string {
  if (!look) return ''
  const lines = [
    ...look.colors.map(({ name, light, dark }) => `--${name}:${isDark ? dark : light}`),
    ...look.fonts.map(({ name, value }) => `--font-${name}:${value}`),
    ...look.sizes.map(({ name, value }) => `--size-${name}:${value}`),
    ...look.corners.map(({ name, value }) => `--corner-${name}:${value}`),
  ]
  return lines.length === 0 ? '' : `:root{${lines.join(';')}}`
}

/** Puts a screen into its frame. It is read inside of the frame, so the policy of the frame counts for it. */
export function fill(doc: Document, html: string, css: string, isDark: boolean): void {
  const { inside, own } = clean(html)
  const root = doc.documentElement
  for (const { name } of [...root.attributes]) root.removeAttribute(name)
  for (const [name, value] of own) root.setAttribute(name, value)
  root.innerHTML = inside
  // A screen can ask for the mode in its own CSS, with `[data-mode=dark]`.
  root.dataset['mode'] = isDark ? 'dark' : 'light'
  const sheet = doc.createElement('style')
  sheet.textContent = css
  // First, so that what the screen says itself counts more.
  doc.head.prepend(sheet)
}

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

/** A picture of a screen as it stands in its frame. Its page goes into an SVG, which every web view can draw
    and which loads nothing by itself. It is exactly as big as the screen, or `100vh` would mean something else in
    it. Nothing comes back if this screen can't be written that way. */
export async function drawnScreen(doc: Document, w: number, h: number): Promise<HTMLImageElement | null> {
  const inside = new XMLSerializer().serializeToString(doc.documentElement)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}" height="${String(h)}"><foreignObject width="${String(w)}" height="${String(h)}">${inside}</foreignObject></svg>`
  const picture = new Image()
  const isThere = new Promise<boolean>((done) => {
    picture.onload = () => { done(true) }
    picture.onerror = () => { done(false) }
    setTimeout(() => { done(false) }, PATIENCE)
  })
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  return (await isThere) ? picture : null
}
