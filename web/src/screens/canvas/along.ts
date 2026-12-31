import { counted } from '../said/said.ts'
import type { Store } from '../../store/store.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import { asPicture } from './picture/kind.ts'

// Pictures of a canvas that isn't open, and what goes along with a message in a chat that a canvas belongs
// to. Whoever connects the chats needs nothing else of a canvas.

const dataOf = (blob: Blob) => new Promise<{ type: string; data: string }>((done, fail) => {
  const reads = new FileReader()
  reads.onload = () => { done({ type: blob.type, data: reads.result as string }) }
  reads.onerror = () => { fail(new Error('The picture couldn’t be read.')) }
  reads.readAsDataURL(blob)
})

/** The newest picture of a canvas, or of one thing on it by its number. `null`: nothing is drawn there. */
export async function pictureOfCanvas(store: Store, canvas: number, thing: number | null): Promise<{ picture: Blob; view: CanvasView } | null> {
  const [its, view] = await Promise.all([import('./excalidraw.ts'), store.call({ canvas: { id: canvas, at: null } })])
  const one = thing === null ? undefined : view.things.find(({ n }) => n === thing)
  if (view.things.length === 0 || (thing !== null && !one)) return null
  const picture = await its.pictureOfThings(view.things, one ? [one.id] : null, async (sha) => dataOf(await asPicture((await store.fetchFile(sha)).blob)))
  return { picture, view }
}

export interface Along {
  /** To put a chip above the text box: what it is called, and which one, so that it can be left out. */
  canvases: readonly { id: number; thing: number | null; title: string }[]
  /** The files of the message. */
  files: { name: string; sha: string }[]
  /** Goes below the words of the message. */
  words: string
  /** To be called once the message is sent: the same change never goes along twice. */
  sent: () => Promise<void>
}
/** So many changes are told in words. The picture shows all of them. */
const TOLD = 12

/** The canvases of this chat that have something new for it. Cheap enough to ask after each change. */
export async function whatIsNew(store: Store, chat: number): Promise<{ canvas: CanvasRow; thing: number | null; sent: number; says: string[] }[]> {
  const all = await store.call({ window: { canvases_of_chat: { chat } } })
  return all.filter(({ canvas, sent }) => canvas.change > sent)
}

/** What goes along with the next message of a chat: the newest picture of each canvas that belongs to it and
    has changed since, and what was changed in words. `without`: those of `canvases` that
    the owner took off. */
export async function goesAlong(store: Store, chat: number, without: readonly { id: number; thing: number | null }[] = []): Promise<Along> {
  const told: { id: number; thing: number | null; title: string; change: number; file: { name: string; sha: string }; words: string }[] = []
  for (const { canvas, thing, sent, says } of await whatIsNew(store, chat)) {
    if (without.some((one) => one.id === canvas.id && one.thing === thing)) continue
    const made = await pictureOfCanvas(store, canvas.id, thing)
    if (!made) continue
    const name = `canvas-${String(canvas.id)}${thing === null ? '' : `-${String(thing)}`}.png`
    const { sha } = await store.sendFile(new File([made.picture], name, { type: 'image/png' }))
    const left = says.length - TOLD
    const news = sent === 0 || says.length === 0 ? '' : ` Changed since the last picture: ${left > 0 ? `${counted(left, 'earlier change')}; ` : ''}${says.slice(-TOLD).join('; ')}.`
    // As it was when the picture was made: what somebody draws from now on goes along the next time.
    told.push({ id: canvas.id, thing, title: canvas.title, change: made.view.canvas.change, file: { name, sha }, words: `${name} shows the canvas “${canvas.title}” as it is now.${news}` })
  }
  return {
    canvases: told.map(({ id, thing, title }) => ({ id, thing, title })),
    files: told.map(({ file }) => file),
    words: told.map(({ words }) => words).join('\n'),
    sent: async () => {
      for (const { id: canvas, thing, change } of told) await store.call({ window: { canvas_was_sent: { chat, canvas, thing, change } } })
    },
  }
}
