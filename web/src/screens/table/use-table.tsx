import { useCallback, useRef, useState, type ReactNode } from 'react'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AnotherWay, ShownIssues } from '../issues/another.ts'
import type { Group } from '../issues/arrange.ts'
import { scalesOf } from '../estimates/scale.ts'
import { isOwn, type Known, type View } from '../issues/view.ts'
import { ColumnsList } from './columns-list.tsx'
import { allColumns, columnsShown, ID, TITLE, withColumn, withMoved } from './columns.ts'
import { hold, sorted, withoutSort, withStuckInPlace, type Held, type TableChoice, type Way } from './order.ts'
import type { OwnField } from './own.ts'
import { IssueTable } from './table.tsx'

/** Words that somebody types in a cell are a draft with each letter, under the name of the
    field, as on the page of the issue. The store has all three: `write`, `putAway`, and what
    `useDrafts` gives. */
export interface CellDrafts {
  of: (issue: string, column: string) => { text: string; from: string } | undefined
  write: (issue: string, column: string, text: string, from: string) => void
  putAway: (issue: string, column: string, text: string) => void
  /** Tells when one changed, also by another window. */
  subscribe?: (tell: () => void) => () => void
}

export interface TableProps {
  view: View
  onView: (view: View) => void
  /** Which columns show and what they are sorted by: kept with the view. */
  table: TableChoice
  onTable: (table: TableChoice) => void
  /** What "Reset display" goes back to. Without it: the columns of every table. */
  usualTable?: TableChoice | undefined
  /** The groups that are folded, by their IDs. */
  folded: readonly string[]
  onFolded: (folded: readonly string[]) => void
  fields: readonly OwnField[]
  drafts?: CellDrafts | undefined
  /** Opens "New custom field". Without it there is no button for that. */
  onAddField?: (() => void) | undefined
  /** Leads to where another choice of a field is made. */
  onAddChoice?: ((field: OwnField) => void) | undefined
  switcher?: ReactNode
}

/** The cell that is open, and where its row stood then. */
export interface OpenCell {
  id: string
  column: string
  held: Held | null
  /** It is closed, and the focus is on its way back to it. From there it goes on this way. */
  goes?: Way
}

/** The table as another way to look at the issues: for `another` of `Issues`. */
export function useTable(props: TableProps): AnotherWay {
  const { view, onView, table, onTable, usualTable = {}, folded, onFolded, fields } = props
  const [open, setOpen] = useState<OpenCell | null>(null)
  /** The column that the keyboard is in. Empty: on the row as a whole. */
  const at = useRef('')
  /** The row that a question is about, and where it stood when it was asked. */
  const [asking, setAsking] = useState<Held | null>(null)
  const held = open?.held ?? asking
  const { sort } = table
  const arrange = useCallback(
    (groups: readonly Group[], all: { rows: readonly IssueRow[]; view: View; today: string; known: Known }) => {
      const inPlace = withStuckInPlace(groups, all.view, all.today, all.known)
      const by = sort?.by ?? (isOwn(all.view.sortBy) ? all.view.sortBy : undefined)
      const column = by && allColumns(fields).find(({ id }) => id === by)
      return hold(column ? sorted(inPlace, column.compare(all.known), sort?.isDown ?? false) : inPlace, held, all.rows)
    },
    [sort, fields, held],
  )
  const isOpen = useCallback((group: Group) => !folded.includes(group.id), [folded])
  const [takes] = useState(() => (line: HTMLElement) => {
    const cell = at.current === '' ? null : line.querySelector<HTMLElement>(`[data-column="${CSS.escape(at.current)}"]`)
    return cell?.querySelector<HTMLElement>('input') ?? cell ?? line
  })
  const by = sort && allColumns(fields).find(({ id }) => id === sort.by)
  return {
    switcher: props.switcher,
    arrange,
    isOpen,
    takes,
    columns: (isNarrow, known) => {
      const shown = columnsShown(table, fields, isNarrow)
      const isChosen = ({ id }: { id: string }) => id !== ID && id !== TITLE
      return {
        list: (
          <ColumnsList
            shown={shown.filter(isChosen)}
            others={allColumns(fields).filter((one) => isChosen(one) && (one.id !== 'estimate' || scalesOf(known).length > 0) && !shown.some(({ id }) => id === one.id))}
            onColumn={(id, isOn) => {
              onTable(withColumn(table, id, isOn, fields))
            }}
            onMove={(id, to, place) => {
              onTable(withMoved(table, id, to, place, fields))
            }}
          />
        ),
        sortedBy: by ? by.name : null,
        onSortBy: (sortBy) => {
          onTable(withoutSort(table))
          onView({ ...view, sortBy })
        },
        onUsual: () => {
          onTable(usualTable)
        },
      }
    },
    show: (its: ShownIssues) => <IssueTable its={its} {...{ props, open, setOpen, asking, setAsking }} atRef={at} onFolded={onFolded} />,
  }
}
