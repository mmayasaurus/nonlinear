import { normalizeAddress } from '../command/lately.ts'
import type { Layout } from './layouts.ts'
import { bringUp, closeTab, empty, leaves, putAt, readPage, saves, without, type Change, type Page, type Place, type Target } from '../../parts/panes/layout.ts'
import { moveTabOrder, nextTabId } from '../../parts/side-tabs/tab-row.ts'
import type { WindowTab } from '../../wire/WindowTab.ts'
import type { WindowTabs } from '../../wire/WindowTabs.ts'

export const MOST = 100

export type Revision = NonNullable<WindowTabs['revision']>
export type ResumeTab = WindowTab | { id: number; pinned: boolean; at: number; href: string }
export interface Resume {
  tab: WindowTab
  tabs?: ResumeTab[]
  revision: Revision
  panes?: WindowTabs['panes']
}

export function later([page, save]: Revision, [other, last]: Revision) {
  return page > other || (page === other && save > last)
}

// Entry keys are for this run alone. Two visits to the same address have different places.
export interface Tab extends WindowTab {
  keys: string[]
}
export interface Row {
  tabs: Tab[]
  active: number
  closed: { tab: Tab; index: number }[]
  next: number
  panes: Page
  recent: readonly number[]
}

export type Step = { layout: Layout } | { arrange: Change } | { open: string; beside?: Target } | { select: number } | { close: number } | { others: number } | 'reopen'
  | { pin: number } | { move: number; to: number } | { push: string } | { replace: string } | { by: number }

export function begin(href: string, kept?: WindowTabs | null, resume?: Resume): Row {
  let tree = kept?.panes
  let { active, tabs } = kept ?? { active: 1, tabs: [{ id: 1, entries: [href], at: 0, pinned: false }] }
  // A reload can beat a queued save. The browser knows which tabs were still open.
  if (resume && !(kept?.revision && later(kept.revision, resume.revision))) {
    const { tab } = resume
    tree = resume.panes
    const here = { ...tab, entries: tab.entries.with(tab.at, href) }
    active = tab.id
    if (resume.tabs) {
      const previous = new Map(tabs.map((one) => [one.id, one]))
      tabs = resume.tabs.map((one) => {
        if (one.id === active) return here
        if ('entries' in one) return one
        const { id, pinned, at, href } = one
        const entries = previous.get(id)?.entries
        if (entries?.[at] === href) return { id, pinned, at, entries }
        const before = entries?.slice(0, at) ?? []
        return { id, pinned, at: before.length, entries: [...before, href] }
      })
    } else {
      // Older browser entries only kept the tab in front.
      const index = tabs.findIndex(({ id }) => id === tab.id)
      tabs = !kept ? [here] : index < 0 ? [...tabs, here] : tabs.with(index, here)
      tabs.sort((a, b) => Number(b.pinned) - Number(a.pinned))
    }
  }
  const ids = tabs.map(({ id }) => id)
  const { page, isBroken } = readPage(tree)
  const available = new Set(ids)
  const left = isBroken || page.windows.length || page.floats.length ? null : without(page.places, (id) => !available.has(id))
  const standing = new Set(leaves(left))
  if (!available.has(active) || (page.now !== null && !available.has(page.now) && !standing.has(active))) {
    active = [...standing][0] ?? ids[0] ?? active
  }
  const places = standing.has(active) ? left : active
  const fills = standing.size > 1 && standing.has(active) && page.fills === active ? active : null
  // On a small screen the most recently used panes get the available room first.
  const order = tree && typeof tree === 'object' && !Array.isArray(tree) && tree['recent']
  const recent = new Set([active])
  if (Array.isArray(order) && places === left) {
    for (const id of order) if (typeof id === 'number' && standing.has(id)) recent.add(id)
  }
  return {
    panes: { ...empty, places, tabs: ids, now: active, fills }, recent: [...recent],
    active, closed: [], next: tabs.reduce((n, { id }) => Math.max(n, id + 1), 1),
    tabs: tabs.map((tab) => {
      // An older file can have more places. Keep the one that was in front.
      const start = Math.max(0, Math.min(tab.at, tab.entries.length - MOST))
      const entries = tab.entries.slice(start, start + MOST)
      return { ...tab, entries, at: tab.at - start, keys: entries.map((_, i) => `visit-${String(tab.id)}-${String(i)}`) }
    }),
  }
}

function arrangement({ panes, recent }: Row) {
  if (panes.places === null || typeof panes.places === 'number') return {}
  // The window already keeps the full tab row. Only the split belongs here.
  const page = saves({ ...panes, tabs: leaves(panes.places) })
  return { panes: { ...page, recent: [...recent] } }
}

export function saved(row: Row): WindowTabs {
  return { active: row.active, tabs: row.tabs.map(({ id, entries, at, pinned }) => ({ id, entries, at, pinned })), ...arrangement(row) }
}

/** Keep every tab's place and order. Limit the extra history copied into each
    browser entry, since many long histories together can fill up WebKit's space. */
export function snapshot(row: Row, revision: Revision): Resume {
  let left = 16_384
  const { id, at, pinned, entries } = current(row)
  const tab = { id, at, pinned, entries }
  const tabs = row.tabs.map((one) => {
    if (one.id === id) return tab
    const size = one.entries.reduce((n, url) => n + url.length, 0)
    if (size > left) return { id: one.id, at: one.at, pinned: one.pinned, href: addressOfTab(one) }
    left -= size
    return { id: one.id, at: one.at, pinned: one.pinned, entries: one.entries }
  })
  return { tab, tabs, revision, ...arrangement(row) }
}

export function current(row: Row): Tab {
  const tab = row.tabs.find(({ id }) => id === row.active)
  if (!tab) throw new Error('No tab is selected.')
  return tab
}

export const addressOfTab = (tab: Tab) => tab.entries[tab.at] ?? '/'
export const entryOfTab = (tab: Tab) => tab.keys[tab.at] ?? 'default'

/** The row owns the histories. The layout only ever names tabs in that row. Keep the
    unabridged tree through a resize, even when only the active tab is in sight. */
export function change(row: Row, step: Step): Row {
  if (step !== 'reopen' && 'layout' in step) return restore(row, step.layout)
  if (step !== 'reopen' && 'arrange' in step) {
    const panes = step.arrange(row.panes)
    return arranged(row, panes, panes.now ?? row.active)
  }
  const next = stepInRow(row, step)
  if (next === row || next.tabs === row.tabs && next.active === row.active) return next
  let panes = row.panes
  if (step !== 'reopen' && ('close' in step || 'others' in step)) {
    const kept = new Set(next.tabs.map(({ id }) => id))
    panes = { ...panes, tabs: next.tabs.map(({ id }) => id) }
    for (const id of leaves(panes.places)) if (!kept.has(id)) panes = closeTab(id)(panes)
    if (panes.places === null) panes = { ...panes, places: next.active }
    if ('close' in step && step.close === row.active && leaves(row.panes.places).length > 1) {
      return arranged(next, panes, row.active)
    }
  }
  if (step !== 'reopen' && 'open' in step && step.beside) panes = putAt(next.active, step.beside)(panes)
  else if (next.active !== row.active || !leaves(panes.places).includes(next.active)) panes = bringUp(next.active, row.active)(panes)
  return arranged(next, panes, next.active)
}

function arranged(row: Row, panes: Page, wanted: number): Row {
  const tabs = row.tabs.map(({ id }) => id)
  const standing = leaves(panes.places)
  const active = [wanted, ...row.recent, ...standing].find((id) => standing.includes(id) && tabs.includes(id))
  if (active === undefined || standing.some((id) => !tabs.includes(id))) return row
  const recent = [active, ...row.recent.filter((id) => id !== active && standing.includes(id))]
  return { ...row, active, panes: { ...panes, tabs, now: active }, recent }
}

/** Match by address, never by an old tab number. A saved pair of views of the same
    page still needs two tabs. Unrelated tabs, their drafts and their histories stay. */
function restore(row: Row, layout: Layout): Row {
  const used = new Set<number>()
  const ids = new Map<number, number>()
  let next = row
  for (const [id, href] of layout.at) {
    const match = row.tabs.find((tab) => !used.has(tab.id) && normalizeAddress(addressOfTab(tab)) === href)
    if (!match) next = stepInRow(next, { open: href })
    const here = match?.id ?? next.active
    ids.set(id, here)
    used.add(here)
  }
  const map = (place: Place): Place => {
    if (typeof place !== 'number') return { ...place, parts: place.parts.map(({ is, share }) => ({ is: map(is), share })) }
    const id = ids.get(place)
    if (id === undefined) throw new Error('A tab is missing from the saved layout.')
    return id
  }
  const { places, now } = layout.page
  if (places === null) return row
  return arranged(next, { ...empty, places: map(places) }, now === null ? next.active : ids.get(now) ?? next.active)
}

function stepInRow(row: Row, step: Exclude<Step, { arrange: Change } | { layout: Layout }>): Row {
  const { tabs, active, next, closed } = row
  const left = tabs.filter((tab) => tab.pinned).length
  if (step === 'reopen') {
    const [last, ...rest] = closed
    if (!last) return row
    const index = last.tab.pinned ? Math.min(left, last.index) : Math.max(left, last.index)
    return { ...row, active: last.tab.id, closed: rest, tabs: tabs.toSpliced(index, 0, last.tab) }
  }
  if ('select' in step) return active !== step.select && tabs.some(({ id }) => id === step.select) ? { ...row, active: step.select } : row
  if ('move' in step || 'pin' in step) {
    const from = tabs.findIndex(({ id }) => id === ('move' in step ? step.move : step.pin))
    const tab = tabs[from]
    if (!tab) return row
    if ('pin' in step) {
      const changed = tabs.with(from, { ...tab, pinned: !tab.pinned })
      return { ...row, tabs: moveTabOrder(changed, from, tab.pinned ? left - 1 : left) }
    }
    const to = tab.pinned ? Math.min(left - 1, step.to) : Math.max(left, step.to)
    return { ...row, tabs: moveTabOrder(tabs, from, to) }
  }
  if ('close' in step || 'others' in step) {
    const removed = tabs.map((tab, index) => ({ tab, index })).filter(({ tab }) =>
      'close' in step ? tab.id === step.close : tab.id !== step.others && !tab.pinned)
    const gone = new Set(removed.map(({ tab }) => tab))
    const here = tabs.filter((tab) => !gone.has(tab))
    if (!removed.length || !here.length) return row
    const nextId = 'others' in step ? step.others : nextTabId(tabs, step.close, here, 0, (tab) => tab.id)
    return { ...row, tabs: here, active: 'close' in step && active !== step.close ? active : nextId ?? active, closed: [...removed, ...closed].slice(0, 20) }
  }
  const tab = current(row)
  const key = `step-${String(next)}`
  if ('open' in step || ('push' in step && tab.pinned)) {
    const href = 'open' in step ? step.open : step.push
    return { ...row, active: next, next: next + 1, tabs: [...tabs, { id: next, pinned: false, at: 0, entries: [href], keys: [key] }] }
  }
  let changed: Tab
  if ('by' in step) {
    const at = tab.at + step.by
    if (at < 0 || at >= tab.entries.length || at === tab.at) return row
    changed = { ...tab, at }
  } else if ('replace' in step) {
    changed = { ...tab, entries: tab.entries.with(tab.at, step.replace), keys: tab.keys.with(tab.at, key) }
  } else {
    const end = tab.at + 1
    const start = Math.max(0, end + 1 - MOST)
    changed = { ...tab, at: end - start, entries: [...tab.entries.slice(start, end), step.push], keys: [...tab.keys.slice(start, end), key] }
  }
  return { ...row, next: next + 1, tabs: tabs.with(tabs.indexOf(tab), changed) }
}

/** Browser entries can belong to different tabs. Use history.go only when its
    destination is the very same visit as in this tab. */
export function mirror(physical: number) {
  const positions = new Map<number, string>()
  let moving: string | undefined
  return {
    show(tab: Tab, push: boolean) {
      if (push) {
        physical++
        for (const index of positions.keys()) if (index >= physical || index < physical - MOST) positions.delete(index)
      }
      positions.set(physical, entryOfTab(tab))
      return physical
    },
    go(tab: Tab, by: number) {
      const key = tab.keys[tab.at + by]
      if (!key || positions.get(physical + by) !== key) return false
      moving = entryOfTab(tab)
      return true
    },
    pop(row: Row, index: number | string, readSaved?: () => Resume | undefined) {
      if (typeof index === 'string') {
        // A page the browser added on its own has no step number.
        physical++
        moving = undefined
        return change(row, { push: index })
      }
      // A new visit, even in the same tab, can beat the answer to Back.
      const same = moving === undefined || moving === entryOfTab(current(row))
      moving = undefined
      physical = index
      if (!same) return row
      const key = positions.get(index)
      // A reload gives visits new keys. Match the saved tab and place then.
      const old = key ? undefined : readSaved?.()?.tab
      for (const tab of row.tabs) {
        const at = key ? tab.keys.indexOf(key)
          : old?.id === tab.id && tab.entries[old.at] === old.entries[old.at] ? old.at : -1
        if (at >= 0) return change(change(row, { select: tab.id }), { by: at - tab.at })
      }
      return row
    },
  }
}
