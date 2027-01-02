import { Actions } from '../../parts/actions/actions.tsx'
import { NoticeActions } from '../../parts/actions/lines.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import { sendKeyCaps, sendKeyHint, sendsHere } from '../../keys.ts'
import { whileAway } from '../../parts/away.ts'
import { Icon } from '../../icons/icon.tsx'
import { Flag, flagKind, FlagMark, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Overdue, When } from '../../parts/ago.tsx'
import { AgentPortrait } from '../../parts/agent-portrait.tsx'
import { Tick } from '../../parts/tick.tsx'
import { Button } from '../../parts/button.tsx'
import { textOf, type Sending } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { PageField } from '../../parts/page/page-field.tsx'
import type { FocusEditor } from '../../parts/page/page-text.tsx'
import { flagWords } from '../../parts/flag-words.ts'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import { useSendGuard, useSendWith } from '../../parts/send-with.ts'
import { TextLink } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { number } from '../../parts/number.ts'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Op } from '../../wire/Op.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { canvasHref } from '../canvas/called.ts'
import { pageHref } from '../find/leads.ts'
import { crewNowOf, GiveIssue, type GiveTo } from '../issue/holder.tsx'
import type { CrewNow } from '../issue/props.ts'
import { flagsOf } from '../issues/flags.ts'
import { Opened, PaneList, Panes, Quiet, Quote, Screen, useStaysOpen, type PaneGroup, type PaneListRef } from '../panes/panes.tsx'
import type { FromStore } from '../panes/store.ts'
import type { CircleView } from '../rooms/made-of.ts'
import { useSentOnce } from '../rooms/taken.ts'
import { roomExtras } from '../rooms/write.tsx'
import { circleSaid, circleWhy, roomKey, saidKey, writerOf } from '../rooms/words.ts'
import { counted } from '../said/said.ts'
import { viewAddress } from '../yours/saved-views.tsx'
import { reviewHref } from '../issue/pulls.tsx'
import { sayInbox, sayNow, sortInbox, type NewsLine } from './lines.ts'
import './inbox.css'

/** So many suggestions show at first, and with each press. */
export const SUGGESTED = 15

/** The name of the draft of a comment, among the drafts of its issue. */
export const COMMENT = 'comment'

/** The two lists of the Inbox. */
export type InboxPart = 'activity' | 'suggested'

export interface InboxProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts' | 'useAllDrafts' | 'write'> {
  lines: readonly NewsLine[]
  /** When the owner was here before. `null`: never. */
  since: number | null
  /** When this visit began. It has to stay the same for as long as the visit lasts, or the lines
      would go to another place while they are read. */
  began: number
  crew: readonly CrewView[]
  teams?: readonly TeamView[] | undefined
  projects?: readonly Pick<ProjectView, 'id' | 'name'>[] | undefined
  views?: readonly { id: number; name: string }[] | undefined
  /** The agents that can take work in `team`, with what each is doing now. */
  crewNow?: ((team: string) => readonly CrewNow[]) | undefined
  /** The issue as it is now. */
  row: (issue: string) => IssueRow | undefined
  hrefOf: (issue: string) => string
  /** Like "2026-12-26": for what is overdue. */
  today: string
  /** The number of the line that is open. `null`: the first one. */
  open: number | null
  onOpen: (line: number) => void
  /** These lines were read, by their numbers. */
  onRead: (lines: readonly number[]) => void
  /** "Mark all as read": those too that aren't on the page yet. A line that comes in at that
      moment stays new. */
  onReadAll: () => void
  /** How many unread lines there are in all, including any on earlier pages. */
  unreadCount?: number | undefined
  total?: number | undefined
  /** There are earlier ones than those in `lines`. */
  hasMore?: boolean
  onMore?: () => void
  /** What happened, or what agents suggest. Without it the line that is open says which, and else
      whichever has something in it. */
  part?: InboxPart | undefined
  onPart?: ((part: InboxPart) => void) | undefined
  /** How many lines about suggestions there are in all. `lines` has the newest of them. */
  suggestedTotal?: number | undefined
  onMoreSuggested?: () => void
  /** The same as `isLoading` and `problem`, for those about suggestions. */
  suggestedState?: { isLoading: boolean; problem: string | undefined }
  isLoading?: boolean
  /** Why the lines couldn't be read just now. Those that are there stay. */
  problem?: string | undefined
  /** Gives the issue to `to`, ending `from`'s claim if one was shown. Without it there is no button. */
  onGive?: GiveTo
  waitingHref: string
  /** What an agent suggests for a page, with the answers. */
  suggestions?: ComponentType<{ page: number; by: string | null; isGone?: boolean }> | undefined
  /** Where the room is in which two agents went back and forth. */
  roomHref?: (circle: CircleView) => string
  messageHref?: (room: CircleView['room']) => string
  /** "Leave it", at such a line: it is fine as it is. */
  onLeaveCircle?: (circle: CircleView, then: () => void) => void
  /** How far that has come, by `roomKey` of the room, also if it was sent before somebody looked at
      another line and came back. */
  leaving?: Readonly<Record<string, Sending>>
  off?: string | undefined
}

/** "Inbox": what happened. Nothing in it needs an answer. */
export function Inbox(props: InboxProps) {
  const { lines, since, began, open, onOpen, onRead, onReadAll, unreadCount, hasMore = false, onMore, off } = props
  const [onlyUnread, setOnlyUnread] = useState(false)
  const sorted = sortInbox(lines, began)
  // Keep the message open after reading it, even when it leaves the filtered list.
  const happened = [...sorted.look, ...sorted.well, ...sorted.before]
  const isSuggested = sorted.suggested.some(({ id }) => id === open) || (happened.length === 0 && sorted.suggested.length > 0)
  const [own, setOwn] = useState<InboxPart>()
  const part = props.part ?? own ?? (isSuggested ? 'suggested' : 'activity')
  const all = part === 'suggested' ? sorted.suggested : happened
  // What goes wrong in one of the two lists keeps nobody from the other one.
  const { isLoading = false, problem } = part === 'suggested' ? props.suggestedState ?? props : props
  const unreadOnly = (line: NewsLine) => line.read_at === null
  const unread = all.filter(unreadOnly).map(({ id }) => id)
  const moreSuggested = Math.max(0, (props.suggestedTotal ?? 0) - sorted.suggested.length)
  const unreadHere = lines.filter(unreadOnly).length
  const isMore = part === 'suggested' ? moreSuggested > 0 : hasMore
  const earlierUnread = isMore && (unreadCount === undefined || unreadCount > unreadHere)
  const reading = useRef(new Set<number>())
  const filtering = useRef(false)
  useLayoutEffect(() => {
    filtering.current = false
    if (reading.current.size) reading.current = new Set(unread.filter((id) => reading.current.has(id)))
  })
  const read = (ids: number[]) => {
    if (off !== undefined || !ids.length) return
    if (onlyUnread) for (const id of ids) reading.current.add(id)
    onRead(ids)
  }
  const suggested = part === 'activity' ? [] : onlyUnread ? sorted.suggested.filter(unreadOnly) : sorted.suggested
  const look = part === 'suggested' ? [] : onlyUnread ? sorted.look.filter(unreadOnly) : sorted.look
  const well = part === 'suggested' ? [] : onlyUnread ? sorted.well.filter(unreadOnly) : sorted.well
  const before = onlyUnread || part === 'suggested' ? [] : sorted.before
  // Each of the two lists has a line that opens by itself, and keeps it while somebody looks at the other.
  const [firstOfThese, firstOfThose] = [happened[0], sorted.suggested[0]].map((line) => line && String(line.id))
  const openHere = { activity: useStaysOpen(null, firstOfThese), suggested: useStaysOpen(null, firstOfThose) }
  const isOpen = open === null ? openHere[part] : String(open)
  const shown = all.find(({ id }) => String(id) === isOpen)
  const waiting = Math.max(props.suggestedTotal ?? 0, sorted.suggested.length)
  const total = onlyUnread ? unreadCount : props.total
  const sub = part === 'suggested' ? `${counted(waiting, 'item')} to review. Suggestions take effect only when accepted.`
    : total === undefined ? 'Recent activity. No reply needed.' : `${counted(total, onlyUnread ? 'unread item' : 'item')}. No reply needed.`
  const lost = <Lost {...props} />
  const list = useRef<PaneListRef>(null)
  const column = useRef<HTMLDivElement>(null)
  const earlier = onlyUnread ? earlierUnread : isMore
  const goFurther = part === 'suggested' ? props.onMoreSuggested : onMore
  useEffect(() => {
    const box = column.current?.querySelector<HTMLElement>('.pane-list')
    if (!box || !earlier || !goFurther || isLoading || problem !== undefined) return
    // An unread page can be shorter than the window, even empty.
    const lookAhead = () => {
      if (box.clientHeight && box.scrollHeight - box.scrollTop - box.clientHeight < 400) goFurther()
    }
    const size = new ResizeObserver(lookAhead)
    size.observe(box)
    box.addEventListener('scroll', lookAhead)
    return () => {
      size.disconnect()
      box.removeEventListener('scroll', lookAhead)
    }
  }, [earlier, isLoading, goFurther, problem, lines, onlyUnread])
  // "Leave it" takes its line away. The line after it has the focus then, or the one before.
  const goOn: ReturnTo = () => {
    const at = all.findIndex(({ id }) => id === shown?.id)
    const next = all[at + 1] ?? all[at - 1]
    if (next) list.current?.focusOn(String(next.id))
    const has = document.activeElement
    return has instanceof HTMLElement && has !== document.body ? has : null
  }

  if (lines.length === 0 && part === 'activity' && problem === undefined) {
    return (
      <Screen title="Inbox" sub={sub}>
        {lost}
        <Quiet>
          <Empty icon="inbox" title="No activity yet" actions={<Button href={props.waitingHref}>Go to Waiting on you</Button>}>
            See when agents complete issues, get stuck, or hand work back. For questions that need an answer, open Waiting on
            you.
          </Empty>
        </Quiet>
      </Screen>
    )
  }

  const group = (key: string, title: string, some: readonly NewsLine[], more: Partial<PaneGroup>): PaneGroup[] =>
    some.length === 0
      ? []
      : [{ key, title, note: some.length, ...more, items: some.map((line) => {
          const said = lineSaid(line, props)
          const issue = rowOf(line, props)
          return {
            key: String(line.id), said, content: <Line line={line} row={issue} projects={props.projects} />,
            actions: <Actions inside name={said} href={`/inbox?open=${String(line.id)}`}>
              <NoticeActions issue={issue && props.hrefOf(issue.id)} read={() => { read([line.id]) }} off={off ?? (line.read_at === null ? undefined : 'Already read')} />
            </Actions>,
          }
        }) }]
  // A line that nobody read yet can be older than that.
  const isSince = since !== null && [...look, ...well].every(({ at }) => at >= since)
  const awayPart = <>While you were away{isSince && <small>Since <When at={since} /></small>}</>
  const groups = [
    ...group('suggested', 'From your agents', suggested, moreSuggested > 0 && !onlyUnread ? { note: number(waiting) } : {}),
    ...group('look', 'Worth a look', look, { part: awayPart }),
    ...group('well', 'Went well', well, look.length === 0 ? { part: awayPart } : {}),
    ...group('before', 'Before that', before, { note: undefined, isPart: true }),
  ]
  const hasUnread = unreadHere > 0 || (unreadCount !== undefined ? unreadCount > 0 : hasMore || moreSuggested > 0)
  return (
    <Screen
      title="Inbox"
      sub={sub}
      right={<>
        <Tick label="Unread only" isSelected={onlyUnread}
          onChange={(on) => {
            filtering.current = true
            setOnlyUnread(on)
            const first = unread[0]
            if (on && first !== undefined && shown?.read_at !== null) onOpen(first)
          }} />
        <Button
          icon="check"
          off={off ?? (hasUnread ? undefined : 'No unread activity')}
          onPress={() => {
            if (onlyUnread) reading.current = new Set(unread)
            onReadAll()
          }}
        >
          Mark all as read
        </Button>
      </>}
    >
      {lost}
      <Panes>
        <div className="inbox-list" ref={column}>
          <div className="inbox-parts">
            <Segments<InboxPart> label="Inbox view" size="medium" value={part} onChange={(to) => {
              setOwn(to)
              props.onPart?.(to)
            }}
              choices={[{ id: 'activity', name: 'Activity' }, { id: 'suggested', name: waiting === 0 ? 'Suggested' : `Suggested ${number(waiting)}` }]} />
          </div>
          <PaneList
            key={part}
            ref={list}
            label={part === 'suggested' ? 'Suggestions from your agents' : 'What happened'}
            groups={groups}
            isOwn={(key) => filtering.current || reading.current.has(Number(key))}
            open={shown && (!onlyUnread || shown.read_at === null) ? String(shown.id) : null}
            // A press or Enter reads a line, also the one that is open already: the first one
            // of a visit opens by itself, and would stay new otherwise.
            onPress={(key) => {
              const id = Number(key)
              if ((!onlyUnread || id === shown?.id) && unread.includes(id)) read([id])
            }}
            onOpen={(key) => {
              const next = Number(key)
              onOpen(next)
              // Keep the new selection under the arrow keys until the reader moves on.
              read(unread.filter((id) => id === next ? !onlyUnread : id === shown?.id))
            }}
          />
          {onlyUnread && unread.length === 0 && !problem && (
            <p className="inbox-more" role="status">{earlierUnread ? 'Looking for unread items…' : 'No unread activity.'}</p>
          )}
          {problem !== undefined && <Refused what="Couldn’t load Inbox just now.">{problem}</Refused>}
          {problem !== undefined && onMore && <Button size="small" again onPress={onMore}>Try again</Button>}
        </div>
        {shown?.circle ? <Circle {...props} key={shown.id} circle={shown.circle} returnTo={goOn} /> : shown ? <Shown {...props} key={shown.id} line={shown} /> : (
          <Quiet>{all.length > 0 ? <Empty title="This item is no longer available.">Select another item in the sidebar.</Empty>
            : part === 'suggested' ? <Empty icon="comment" title="No suggestions waiting">You can accept, edit or decline your agents’ suggestions here or on the page.</Empty>
              : problem !== undefined ? null : <Empty icon="inbox" title="No activity yet">See when agents complete issues, get stuck, or hand work back.</Empty>}</Quiet>
        )}
      </Panes>
    </Screen>
  )
}

/** A comment that was written here, and whose line went away meanwhile. It is still a draft
    of its issue, and the page of that issue shows it in its own field. Here it would be
    nowhere. Only what had a line during this visit: other drafts belong to other pages. */
function Lost({ lines, useAllDrafts, write, suggestions: Suggestions }: InboxProps) {
  const all = useAllDrafts()
  const now = new Set(lines.flatMap(({ issue }) => issue ?? []))
  const [had, setHad] = useState<ReadonlySet<string>>(now)
  if ([...now].some((issue) => !had.has(issue))) setHad(new Set([...had, ...now]))
  // The same for what was written about a suggestion that somebody else has answered.
  const pages = lines.flatMap(({ page_suggested: page, by }) => (page ? [{ page: page.id, by }] : []))
  const [hadPages, setHadPages] = useState(pages)
  const isIn = (some: typeof pages, { page, by }: typeof pages[number]) => some.some((one) => one.page === page && one.by === by)
  const newPages = pages.filter((one) => !isIn(hadPages, one))
  if (newPages.length > 0) setHadPages([...hadPages, ...newPages])
  const drafts = Object.fromEntries(all.filter(({ name, about }) => name === COMMENT && had.has(about)).map(({ about, from, text }) => [about, { from, text }]))
  return (
    <div className="pane-lost">
      <YouWereWriting
        drafts={drafts}
        gone={(issue) => (now.has(issue) ? null : `a comment on ${issue}, whose line isn’t here any more`)}
        write={(issue, text) => {
          write(issue, COMMENT, text)
        }}
        throwAway={(issue) => {
          write(issue, COMMENT, null)
        }}
      />
      {Suggestions && hadPages.filter((one) => !isIn(pages, one)).map(({ page, by }) => <Suggestions key={`${String(page)} ${by ?? ''}`} {...{ page, by }} isGone />)}
    </div>
  )
}

const rowOf = ({ issue }: NewsLine, { row }: Pick<InboxProps, 'row'>) => (issue === null ? undefined : row(issue))

function lineSaid(line: NewsLine, props: InboxProps) {
  const row = rowOf(line, props)
  return [line.read_at === null ? 'New' : '', sayInbox(line), ...(line.canvas_note ? [line.canvas_note.title] : line.page_note ?? line.page_suggested ? [(line.page_note ?? line.page_suggested)?.name] : line.circle ? [inTheRoom(line.circle)] : line.kind === 'update_drafted' ? [projectOf(line, props.projects)] : [line.issue, row?.title]), sayNow(line, row)].filter(Boolean).join(', ')
}

const inTheRoom = ({ between: [a, b], room_name: name }: CircleView) => `${a} and ${b}, in the room of ${name}`

function Line({ line, row, projects }: { line: NewsLine; row: IssueRow | undefined; projects: InboxProps['projects'] }) {
  const isNew = line.read_at === null
  const now = sayNow(line, row)
  return (
    <>
      <span className="news-mark"><NewsMark line={line} /></span>
      <span className="news-words">
        <span className="news-first">
          <span className={isNew ? 'news-what news-what-new' : 'news-what'}><Words>{sayInbox(line)}</Words></span>
          <span className="news-when"><When at={line.at} /></span>
        </span>
        <span className="news-second">
          <span className="news-about"><Title>{line.review?.[1].join(', ') ?? line.page_note?.name ?? line.page_suggested?.name ?? line.canvas_note?.title ?? (line.kind === 'update_drafted' ? projectOf(line, projects) : line.circle ? inTheRoom(line.circle) : row ? `${row.id}, ${row.title}` : (line.issue ?? (line.kind === 'triage' ? 'Triage' : line.kind === 'in_view' ? 'Saved view' : line.room ? 'Rooms' : 'No issue')))}</Title></span>
          {now !== null && <span className="news-now"><Words>{now}</Words></span>}
          {isNew && <span className="news-dot" role="img" aria-label="New" />}
        </span>
      </span>
    </>
  )
}

/** One that was corrected opens with its earlier versions. Several agents can each have a draft there. */
const updateHref = (project: number, { update, by }: NewsLine) => `/project/${String(project)}?way=updates${
  update !== undefined ? `&correction=${String(update)}` : by === null ? '' : `&draft=${encodeURIComponent(by)}`}`

/** The name of the project that an update is about. */
const projectOf = ({ project }: NewsLine, projects: InboxProps['projects']) => projects?.find(({ id }) => id === project)?.name ?? 'Project unavailable'

function NewsMark({ line: { kind } }: { line: NewsLine }) {
  switch (kind) {
    case 'in_view':
    case 'activity': return <Icon name="bell" size={17} color="acc" />
    case 'finished': return <StatusMark kind="done" size={17} silent />
    case 'sent_back': return <Icon name="undo" size={17} color="prog" />
    case 'woke': return <Icon name="moon" size={17} />
    case 'reaction': return <Icon name="smile" size={17} />
    case 'canvas_note': return <Icon name="shape" size={17} color="acc" />
    case 'page_suggested':
    case 'page_note': return <Icon name="docs" size={17} color="acc" />
    case 'update_drafted': return <Icon name="goal" size={17} color="acc" />
    case 'vote_ended': return <Icon name="number" size={17} />
    case 'opinions_ended': return <Icon name="comment" size={17} />
    case 'automation':
    case 'triage': return <Icon name="triage" size={17} />
    case 'pull_comments':
    case 'pull_failed':
    case 'pull_merged': return <Icon name="pr" size={17} color="rev" />
    case 'named_you':
    case 'went_in_circles': return <Icon name="rooms" size={17} color="prog" />
    case 'needs_somebody': return <FlagMark kind="needs_owner" size={17} silent />
    case 'other': return <Icon name="inbox" size={17} />
    default: return <FlagMark kind="stuck" size={17} silent />
  }
}

function Shown({ line, projects, views, crew, teams, crewNow, row: rowNamed, hrefOf, messageHref, today, onGive, off, useSend, useUnsaved, useDrafts, suggestions: Suggestions }: InboxProps & { line: NewsLine }) {
  const row = rowOf(line, { row: rowNamed })
  // The server has the ID of today, and the window can have a newer one.
  const issue = row?.id ?? line.issue
  const note = line.page_note
  const suggested = line.page_suggested
  const drawn = line.canvas_note
  // A suggestion has its card in the page, and isn't among its notes.
  const noteHref = note && (note.suggestion ? pageHref(note) : `${pageHref(note)}&note=${String(note.note)}`)
  const view = line.kind === 'in_view' && issue === null && line.view !== undefined ? viewAddress(line.view) : undefined
  const says = sayInbox(line)
  const now = sayNow(line, row)
  // Only who has the issue is told about a comment on it.
  const has = row?.claim?.crew
  // What the line itself says needn't be said twice.
  const said = line.kind === 'stuck' ? 'stuck' : line.kind === 'needs_somebody' ? 'needs_owner' : undefined
  const flags = row ? flagsOf(row, today).filter((kind) => kind !== said) : []
  return (
    <Opened
      face={
        line.by === null
          ? <span className="news-face"><NewsMark line={line} /></span>
          : <span className="opened-face"><AgentPortrait name={line.by} face={crew.find(({ name }) => name === line.by)?.portrait} size={52} /></span>
      }
      who={<h2><Words>{says}</Words></h2>}
      about={suggested ? <TextLink href={pageHref(suggested)}><Words>{suggested.name}</Words></TextLink>
        : drawn ? <TextLink href={`${canvasHref(drawn.canvas)}?note=${String(drawn.note)}`}><Words>{drawn.title}</Words></TextLink>
        : note && noteHref ? <TextLink href={noteHref}><Words>{note.name}</Words></TextLink>
        : view ? <TextLink href={view}><Words>{views?.find(({ id }) => id === line.view)?.name ?? 'Saved view'}</Words></TextLink>
        : line.kind === 'update_drafted' && line.project !== undefined ? <TextLink href={updateHref(line.project, line)}><Words>{projectOf(line, projects)}</Words></TextLink> : issue !== null && <TextLink href={hrefOf(issue)}><Words>{row ? `${issue}, ${row.title}` : issue}</Words></TextLink>}
    >
      {suggested && Suggestions && <Suggestions page={suggested.id} by={line.by} />}
      {line.review && <LongList label="Linked issues" rows={line.review[1]}>
        {(shown) => <div className="opened-acts">{shown.map((id) => <span key={id} data-key={id}>
          <Button icon="pr" href={line.kind === 'pull_comments' && line.review ? reviewHref(id, line.review[0]) : hrefOf(id)}>
            {line.kind === 'pull_comments' ? 'Review in ' : 'Open '}{id}
          </Button>
        </span>)}</div>}
      </LongList>}
      {line.room && messageHref && <Button icon="rooms" href={messageHref(line.room)}>Open room</Button>}
      {line.text && (
        <div className="news-said">
          <Quote text={line.text} outside={line.outside} />
          <p className="opened-note">{line.by && <><Words>{line.by}</Words>, </>}<When at={line.at} form="at" /></p>
        </div>
      )}
      {now !== null && <p className="opened-note"><Words>{now}</Words></p>}
      {flags.length > 0 && (
        <div className="news-flags">
          {flags.map((kind) => {
            const flag = row?.flags.find((one) => flagKind(one) === kind)
            return (
              <Flag key={kind} kind={kind}>
                {kind === 'overdue' && row?.due_on ? <Overdue on={row.due_on} /> : flag === undefined ? undefined : flagWords(flag)}
              </Flag>
            )
          })}
        </div>
      )}
      {noteHref && <div className="opened-acts"><Button icon="docs" href={noteHref}>{note.suggestion ? 'Open page' : 'Open note'}</Button></div>}
      {view && <div className="opened-acts"><Button icon="list" href={view}>Open view</Button></div>}
      {line.kind === 'update_drafted' && line.project !== undefined && <div className="opened-acts"><Button icon="goal" href={updateHref(line.project, line)}>{line.update === undefined ? 'Open project' : 'Open update'}</Button></div>}
      {line.kind === 'triage' && <div className="opened-acts"><Button icon="triage" href="/triage">Open Triage</Button></div>}
      {issue !== null && <Comment {...{ id: issue, has, off, useSend, useUnsaved, useDrafts, messageHref }} />}
      {issue !== null && <div className="opened-acts">
        <Button icon="mine" href={hrefOf(issue)}>{`Open ${issue}`}</Button>
        {onGive && row && row.status_kind !== 'triage' && row.finished_at === null && row.status_kind !== 'needs_check' && (
          <GiveIssue
            key={issue}
            row={row}
            crew={crewNow ? crewNow(row.team) : crewNowOf(crew, undefined, row.team)}
            statuses={teams?.find(({ prefix }) => prefix === row.team)?.statuses ?? []}
            onGive={onGive}
            off={off}
          />
        )}
      </div>}
    </Opened>
  )
}

/** Gives the issue of an inbox line to an agent, asking first if that ends a claim. */
/** The field for a comment, if somebody would read it or something is written there already. */
function Comment({ id, useDrafts, messageHref, ...rest }: Omit<WritesProps, 'issue' | 'writing'> & Pick<InboxProps, 'useDrafts' | 'messageHref'> & { id: string }) {
  const writing = useDrafts(id)
  const extras = Object.entries(roomExtras).flatMap(([name, label]) => writing.drafts[name]?.text ? [label] : [])
  if (extras.length) return (
    <p className="opened-note" role="status">
      Your draft includes {listed(extras)}. {messageHref && <TextLink href={messageHref({ issue: id })}>Finish it in the room</TextLink>}
    </p>
  )
  return (rest.has !== undefined || textOf(writing, COMMENT) !== '') && <Writes issue={id} writing={writing} {...rest} />
}

/** Two agents went back and forth, and nothing changed. The last of what they said, and what the
    owner can do: a word in their room, or nothing. */
function Circle({ circle, crew, row: rowOf, hrefOf, roomHref, onLeaveCircle, leaving, off, returnTo }: InboxProps & { circle: CircleView; returnTo: ReturnTo }) {
  const { isSaving, refused } = leaving?.[roomKey(circle.room)] ?? { isSaving: false, refused: undefined }
  const { isBusy, isOwn: isTheirs, send } = useSentOnce({ isSaving })
  const acts = useGoesAway<HTMLDivElement>(returnTo, isTheirs)
  const issue = typeof circle.room === 'object' && 'issue' in circle.room ? circle.room.issue : undefined
  const title = issue === undefined ? undefined : rowOf(issue)?.title
  const faceOf = (one: string) => crew.find(({ name }) => name === one)?.portrait
  return (
    <Opened
      face={<span className="opened-face room-two">{circle.between.map((one) => <Portrait key={one} name={one} face={faceOf(one)} size={48} silent />)}</span>}
      who={<h2><Words>{circleSaid(circle)}</Words></h2>}
      about={
        <TextLink href={issue === undefined ? (roomHref?.(circle) ?? '') : hrefOf(issue)}>
          <Words>{title === undefined ? circle.room_name : `${circle.room_name}, ${title}`}</Words>
        </TextLink>
      }
    >
      <p className="news-why"><Words>{circleWhy(circle)}</Words></p>
      <ol className="news-circle" aria-label="Recent messages">
        {circle.said.map((one) => (
          <li key={saidKey(one.id)}>
            <Portrait name={one.by} face={writerOf(one, crew)?.portrait} size={26} silent />
            <div>
              <p><strong><Words>{one.by}</Words></strong> <span className="news-when"><When at={one.at} form="time" /></span>{one.outside && <> <FromOutside /></>}</p>
              <Markdown text={one.text} outside={one.outside} />
            </div>
          </li>
        ))}
      </ol>
      <div ref={acts} className="news-write">
        <div className="opened-acts">
          {roomHref && <Button look="primary" icon="comment" href={roomHref(circle)}>Say something</Button>}
          {onLeaveCircle && <Button isPending={isBusy} off={off} onPress={() => { send((then) => { onLeaveCircle(circle, then) }) }}>Leave it</Button>}
        </div>
        <Refused what="Not left.">{refused}</Refused>
        <p className="opened-note">Send a message to resume notifications between these agents.</p>
      </div>
    </Opened>
  )
}

interface WritesProps extends Pick<InboxProps, 'useSend' | 'useUnsaved' | 'off'> {
  issue: string
  /** Who has the issue now, and reads it. */
  has: string | undefined
  writing: ReturnType<InboxProps['useDrafts']>
}

/** A comment on the issue of a line. It is a draft of that issue until the server has it, and
    the field takes letters while one is on its way. */
function Writes({ issue, has, writing, off, useSend, useUnsaved }: WritesProps) {
  const sending = useSend()
  const sendWith = useSendWith()
  const text = textOf(writing, COMMENT)
  const op: Op = { comment: { id: issue, body: text.trim() } }
  // Also if it was sent before somebody looked at another line and came back.
  const isGoing = isOnItsWay(useUnsaved(), op) || sending.isSaving
  const guard = useSendGuard(isGoing)
  const field = useRef<HTMLTextAreaElement>(null)
  const editor = useRef<FocusEditor>(null)
  const sentIt = useSentIt(isGoing)
  // The field goes when nobody has the issue any more and nothing is written.
  const box = useGoesAway<HTMLDivElement>(undefined, sentIt.isOwn)
  const write = () => {
    if (off !== undefined || isGoing || text.trim() === '') return
    guard.run(() => {
      sentIt.sent()
      // It isn't said here that the server took it: the field stays, and what goes on in it
      // later has nothing to do with this one.
      const started = sending.send(op, () => {
        writing.putAway(COMMENT, text)
      })
      // The button turns itself off once the field is empty, and would lose the focus.
      if (started) {
        if (editor.current) editor.current()
        else field.current?.focus()
      }
      return started
    })
  }
  return (
    <div
      ref={box}
      className="news-write"
      onKeyDownCapture={(event) => {
        if (!sendsHere(event, sendWith)) return
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) write()
      }}
    >
      <PageField
        focusRef={editor}
        label={`Write to ${has ?? 'whoever takes it'}`}
        hideLabel
        placeholder={`Write to ${has ?? 'whoever takes it'}`}
        hint={sendKeyHint(sendWith)}
        lines={1}
        inputRef={field}
        off={whileAway(off)}
        value={text}
        onChange={(now) => {
          sentIt.typed()
          writing.write(COMMENT, now)
        }}
        end={<Button icon="send" isDisabled={text.trim() === ''} isPending={isGoing} off={off} keys={sendKeyCaps(sendWith)} onPress={write}>Send</Button>}
      />
      <Refused isKept>{sending.refused}</Refused>
      <p className="opened-note">
        <Words>
          {has === undefined ? 'This issue is unclaimed. Your message will be saved as a comment.' : `${has} will see your message at the next step. It’s also saved as a comment on the issue.`}
        </Words>
      </p>
    </div>
  )
}
