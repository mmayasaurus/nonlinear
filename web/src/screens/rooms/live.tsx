import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { textOf } from '../../parts/drafts.ts'
import { AllOff } from '../../parts/off.tsx'
import { anId } from '../../parts/pieces.ts'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { toast } from '../../parts/toast.tsx'
import { askKey } from '../../parts/question.tsx'
import type { ChangesContext } from '../../parts/side-tabs/code-tabs.tsx'
import { activeRunningCount, taskName, useRunningNow } from '../../parts/side-tabs/running.ts'
import { useSidebarState } from '../../parts/side-tabs/state.ts'
import type { AvailableFile } from '../../parts/side-tabs/tabs.tsx'
import { checkQuoteWith, type TalkSidebar } from '../../parts/side-tabs/talk-sidebar.ts'
import { TasksView } from '../../parts/side-tabs/tasks.tsx'
import { SidebarToggle } from '../../parts/side-tabs/toggle.tsx'
import { useAllDrafts, useAnswer, useBasics, useCalledNow, useDrafts, useNotNow, useRow, useRows, useSameIssue, useSend, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import { inParts } from '../../store/in-parts.ts'
import type { Answered, GoesBy } from '../../store/store.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { RoomPage as Page } from '../../wire/RoomPage.ts'
import type { SaidView as Message } from '../../wire/SaidView.ts'
import { allEmoji, marksOn, Reactions } from '../yours/reactions.tsx'
import { useMedia } from '../appearance/wear.ts'
import { copyLater } from '../copying.ts'
import { Beside, useMembers } from '../crew/live-crew.tsx'
import { agentNow } from '../crew/there.ts'
import { FactInFull } from '../find/fact.tsx'
import { toIssue } from '../files/live.ts'
import { onTheirWay } from '../files/on-their-way.ts'
import { useOlder, useOlderRows } from '../history/titles.ts'
import { search } from '../issues/search.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { ProjectPlace } from '../project/place.tsx'
import { entryNow, useGo, useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Asking } from '../waiting/waiting.tsx'
import { Become, withProject } from './become.tsx'
import { RoomTools } from './find.tsx'
import type { Line, RoomId, RoomPage, RoomView, SaidId, SaidView } from './made-of.ts'
import type { RoomsProps } from './props.ts'
import { Room, Rooms, type RoomProps } from './rooms.tsx'
import { hasSettled, lineAt, roomHref, roomKey, saidKey } from './words.ts'
import { readGiven } from './naming.ts'
import { keepMessage, NAMES, WORDS } from './write.tsx'

const LiveChangesTab = lazy(() => import('../../parts/side-tabs/code-tabs.tsx').then(({ LiveChangesTab }) => ({ default: LiveChangesTab })))
const LiveDiffTab = lazy(() => import('../../parts/side-tabs/code-tabs.tsx').then(({ LiveDiffTab }) => ({ default: LiveDiffTab })))
const LiveFileTab = lazy(() => import('../../parts/side-tabs/file-tab.tsx').then(({ LiveFileTab }) => ({ default: LiveFileTab })))

export const byRoom: GoesBy = { parts: ['rooms', 'names', 'teams', 'projects', 'trash'] }
export { roomHref } from './words.ts'

export function useUnreadRooms() {
  return useAnswer('rooms', byRoom).answer?.reduce((count, room) => count + room.new, 0)
}

type Part = { window: { room_page: { room: RoomId; before: SaidId | null; limit: number } } }
const STEP = 50

const numberOf = ({ id }: Pick<Message, 'id'>) => 'message' in id ? id.message : id.comment

// The store checks every part while you type. Only sort a page when it changes.
// The clock can go back, so only the numbers give a safe page boundary.
const ordered = new WeakMap<Page, Message[]>()
function messagesOf(page: Page) {
  const known = ordered.get(page)
  if (known) return known
  const messages = page.lines.flatMap((line) => 'said' in line ? [line.said] : []).sort((a, b) => numberOf(b) - numberOf(a))
  ordered.set(page, messages)
  return messages
}

function usePage(room: RoomId, sameRoom: string) {
  const store = useStore()
  const data = useWhichData()
  const [count, show] = useState(STEP)
  // Only a comment or a message can be a cursor. Questions and handoffs come with the newest part.
  const read = useMemo(() => inParts(
    (part: Part) => store.answered(part) as Answered<Page>,
    messagesOf,
    numberOf,
    STEP,
  ), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(sameRoom, data, (n, limit) => {
    const before = n === null ? null : typeof room === 'object' && 'issue' in room ? { comment: n } : { message: n }
    return { window: { room_page: { room, before, limit } } }
  }, count))
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => {
      const { room, before } = part.window.room_page
      const issues = typeof room === 'object' && 'issue' in room ? [room.issue] : []
      const asks = before === null && typeof room === 'object' && ('project' in room || 'issue' in room)
      return store.watch(part, { issues, parts: asks ? ['rooms', 'names', 'asks', 'trash', 'brain'] : ['rooms', 'names', 'trash', 'brain'] })
    })
    return () => { for (const end of ends) end() }
  }, [asked, store])
  const page = useMemo((): RoomPage | null => {
    const latest = now.answers[0]
    if (!latest) return null
    const receipts = new Map<string, Map<number, number>>()
    for (const part of now.answers) for (const [post, crew, at] of part.read_by) {
      const key = saidKey(post)
      const readers = receipts.get(key) ?? new Map<number, number>()
      readers.set(crew, at)
      receipts.set(key, readers)
    }
    const decisions = new Map<string, { decision: number }[]>()
    for (const part of now.answers) for (const [post, decision] of part.decisions) {
      const key = saidKey(post)
      const made = decisions.get(key) ?? []
      if (!made.some((one) => one.decision === decision)) made.push({ decision })
      decisions.set(key, made)
    }
    const lines: Line[] = now.lines.map((said) => {
      const readBy = receipts.get(saidKey(said.id)) ?? new Map<number, number>()
      for (const { to, state } of said.names) if (to !== null && 'read' in state) readBy.set(to, state.read)
      return { said: { ...said, readBy, became: decisions.get(saidKey(said.id)) ?? [], settled: null, opened_again: null } }
    }).reverse()
    for (const line of latest.lines) if (!('said' in line)) lines.push(line)
    return { unread: latest.unread, participants: latest.participants, lines: lines.sort((a, b) => lineAt(a) - lineAt(b)), more: now.hasMore }
  }, [now])
  const onEarlier = (byHand = false) => {
    if (now.problem === undefined) show(count + STEP)
    // A jump can ask again after every render. Only a press retries a failed page.
    else if (byHand) for (const part of now.parts) {
      if (store.answered(part).problem !== undefined) store.askAgain(part).catch(() => {
        // The page shows the error.
      })
    }
  }
  return { page, isLoading: now.isLoading, problem: now.problem, onEarlier }
}

function CommentReactions({ issue, comment }: { issue: IssueView; comment: number }) {
  const sending = useSend()
  const react = (add: boolean) => (emoji: string, then: () => void) => {
    sending.send({ react: { id: issue.id, comment, emoji, add } }, then)
  }
  return <Reactions about={`comment c${String(comment)}`} marks={marksOn(issue.reactions, comment, () => sending.isSaving)}
    all={allEmoji} onReact={react(true)} onTakeBack={react(false)} refused={sending.refused} />
}

export function useRoomSidebar(room: RoomId, open: boolean, tasks: boolean) {
  return useSidebarState(`room-${roomKey(room)}`, { open, width: 340 }, tasks)
}

function useRoom({ room, name }: Pick<RoomView, 'room' | 'name'>) {
  const store = useStore()
  const { crew, owner_name, projects } = useBasics()
  const { members } = useMembers()
  const key = roomKey(room)
  const sameRoom = useSameIssue(key)
  const { page, isLoading, problem, onEarlier } = usePage(room, sameRoom)
  const off = useNotNow()
  const isSmall = useMedia('(max-width: 1000px), (max-height: 680px)')
  const id = typeof room === 'object' && 'issue' in room ? room.issue : undefined
  const oneAgentId = typeof room === 'object' && 'one' in room ? room.one : undefined
  const oneMember = oneAgentId !== undefined ? members.find((m) => m.crew.id === oneAgentId) : undefined
  const who = oneAgentId !== undefined ? { agent: oneAgentId } : id ? { issue: id } : undefined
  const sidebarController = useRoomSidebar(room, !isSmall, who !== undefined)
  const running = useRunningNow(who)
  const { answer: detail } = useAnswer(id ? { view: { id } } : undefined, { issues: id ? [id] : [] })
  const availableFiles = useMemo<AvailableFile[]>(() => detail?.attachments.map((file) => ({
    issue: detail.id, fileId: file.id, name: file.name, version: file.versions[0]?.version,
  })) ?? [], [detail])
  const currentIssueId = oneMember?.work.has[0]?.id ?? oneMember?.work.checks[0]?.id
  const changesContext: ChangesContext = useMemo(() => {
    if (id !== undefined) return { mode: 'issue', issueId: id }
    if (oneAgentId !== undefined) return { mode: 'agent', agentName: oneMember?.crew.name ?? name, currentIssueId }
    if (typeof room === 'object' && 'project' in room) return { mode: 'pick', projectId: room.project }
    return { mode: 'pick' }
  }, [id, oneMember, room, oneAgentId, name, currentIssueId])
  const sidebar: TalkSidebar = {
    controller: sidebarController,
    checkQuote: checkQuoteWith(store),
    defaultWidth: 340,
    isActiveSurface: true,
    supportsTasks: who !== undefined,
    runningCount: activeRunningCount(running.data),
    availableFiles,
    renderTab: (tab, { onQuote, onOpenOwnTab, defaultOverview }) => {
      switch (tab.kind) {
        case 'overview':
          return defaultOverview
        case 'changes':
          return (
            <Suspense fallback={<p className="sfile-loading">Loading changes…</p>}>
              <LiveChangesTab
                tab={tab}
                context={changesContext}
                onUpdateTab={(patch) => { sidebarController.update(tab.id, patch) }}
                onOpenOwnTab={onOpenOwnTab}
                onQuote={onQuote}
              />
            </Suspense>
          )
        case 'diff':
          return (
            <Suspense fallback={<p className="sfile-loading">Loading changes…</p>}>
              <LiveDiffTab tab={tab} agentName={changesContext.mode === 'agent' ? changesContext.agentName : undefined} onQuote={onQuote} />
            </Suspense>
          )
        case 'file':
          return (
            <Suspense fallback={<p className="sfile-loading">Loading file…</p>}>
              <LiveFileTab
                issueId={tab.issue}
                fileId={tab.fileId}
                fileName={tab.name}
                version={tab.version}
              />
            </Suspense>
          )
        case 'tasks':
          return (
            <TasksView
              source={{ ...running, onAskAgentToStop: (item) => {
                const draft = textOf(writing, WORDS)
                const names = readGiven(textOf(writing, NAMES)).map(({ tail, key }) => ({ at: draft.length - tail, key }))
                keepMessage(writing, saying, (draft ? draft + '\n' : '') + `Please stop “${taskName(item)}”.`, names)
                if (isSmall) sidebarController.toggle(false)
              } }}
              agentName="the agent"
              selectedId={tab.selected}
              onSelectId={(selected) => {
                sidebarController.update(tab.id, (current) => (current.kind === 'tasks' ? { ...current, selected } : current))
              }}
            />
          )
      }
    },
  }
  const older = useOlderRows(id ? [id] : [])
  const rowOf = (id: string) => store.row(id) ?? older.get(id)
  const row = id ? rowOf(id) : undefined
  const project = typeof room === 'object' && 'project' in room ? projects.find((p) => p.id === room.project) : undefined
  const team = row?.team ?? project?.team
  const available = members.filter(({ crew: { teams, teams_in_trash, name } }) =>
    !team || teams.includes(team) || project?.partner_teams?.some((other) => teams.includes(other)) === true || teams.length + teams_in_trash.length === 0 || name === row?.claim?.crew)
  const all = available.map((member) => agentNow(member, projects))
  const participants = useMemo(() => new Set(page?.participants), [page])
  const agents = all.filter((a) => {
    if (room === 'everyone' || 'project' in room) return true
    if ('one' in room) return room.one === a.id
    if ('pair' in room) return room.pair.includes(a.id)
    return a.name === row?.claim?.crew || participants.has(a.id)
  })
  const writing = useDrafts(key)
  const saying = useSend()
  const undoing = useUndoing()
  const trash = useSend(undoing.sent)
  const pending = useUnsaved().some(({ op, needsYou }) => !needsYou && typeof op === 'object' &&
    (('say' in op && store.calledNow(roomKey(op.say.room)) === key) || ('comment' in op && store.calledNow(op.comment.id) === id)))
  // The attachment belongs to the issue. Only the choice of version goes with this draft.
  const [upload, setUpload] = useState<string>()
  const file = id && writing.drafts['room file']?.text
  const match = file ? /^([1-9]\d*) ([1-9]\d*) (.+)$/s.exec(file) : null
  const attached = match && file ? { id: Number(match[1]), version: Number(match[2]), name: match[3] ?? '', key: file } : undefined
  const attach = (files: File[]) => {
    const [bytes] = files
    if (!id || !bytes || upload || file) return
    if (files.length > 1) {
      toast({ text: 'Choose one file per comment.' })
      return
    }
    // The issue page can open before the upload finishes. Keep Send off there too.
    // On returning to the room the owner can remove this upload and choose another file
    // with the same name before the first one arrives.
    const waiting = `waiting-${crypto.randomUUID()} ${bytes.name}`
    setUpload(bytes.name)
    writing.write('room file', waiting)
    onTheirWay(store).addOne(bytes, toIssue(id)).then((added) => {
      if (store.drafts(key).drafts['room file']?.text !== waiting) return
      writing.write('room file', `${String(added.id)} ${String(added.version)} ${added.name}`)
    }).catch((error: unknown) => {
      toast({ text: error instanceof Error ? error.message : 'The file couldn’t be attached. Try again.' })
    }).finally(() => { setUpload(undefined) })
  }
  const issue = (id: string) => {
    const row = rowOf(store.calledNow(id))
    return row && { title: row.title, status: row.status_kind, hasProject: row.project !== null, href: addressOf('/issue/:issue', { issue: row.id }) }
  }
  const go = useGo()
  const listing = useSend()
  const [post] = useWords('post')
  const [resume, setResume] = useWords('decision')
  // Check an old link with one row before loading the pages leading up to it.
  const before = Number(post.slice(1)) + 1
  const valid = /^[cm][1-9][0-9]*$/.test(post) && Number.isSafeInteger(before) && post[0] === (id ? 'c' : 'm')
  const loaded = valid && page?.lines.some((line) => 'said' in line && saidKey(line.said.id) === post)
  const probe = useAnswer(valid && !loaded && page?.more ? { window: { room_page: {
    room, before: id ? { comment: before } : { message: before }, limit: 1,
  } } } : undefined, byRoom)
  const found = loaded || probe.answer?.lines.some((line) => 'said' in line && saidKey(line.said.id) === post)
  const linked = useMemo(() => found ? { key: post } : undefined, [post, found])
  // Closing a search leaves the reader at its match. A new link in the same room
  // takes precedence over the old search, even before the new message has loaded.
  const [search, setSearch] = useState<{ post: string; hit: { key: string } | undefined }>()
  const setMatch = useCallback((hit: { key: string } | undefined) => {
    setSearch((last) => hit || last?.post === post ? { post, hit } : undefined)
  }, [post])
  const [chosen, decide] = useState<SaidView>()
  const resuming = resume === 'resume' && valid && writing.drafts[`become ${post}`] !== undefined
  const original = resuming && page ? [...page.lines, ...probe.answer?.lines ?? []].find((line) => 'said' in line && saidKey(line.said.id) === post) : undefined
  const making = chosen ?? (original && 'said' in original ? original.said : resuming && page && (!page.more || probe.answer)
    ? { id: id ? { comment: before - 1 } : { message: before - 1 } } : undefined)
  const saving = useSend()
  const [decision, showDecision] = useState<number>()
  const dialog = decision !== undefined ? <FactInFull hit={{ id: String(decision) }} onClose={() => { showDecision(undefined) }} /> : making && (
    <Become kind="decision" said={making} face={'by' in making ? all.find((agent) => agent.name === making.by)?.portrait : undefined}
      owner={owner_name ?? 'You'} project={project?.id ?? row?.project ?? null}
      projects={projects} decisions={[]} writing={writing} saving={saving} off={off}
      returnTo={() => document.querySelector<HTMLElement>('.room-write textarea')}
      onClose={() => { decide(undefined); if (resume) setResume(''); saving.forget() }}
      onSave={(what, then) => {
        if ('decision' in what) {
          const { text, from, project } = what.decision
          saving.send({ window: { decide_from: { room, text, from, project } } }, () => { then(store.drafts(key)) })
        }
      }}
    />
  )
  const [hidesSettled, hideSettled] = useState(false)
  const anySettled = useMemo(() => hasSettled(page?.lines ?? []), [page])
  const [markedThrough, mark] = useState(0)
  if (markedThrough && page?.unread && numberOf({ id: page.unread[0] }) > markedThrough) mark(0)
  const newest = useMemo(() => page?.lines.reduce<SaidView | undefined>((last, line) =>
    'said' in line && (!last || numberOf(line.said) > numberOf(last)) ? line.said : last, undefined), [page])
  const controls = {
    hidesSettled,
    onSettled: anySettled ? () => { hideSettled(!hidesSettled) } : undefined,
    onMark: newest && page?.unread ? () => {
      listing.send({ window: { seen_room: { room, upto: newest.id } } }, () => { mark(numberOf(newest)) })
    } : undefined,
    onHide: id ? () => {
      const entry = entryNow()
      listing.send({ window: { list_room: { issue: id, hide: true } } }, () => { if (entryNow() === entry) go.to(addressOf('/rooms')) })
    } : undefined,
  }
  const props: RoomProps = {
    controls,
    jump: search?.post === post ? search.hit : linked, markedAll: markedThrough > 0, onDecide: decide, onOpenDecision: showDecision, hidesSettled,
    tools: <RoomTools key={post} room={room} href={roomHref} off={off} onJump={setMatch}
      {...controls}
    />,
    onCopyLink: (post) => { copyLater('The message link', Promise.resolve(roomHref(room, post))) },
    underComment: (comment) => detail && <AllOff value={off}><CommentReactions key={comment} issue={detail} comment={comment} /></AllOff>,
    here: { room, name, agents, fields: detail?.fields, holder: agents.find((a) => a.name === row?.claim?.crew), status: row?.status_kind, hasCircle: false },
    sameRoom, page, off, others: all, owner: owner_name ?? 'You', writing, isLoading, onEarlier, issue,
    useAllDrafts, useUnsaved, write: store.write,
    saying: pending ? { ...saying, isSaving: true } : saying,
    onSay: (say, keys, then) => {
      const chosen = attached && keys.includes(attached.key) ? attached : undefined
      const files = chosen ? [{ id: chosen.id, version: chosen.version }] : []
      return saying.send({ say: { ...say, files } }, () => {
        if (chosen) writing.putAway('room file', chosen.key)
        then(textOf(store.drafts(key), WORDS))
      })
    },
    onTrash: (post) => {
      const what = 'comment' in post ? { kind: 'comment' as const, id: String(post.comment) } : { kind: 'message' as const, id: String(post.message) }
      trash.send({ owner: { trash: [what] } }, (events) => {
        if (events) undoing.changed('Message moved to Trash.', events, id ? [id] : [])
      })
    },
    onSeen: (upto) => {
      store.call({ window: { seen_room: { room, upto } } }).catch(() => {
        // The window keeps the change and shows why it could not be saved.
      })
    },
    fileHref: ({ id: file, version }) => `${addressOf('/issue/:issue/file/:file', { issue: key, file })}?version=${String(version)}`,
    files: attached ? [{ key: attached.key, name: attached.name, state: 'here' }]
      : upload ? [{ key: upload, name: upload, state: 'sending' }]
      : file ? [{ key: file, name: file.replace(/^waiting(?:-[a-f0-9-]+)? /, ''), state: { refused: 'Wait for the upload or remove the file and attach it again.' } }] : [],
    ...(id && !file && !upload && { onAddFiles: attach }),
    ...(file && !upload && { onLeaveOut: () => { writing.putAway('room file', file) } }),
    circle: null, settling: {}, leaving: { isSaving: false, refused: undefined },
    onCopyLine: () => { copyLater('The command', Promise.resolve('non read new')) },
    question: (ask) => <Asking key={askKey(ask)} ask={ask} hideWho crew={crew} about={issue} off={off} {...{ useSend, useDrafts, useUnsaved }} />,
    agentWork: (id, onClose) => {
      const member = members.find(({ crew }) => crew.id === id)
      return member && <Beside member={member} onClose={onClose} />
    },
    sidebar,
  }
  return { props, dialog, problem: problem ?? trash.refused ?? listing.refused }
}

export function ProjectRoom({ project }: { project: ProjectView }) {
  const { props, dialog, problem } = useRoom({ room: { project: project.id }, name: project.name })
  const toggle = props.sidebar && (
    <SidebarToggle
      isOpen={props.sidebar.controller.state.open}
      runningCount={props.sidebar.runningCount}
      onToggle={() => { props.sidebar?.controller.toggle() }}
    />
  )
  return (
    <ProjectPlace project={project} page="room" extra={<>{props.tools}{toggle}</>}>
      <Problem>{problem}</Problem>
      <Room {...props} />
      {dialog}
    </ProjectPlace>
  )
}

export function RoomDraft({ about }: { about: string }) {
  const writing = useDrafts(about)
  const drop = useThrowAway(writing)
  return <YouWereWriting {...writing} drop={(name) => { drop(withProject(name)) }} gone={(name) => name === WORDS || (name.startsWith('become ') && !name.endsWith(' project')) ? 'in a room that’s no longer available' : null} />
}

/** So many lines are drawn. Whoever looks for another one types more of it. */
const MOST = 30

/** The issues for which a room can be brought into the list. The window itself has only the open ones and
    what was finished lately, so the server is asked for a number that somebody types. */
function useIssuesFound(typed: string): Pick<RoomsProps, 'found' | 'nothing' | 'more'> {
  const { teams } = useBasics()
  const rows = useRows()
  const store = useStore()
  const words = typed.trim().replace(/^#(?=\d)/, '')
  const ids = useMemo(() => anId.test(words) ? [words.toUpperCase()] : /^[1-9]\d{0,15}$/.test(words) ? teams.map(({ prefix }) => `${prefix}-${words}`) : [], [words, teams])
  const older = useOlder(ids)
  // An issue that was moved to another team answers to its old number, too.
  const named = [...ids.flatMap((id) => store.row(id) ?? []), ...older.pages.flatMap((page) => page.rows)]
  const hits = useMemo(() => search(rows, words), [rows, words])
  const all = [...named, ...hits.filter(({ id }) => !named.some((one) => one.id === id))]
  return {
    found: all.length === 0 && older.isLoading ? null : all.slice(0, MOST),
    more: Math.max(0, all.length - MOST),
    nothing: older.problem ?? (ids.length > 0 ? 'No issue has this number.' : 'No open or recently finished issue matches. Type the number of an older one.'),
  }
}

export function LiveRooms() {
  const isBuilt = useIsBuilt()
  const [key] = useWords('room')
  const { answer, problem } = useAnswer('rooms', byRoom)
  const called = useCalledNow(key)
  const sameRoom = useSameIssue(called)
  const listed = answer?.find(({ room }) => roomKey(room) === called)
  // An Inbox link can outlive the week an issue appears in the list.
  const id = !listed && anId.test(called) ? called : ''
  const row = useRow(id)
  const older = useOlder(id ? [id] : [])
  const issue = row ?? older.rows.get(id)
  const selected = listed ?? (issue && { room: { issue: issue.id }, name: `${issue.id}, ${issue.title}` })
  const current = selected ?? (key === '' ? answer?.[0] : undefined)
  const { crew, projects } = useBasics()
  const store = useStore()
  const off = useNotNow()
  const go = useGo()
  const listing = useSend()
  const [typed, onSearch] = useState('')
  const [name, onName] = useState('')
  const [unread, onUnread] = useState(false)
  const issues = useIssuesFound(typed)
  if (!answer) return <Screen title="Rooms"><Problem>{problem}</Problem></Screen>
  const list: RoomsProps = {
    rooms: answer, open: selected?.room ?? null, crew, hrefOf: roomHref, off,
    filter: { name, unread, onName, onUnread },
    ...(isBuilt('/chats') && { chatsHref: addressOf('/chats') }),
    projectColor: (id) => projects.find((p) => p.id === id)?.color ?? null,
    statusOf: (id) => store.row(id)?.status_kind,
    ...issues, onSearch,
    onListRoom: (issue) => {
      const entry = entryNow()
      return listing.send({ window: { list_room: { issue, hide: false } } }, () => { if (entryNow() === entry) go.to(roomHref({ issue })) })
    },
  }
  if (!current) return <>
    <Problem>{listing.refused ?? older.problem ?? (older.isLoading ? undefined : 'This room is unavailable. Choose another room or check Trash.')}</Problem>
    {!older.isLoading && (id || called.startsWith('room-')) && <div className="room-lost"><RoomDraft key={sameRoom} about={called} /></div>}
    <Rooms room={null} list={list} />
  </>
  return <Opened key={sameRoom} current={current} list={list} refused={listing.refused} />
}

function Opened({ current, list, refused }: { current: Pick<RoomView, 'room' | 'name'>; list: RoomsProps; refused: string | undefined }) {
  const { props, dialog, problem } = useRoom(current)
  return <>
    {dialog}
    <Problem>{problem ?? refused}</Problem>
    <Rooms room={props} list={{ ...list, statusOf: (id) => props.issue(id)?.status }} />
  </>
}
