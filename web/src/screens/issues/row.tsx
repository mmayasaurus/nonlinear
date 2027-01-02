import { createContext, use, useRef, useState, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Flag, FlagMark, FromOutside, LabelDot, PriorityMark, ProjectMark, StatusMark, type FlagKind } from '../../icons/marks.tsx'
import { PullBadge } from '../issue/pulls.tsx'
import { Day, Lasting, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Found } from '../../parts/found.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Tick, TickBox } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { SnoozedUntil, type Snoozing } from '../yours/snoozed-row.tsx'
import { toFlagged } from './edits.ts'
import { Size } from '../estimates/size-mark.tsx'
import { scaleOf } from '../estimates/scale.ts'
import { ordinal } from '../planning/words.ts'
import { flagsOf } from './flags.ts'
import { marksIn } from './search.ts'
import { nothingKnown, type Known, type Show } from './view.ts'
import { Face, FlagWords, flagWhy, listed, statusOf, waited, waitedSaid, whoName } from './words.tsx'

/** What all rows and cards of a list have in common. It comes to them past the list, so a
    change here draws only those that are in sight. */
export interface RowsLook {
  known: Known
  /** Like "2026-12-26". */
  today: string
  show: readonly Show[]
  /** Each row says its project: where the issues of several are together. */
  showsProject?: boolean | undefined
  /** How often an issue has moved on from one cycle to the next, by its ID. From the third time on
      its row says so. */
  movedOn?: ReadonlyMap<string, number> | undefined
  /** What was searched for inside the view. It is marked in the titles. */
  words?: string | undefined
  /** Opens what an agent is working on. Without it a portrait is only a picture. */
  onWho?: ((crew: string) => void) | undefined
  /** Whose work is open beside it. */
  whoIsOpen?: string | null | undefined
  /** Why an issue has a flag, in the words of who put it there. Without it, or for `null`,
      the row says what it knows. */
  why?: ((row: IssueRow, flag: FlagKind) => ReactNode) | undefined
  /** `then`: to call once the server has them, and not before. What was typed is a draft until
      then. */
  onEdit: (edits: Edit[], then?: () => void) => void
  /** Why nothing can be changed now. */
  off?: string | undefined
  /** Where the focus goes after something that hung on a row, if the row is gone: from
      `useLines`. */
  returnTo?: ReturnTo | undefined
  /** Opens the one menu beside the list or board. */
  onMore?: ((button: Element) => void) | undefined
  /** What is put away, and what wakes it. */
  snoozing?: Snoozing | undefined
}

export const Look = createContext<RowsLook & { isChoosing: boolean }>({
  known: nothingKnown, today: '', show: [], onEdit: () => undefined, isChoosing: false,
})

interface InsideProps {
  row: IssueRow
  isChosen: boolean
}

function Select({ row, isChosen }: InsideProps) {
  const { isChoosing, onMore } = use(Look)
  return onMore ? <Tick slot="selection" hideLabel label={`Select ${row.id}`} /> : isChoosing && <TickBox on={isChosen} />
}

function More({ id, onMore }: { id: string; onMore: (button: Element) => void }) {
  return (
    <span className="issue-more">
      <IconButton excludeFromTabOrder icon="more" label={`Actions for ${id}`} size={26} aria-haspopup="menu" onPress={({ target }) => { onMore(target) }} />
    </span>
  )
}

/** One issue in a list. */
export function RowInside({ row, isChosen }: InsideProps) {
  const { show, onMore, known, showsProject, snoozing, off } = use(Look)
  const scale = scaleOf(known, row.team)
  const project = known.projects.find(({ id }) => id === row.project)
  const snoozed = snoozing?.of.get(row.id)
  return (
    <>
      <Select row={row} isChosen={isChosen} />
      {show.includes('priority') && <PriorityMark level={row.priority} />}
      {show.includes('number') && <span className="issue-number"><Key row={row} /></span>}
      <StatusMark kind={row.status_kind} name={statusOf(row, known)} />
      <span className="issue-row-title">
        <TitleOf row={row} />
      </span>
      <span className="issue-row-facts">
        <Facts row={row} tinted={isChosen} />
        <Flags row={row} isTinted={isChosen} isRow />
        {scale && row.estimate != null && <Size value={row.estimate} estimates={scale} />}
      </span>
      {snoozed && snoozing && <SnoozedUntil id={row.id} snoozed={snoozed} snoozing={snoozing} off={off} />}
      {!snoozed && showsProject && (
        <span className="issue-row-project" title={project?.name}>
          {project && <><ProjectMark color={project.color} size={15} /><span><Words>{project.name}</Words></span></>}
        </span>
      )}
      {!snoozed && show.includes('who') && (
        <span className="issue-row-who">
          {row.claim && <><Who row={row} size={20} /><span className="issue-row-name">{whoName(row.claim.crew)}</span></>}
        </span>
      )}
      {!snoozed && (show.includes('in_status') ? <Waited row={row} /> :
        <span className="issue-row-when">
          <When at={row.updated_at} form="day" />
        </span>
      )}
      {onMore && <More id={row.id} onMore={onMore} />}
    </>
  )
}

function Waited({ row }: { row: IssueRow }) {
  const { today } = use(Look)
  const says = waitedSaid(row, today)
  return (
    <span className="issue-waited" role="img" aria-label={says} title={says}>
      <Icon name="away" size={14} />{waited(row.status_since, today)}
    </span>
  )
}

/** What a card shows that can make it higher or lower, for `useLines`: a key leads to the card
    at the same height in the column beside it. Everything that `CardInside` draws in a line
    of its own or in a line that can break, and only what the view shows. Labels and the project
    go by their names, because another window can change those. No times and no signs of life. */
export function cardLook(row: IssueRow, { show, known, showsProject, movedOn }: Pick<RowsLook, 'show' | 'known' | 'showsProject' | 'movedOn'>, asleep?: Snoozing['of']): string {
  const shown = (what: Show, its: unknown) => (show.includes(what) ? its : null)
  const { title, claim, due_on, done_means, files, comments, outside, flags, pulls, pulls_in_all } = row
  const project = showsProject ? known.projects.find(({ id }) => id === row.project)?.name : undefined
  const labels = labelsOf(row, known).map(({ name }) => name)
  return JSON.stringify([
    title, project, shown('who', [claim?.crew, claim?.kind]), shown('labels', [labels.slice(0, LABELS), labels.length]), shown('due', due_on),
    shown('done_means', done_means), shown('files', files), shown('comments', comments),
    pulls[0] ? [pulls[0].number, pulls_in_all, pulls[0].state, pulls[0].status?.verdict, pulls[0].status?.total, pulls[0].status?.open_conversations, pulls[0].status?.conversations_complete, pulls[0].status?.reasons] : null, outside, flags,
    movedWords(movedOn?.get(row.id)), shown('owner', row.owners), asleep?.get(row.id), scaleOf(known, row.team) && row.estimate,
  ])
}

/** Once or twice is nothing to look at. */
function movedWords(times = 0): string | null {
  return times < 3 ? null : `Carried over for the ${ordinal(times)} time`
}

/** One issue on a board. */
export function CardInside({ row, isChosen }: InsideProps) {
  const { show, isChoosing, onMore, known, showsProject, snoozing, off } = use(Look)
  const snoozed = snoozing?.of.get(row.id)
  const project = showsProject ? known.projects.find(({ id }) => id === row.project) : undefined
  const scale = scaleOf(known, row.team)
  const size = scale && row.estimate != null ? <Size value={row.estimate} estimates={scale} /> : null
  const details = show.includes('number') || show.includes('priority') || show.includes('in_status') || size !== null
  const title = <span className="issue-card-title"><TitleOf row={row} lines={3} /></span>
  return (
    <>
      {(onMore || isChoosing || details) && (
        <span className="issue-card-top">
          <Select row={row} isChosen={isChosen} />
          {details ? (
            <span className="issue-card-number">
              {show.includes('number') && <Key row={row} />}
              {show.includes('in_status') && <Waited row={row} />}
            </span>
          ) : title}
          {size}
          {show.includes('priority') && <PriorityMark level={row.priority} />}
          {onMore && <More id={row.id} onMore={onMore} />}
        </span>
      )}
      {(details || (!onMore && !isChoosing)) && title}
      {project && (
        <span className="issue-fact"><ProjectMark color={project.color} size={15} /><span><Words>{project.name}</Words></span></span>
      )}
      {show.includes('who') && row.claim && (
        <span className="issue-card-who">
          <Who row={row} size={22} />
          <strong>{whoName(row.claim.crew)}</strong>
          <span className="issue-card-does"><Does row={row} /></span>
        </span>
      )}
      <Facts row={row} tinted={isChosen} isCard />
      <Flags row={row} isTinted={isChosen} />
      {snoozed && snoozing && (
        <span className="issue-card-snooze">
          <SnoozedUntil id={row.id} snoozed={snoozed} snoozing={snoozing} off={off} />
        </span>
      )}
    </>
  )
}

/** At most two lines, or three on a card. */
function TitleOf({ row: { title }, lines = 2 }: { row: IssueRow; lines?: 2 | 3 }) {
  const { words = '' } = use(Look)
  return (
    <Title lines={lines} found={marksIn(title, words)}>
      {title}
    </Title>
  )
}

/** The key, with what was searched for in it. */
function Key({ row: { id } }: { row: IssueRow }) {
  const { words = '' } = use(Look)
  return <Found words={marksIn(id, words)}>{id}</Found>
}

/** The portrait of whoever has it. A press opens what that agent is working on. */
function Who({ row: { claim }, size }: { row: IssueRow; size: number }) {
  const { known, onWho, whoIsOpen } = use(Look)
  if (!claim) return null
  const { crew } = claim
  const face = <Face name={crew} known={known} size={size} />
  if (!onWho || !known.crew.some((one) => one.name === crew)) return face
  return (
    <Pressed
      className="issue-face"
      aria-label={`What ${whoName(crew)} is working on`}
      aria-pressed={whoIsOpen === crew}
      onPress={() => {
        onWho(crew)
      }}
    >
      {face}
    </Pressed>
  )
}

/** "working, 12 min", and only the time where there is little room. It doesn't say
    "working" if a flag says something else. */
function Does({ row }: { row: IssueRow }) {
  if (!row.claim) return null
  if (row.claim.kind === 'check') return 'checking it'
  const isIdle = row.flags.some((flag) => flag === 'stuck' || flag === 'waiting_on_you' || flag === 'running_quiet')
  return (
    <>
      <span className="where-wide">{isIdle ? 'has it, ' : 'working, '}</span>
      <Lasting since={row.claim.since} />
    </>
  )
}

/** As many labels show as flags do. The others are counted. */
const LABELS = 2
const labelsOf = (row: IssueRow, known: Known) => row.labels.flatMap((id) => known.labels.find((one) => one.id === id) ?? [])

/** What the Display menu can add. */
function Facts({ row, tinted, isCard = false }: { row: IssueRow; tinted: boolean; isCard?: boolean }) {
  const { show, known, movedOn } = use(Look)
  const moved = movedWords(movedOn?.get(row.id))
  const count = (icon: IconName, much: string, said: string) => (
    <span key={icon} className="issue-fact" title={said}>
      <Icon name={icon} size={15} label={said} />
      <span aria-hidden="true">{much}</span>
    </span>
  )
  const [met, of] = row.done_means
  const labels = show.includes('labels') ? labelsOf(row, known) : []
  const others = labels.slice(LABELS)
  const [firstPull] = row.pulls
  const extraPulls = Math.max(0, row.pulls_in_all - 1)
  const [owner, ...othersOnIt] = show.includes('owner') ? row.owners : []
  const facts = [
    owner !== undefined && (
      <span key="owner" className="issue-fact" title={listed(row.owners.map(whoName))}>
        <Icon name="person" size={15} label="Owner" />
        <span><Words>{whoName(owner)}</Words>{othersOnIt.length > 0 && <>
          <span aria-hidden="true"> +{othersOnIt.length}</span>
          <span className="unseen"> and {listed(othersOnIt.map(whoName))}</span>
        </>}</span>
      </span>
    ),
    ...labels.slice(0, LABELS).map(({ id, name, color }) => (
      <span key={`label ${String(id)}`} className="issue-fact"><LabelDot color={color} /><span><Words>{name}</Words></span></span>
    )),
    others.length > 0 && (
      <span key="labels" className="issue-fact" title={others.map(({ name }) => name).join(', ')}>
        <span aria-hidden="true">+{others.length}</span>
        <span className="unseen">{others.length === 1 ? 'and 1 more label' : `and ${String(others.length)} more labels`}</span>
      </span>
    ),
    show.includes('due') && row.due_on !== null && (
      <span key="due" className="issue-fact"><Icon name="calendar" size={15} label="Due" /><Day on={row.due_on} /></span>
    ),
    show.includes('done_means') && of > 0 && count('todo', `${String(met)}/${String(of)}`, `${String(met)} of ${String(of)} shown to work`),
    show.includes('files') && row.files > 0 && count('clip', String(row.files), row.files === 1 ? '1 file' : `${String(row.files)} files`),
    show.includes('comments') && row.comments > 0 && count('comment', String(row.comments), row.comments === 1 ? '1 comment' : `${String(row.comments)} comments`),
    firstPull && (
      <span
        key="pulls"
        className="issue-fact issue-pull"
        title={extraPulls > 0 ? `Pull request ${String(firstPull.number)} and ${String(extraPulls)} more` : `Pull request ${String(firstPull.number)}`}
      >
        <Icon name="pr" size={15} />
        <span>
          <span className="issue-pull-words">Pull request </span>{firstPull.number}
          {extraPulls > 0 && <span className="issue-pull-words"> +{extraPulls}</span>}
        </span>
        <PullBadge pull={firstPull} tinted={tinted} />
      </span>
    ),
    moved !== null && <span key="moved" className="issue-fact"><Icon name="cycle" size={15} /><span>{moved}</span></span>,
    row.outside && <FromOutside key="outside" />,
  ].filter(Boolean)
  if (facts.length === 0) return null
  return isCard ? <span className="issue-card-facts">{facts}</span> : facts
}

/** At most two flags, and one where a row has little room. The others are behind "+2", with
    what each of them means. */
function Flags({ row, isTinted, isRow = false }: { row: IssueRow; isTinted: boolean; isRow?: boolean }) {
  const { today } = use(Look)
  const flags = flagsOf(row, today)
  if (flags.length === 0) return null
  const [first, second] = flags
  const line = (kind: FlagKind) => <Flag kind={kind} tinted={isTinted}><FlagWords kind={kind} row={row} /></Flag>
  const more = flags.length - 2 > 0 && <MoreFlags row={row} flags={flags} hidden={flags.length - 2} />
  if (isRow) {
    return (
      <>
        {first && line(first)}
        {second && <span className="where-wide">{line(second)}</span>}
        {more && <span className="where-wide">{more}</span>}
        {second && <span className="where-narrow"><MoreFlags row={row} flags={flags} hidden={flags.length - 1} /></span>}
      </>
    )
  }
  return (
    <span className="issue-card-flags">
      {first && line(first)}
      {second && <span className="issue-card-second">{line(second)}{more}</span>}
    </span>
  )
}

function MoreFlags({ row, flags, hidden }: { row: IssueRow; flags: readonly FlagKind[]; hidden: number }) {
  const { today, why, onEdit, off, returnTo } = use(Look)
  const [isOpen, setIsOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  /** It stands beside a card, so that all of the card can still be read. */
  const at = useRef<Element>(null)
  return (
    <>
    <Button
      ref={button}
      size="tiny"
      label={`${String(hidden)} more, show all`}
      aria-expanded={isOpen}
      onPress={() => {
        at.current = button.current?.closest('.issue-card') ?? button.current
        setIsOpen(!isOpen)
      }}
    >
      +{hidden}
    </Button>
    <Popup
      label={`Why ${row.id} needs a look`}
      side="right"
      width={330}
      anchor={at}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      returnTo={() => button.current ?? returnTo?.()}
    >
      <div className="issue-why">
        <h3>Why {row.id} needs a look</h3>
        {isOpen && (
          <ul>
            {flags.map((kind) => (
              <li key={kind}>
                <FlagMark kind={kind} size={18} silent />
                <span className="issue-why-words">
                  <strong><FlagWords kind={kind} row={row} /></strong>
                  <span>{why?.(row, kind) ?? flagWhy(kind, row, today)}</span>
                </span>
                {kind === 'flagged' && (
                  <Button
                    look="text"
                    off={off}
                    onPress={() => {
                      onEdit(toFlagged([row], false))
                    }}
                  >
                    Take it off
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Popup>
    </>
  )
}
