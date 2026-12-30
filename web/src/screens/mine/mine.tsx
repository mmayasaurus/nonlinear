import { useMemo, useRef, type ReactElement, type ReactNode } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { LookPanel, useLooking, type Looks } from '../issues/look.tsx'
import { Look, RowInside } from '../issues/row.tsx'
import type { Known } from '../issues/view.ts'
import { rowSaid } from '../issues/words.tsx'
import '../issues/issues.css'
import { Quiet, Screen } from '../panes/panes.tsx'
import './mine.css'

export interface MyIssuesProps {
  /** `groupMine` makes these. */
  own: readonly IssueRow[]
  flagged: readonly IssueRow[]
  filed: readonly IssueRow[]
  done: readonly IssueRow[]
  /** The teams, projects, labels and crew that a row names. */
  known: Known
  /** Like "2026-12-26": for what is overdue. */
  today: string
  /** Nothing: there is no page of an issue yet, and a row leads nowhere. */
  hrefOf: (issue: string) => string | undefined
  /** Nothing: an issue can't be written yet, and there is no button for it. */
  onNew?: (() => void) | undefined
  /** For the flag of a row, as in every list of issues. */
  onEdit: (edits: Edit[]) => void
  /** What shows an issue in a look at it, for Space on a row: `LiveLook`. */
  looks?: Looks | undefined
  /** The bar with the ways to look at it, the filter and the display menu. */
  bar?: ReactNode
  /** Instead of the rows, if there are some and the filter lets none of them through. */
  filtered?: ReactNode
  off?: string | undefined
}

/** A row without an address is no link. */
const linkTo = (href: string | undefined) => (href === undefined ? {} : { href })

interface Head {
  key: string
  name: string
  mark: ReactElement
  count: number
}

const show = ['priority', 'number', 'who'] as const
/** For so long a line that goes or comes counts as moved by what was pressed here, in ms. */
const OWN = 1000

/** "My issues": what the owner owns, flagged or filed. The rows are those of every list of
    issues. The heads of the groups are lines of the same list, so an issue that goes to
    another group stays the same line, and keeps the focus. */
export function MyIssues({ own, flagged, filed, done, known, today, hrefOf, onNew, onEdit, looks, bar, filtered, off }: MyIssuesProps) {
  const lines = useMemo(
    () =>
      [
        { key: 'own', name: 'You own', mark: <Icon name="person" size={17} />, rows: own },
        { key: 'flagged', name: 'Flagged by you', mark: <Icon name="flag" size={17} />, rows: flagged },
        { key: 'filed', name: 'Filed by you', mark: <Icon name="write" size={17} />, rows: filed },
        { key: 'done', name: 'Done in the last 2 weeks', mark: <StatusMark kind="done" silent />, rows: done },
      ].flatMap(({ rows, ...head }): (Head | IssueRow)[] => (rows.length === 0 ? [] : [{ ...head, count: rows.length }, ...rows])),
    [own, flagged, filed, done],
  )
  const make = onNew && <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>
  if (filtered !== undefined) {
    return (
      <Screen title="My issues" sub="What you own, flagged or filed" right={make}>
        {bar}
        <Quiet>{filtered}</Quiet>
      </Screen>
    )
  }
  if (lines.length === 0) {
    return (
      <Screen title="My issues" sub="What you own, flagged or filed" right={make}>
        <Quiet>
          <Empty icon="person" title="Nothing here is yours yet">
            Issues that you own, flagged or filed stand here, and what of them got done in the last 2 weeks.
          </Empty>
        </Quiet>
      </Screen>
    )
  }
  return (
    <Screen title="My issues" sub="What you own, flagged or filed" right={make}>
      {bar}
      <Lines {...{ lines, known, today, hrefOf, onEdit, looks, off }} />
    </Screen>
  )
}

/** A part of its own, because `useLines` begins to listen when the list is there: not before
    the first issue is. */
function Lines({ lines, known, today, hrefOf, onEdit, looks, off }: Pick<MyIssuesProps, 'known' | 'today' | 'hrefOf' | 'onEdit' | 'looks' | 'off'> & { lines: readonly (Head | IssueRow)[] }) {
  const around = useRef<HTMLDivElement>(null)
  const named = lines.flatMap((line) => ('count' in line ? [] : [line.id])).join('\n')
  const shown = useMemo(() => [{ id: 'mine', keys: named.split('\n') }], [named])
  /** What was changed here, and when. The flag of a row can take it out of the list. */
  const changed = useRef(new Map<string, number>())
  const { line, returnTo } = useLines({ around, shown, isOwn: (id) => Date.now() - (changed.current.get(id) ?? -Infinity) <= OWN })
  const change = (edits: Edit[]) => {
    for (const { what } of edits) if ('issue' in what) changed.current.set(what.issue, Date.now())
    onEdit(edits)
  }
  const rows = useMemo(() => lines.flatMap((one) => ('count' in one ? [] : [one])), [lines])
  const looking = useLooking({ looks, rows })
  return (
    <Look value={{ known, today, show, showsProject: true, onEdit: change, off, returnTo, isChoosing: false }}>
      <div className="mine-around" onKeyDownCapture={looking.onKey}>
        <GridList {...lettersAreShortcuts} ref={around} aria-label="My issues" className="mine" data-place="mine" selectionMode="none" items={lines} dependencies={[known, today]}>
          {(line) =>
            'count' in line ? (
              <GridListItem id={`group ${line.key}`} isDisabled textValue={`${line.name}, ${String(line.count)}`} className="issue-group">
                {line.mark}
                <span className="issue-group-title">{line.name}</span> <span className="issue-group-count">{line.count}</span>{' '}
                <span className="unseen">{line.count === 1 ? 'issue' : 'issues'}</span>
              </GridListItem>
            ) : (
              <GridListItem id={line.id} {...linkTo(hrefOf(line.id))} textValue={rowSaid(line, known, today)} className="issue-row" data-issue={line.id}>
                <RowInside row={line} isChosen={false} />
              </GridListItem>
            )
          }
        </GridList>
      </div>
      {looks && looking.row && (
        <LookPanel
          {...{ looks, known, today, line, around, returnTo }}
          row={looking.row}
          words={looking.words}
          onGo={looking.lookAt}
          onClose={() => {
            looking.lookAt(null)
          }}
        />
      )}
    </Look>
  )
}
