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

const isSamePlace = (one: LinkedTo, other: LinkedTo) => JSON.stringify(one) === JSON.stringify(other)
/** A link of the canvas, with what it leads to in words. */
export interface LinkRow {
  link: CanvasLink
  name: string
  href: string | undefined
}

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
  const setLinks = (to: readonly CanvasLink[]) => edit([{ what: { canvas: canvas.id }, changes: [{ field: 'links', from: canvas.links, to: [...to] }] }])
  const link = async (to: LinkedTo, thing: number | null) => {
    if (canvas.links.some((one) => isSamePlace(one.to, to) && one.thing === thing)) return
    await setLinks([...canvas.links, { to, thing }])
  }
  const open = useMemo(() => rows.filter(({ status_kind }) => !finishes(status_kind)), [rows])
  const found = useMemo(() => search(open, typed).slice(0, MOST), [open, typed])
  const places: Destination[] = [
    ...found.map((row): Destination => ({
      id: `issue ${row.id}`, name: `${row.id} ${row.title}`, icon: <StatusMark kind={row.status_kind} size={17} />, group: 'Issues',
      linked: 'A card on the issue. It always shows the newest version and opens the canvas.',
      send: async (what) => {
        if (what.isLinked) await link({ issue: row.id }, what.part.thing)
        else await say({ attach: { issue: row.id, ...what.picture } })
        if (what.isLinked && what.text === '') return
        await say({ comment: { id: row.id, body: [what.text, what.isLinked ? from(canvas, what) : `${from(canvas, what)} The picture is attached as ${what.picture.name}.`].filter(Boolean).join('\n\n') } })
      },
    })),
    ...(chats ?? []).map((row): Destination => ({
      id: `chat ${String(row.id)}`, name: row.name === '' ? 'New chat' : row.name, note: row.model, icon: 'comment', group: 'Chats',
      linked: 'The chat gets this picture, and the newest one with your next message after each change.',
      send: async (what) => {
        if (what.isLinked) await link({ chat: row.id }, what.part.thing)
        await store.call({ window: { chats: { say: { chat: row.id, words: [what.text, from(canvas, what)].filter(Boolean).join('\n\n'), files: [what.picture] } } } })
        if (what.isLinked) await store.call({ window: { canvas_was_sent: { chat: row.id, canvas: canvas.id, change: canvas.change } } })
      },
    })),
  ]
  const nameOf = ({ to, thing }: CanvasLink) => {
    const title = 'issue' in to ? [to.issue, rows.find(({ id }) => id === to.issue)?.title].filter(Boolean).join(' ') : (chats?.find(({ id }) => id === to.chat)?.name ?? 'A chat')
    return thing === null ? title : `${title} (#${String(thing)})`
  }
  return {
    places,
    links: canvas.links.map((one): LinkRow => ({ link: one, name: nameOf(one), href: 'issue' in one.to ? addressOf('/issue/:issue', { issue: one.to.issue }) : undefined })),
    takeOff: (gone: CanvasLink) => setLinks(canvas.links.filter((one) => one !== gone)),
  }
}
