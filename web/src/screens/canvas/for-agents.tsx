import { useEffect, useRef } from 'react'
import { useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CanvasAnswer } from '../../wire/CanvasAnswer.ts'
import type { CanvasAsk } from '../../wire/CanvasAsk.ts'
import { pictureOfCanvas } from './along.ts'
import { targetsOf } from './called.ts'
import { placeOf } from './marks.ts'
import { checkScreen, putAway } from './measure.ts'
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

/** `isOver`: nobody waits for it anymore. Then it breaks off, and the next question gets its turn. */
export async function answerTo(store: Store, { canvas, wants, look }: CanvasAsk, isOver: AbortSignal): Promise<CanvasAnswer> {
  if ('picture' in wants) {
    const { thing, area, large, width } = wants.picture
    const made = await pictureOfCanvas(store, canvas, thing, look, { ...(width !== undefined && { width }), within: area, scale: thing === null && area === null ? 1 : 2, most: large ? LARGE : SIDE, patience: PATIENCE, isOver })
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
  const { stamps, measured } = await checkScreen(page, look, dark, w, h, targetsOf(view.things), isOver, PATIENCE)
  const hidden = new Set(putAway(shape))
  measured.findings = measured.findings.filter((_, i) => !hidden.has(stamps[i] ?? ''))
  measured.total = measured.findings.length
  // The command reads twenty at a time. The window already has the whole list.
  measured.findings = measured.findings.slice(after, after + 20)
  return { check: { change: view.canvas.change, measured } }
}

/** Shows nothing. Once in each whole window, and not in that of a backup that is only looked at. */
export function ForAgents() {
  const store = useStore()
  const { copy } = useBasics()
  const isBackup = typeof copy === 'object' && 'backup' in copy
  const { answer: asks } = useAnswer(isBackup ? undefined : { window: 'canvas_asks' }, { parts: ['canvas_asks'] })
  /** The questions that this window has seen, each with what stops its work. */
  const begun = useRef(new Map<string, AbortController>())
  useEffect(() => {
    const open = new Set(asks?.map(({ id }) => id))
    for (const [id, over] of begun.current) {
      if (open.has(id)) continue
      // Another window was faster, or nobody waits for it anymore.
      begun.current.delete(id)
      over.abort()
    }
    for (const ask of asks ?? []) {
      if (begun.current.has(ask.id)) continue
      const over = new AbortController()
      begun.current.set(ask.id, over)
      const answer = () => answerTo(store, ask, over.signal).catch((why: unknown): CanvasAnswer => {
        if (why instanceof NotThere) return { no: why.message }
        throw why
      })
      const begins = setTimeout(() => {
        answer()
          // An agent can save the screen while it is drawn, and a connection can break once.
          .catch((why: unknown) => { if (over.signal.aborted) throw why; return answer() })
          .then((said) => store.call({ window: { answer_canvas_ask: { ask: ask.id, answer: said } } }))
          .catch(() => undefined) // Another window may still manage it. If none does, the server says so.
      }, document.hidden ? LATER : 0)
      over.signal.addEventListener('abort', () => { clearTimeout(begins) })
    }
  }, [store, asks])
  useEffect(() => {
    const all = begun.current
    return () => {
      for (const over of all.values()) over.abort()
      all.clear()
    }
  }, [])
  return null
}
