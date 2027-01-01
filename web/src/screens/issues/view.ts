import type { issueViews } from '../../keys.ts'
import type { Basics } from '../../wire/Basics.ts'

// What a person chose for one place: what shows there, in which order, and how. It is kept
// as the preference `view.<place>`, and stands in the address. So it is plain JSON, and
// everything in it has a name or a number that the server knows.

export type OwnBy = `own ${number}`
export function isOwn(by: unknown): by is OwnBy {
  return typeof by === 'string' && /^own [1-9][0-9]*$/.test(by)
}

/** What an issue can be filtered by. */
export type FilterBy = OwnBy
  | 'flag' | 'status' | 'who' | 'priority' | 'label' | 'due' | 'owner' | 'type' | 'area' | 'project' | 'milestone' | 'cycle' | 'estimate' | 'in_status'

/** What one can be: the number of a status, a label, a project, a milestone or a priority, an estimate, a name, a
    `FlagKind`, or a `Due`. `null` is "has none". */
export type Value = string | number | null

/** One condition: `by` is one of `any`, or it is none of them. */
export interface Condition {
  by: FilterBy
  is: boolean
  /** For in_status, the number of calendar days to exceed. With nothing in it, it holds for every issue. */
  any: readonly Value[]
}

/** All of them have to hold. */
export type Filter = readonly Condition[]

/** The values of a condition by `due`, beside `null`. A week is the 7 days after today. */
export const dues = ['overdue', 'today', 'week', 'later'] as const
export type Due = (typeof dues)[number]

export type GroupBy = OwnBy
  | 'status' | 'who' | 'project' | 'cycle' | 'estimate' | 'priority' | 'area' | 'parent' | 'nothing'
  /** By the labels of one group. `null`: by any label. An issue stands only once, at the
      first one that it has. */
  | { labels: string | null }

export const sorts = ['hand', 'priority', 'updated', 'created', 'oldest', 'due', 'title', 'in_status', 'cycle', 'estimate'] as const
export type SortBy = (typeof sorts)[number] | OwnBy

/** What a row or a card says beside its title. Flags always show. */
export const shows = ['number', 'priority', 'who', 'owner', 'labels', 'due', 'done_means', 'files', 'comments', 'in_status'] as const
export type Show = (typeof shows)[number]

export interface View {
  v: number
  filter: Filter
  groupBy: GroupBy
  sortBy: SortBy
  show: readonly Show[]
  finished: 'none' | '2 weeks' | 'all'
  layout: (typeof issueViews)[number]['id']
  /** What is put away. Without a word it is out of sight, as with `hide`. */
  snoozed?: 'hide' | 'show' | 'only'
}

export const usualView: View = {
  // The first, flat form had no number.
  v: 2,
  filter: [],
  groupBy: 'status',
  sortBy: 'hand',
  show: ['number', 'priority', 'who'],
  finished: '2 weeks',
  layout: 'list',
}

/** What the numbers in the rows mean. Of the teams only those that the place is about: a
    board has the columns of all of them. */
export type Known = Pick<Basics, 'teams' | 'projects' | 'labels' | 'crew'> & { fields?: readonly import('../table/own.ts').OwnField[] }

export const nothingKnown: Known = { teams: [], projects: [], labels: [], crew: [] }
