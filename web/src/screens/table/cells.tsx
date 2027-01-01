import { scaleOf } from '../estimates/scale.ts'
import { Size } from '../estimates/size-mark.tsx'
import { createContext, use, useLayoutEffect, useRef, type ReactNode } from 'react'
import { LabelDot, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Day, When } from '../../parts/ago.tsx'
import { IconButton } from '../../parts/button.tsx'
import { Found } from '../../parts/found.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { isOverdue } from '../issues/flags.ts'
import { Look } from '../issues/row.tsx'
import { marksIn } from '../issues/search.ts'
import { Face, statusOf, waited, whoName } from '../issues/words.tsx'
import type { CellProps } from './columns.ts'
import { ownValue } from './own.ts'

/** Opens inline title editing for a row, provided by `IssueTable`. */
export const RenameTitle = createContext<((id: string) => void) | null>(null)

// What stands in a cell while nobody changes it. Each is one line, and ends with "…" if there
// is no room for all of it.

/** A value that isn't there. */
const None = ({ children }: { children: string }) => <span className="table-none">{children}</span>

const Marked = ({ mark, children }: { mark?: ReactNode; children: ReactNode }) => (
  <>
    {mark}
    <span className="table-words">{children}</span>
  </>
)

export function IdCell({ row: { id } }: CellProps) {
  const { words = '' } = use(Look)
  return <span className="table-id"><Found words={marksIn(id, words)}>{id}</Found></span>
}

export function TitleCell({ row }: CellProps) {
  const { words = '' } = use(Look)
  const onRename = use(RenameTitle)
  const titleRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    // Keep the rowheader's accessible name to the title itself, excluding the inline Rename button.
    titleRef.current?.closest('[role="rowheader"]')?.setAttribute('aria-label', row.title)
  }, [row.title])
  return (
    <>
      <span ref={titleRef} className="table-title"><Title lines={1} found={marksIn(row.title, words)}>{row.title}</Title></span>
      {onRename && (
        <span
          className="table-rename"
          onPointerDown={(event) => { event.stopPropagation() }}
          onClick={(event) => { event.stopPropagation() }}
        >
          <IconButton
            icon="write"
            size={26}
            iconSize={13}
            label={`Rename ${row.id}`}
            onPress={() => { onRename(row.id) }}
          />
        </span>
      )}
    </>
  )
}

/** One that is stuck says so here: it stands with the others of its status. */
export function StatusCell({ row }: CellProps) {
  const { known } = use(Look)
  const isStuck = row.flags.includes('stuck')
  return (
    <Marked mark={<StatusMark kind={isStuck ? 'stuck' : row.status_kind} size={16} silent />}>
      <Words>{isStuck ? 'Stuck' : statusOf(row, known)}</Words>
      {isStuck && <span className="unseen">, {statusOf(row, known)}</span>}
    </Marked>
  )
}

export function WhoCell({ row: { claim } }: CellProps) {
  const { known } = use(Look)
  if (!claim) return <None>Unclaimed</None>
  return <Marked mark={<Face name={claim.crew} known={known} />}><Words>{whoName(claim.crew)}</Words></Marked>
}

/** A start or due date, or a day of the owner's own field. */
export function DayCell({ row, column: { own, id } }: CellProps) {
  const { today } = use(Look)
  const day = own ? (ownValue(row, own) as string | null) : id === 'start' ? row.starts_on : row.due_on
  if (day === null) return own ? null : <None>None</None>
  const isLate = id === 'due' && isOverdue(row, today)
  return <span className={isLate ? 'table-words table-late' : 'table-words'}><Day on={day} form="short" />{isLate && <span className="unseen">, overdue</span>}</span>
}

export function PriorityCell({ row: { priority } }: CellProps) {
  return priority === 0 ? <None>None</None> : <Marked mark={<PriorityMark level={priority} size={15} silent />}>{priorityName(priority)}</Marked>
}

/** Names one after the other, each with its dot. */
function Dots({ all }: { all: readonly { id: number; name: string; color: string | null }[] }) {
  return all.map(({ id, name, color }) => <span key={id} className="table-dot"><LabelDot color={color} /><span className="table-words"><Words>{name}</Words></span></span>)
}

export function LabelsCell({ row: { labels } }: CellProps) {
  const { known } = use(Look)
  return <Dots all={labels.flatMap((id) => known.labels.find((one) => one.id === id) ?? [])} />
}

export function OwnChoicesCell({ row, column: { own } }: CellProps) {
  const has = own ? ownValue(row, own) : null
  const ids = Array.isArray(has) ? (has as readonly number[]) : [has]
  return <Dots all={own?.choices.filter(({ id }) => ids.includes(id)) ?? []} />
}

export function ProjectCell({ row: { project } }: CellProps) {
  const { known } = use(Look)
  const its = known.projects.find(({ id }) => id === project)
  return its ? <Marked mark={<ProjectMark color={its.color} size={15} />}><Words>{its.name}</Words></Marked> : <None>None</None>
}

export function NamesCell({ row: { owners } }: CellProps) {
  const { known } = use(Look)
  const [first, ...others] = owners
  if (first === undefined) return <None>No owner</None>
  return (
    <Marked mark={<Face name={first} known={known} />}>
      <Words>{whoName(first)}</Words>
      {others.length > 0 && ` and ${String(others.length)} more`}
    </Marked>
  )
}

export function TextCell({ row, column: { id, own } }: CellProps) {
  const text = own ? ownValue(row, own) : row[id as 'type' | 'area' | 'parent']
  return typeof text === 'string' && text !== '' ? <span className="table-words"><Words>{text}</Words></span> : null
}

/** The address without what every address has. It is only words here: a press opens the cell. */
export function LinkCell({ row, column: { own } }: CellProps) {
  const address = own ? ownValue(row, own) : null
  return typeof address === 'string' ? <span className="table-words"><Words>{address.replace(/^https?:\/\/(www\.)?/, '')}</Words></span> : null
}

const numbers = new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 })
/** "1,250.5", as it stands in a cell and in the head of a group. */
export const inNumbers = (much: number) => numbers.format(much)

export function NumberCell({ row, column: { own } }: CellProps) {
  const much = own ? ownValue(row, own) : null
  return typeof much === 'number' ? <span className="table-number">{inNumbers(much)}</span> : null
}

export function CountCell({ row, column: { id } }: CellProps) {
  const much = row[id as 'files' | 'comments']
  return much > 0 && <span className="table-number">{inNumbers(much)}</span>
}

export function EstimateCell({ row: { estimate, team } }: CellProps) {
  const scale = scaleOf(use(Look).known, team)
  return estimate != null && scale && <Size value={estimate} estimates={scale} />
}

export function DoneCell({ row: { done_means: [met, of] } }: CellProps) {
  return of > 0 && <span className="table-number"><span aria-hidden="true">{met}/{of}</span><span className="unseen">{met} of {of} shown to work</span></span>
}

export function WhenCell({ row, column: { id } }: CellProps) {
  return <span className="table-words"><When at={id === 'created' ? row.created_at : row.updated_at} form="day" /></span>
}

export function WaitedCell({ row: { status_since } }: CellProps) {
  const { today } = use(Look)
  return <span className="table-words">{waited(status_since, today)}</span>
}
