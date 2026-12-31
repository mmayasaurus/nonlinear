import { useMemo } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { useRows, useStore } from '../../store/hooks.tsx'
import type { CanvasLink } from '../../wire/CanvasLink.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { LinkedTo } from '../../wire/LinkedTo.ts'
import { useLook } from '../find/look.ts'
import { finishes } from '../issues/flags.ts'
import { search } from '../issues/search.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useNotedEdit } from '../shell/noted.ts'
import { addressOf } from '../shell/screen.ts'
import type { Destination, ToSend } from './send-to.tsx'

// Where a canvas can be sent and linked, with what the store has. The agents are added by the page
// itself: what they get is a note on the canvas.

/** So many issues are listed. Whoever looks for another one types more of it. */
const MOST = 40

/** A link of the canvas, with what it leads to in words. */
export interface LinkRow {
  link: CanvasLink
  name: string
  href: string | undefined
}

const nameOfChat = (name: string | undefined) => (name === undefined ? 'A chat' : name === '' ? 'New chat' : name)

/** What the message says of the canvas, for whoever reads it later. */
const from = ({ id, title }: CanvasRow, { part }: ToSend) => `From canvas ${String(id)}, “${title}”${part.ids === null ? '' : `: ${part.name}`}.`

/** Every place besides the agents. A new kind of place is another list here, such as rooms, and needs its
    own way to send: words, a file that the server has already, and whether it is linked. */
export function useDestinations(canvas: CanvasRow, typed: string) {
  const store = useStore()
  const say = useSaidHere()
  const edit = useNotedEdit()
  const rows = useRows()
  // They come by themselves once the window has the page for them.
  const hasChats = useIsBuilt()('/chats')
  const chats = useLook(hasChats ? { window: { chats: { list: { words: typed, limit: 20 } } } } : undefined, { parts: ['chats'] })?.answer?.chats
  // All names, whatever is looked for in "Send to".
  const named = useLook(hasChats && canvas.links.some(({ to }) => 'chat' in to) ? { window: { chats: { list: { words: '', limit: 0 } } } } : undefined, { parts: ['chats'] })?.answer?.chats
  /** Only what is new or goes, so that nobody's other link is touched. */
  const setLinks = (to: { add?: CanvasLink[]; remove?: CanvasLink[] }) => edit([{ what: { canvas: canvas.id }, changes: [{ field: 'links', from: null, to }] }])
  const link = (to: LinkedTo, thing: number | null) => setLinks({ add: [{ to, thing }] })
  const open = useMemo(() => rows.filter(({ status_kind }) => !finishes(status_kind)), [rows])
  const found = useMemo(() => search(open, typed).slice(0, MOST), [open, typed])
  const places: Destination[] = [
    ...found.map((row): Destination => ({
      id: `issue ${row.id}`, name: `${row.id} ${row.title}`, icon: <StatusMark kind={row.status_kind} size={17} />, group: 'Issues',
      linked: 'A card on the issue. It always shows the newest version and opens the canvas.',
      send: async (what) => {
        if (what.isLinked) {
          await what.once('link', () => link({ issue: row.id }, what.part.thing))
          if (what.text !== '') await what.once('comment', () => say({ comment: { id: row.id, body: `${what.text}\n\n${from(canvas, what)}` } }))
          return
        }
        const { name, sha } = await what.getPicture()
        await what.once('attach', () => say({ attach: { issue: row.id, name, sha } }))
        await what.once('comment', () => say({ comment: { id: row.id, body: [what.text, `${from(canvas, what)} The picture is attached as ${name}.`].filter(Boolean).join('\n\n') } }))
      },
    })),
    ...(chats ?? []).map((row): Destination => ({
      id: `chat ${String(row.id)}`, name: nameOfChat(row.name), note: row.model, icon: 'comment', group: 'Chats',
      linked: 'The chat gets this picture, and the newest one with your next message after each change.',
      send: async (what) => {
        const { name, sha, change } = await what.getPicture()
        if (what.isLinked) await what.once('link', () => link({ chat: row.id }, what.part.thing))
        await what.once('message', () => say({ window: { chats: { say: { chat: row.id, words: [what.text, from(canvas, what)].filter(Boolean).join('\n\n'), files: [{ name, sha }] } } } }))
        if (what.isLinked) await store.call({ window: { canvas_was_sent: { chat: row.id, canvas: canvas.id, thing: what.part.thing, change } } })
      },
    })),
  ]
  const nameOf = ({ to, thing }: CanvasLink) => {
    const title = 'issue' in to ? [to.issue, rows.find(({ id }) => id === to.issue)?.title].filter(Boolean).join(' ') : nameOfChat(named?.find(({ id }) => id === to.chat)?.name)
    return thing === null ? title : `${title} (#${String(thing)})`
  }
  return {
    places,
    links: canvas.links.map((one): LinkRow => ({ link: one, name: nameOf(one), href: 'issue' in one.to ? addressOf('/issue/:issue', { issue: one.to.issue }) : undefined })),
    takeOff: (gone: CanvasLink) => setLinks({ remove: [gone] }),
  }
}
