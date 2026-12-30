import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { capsFor } from '../../keys.ts'
import { useAnswer, useStanding, useStore, useWhichData } from '../../store/hooks.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { find } from '../shell/router.tsx'
import { addressOf, lookUp, nameOf, type Built, type Known } from '../shell/screen.ts'
import { issueAt } from './about.ts'

/** At most so many places stand under "Lately" in the command menu. */
export const MOST_SHOWN = 8
/** At most so many addresses are kept in memory and on disk. */
export const MOST_KEPT = 50
/** A page left again sooner than this is only passed on the way, and isn't kept. */
export const STAY_MS = 1_000

const LATELY_OP = { window: 'lately' } as const
const LATELY_BY = { parts: ['lately', 'teams', 'projects', 'trash'] as const }

export interface LatelyState {
  /** Kept addresses, newest first, combining the server's list with any kept here not yet back. */
  addresses: readonly string[]
  /** True only before the first server answer has arrived. */
  isWaiting: boolean
  /** The address the window is currently showing, to leave out of "Lately". */
  current: string
}

/** Splits an address into its path and its query string (dropping any fragment). */
export function splitAddress(address: string): { path: string; choices: string } {
  const hash = address.indexOf('#')
  const clean = hash === -1 ? address : address.slice(0, hash)
  const query = clean.indexOf('?')
  return query === -1 ? { path: clean, choices: '' } : { path: clean.slice(0, query), choices: clean.slice(query) }
}

/** Puts `address` at the front, without duplicates, capped at `MOST_KEPT`. */
export function keepInList(list: readonly string[], address: string): string[] {
  return [address, ...list.filter((one) => one !== address)].slice(0, MOST_KEPT)
}

/** Puts locally pending addresses ahead of the server's list, without duplicates. */
export function mergeLately(server: readonly string[] | undefined, pending: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const list of [pending, server ?? []]) {
    for (const address of list) {
      if (seen.has(address)) continue
      seen.add(address)
      out.push(address)
      if (out.length === MOST_KEPT) return out
    }
  }
  return out
}

/** Issue IDs named by any of these addresses, translated to their current IDs. */
export function latelyIssueIds(addresses: readonly string[], calledNow: (id: string) => string): string[] {
  const ids = new Set<string>()
  for (const address of addresses) {
    const id = issueAt(splitAddress(address).path)
    if (id !== undefined) ids.add(calledNow(id))
  }
  return [...ids]
}

export type LatelyIcon = IconName | { kind: 'status'; status: string } | { kind: 'project'; color: string | null }

export interface LatelyPlace {
  address: string
  words: string
  note?: string | undefined
  icon: LatelyIcon
  caps?: readonly string[] | undefined
  /** The `Go to` command ID this exact address duplicates while nothing is typed. */
  replaces?: string | undefined
}

export interface ResolveLatelyContext {
  built: readonly Built[]
  basics: Known & { crew: readonly CrewView[] }
  rowOf: (id: string) => IssueRow | undefined
  calledNow: (id: string) => string
  icons: Readonly<Record<string, IconName | undefined>>
}

const byWords: Readonly<Record<string, string>> = {
  agents: 'Agents',
  owner: 'You',
  everyone: 'Everyone',
  agent: 'By agent',
  project: 'By project',
  model: 'By model',
}

function choicesNote(choices: string, crew: readonly CrewView[]): string | undefined {
  if (choices === '') return undefined
  const params = new URLSearchParams(choices)
  const parts: string[] = []
  for (const [key, value] of params) {
    if (value === '' || key === 'open' || key === 'go_back') continue
    if (key === 'words') parts.push(`“${value}”`)
    else if (key === 'view') parts.push(value === 'board' ? 'Board' : value === 'list' ? 'List' : value)
    else if (key === 'agent') {
      const name = crew.find(({ id }) => String(id) === value)?.name
      if (name !== undefined) parts.push(name)
    } else if (key === 'by') parts.push(byWords[value] ?? value)
    else if (key === 'days') parts.push(value === 'all' ? 'All time' : `${value} days`)
    else if (key === 'as') parts.push(value === 'table' ? 'Table' : value === 'chart' ? 'Chart' : value)
    else if (key === 'version') parts.push(`Version ${value}`)
    else parts.push(`${key}: ${value}`)
  }
  return parts.length > 0 ? parts.join(' · ') : undefined
}

function joinNote(parts: readonly (string | undefined)[]): string | undefined {
  const kept = parts.filter((one): one is string => one !== undefined && one !== '')
  return kept.length > 0 ? kept.join(' · ') : undefined
}

function matchScreen(built: readonly Built[], basics: Known, path: string) {
  const first = find(built, path)
  if (!first) return undefined
  const leads = lookUp(first.screen, first.parts, basics, path)
  if (leads.to === 'screen') return leads
  if (leads.to === 'elsewhere') {
    const next = find(built, leads.address)
    if (!next) return undefined
    const canonical = lookUp(next.screen, next.parts, basics, leads.address)
    return canonical.to === 'screen' ? canonical : undefined
  }
  return undefined
}

function canonicalAddress(address: string, built: readonly Built[], basics: Known, calledNow: (id: string) => string): string {
  const { path, choices } = splitAddress(address)
  const matched = matchScreen(built, basics, path)
  if (!matched) return path + choices
  const parts = matched.at.issue === undefined ? matched.parts : { ...matched.parts, issue: calledNow(matched.at.issue) }
  return addressOf(matched.screen.address, parts) + choices
}

/** Turns raw kept addresses into up to 8 live places for "Lately", newest first, without the
    page currently shown and without anything trashed, gone, or in a missing team. */
export function resolveLately(addresses: readonly string[], current: string, { built, basics, rowOf, calledNow, icons }: ResolveLatelyContext): LatelyPlace[] {
  const here = canonicalAddress(current, built, basics, calledNow)
  const seen = new Set<string>([here])
  const out: LatelyPlace[] = []
  for (const raw of addresses) {
    const { path, choices } = splitAddress(raw)
    const matched = matchScreen(built, basics, path)
    if (!matched) continue
    const { screen, at, parts } = matched
    if (screen.over === true || screen.alone === true) continue

    if (at.issue !== undefined) {
      const id = calledNow(at.issue)
      const row = rowOf(id)
      if (!row) continue
      const target = addressOf(screen.address, { ...parts, issue: id }) + choices
      if (seen.has(target)) continue
      seen.add(target)
      const extra = choicesNote(choices, basics.crew)
      if (screen.address === '/issue/:issue') {
        out.push({
          address: target,
          words: `${row.id}, ${row.title}`,
          note: extra,
          icon: { kind: 'status', status: row.status_kind },
        })
      } else {
        out.push({
          address: target,
          words: nameOf(screen, { ...at, issue: id }, row),
          note: joinNote([row.title, extra]),
          icon: screen.address.includes('/history') ? 'away' : 'file',
        })
      }
    } else {
      const canonicalPath = addressOf(screen.address, parts)
      const target = canonicalPath + choices
      if (seen.has(target)) continue
      seen.add(target)
      const extra = choicesNote(choices, basics.crew)
      const icon: LatelyIcon = at.project
        ? { kind: 'project', color: at.project.color }
        : screen.icon ?? icons[screen.address] ?? (screen.is === 'team-settings' ? 'display' : 'point')
      const teamNote = screen.address === '/team/:team/issues' && basics.teams.length > 1 ? at.team?.name : undefined
      out.push({
        address: target,
        words: nameOf(screen, at),
        note: joinNote([teamNote, extra]),
        icon,
        caps: choices === '' && screen.key !== undefined ? capsFor(screen.key) : undefined,
        replaces: choices === '' ? `go to ${canonicalPath}` : undefined,
      })
    }
    if (out.length === MOST_SHOWN) break
  }
  return out
}

interface PendingKeep {
  id: number
  address: string
  sent: boolean
}

/** Watches the shared "Lately" list and records the current page once the owner stays on it for
    at least a second. Never writes in a read-only backup copy. */
export function useLately({
  current,
  canKeep,
  isStill,
}: {
  current: string
  canKeep: boolean
  isStill: boolean
}): LatelyState {
  const store = useStore()
  const standing = useStanding()
  const data = useWhichData()
  const { answer, problem } = useAnswer(LATELY_OP, LATELY_BY)
  const [pending, setPending] = useState<{ data: number; items: readonly PendingKeep[] }>({ data, items: [] })
  if (pending.data !== data) setPending({ data, items: [] })
  const nextId = useRef(0)

  const sendOne = (item: PendingKeep) => {
    setPending((now) => ({
      ...now,
      items: now.items.map((one) => (one.id === item.id ? { ...one, sent: true } : one)),
    }))
    store
      .call({ window: { keep_lately: { address: item.address } } })
      .then(() => store.askAgain(LATELY_OP))
      .then(() => {
        setPending((now) => ({ ...now, items: now.items.filter((one) => one.id !== item.id) }))
      })
      .catch(() => {
        // The server went away or refused it: keep it locally so it shows now and retries when back.
        setPending((now) => ({
          ...now,
          items: now.items.map((one) => (one.id === item.id ? { ...one, sent: false } : one)),
        }))
      })
  }

  const keepNow = useEffectEvent((address: string) => {
    const item: PendingKeep = { id: ++nextId.current, address, sent: false }
    setPending((now) => ({
      ...now,
      items: [item, ...now.items.filter((one) => one.address !== address)].slice(0, MOST_KEPT),
    }))
    if (!isStill && standing.is === 'here') sendOne(item)
  })

  useEffect(() => {
    if (!canKeep || current === '') return
    const timer = setTimeout(() => {
      keepNow(current)
    }, STAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [canKeep, current])

  // Flush addresses kept while the server was away once it answers again.
  const flushUnsent = useEffectEvent(() => {
    const unsent = pending.items.filter((one) => !one.sent).toReversed()
    if (unsent.length === 0) return
    const ids = new Set(unsent.map(({ id }) => id))
    setPending((now) => ({
      ...now,
      items: now.items.map((one) => (ids.has(one.id) ? { ...one, sent: true } : one)),
    }))
    ;(async () => {
      for (const item of unsent) {
        await store.call({ window: { keep_lately: { address: item.address } } })
      }
      await store.askAgain(LATELY_OP)
      setPending((now) => ({ ...now, items: now.items.filter((one) => !ids.has(one.id)) }))
    })().catch(() => {
      setPending((now) => ({
        ...now,
        items: now.items.map((one) => (ids.has(one.id) ? { ...one, sent: false } : one)),
      }))
    })
  })

  useEffect(() => {
    if (isStill || standing.is !== 'here') return
    flushUnsent()
  }, [isStill, standing.is])

  const addresses = useMemo(
    () => mergeLately(answer, pending.items.map(({ address }) => address)),
    [answer, pending.items],
  )
  return {
    addresses,
    isWaiting: answer === undefined && problem === undefined,
    current,
  }
}
