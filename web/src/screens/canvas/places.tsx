import { useEffect, useMemo } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { useRows, useStore } from '../../store/hooks.tsx'
import type { CanvasLink } from '../../wire/CanvasLink.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { LinkedTo } from '../../wire/LinkedTo.ts'
import { usePortion } from '../chats/portion.tsx'
import { useChatList } from '../chats/list.ts'
import { useLook } from '../find/look.ts'
import { useOlderRows } from '../history/titles.ts'
import { useIssuesFound } from '../issues/found.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useNotedEdit } from '../shell/noted.ts'
import { addressOf } from '../shell/screen.ts'
import { canvasHref } from './called.ts'
import type { Destination, ToSend } from './send-to.tsx'

// Where a canvas can be sent and linked, with what the store has. The agents are added by the page
// itself: what they get is a note on the canvas.

/** So many of each kind are listed. Whoever looks for another one types more of it. */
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

/** Rooms and pages can point to a canvas without copying its contents or granting access. */
export function useDestinations(canvas: CanvasRow, typed: string, choosing: boolean) {
  const store = useStore()
  const say = useSaidHere()
  const edit = useNotedEdit()
  const rows = useRows()
  const built = useIsBuilt()
  const rooms = useLook(built('/rooms') ? 'rooms' : undefined, { parts: ['rooms', 'names', 'teams', 'projects', 'trash'] })?.answer
  const pages = useLook(built('/docs') ? { pages: { project: null, words: typed } } : undefined, { parts: ['pages'] })?.answer
  const hasChats = built('/chats')
  const withLink = ({ text }: ToSend) => [text, `[Open canvas ${String(canvas.id)}](${canvasHref(canvas.id)})`].filter(Boolean).join('\n\n')
  const ids = useMemo(() => [...new Set(canvas.links.flatMap(({ to }) => 'chat' in to ? [to.chat] : []))], [canvas.links])
  const linked = hasChats && ids.length > 0
  const all = useChatList(linked ? '' : undefined, ids)
  const chats = useChatList(hasChats && choosing ? typed : undefined)
  const named = all.answer?.chats
  const matches = choosing ? chats.page?.chats.filter((row) => !('brought' in row.place)) : undefined
  const shown = usePortion(matches ?? [], typed, MOST)
  const load = chats.more
  useEffect(() => {
    if (matches && shown.rows.length + 15 >= matches.length) load?.()
  }, [matches, shown.rows.length, load])
  /** Only what is new or goes, so that nobody's other link is touched. */
  const setLinks = (to: { add?: CanvasLink[]; remove?: CanvasLink[] }) => edit([{ what: { canvas: canvas.id }, changes: [{ field: 'links', from: null, to }] }])
  const link = (to: LinkedTo, thing: number | null) => setLinks({ add: [{ to, thing }] })
  const issues = useIssuesFound(typed)
  const linkedIssues = useOlderRows(useMemo(() => canvas.links.flatMap(({ to }) => 'issue' in to ? [to.issue] : []), [canvas.links]))
  const places: Destination[] = [
    ...(issues.found ?? []).map((row): Destination => ({
      id: `issue ${row.id}`, name: `${row.id} ${row.title}`, icon: <StatusMark kind={row.status_kind} size={17} />, group: 'Issues',
      linked: 'The issue shows the latest drawing and a link to the canvas.',
      send: async (what) => {
        if (what.isLinked) {
          await what.once('link', () => link({ issue: row.id }, what.part.thing))
          if (what.text !== '') await what.once('comment', () => say({ comment: { id: row.id, body: `${what.text}\n\n${from(canvas, what)}` } }))
          return
        }
        const { name, sha, words } = await what.getPicture()
        await what.once('attach', () => say({ attach: { issue: row.id, name, sha } }))
        await what.once('comment', () => say({ comment: { id: row.id, body: [what.text, `${from(canvas, what)} The picture is attached as ${name}.`, words].filter(Boolean).join('\n\n') } }))
      },
    })),
    ...(rooms ?? []).filter(({ name }) => name.toLowerCase().includes(typed.trim().toLowerCase())).slice(0, MOST).map(({ room, name }): Destination => ({
      id: `room ${JSON.stringify(room)}`, name, icon: 'rooms', group: 'Rooms', linked: null, wholeOnly: true,
      send: (what) => what.once('room', () => say({ say: { room, text: withLink(what), names: [], answers: null, files: [] } })),
    })),
    ...(pages ?? []).slice(0, MOST).map(({ id: page, name, project }): Destination => ({
      id: `page ${String(page)}`, name, icon: 'docs', group: 'Pages', linked: null, wholeOnly: true,
      note: store.basics()?.projects.find(({ id }) => id === project)?.name,
      send: (what) => what.once('page', async () => {
        const data = store.whichData()
        const { sha } = await store.call({ page: { page, version: null, section: null } })
        if (store.whichData() !== data) throw new Error('Reopen the canvas and try again.')
        const wrote = await say({ write_page: { page, from: sha, start: null, text: withLink(what), append: true, section: null, take_out: false, beside: false, cuts: false } })
        if (wrote === 'which_start' || !('done' in wrote)) throw new Error('The page changed. Check the page and try again.')
      }),
    })),
    ...shown.rows.map((row): Destination => ({
      id: `chat ${String(row.id)}`, name: nameOfChat(row.name), note: row.model, icon: 'comment', group: 'Chats',
      linked: 'After a change, your next message includes the latest picture. You can leave it out.',
      send: async (what) => {
        const { name, sha, words, change, look } = await what.getPicture()
        if (what.isLinked) await what.once('link', () => link({ chat: row.id }, what.part.thing))
        const styles = look && await store.call({ window: { read_styles: { css: '', html: null, look } } })
        await what.once('message', () => say({ window: { chats: { say: { chat: row.id, words: [what.text, from(canvas, what), words, styles?.text].filter(Boolean).join('\n\n'), files: [{ name, sha }] } } } }))
        if (what.isLinked) {
          await store.call({ window: { canvas_was_sent: { chat: row.id, canvas: canvas.id, thing: what.part.thing, change, picture: { sha, words, look } } } })
          await store.askAgain({ window: { canvases_of_chat: { chat: row.id } } })
        }
      },
    })),
  ]
  const nameOf = ({ to, thing }: CanvasLink) => {
    const title = 'issue' in to ? [to.issue, (rows.find(({ id }) => id === to.issue) ?? linkedIssues.get(to.issue))?.title].filter(Boolean).join(' ') : nameOfChat(named?.find(({ id }) => id === to.chat)?.name)
    return thing === null ? title : `${title} (#${String(thing)})`
  }
  const ofChats = hasChats && (chats.problem ?? (!matches ? 'Looking for chats…' : shown.buttons && <>Chats · {shown.buttons}</>))
  return {
    places,
    nothing: issues.nothing,
    foot: choosing && (issues.foot || ofChats) ? <>
      {issues.foot && <div>Issues · {issues.foot}</div>}
      {ofChats && <div>{ofChats}</div>}
    </> : undefined,
    links: canvas.links.map((one): LinkRow => ({ link: one, name: nameOf(one), href: 'issue' in one.to ? addressOf('/issue/:issue', { issue: one.to.issue }) : undefined })),
    takeOff: (gone: CanvasLink) => setLinks({ remove: [gone] }),
  }
}
