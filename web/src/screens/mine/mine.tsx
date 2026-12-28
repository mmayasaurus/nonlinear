import { useMemo, type ReactElement, type ReactNode } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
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

/** "My issues": what the owner owns, flagged or filed. The rows are those of every list of
    issues. The heads of the groups are lines of the same list, so an issue that goes to
    another group stays the same line, and keeps the focus. */
export function MyIssues({ own, flagged, filed, done, known, today, hrefOf, onNew, onEdit, bar, filtered, off }: MyIssuesProps) {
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
      <Look value={{ known, today, show, showsProject: true, onEdit, off, isChoosing: false }}>
        <GridList {...lettersAreShortcuts} aria-label="My issues" className="mine" data-place="mine" selectionMode="none" items={lines} dependencies={[known, today]}>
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
      </Look>
    </Screen>
  )
}
