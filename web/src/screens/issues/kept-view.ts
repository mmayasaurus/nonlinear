import { useLayoutEffect, useMemo, useState } from 'react'
import { issueViews } from '../../keys.ts'
import { useNotNow, usePref, useWhichData } from '../../store/hooks.tsx'
import type { SavedView } from '../../wire/SavedView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useChoice } from '../shell/router.tsx'
import { isOwn, dues, shows, sorts, usualView, type Condition, type FilterBy, type GroupBy, type View } from './view.ts'

// What a place of issues shows, and how. The window has its own for each place, from the moment
// when that place is first opened in it: two windows can stand beside each other and show the
// same issues in two ways. What was chosen last, in any window, is kept as the preference
// `view.<place>`, and that is what the next window begins with. The layout stands in the
// address as well, so that an address leads to what whoever wrote it down had seen.

const layouts = issueViews.map(({ id }) => id)
const finished = ['none', '2 weeks', 'all'] as const
const groups = ['status', 'who', 'project', 'cycle', 'estimate', 'priority', 'area', 'parent', 'nothing'] as const
const fields = ['flag', 'status', 'who', 'priority', 'label', 'due', 'owner', 'type', 'area', 'project', 'milestone', 'cycle', 'estimate', 'in_status'] as const satisfies readonly FilterBy[]

const oneOf = <T extends string>(all: readonly T[], value: unknown): T | undefined => all.find((one) => one === value)
const named = (value: unknown): Partial<Record<string, unknown>> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {})
const listed = (value: unknown): unknown[] => (Array.isArray(value) ? (value as unknown[]) : [])

function conditionOf(value: unknown): Condition[] {
  const { by, is, any } = named(value)
  const field = isOwn(by) ? by : oneOf(fields, by)
  if (field === undefined || typeof is !== 'boolean' || !Array.isArray(any)) return []
  if (field === 'in_status') {
    const [days] = listed(any)
    return is && typeof days === 'number' && Number.isSafeInteger(days) && days >= 0 ? [{ by: field, is, any: [days] }] : []
  }
  const values = listed(any).filter((one) => one === null || typeof one === 'string' || typeof one === 'number')
  // A day that a later version knows and this one doesn't would match nothing.
  const known = field === 'due' ? values.filter((one) => one === null || oneOf(dues, one) !== undefined) : values
  return [{ by: field, is, any: known }]
}

function groupOf(value: unknown): GroupBy | undefined {
  if (isOwn(value)) return value
  const { labels } = named(value)
  return labels === null || typeof labels === 'string' ? { labels } : oneOf(groups, value)
}

export function newerView(kept: JsonValue) {
  const { v } = named(kept)
  return typeof v === 'number' && v > usualView.v
}

/** A view as it was kept. Whatever in it this version can't read is as usual: a view that an
    older or a newer version kept never keeps a list from opening. */
export function viewFrom(kept: JsonValue, usual: View = usualView): View {
  const { filter, groupBy, sortBy, show, finished: ended, layout, snoozed } = named(kept)
  return {
    v: usualView.v,
    filter: Array.isArray(filter) ? filter.flatMap(conditionOf) : usual.filter,
    groupBy: groupOf(groupBy) ?? usual.groupBy,
    sortBy: isOwn(sortBy) ? sortBy : oneOf(sorts, sortBy) ?? usual.sortBy,
    show: Array.isArray(show) ? shows.filter((one) => show.includes(one)) : usual.show,
    finished: oneOf(finished, ended) ?? usual.finished,
    layout: oneOf(layouts, layout) ?? usual.layout,
    ...(snoozed === 'show' || snoozed === 'only' ? { snoozed } : {}),
  }
}

/** Each choice checks the saved value when the window first needs it. */
const isAnything = (value: JsonValue): value is JsonValue => value !== null

/** The views of this window, by their place. `data`: as `whichData()` has it. A restored backup has views of its own. */
const mine = { data: 0, loaded: 0, views: new Map<string, unknown>(), unfold: '' }

function viewsFor(data: number) {
  if (mine.data !== data) {
    mine.views.clear()
    mine.unfold = ''
    mine.data = data
  }
  return mine.views
}

/** What a saved view is called here whose unsaved changes this window keeps. */
const changed = (place: string) => `changed.${place}`

/** The saved view as it was when somebody began to change it in this window, while that isn't saved. */
export function changedFrom(place: string, data: number): SavedView | undefined {
  return mine.data === data ? mine.views.get(changed(place)) as SavedView | undefined : undefined
}

/** Unsaved changes of a saved view stay in this window, with the view that they began from. Without
    one there are none any more: the view was saved or reverted, and begins as it is saved. */
export function keepChangedFrom(place: string, data: number, base: SavedView | undefined) {
  const views = viewsFor(data)
  const keys = [`view.${place}`, `table.${place}`]
  if (!base) for (const key of [...keys, changed(place)]) views.delete(key)
  // What only the address says, such as the layout, isn't kept here.
  else if (keys.some((key) => views.has(key))) views.set(changed(place), base)
}

/** What this window has changed in a saved view by now, to see later whether it is still the same. */
export function changesOf(place: string, data: number): readonly unknown[] {
  return [`view.${place}`, `table.${place}`].map((key) => viewsFor(data).get(key))
}

/** With `snapshot`, as a saved view has one: that is what it begins with, and only this window
    keeps what is changed. */
export function useViewPref<T>(key: string, read: (value: JsonValue) => T, snapshot?: JsonValue): [T, (next: T) => void] {
  const [kept, keep] = usePref<JsonValue>(key, null, isAnything)
  const notNow = useNotNow()
  const data = useWhichData()
  // After a backup was restored its settings come a little later, and the window is away until then.
  const isLoaded = mine.loaded === data || notNow === undefined
  const chosen = mine.data === data && mine.views.has(key)
  // Open the groups for this visit alone. Keep the window's folds for the next ordinary visit.
  const unfold = mine.data === data && mine.unfold === key
  useLayoutEffect(() => {
    if (unfold) mine.unfold = ''
  }, [unfold])
  const begin = (): { data: number | undefined; value: T } => {
    if (unfold) return { data, value: read([]) }
    if (chosen) return { data, value: mine.views.get(key) as T }
    if (snapshot !== undefined) return { data, value: read(snapshot) }
    if (!isLoaded) return { data: undefined, value: read(kept) }
    const value = read(kept)
    viewsFor(data).set(key, value)
    mine.loaded = data
    return { data, value }
  }
  const [had, setHad] = useState(begin)
  const now = had.data !== data && (isLoaded || chosen) ? begin() : had
  if (now !== had) setHad(now)
  const own = now.value
  return [own, (next) => {
    setHad({ data, value: next })
    viewsFor(data).set(key, next)
    if (snapshot !== undefined) return
    if (notNow === undefined && !newerView(kept)) keep(next as JsonValue)
  }]
}

/** For a link that leads to some of the issues of a place: this window shows them there from now on. What was
    kept for the next window stays as it is, until somebody changes the view themselves. */
export function showThere(place: string, view: View, data: number) {
  viewsFor(data).set(`view.${place}`, view)
  mine.unfold = `${view.layout}.folded.${place}`
}

/** `place` is a name that stays, such as `team-3`. */
export function useKeptView(place: string, usual: View = usualView, snapshot?: JsonValue): [View, (view: View) => void] {
  const [own, setOwn] = useViewPref(`view.${place}`, (value) => viewFrom(value, usual), snapshot)
  const [layout, setLayout] = useChoice('view', own.layout, layouts)
  // The very object that was chosen, as long as the address says the same: by that the list
  // knows that what shows now was changed here.
  const view = useMemo(() => (own.layout === layout ? own : { ...own, layout }), [own, layout])
  return [
    view,
    (next) => {
      setOwn(next)
      if (next.layout !== layout) setLayout(next.layout)
    },
  ]
}
