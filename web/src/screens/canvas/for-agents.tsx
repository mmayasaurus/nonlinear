import { useEffect, useRef } from 'react'
import { useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CanvasAnswer } from '../../wire/CanvasAnswer.ts'
import type { CanvasAsk } from '../../wire/CanvasAsk.ts'
import { pictureOfCanvas } from './along.ts'
import { cssOf, inFrame } from './frames.ts'
import { placeOf } from './marks.ts'
import { measure } from './measure.ts'
import { isDark, NotThere } from './screen-picture.ts'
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
/** So long a screen may take. The server waits for 25 seconds, and nobody looks at an empty page meanwhile. */
const PATIENCE = 15_000

async function smallEnough(picture: Blob) {
  const bitmap = await createImageBitmap(picture)
  const { width, height } = bitmap
  let its: Blob | null = picture
  try {
    if (picture.size > HEAVY) {
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      its = await new Promise<Blob | null>((done) => { canvas.toBlob(done, 'image/jpeg', 0.85) })
    }
  } finally {
    bitmap.close()
  }
  if (!its) throw new Error('The picture couldn’t be made.')
  if (its.size > HEAVY) throw new NotThere('The picture is too big to send. Ask for one screen or an area.')
  const bytes = new Uint8Array(await its.arrayBuffer())
  let text = ''
  // In pieces: a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768))
  return { kind: its.type, data: btoa(text), width, height }
}

async function answerTo(store: Store, { canvas, wants, look }: CanvasAsk): Promise<CanvasAnswer> {
  if ('picture' in wants) {
    const { thing, area, large } = wants.picture
    const made = await pictureOfCanvas(store, canvas, thing, look, { within: area, scale: thing === null && area === null ? 1 : 2, most: large ? LARGE : SIDE, patience: PATIENCE })
    if (!made) throw new NotThere('Nothing is drawn there anymore.')
    return { picture: { change: made.change, picture: await smallEnough(made.picture) } }
  }
  const { thing, after } = wants.check
  const view = await store.call({ canvas: { id: canvas, at: null } })
  const its = view.things.find(({ n }) => n === thing)
  if (!its?.screen?.version) throw new NotThere('This screen no longer has HTML. Check the canvas for the latest version.')
  const page = await store.call({ canvas_html: { canvas, thing: `#${String(thing)}`, version: its.screen.version, part: null } })
  const shape = its.body as unknown as Shape
  const [{ w, h }, dark] = [placeOf(shape), isDark(shape)]
  const parts = new Map(page.parts.map((part) => [part.path, part]))
  const measured = await inFrame(page.html, cssOf(look, dark), dark, w, h, new AbortController().signal, async (doc) => {
    // Another picture or letters of its own can move everything below.
    await Promise.all([doc.fonts.ready, ...[...doc.images].map((one) => one.decode().catch(() => undefined))])
    return measure(doc, parts, page.version, w, h, dark, after)
  }, PATIENCE)
  return { check: { change: view.canvas.change, measured } }
}

/** Shows nothing. Once in each whole window, and not in that of a backup that is only looked at. */
export function ForAgents() {
  const store = useStore()
  const { copy } = useBasics()
  const isBackup = typeof copy === 'object' && 'backup' in copy
  const { answer: asks } = useAnswer(isBackup ? undefined : { window: 'canvas_asks' }, { parts: ['canvas_asks'] })
  /** The questions that this window has seen, with the timer that begins each. */
  const begun = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const open = new Set(asks?.map(({ id }) => id))
    for (const [id, timer] of begun.current) {
      if (open.has(id)) continue
      // Another window was faster, or nobody waits for it anymore.
      clearTimeout(timer)
      begun.current.delete(id)
    }
    for (const ask of asks ?? []) {
      if (begun.current.has(ask.id)) continue
      const answer = () => answerTo(store, ask).catch((why: unknown): CanvasAnswer => {
        if (why instanceof NotThere) return { no: why.message }
        throw why
      })
      begun.current.set(ask.id, setTimeout(() => {
        answer()
          // An agent can save the screen while it is drawn, and a connection can break once.
          .catch((why: unknown) => { if (begun.current.has(ask.id)) return answer(); throw why })
          .then((said) => store.call({ window: { answer_canvas_ask: { ask: ask.id, answer: said } } }))
          .catch(() => undefined) // Another window may still manage it. If none does, the server says so.
      }, document.hidden ? LATER : 0))
    }
  }, [store, asks])
  useEffect(() => {
    const all = begun.current
    return () => {
      for (const timer of all.values()) clearTimeout(timer)
      all.clear()
    }
  }, [])
  return null
}
