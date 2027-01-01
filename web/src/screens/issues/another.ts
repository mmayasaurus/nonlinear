import type { ReactNode } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group } from './arrange.ts'
import type { RowsProps } from './rows.ts'
import type { Known, SortBy, View } from './view.ts'

/** What stands in the menu "Display" for columns, instead of what a row or a card shows. */
export interface ColumnsShown {
  /** Which ones show, and in which order. */
  list: ReactNode
  /** The heading that the rows go by, if a list has no such order. */
  sortedBy: string | null
  onSortBy: (sortBy: SortBy) => void
  onUsual: () => void
}

/** What every way to look at the issues is given to show. */
export interface ShownIssues extends RowsProps {
  /** What they are, for VoiceOver. */
  label: string
  /** All that the place has, also what is folded or filtered away. */
  rows: readonly IssueRow[]
  returnTo: ReturnTo
  isNarrow: boolean
}

/** Another way to look at the issues of a place than the list and the board, such as the table.
    The search, the filter, the bar for several, the question about claims and the keeper of the
    focus stay those of `Issues`. */
export interface AnotherWay {
  /** The choice between all the ways, at the left of the bar. */
  switcher?: ReactNode
  /** Puts the groups in its own order. The same function as long as it would give the same. */
  arrange: (groups: readonly Group[], all: { rows: readonly IssueRow[]; view: View; today: string; known: Known }) => readonly Group[]
  /** Whether the rows of a group show. What is folded isn't there for anything here. */
  isOpen: (group: Group) => boolean
  /** Which part of a row takes the focus: see `useLines`. */
  takes: (line: HTMLElement) => HTMLElement
  /** A small window usually has fewer. */
  columns: (isNarrow: boolean, known: Known) => ColumnsShown
  show: (its: ShownIssues) => ReactNode
}
