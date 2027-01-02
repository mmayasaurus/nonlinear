import { counted } from '../said/said.ts'
import type { Store } from '../../store/store.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ChatDrawing } from '../../wire/ChatDrawing.ts'
import type { HowToSave } from './excalidraw.ts'
import { NotThere } from './screen-picture.ts'
import { asPicture } from './picture/kind.ts'

// Pictures of a canvas that isn't open, and what goes along with a message in a chat that a canvas belongs
// to. Only the changes that went with a message are marked as sent.

const dataOf = (blob: Blob) => new Promise<{ type: string; data: string }>((done, fail) => {
  const reads = new FileReader()
  reads.onload = () => { done({ type: blob.type, data: reads.result as string }) }
  reads.onerror = () => { fail(new Error('The picture couldn’t be read.')) }
  reads.readAsDataURL(blob)
})

/** The newest picture of a canvas, or of one thing on it by its number. `null`: nothing is drawn there. `how`: what
    is different for an agent that asked for it. */
export async function pictureOfCanvas(store: Store, canvas: number, thing: number | null, look: ProjectLook | null, how?: Partial<HowToSave> & { width?: number }): Promise<{ picture: Blob; words: string; change: number } | null> {
  const [its, view] = await Promise.all([import('./excalidraw.ts'), store.call({ canvas: { id: canvas, at: null } })])
  const one = thing === null ? undefined : view.things.find(({ n }) => n === thing)
  if (view.things.length === 0 || (thing !== null && !one)) return null
  // A drawing over the original has no place at another width. Lay out just the saved HTML.
  const width = how?.width
  if (width !== undefined && !one?.screen?.html) throw new NotThere('Choose a screen with HTML and try again.')
  const { picture, words } = await its.pictureOfThings({
    things: width !== undefined && one ? [{ ...one, body: { ...(one.body as object), width } }] : view.things,
    look,
    getScreen: (part) => store.call({ canvas_html: { canvas, thing: `#${String(part.n)}`, version: part.screen?.version ?? null, part: null } }),
  }, one ? [one.id] : null, async (sha) => dataOf(await asPicture((await store.fetchFile(sha)).blob)), how)
  // Also for one screen: what is drawn on it changes without the screen itself.
  return { picture, words, change: view.canvas.change }
}

/** So many changes are told in words. The picture shows all of them. */
const TOLD = 12

/** A chip can be taken out while this picture or a later one is on its way. */
export async function goesAlong(store: Store, chat: number, included: (canvas: number, thing: number | null) => boolean): Promise<ChatDrawing[]> {
  const data = store.whichData()
  const told: ChatDrawing[] = []
  const links = () => store.call({ window: { canvases_of_chat: { chat } } })
  for (const { canvas, thing, sent, says, pending, last, look } of await links()) {
    if (pending === null || !included(canvas.id, thing)) continue
    try {
      const made = await pictureOfCanvas(store, canvas.id, thing, look)
      if (!made || !included(canvas.id, thing)) continue
      if (data !== store.whichData()) throw new Error('Reopen the chat and try again.')
      const name = `canvas-${String(canvas.id)}${thing === null ? '' : `-${String(thing)}`}.png`
      const { sha } = await store.sendFile(new File([made.picture], name, { type: 'image/png' }))
      if (data !== store.whichData()) throw new Error('Reopen the chat and try again.')
      if (last?.sha === sha && last.words === made.words && JSON.stringify(last.look) === JSON.stringify(look)) {
        // The picture is still the same. No need to draw it again for the next message.
        await store.call({ window: { canvas_was_sent: { chat, canvas: canvas.id, thing, change: made.change, picture: { sha, words: made.words, look } } } })
        await store.askAgain({ window: { canvases_of_chat: { chat } } })
        continue
      }
      const left = says.length - TOLD
      const news = sent === 0 || says.length === 0 ? '' : ` Changed since the last picture: ${left > 0 ? `${counted(left, 'earlier change')}; ` : ''}${says.slice(-TOLD).join('; ')}.`
      const caption = `${name} shows the canvas “${canvas.title}” as it is now.${news}`
      told.push({ canvas: canvas.id, thing, change: made.change, file: { name, sha }, caption, words: made.words, look })
    } catch (why) {
      // A canvas or screen can disappear while we ask for it. Keep real errors for drawings still needed.
      if (data !== store.whichData()) throw why
      if (included(canvas.id, thing) && (await links()).some((one) => one.canvas.id === canvas.id && one.thing === thing && one.pending !== null)) throw why
    }
  }
  return told.filter(({ canvas, thing }) => included(canvas, thing))
}
