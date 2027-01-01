import { useEffect, useRef } from 'react'
import { useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CanvasAnswer } from '../../wire/CanvasAnswer.ts'
import type { CanvasAsk } from '../../wire/CanvasAsk.ts'
import { pictureOfCanvas } from './along.ts'
import { cssOf, inFrame } from './frames.ts'
import { placeOf } from './marks.ts'
import { measure } from './measure.ts'
import { isDark } from './screen-picture.ts'
import type { Shape } from './sync.ts'

// An agent asks for a picture or measurements of a canvas, and only a window can lay one out. Every open window
// hears of it, whatever it shows. The first answer counts.

/** The longer side of a picture that every model reads undiminished, and the one that the newer ones read. */
const SIDE = 1_568
const LARGE = 2_576
/** In base64 it is a third longer, and the server takes calls of 5 MB. */
const HEAVY = 3_500_000
/** The window that somebody looks at goes first. One out of sight is slow, and has nothing to do by then. */
const LATER = 1_500

async function smallEnough(picture: Blob) {
  const bitmap = await createImageBitmap(picture)
  const { width, height } = bitmap
  let its: Blob | null = picture
  if (picture.size > HEAVY) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    its = await new Promise<Blob | null>((done) => { canvas.toBlob(done, 'image/jpeg', 0.85) })
  }
  if (!its || its.size > HEAVY) throw new Error('The picture is too big to send. Ask for one screen or an area.')
  const bytes = new Uint8Array(await its.arrayBuffer())
  let text = ''
  // In pieces: a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768))
  return { kind: its.type, data: btoa(text), width, height }
}

async function answerTo(store: Store, { canvas, wants, look }: CanvasAsk): Promise<CanvasAnswer> {
  if ('picture' in wants) {
    const { thing, area, large } = wants.picture
    const made = await pictureOfCanvas(store, canvas, thing, look, { within: area, scale: thing === null && area === null ? 1 : 2, most: large ? LARGE : SIDE })
    if (!made) return { no: 'Nothing is drawn there anymore.' }
    return { picture: { change: made.change, picture: await smallEnough(made.picture) } }
  }
  const { thing, after } = wants.check
  const view = await store.call({ canvas: { id: canvas, at: null } })
  const its = view.things.find(({ n }) => n === thing)
  if (!its?.screen?.version) return { no: 'This screen has no HTML anymore.' }
  const page = await store.call({ canvas_html: { canvas, thing: `#${String(thing)}`, version: its.screen.version, part: null } })
  const shape = its.body as unknown as Shape
  const [{ w, h }, dark] = [placeOf(shape), isDark(shape)]
  const parts = new Map(page.parts.map((part) => [part.path, part]))
  const measured = await inFrame(page.html, cssOf(look, dark), dark, w, h, new AbortController().signal, async (doc) => {
    // Another picture or letters of its own can move everything below.
    await Promise.all([doc.fonts.ready, ...[...doc.images].map((one) => one.decode().catch(() => undefined))])
    return measure(doc, parts, page.version, w, h, dark, after)
  })
  return { check: { change: view.canvas.change, measured } }
}

/** Shows nothing. Once in each whole window, and not in that of a backup that is only looked at. */
export function ForAgents() {
  const store = useStore()
  const { copy } = useBasics()
  const isBackup = typeof copy === 'object' && 'backup' in copy
  const { answer: asks } = useAnswer(isBackup ? undefined : { window: 'canvas_asks' }, { parts: ['canvas_asks'] })
  const begun = useRef(new Set<string>())
  const open = useRef<readonly CanvasAsk[]>([])
  useEffect(() => {
    open.current = asks ?? []
    for (const ask of open.current) {
      if (begun.current.has(ask.id)) continue
      begun.current.add(ask.id)
      setTimeout(() => {
        // Another window was faster, or nobody waits for it anymore.
        if (!open.current.some(({ id }) => id === ask.id)) return
        answerTo(store, ask)
          .catch((why: unknown): CanvasAnswer => ({ no: why instanceof Error ? why.message : 'The canvas couldn’t be drawn.' }))
          .then((answer) => store.call({ window: { answer_canvas_ask: { ask: ask.id, answer } } }))
          .catch(() => undefined) // Nobody here asked for it, and the agent hears that no window answered.
      }, document.hidden ? LATER : 0)
    }
  }, [store, asks])
  return null
}
