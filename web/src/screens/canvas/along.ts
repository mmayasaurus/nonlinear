import { counted } from '../said/said.ts'
import type { Store } from '../../store/store.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import { asPicture } from './picture/kind.ts'

// Pictures of a canvas that isn't open, and what goes along with a message in a chat that a canvas belongs
// to. Only the changes that went with a message are marked as sent.

const dataOf = (blob: Blob) => new Promise<{ type: string; data: string }>((done, fail) => {
  const reads = new FileReader()
  reads.onload = () => { done({ type: blob.type, data: reads.result as string }) }
  reads.onerror = () => { fail(new Error('The picture couldn’t be read.')) }
  reads.readAsDataURL(blob)
})

/** The newest picture of a canvas, or of one thing on it by its number. `null`: nothing is drawn there. */
export async function pictureOfCanvas(store: Store, canvas: number, thing: number | null): Promise<{ picture: Blob; words: string; view: CanvasView } | null> {
  const [its, view] = await Promise.all([import('./excalidraw.ts'), store.call({ canvas: { id: canvas, at: null } })])
  const one = thing === null ? undefined : view.things.find(({ n }) => n === thing)
  if (view.things.length === 0 || (thing !== null && !one)) return null
  const { picture, words } = await its.pictureOfThings({
    things: view.things,
    look: store.basics()?.projects.find(({ id }) => id === view.canvas.project)?.look ?? null,
    getScreen: (part) => store.call({ canvas_html: { canvas, thing: `#${String(part.n)}`, version: part.screen?.version ?? null, part: null } }),
  }, one ? [one.id] : null, async (sha) => dataOf(await asPicture((await store.fetchFile(sha)).blob)))
  return { picture, words, view }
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
    has changed since. Only send links shown in the composer and left there by the owner. */
export async function goesAlong(store: Store, chat: number, included: readonly { id: number; thing: number | null }[]): Promise<Along> {
  const data = store.whichData()
  const told: { id: number; thing: number | null; title: string; change: number; file: { name: string; sha: string }; words: string }[] = []
  for (const { canvas, thing, sent, says } of await whatIsNew(store, chat)) {
    if (!included.some((one) => one.id === canvas.id && one.thing === thing)) continue
    const made = await pictureOfCanvas(store, canvas.id, thing)
    if (!made) throw new Error('This drawing is no longer available. Leave it out and try again.')
    if (data !== store.whichData()) throw new Error('Reopen the chat and try again.')
    const name = `canvas-${String(canvas.id)}${thing === null ? '' : `-${String(thing)}`}.png`
    const { sha } = await store.sendFile(new File([made.picture], name, { type: 'image/png' }))
    // A link to one thing doesn't share changes to the rest of the canvas.
    const left = says.length - TOLD
    const news = thing !== null || sent === 0 || says.length === 0 ? '' : ` Changed since the last picture: ${left > 0 ? `${counted(left, 'earlier change')}; ` : ''}${says.slice(-TOLD).join('; ')}.`
    // As it was when the picture was made: what somebody draws from now on goes along the next time.
    told.push({ id: canvas.id, thing, title: canvas.title, change: made.view.canvas.change, file: { name, sha }, words: [`${name} shows the canvas “${canvas.title}” as it is now.${news}`, made.words].filter(Boolean).join('\n\n') })
  }
  return {
    canvases: told.map(({ id, thing, title }) => ({ id, thing, title })),
    files: told.map(({ file }) => file),
    words: told.map(({ words }) => words).join('\n'),
    sent: async () => {
      for (const { id: canvas, thing, change } of told) {
        if (data !== store.whichData()) return
        await store.call({ window: { canvas_was_sent: { chat, canvas, thing, change } } })
      }
      await store.askAgain({ window: { canvases_of_chat: { chat } } })
    },
  }
}
