import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { areaOfPart, cssOf, drawnScreen, fill, imageAt, inFrame, pictureOfHtml } from './frames.ts'
import { placeOf } from './marks.ts'
import type { Shape } from './sync.ts'

export interface ScreensToSave {
  things: readonly CanvasThing[]
  look: ProjectLook | null
  /** `toSave`: as HTML that a browser opens. The core refuses a page that could do something there. */
  getScreen: (thing: CanvasThing, options?: { toSave?: boolean }) => Promise<ScreenView>
}

/** No window could do it: what was asked for isn’t there, or is too big. Every other error is about this window. */
export class NotThere extends Error {}

/** Keep the core's cleaned page and the project's colors. No frame, app URLs, or drawing data. */
export function standalone(html: string, look: ProjectLook | null, dark: boolean): Blob {
  const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'"
  const doc = new DOMParser().parseFromString('', 'text/html')
  fill(doc, html, cssOf(look, dark), dark)
  const charset = doc.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  const security = doc.createElement('meta')
  security.setAttribute('http-equiv', 'Content-Security-Policy')
  security.setAttribute('content', policy)
  doc.head.prepend(charset, security)
  return new Blob(['<!doctype html>\n', doc.documentElement.outerHTML], { type: 'text/html' })
}

export const isDark = (shape: Shape) => (shape['customData'] as { dark?: unknown } | undefined)?.dark === true

/** The frame renderer uses HTML inside an SVG. Only its pixels may go into a drawing file. */
export async function pictureOfScreen(shape: Shape, view: ScreenView, look: ProjectLook | null, scale: number, patience?: number, isOver = new AbortController().signal) {
  const { x, y, w, h } = placeOf(shape)
  const dark = isDark(shape)
  let words = ''
  const address = await pictureOfHtml(view.html, cssOf(look, dark), dark, w, h, isOver, (text) => { words = text.trim() }, patience)
  const picture = await imageAt(address, patience)
  const canvas = raster(picture, w, h, scale)
  const dataURL = canvas.toDataURL('image/png')
  if (!dataURL.startsWith('data:image/png')) throw new Error('The screen is too large. Try a smaller size.')
  return { x, y, width: w, height: h, dataURL, words }
}

function raster(picture: HTMLImageElement | null, w: number, h: number, scale: number) {
  const canvas = document.createElement('canvas')
  const size = Math.min(scale, 4096 / Math.max(w, h))
  canvas.width = Math.max(1, Math.round(w * size))
  canvas.height = Math.max(1, Math.round(h * size))
  const on = canvas.getContext('2d')
  if (!on || !picture) throw new Error('The screen couldn’t be drawn. Reload the canvas and try again.')
  on.drawImage(picture, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** A note shows the layout it was written on, even after leaving the preview. */
export function pictureAtWidth(shape: Shape, view: ScreenView, look: ProjectLook | null, w: number, part?: ScreenPart) {
  const { h } = placeOf(shape)
  const dark = isDark(shape)
  return inFrame(view.html, cssOf(look, dark), dark, w, h, new AbortController().signal, async (doc) => {
    await Promise.all([doc.fonts.ready, ...[...doc.images].map((one) => one.decode().catch(() => undefined))])
    const at = part && areaOfPart(doc, part.path)
    if (part && !at) return null
    const top = at ? Math.max(0, Math.min(doc.documentElement.scrollHeight - h, at.y - 32)) : 0
    const image = raster(await drawnScreen(doc, w, h, top), w, h, Math.min(2, 1568 / Math.max(w, h)))
    if (at) {
      const on = image.getContext('2d')
      if (!on) return null
      on.scale(image.width / w, image.height / h)
      on.strokeStyle = 'red'
      on.lineWidth = 3
      on.strokeRect(at.x, at.y - top, at.w, at.h)
    }
    return new Promise<Blob | null>((done) => { image.toBlob(done, 'image/png') })
  })
}
