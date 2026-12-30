import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { anId } from '../../parts/pieces.ts'
import { toast } from '../../parts/toast.tsx'
import { askKey } from '../../parts/question.tsx'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useRow, useRows, useSend, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import { inParts } from '../../store/in-parts.ts'
import type { Answered, GoesBy } from '../../store/store.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { RoomPage as Page } from '../../wire/RoomPage.ts'
import type { SaidView as Message } from '../../wire/SaidView.ts'
import { copyLater } from '../copying.ts'
import { Beside, useMembers } from '../crew/live-crew.tsx'
import { toIssue } from '../files/live.ts'
import { onTheirWay } from '../files/on-their-way.ts'
import { useOlderRows } from '../history/titles.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { useGo, useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { Asking } from '../waiting/waiting.tsx'
import type { AgentNow, Line, RoomId, RoomPage, RoomView, SaidId } from './made-of.ts'
import { Room, Rooms, type RoomProps } from './rooms.tsx'
import { lineAt, roomKey } from './words.ts'

const byRoom: GoesBy = { anyIssue: true, parts: ['rooms', 'crew', 'teams', 'projects', 'asks', 'trash'] }
export const roomHref = (room: RoomId) => `${addressOf('/rooms')}?room=${encodeURIComponent(roomKey(room))}`

export function useUnreadRooms() {
  return useAnswer('rooms', byRoom).answer?.reduce((count, room) => count + room.new, 0)
}

type Part = { window: { room_page: { room: RoomId; before: SaidId | null; limit: number } } }
const STEP = 50

function usePage(room: RoomId) {
  const store = useStore()
  const data = useWhichData()
  const [count, show] = useState(STEP)
  // Only a comment or a message can be a cursor. Questions and handoffs come with the newest part.
  const read = useMemo(() => inParts(
    (part: Part) => store.answered(part) as Answered<Page>,
    ({ lines }) => lines.flatMap((line) => 'said' in line ? [line.said] : []).reverse(),
    ({ id }: Message) => 'message' in id ? id.message : id.comment,
    STEP,
  ), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(roomKey(room), data, (n, limit) => {
    const before = n === null ? null : typeof room === 'object' && 'issue' in room ? { comment: n } : { message: n }
    return { window: { room_page: { room, before, limit } } }
  }, count))
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part, byRoom))
    return () => { for (const end of ends) end() }
  }, [asked, store])
  const page = useMemo((): RoomPage | null => {
    const latest = now.answers[0]
    if (!latest) return null
    const lines: Line[] = now.lines.map((said) => ({ said: { ...said, became: [], settled: null, opened_again: null } })).reverse()
    for (const line of latest.lines) if (!('said' in line)) lines.push(line)
    return { lines: lines.sort((a, b) => lineAt(a) - lineAt(b)), more: now.hasMore }
  }, [now])
  return { page, isLoading: now.isLoading, problem: now.problem, onEarlier: () => { show(count + STEP) } }
}

function useRoom({ room, name }: Pick<RoomView, 'room' | 'name'>) {
  const store = useStore()
  const { crew, owner_name, projects } = useBasics()
  const { members } = useMembers()
  const { page, isLoading, problem, onEarlier } = usePage(room)
  const off = useNotNow()
  const rows = useRows()
  const id = typeof room === 'object' && 'issue' in room ? room.issue : undefined
  const older = useOlderRows(id ? [id] : [])
  const rowOf = (id: string) => store.row(id) ?? older.get(id)
  const row = id ? rowOf(id) : undefined
  const project = typeof room === 'object' && 'project' in room ? projects.find((p) => p.id === room.project) : undefined
  const team = row?.team ?? project?.team
  const available = members.filter(({ crew: { teams, teams_in_trash, name } }) =>
    !team || teams.includes(team) || teams.length + teams_in_trash.length === 0 || name === row?.claim?.crew)
  const all = available.map(({ crew, work }): AgentNow => ({
    id: crew.id, name: crew.name, family: crew.family, portrait: crew.portrait,
    shift: !crew.on_shift ? 'off' : work.has.length ? { working: work.has.map(({ id }) => id) } : 'free',
    waiting_on_you: work.waiting_on_you > 0, checks: work.checks[0]?.id ?? null,
    leads: projects.find(({ lead }) => lead === crew.name)?.name ?? null,
    stuck: work.has.find(({ flags }) => flags.includes('stuck'))?.id ?? null,
    finished_at: null, used_up: null,
  }))
  const authors = new Set(page?.lines.flatMap((line) => 'said' in line && !line.said.outside ? [line.said.by] : []))
  const agents = all.filter((a) => {
    if (room === 'everyone' || 'project' in room) return true
    if ('one' in room) return room.one === a.id
    if ('pair' in room) return room.pair.includes(a.id)
    return a.name === row?.claim?.crew || authors.has(a.name)
  })
  const key = roomKey(room)
  const writing = useDrafts(key)
  const saying = useSend()
  const pending = useUnsaved().some(({ op, needsYou }) => !needsYou && typeof op === 'object' &&
    (('say' in op && roomKey(op.say.room) === key) || ('comment' in op && op.comment.id === id)))
  // The attachment belongs to the issue. Only the choice of version goes with this draft.
  const [upload, setUpload] = useState<string>()
  const file = id && writing.drafts['room file']?.text
  const match = file ? /^([1-9]\d*) ([1-9]\d*) (.+)$/s.exec(file) : null
  const attached = match && file ? { id: Number(match[1]), version: Number(match[2]), name: match[3] ?? '', key: file } : undefined
  const attach = (files: File[]) => {
    const [bytes] = files
    if (!id || !bytes || upload || attached) return
    if (files.length > 1) {
      toast({ text: 'Choose one file per comment.' })
      return
    }
    setUpload(bytes.name)
    onTheirWay(store).addOne(bytes, toIssue(id)).then((added) => {
      writing.write('room file', `${String(added.id)} ${String(added.version)} ${added.name}`)
    }).catch((error: unknown) => {
      toast({ text: error instanceof Error ? error.message : 'The file couldn’t be attached. Try again.' })
    }).finally(() => { setUpload(undefined) })
  }
  const issue = (id: string) => {
    const row = rowOf(store.calledNow(id))
    return row && { title: row.title, status: row.status_kind, hasProject: row.project !== null, href: addressOf('/issue/:issue', { issue: row.id }) }
  }
  const props: RoomProps = {
    here: { room, name, agents, holder: agents.find((a) => a.name === row?.claim?.crew), status: row?.status_kind, hasCircle: false },
    page, off, others: all, owner: owner_name ?? 'You', writing, isLoading, onEarlier, issue,
    useAllDrafts, useUnsaved, write: store.write,
    saying: pending ? { ...saying, isSaving: true } : saying,
    onSay: (say, keys, then) => {
      const chosen = attached && keys.includes(attached.key) ? attached : undefined
      const files = chosen ? [{ id: chosen.id, version: chosen.version }] : []
      return saying.send({ say: { ...say, files } }, () => {
        if (chosen) writing.putAway('room file', chosen.key)
        then()
      })
    },
    onSeen: (upto) => {
      store.call({ window: { seen_room: { room, upto } } }).catch(() => {
        // The window keeps the change and shows why it could not be saved.
      })
    },
    fileHref: ({ id: file, version }) => `${addressOf('/issue/:issue/file/:file', { issue: key, file })}?version=${String(version)}`,
    files: attached ? [{ key: attached.key, name: attached.name, state: 'here' }] : upload ? [{ key: upload, name: upload, state: 'sending' }] : [],
    ...(id && !attached && !upload && { onAddFiles: attach }),
    ...(attached && { onLeaveOut: () => { writing.putAway('room file', attached.key) } }),
    circle: null, settling: {}, leaving: { isSaving: false, refused: undefined },
    onCopyLine: () => { copyLater('The command', Promise.resolve('non read new')) },
    question: (ask) => <Asking key={askKey(ask)} ask={ask} hideWho crew={crew} about={issue} off={off} {...{ useSend, useDrafts, useUnsaved }} />,
    agentWork: (id, onClose) => {
      const member = members.find(({ crew }) => crew.id === id)
      return member && <Beside member={member} onClose={onClose} />
    },
  }
  return { props, problem, rows }
}

export function ProjectRoom({ project }: { project: ProjectView }) {
  const { props, problem } = useRoom({ room: { project: project.id }, name: project.name })
  return <><Problem>{problem}</Problem><Room {...props} /></>
}

export function LiveRooms() {
  const [key] = useWords('room')
  const store = useStore()
  const { answer, problem } = useAnswer('rooms', byRoom)
  const called = store.calledNow(key)
  const listed = answer?.find(({ room }) => roomKey(room) === called)
  // An Inbox link can outlive the week an issue appears in the list.
  const id = !listed && anId.test(called) ? called : ''
  const row = useRow(id)
  const older = useOlderRows(id ? [id] : [])
  const issue = row ?? older.get(id)
  const selected = listed ?? (issue && { room: { issue: issue.id }, name: `${issue.id}, ${issue.title}` })
  const current = selected ?? (key === '' ? answer?.[0] : undefined)
  if (!answer) return <Screen title="Rooms"><Problem>{problem}</Problem></Screen>
  if (!current) return <Screen title="Rooms"><Problem>This room is unavailable. Open Rooms to choose another one.</Problem></Screen>
  return <Opened key={roomKey(current.room)} rooms={answer} current={current} open={selected?.room ?? null} />
}

function Opened({ current, open, rooms }: { current: Pick<RoomView, 'room' | 'name'>; open: RoomId | null; rooms: RoomView[] }) {
  const { props, problem, rows } = useRoom(current)
  const { crew, projects } = useBasics()
  const go = useGo()
  const listing = useSend()
  const [search, setSearch] = useState('')
  const typed = search.trim().toLowerCase()
  return <>
    <Problem>{problem ?? listing.refused}</Problem>
    <Rooms room={props} list={{
      rooms, open, crew, hrefOf: roomHref, off: props.off,
      projectColor: (id) => projects.find((p) => p.id === id)?.color ?? null,
      statusOf: (id) => props.issue(id)?.status,
      found: rows.filter((row) => `${row.id} ${row.title}`.toLowerCase().includes(typed)).slice(0, 30),
      onSearch: setSearch,
      onListRoom: (issue) => listing.send({ window: { list_room: { issue } } }, () => { go.to(roomHref({ issue })) }),
    }} />
  </>
}
