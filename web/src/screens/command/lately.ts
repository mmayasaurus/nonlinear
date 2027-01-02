import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { capsFor } from '../../keys.ts'
import type { AnswerTo, Look } from '../../store/calls.ts'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useStanding, useStore, useWhichData } from '../../store/hooks.tsx'
import type { Answered } from '../../store/store.ts'
import type { AttachedFile } from '../../wire/AttachedFile.ts'
import { movedTo } from '../settings/moves.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { DocsPlace } from '../../wire/DocsPlace.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { plainName } from '../files/kinds.ts'
import { folderHref } from '../find/leads.ts'
import { find } from '../shell/router.tsx'
import { addressOf, lookUp, nameOf, type Built, type Known } from '../shell/screen.ts'
import { issueAt } from './about.ts'

/** At most so many places stand under "Lately" in the command menu. */
export const MOST_SHOWN = 8
/** At most so many addresses are kept in memory and on disk. */
export const MOST_KEPT = 50
/** Maximum address length accepted by the server (`MAX_ADDRESS` in `crates/server/src/lately.rs`). */
export const MAX_ADDRESS = 2_000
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

export function chatAt({ path, choices }: { path: string; choices: string }) {
  if (path !== '/chats') return
  const chat = new URLSearchParams(choices).get('chat')
  return chat && /^[1-9]\d{0,15}$/.test(chat) && Number.isSafeInteger(Number(chat)) ? Number(chat) : undefined
}

/** Splits an address into its path and its query string (dropping any fragment). */
export function splitAddress(address: string): { path: string; choices: string } {
  const hash = address.indexOf('#')
  const clean = hash === -1 ? address : address.slice(0, hash)
  const query = clean.indexOf('?')
  return query === -1 ? { path: clean, choices: '' } : { path: clean.slice(0, query), choices: clean.slice(query) }
}

// These point to a match or ask a question once. They don't name a different page.
const once = new Set(['setting', 'go_back', 'away', 'fact', 'post', 'line', 'found', 'said'])

/** Drop one-time choices and empty values before keeping a place. */
export function normalizeAddress(address: string): string {
  const { path, choices } = splitAddress(movedTo(address) ?? address)
  if (choices === '') return path
  const params = new URLSearchParams(choices)
  // The map keeps the last open page in the address when switching layouts.
  if (/^\/project\/\d+\/pages$/.test(path) && params.get('shows') === 'map') return path + '?shows=map'
  const folder = params.get('folder')
  if (path === '/docs' && folder && !params.has('doc') && /^[1-9]\d{0,15}$/.test(folder)) {
    return folderHref(Number(folder), params.get('path') ?? '')
  }
  let changed = false
  for (const [key, value] of [...params.entries()]) {
    if (once.has(key) || value === '' || (key === 'edit' && path.startsWith('/view/')) ||
      (key === 'find' && path === '/rooms') || (key === 'panel' && path.startsWith('/canvas/')) ||
      (key === 'words' && path === '/chats') || ((key === 'note' || key === 'comment') && path.startsWith('/issue/'))) {
      params.delete(key)
      changed = true
    }
  }
  if (!changed && /^[\x21-\x7e]+$/.test(choices)) return path + choices
  const rest = params.toString()
  return rest === '' ? path : `${path}?${rest}`
}

/** Whether `address` fits what the server accepts (`valid` in `crates/server/src/lately.rs`).
    Overly long or non-page addresses are never kept, queued, or offered. */
export function canKeepAddress(address: string): boolean {
  // Address::of and is_a_screen apply to the path alone.
  const { path } = splitAddress(address)
  return (
    !path.includes('//') &&
    !/^\/(?:v1(?:\/|$)|assets\/|frame$)/.test(path) &&
    /^\/(?:[a-zA-Z0-9_~/-]|%(?:20|[89a-fA-F][a-fA-F0-9]))*$/.test(path) &&
    address.length <= MAX_ADDRESS &&
    /^[\x21-\x7e]+$/.test(address) &&
    !address.includes('\\')
  )
}

/** Whether a `keep_lately` failure is permanent (such as 400 too long / invalid) so the address
    must leave both the list and the retry queue rather than blocking later entries. */
export function isPermanentRefusal(why: unknown): boolean {
  return why instanceof Refused && why.status >= 400 && why.status < 500 && why.status !== 401 && why.status !== 408
}

/** Query choices that change which view a screen shows (omitting transient selection params like
    `open` on Inbox / Waiting on you and one-shot `go_back`). */
function meaningfulChoices(choices: string): string {
  if (choices === '') return ''
  const params = new URLSearchParams(choices)
  let removed = false
  for (const [key, value] of [...params.entries()]) {
    if (key === 'open' || once.has(key) || value === '') {
      params.delete(key)
      removed = true
    }
  }
  if (!removed) return choices
  const rest = params.toString()
  return rest === '' ? '' : `?${rest}`
}

/** Key identifying the same logical place when deduplicating visits (so Inbox entries differing
    only by `?open=` collapse to one place while keeping the last-opened address). */
function placeKey(address: string): string {
  const { path, choices } = splitAddress(address)
  return path + meaningfulChoices(choices)
}

/** Puts `address` at the front, without duplicates, capped at `MOST_KEPT`. */
export function keepInList(list: readonly string[], address: string): string[] {
  const key = placeKey(address)
  return [address, ...list.filter((one) => placeKey(one) !== key)].slice(0, MOST_KEPT)
}

export interface PendingKeep {
  id: number
  address: string
  /** Strictly increasing visit sequence within this window, so ordering follows when a place was
      open rather than when its save completed. */
  order: number
}

/** Merges locally pending visits with the server's list in visit order (newest first), without
    duplicates. When a later visit already saved on the server, an older pending visit stays
    behind it instead of jumping ahead. */
export function mergeLately(
  server: readonly string[] | undefined,
  pending: readonly (string | Pick<PendingKeep, 'address' | 'order'>)[],
  savedOrder: Readonly<Record<string, number>> = {},
): string[] {
  const fromServer = server ?? []
  const fromPending = pending.map((one) => (typeof one === 'string' ? { address: one, order: Infinity } : one))
  // Highest known local visit order at or after each server index: anything ahead of an entry
  // opened at `k` on the server is at least as recent as `k`.
  const maxOrderFrom = new Array<number>(fromServer.length)
  let maxSeen = -1
  for (let i = fromServer.length - 1; i >= 0; i--) {
    const order = savedOrder[fromServer[i] ?? '']
    if (order !== undefined && order > maxSeen) maxSeen = order
    maxOrderFrom[i] = maxSeen
  }
  const out: string[] = []
  const seen = new Set<string>()
  const take = (address: string) => {
    if (seen.has(address)) return false
    seen.add(address)
    out.push(address)
    return out.length === MOST_KEPT
  }
  let p = 0
  let s = 0
  while (p < fromPending.length || s < fromServer.length) {
    const nextP = fromPending[p]
    const nextS = fromServer[s]
    const takeServer =
      nextP === undefined || (nextS !== undefined && (maxOrderFrom[s] ?? -1) > nextP.order)
    if (takeServer) {
      s++
      if (nextS !== undefined && take(nextS)) return out
    } else {
      p++
      if (take(nextP.address)) return out
    }
  }
  return out
}

/** Sends pending visits oldest-first so the server keeps chronological visit order. Permanent
    refusals are discarded and later visits go on; a transient error stops this pass so earlier
    visits still save before later ones once the server answers again. */
export async function sendPendingLately(
  queue: readonly PendingKeep[],
  keep: (address: string) => Promise<unknown>,
): Promise<{ saved: readonly PendingKeep[]; dropped: readonly PendingKeep[]; halted: boolean }> {
  const saved: PendingKeep[] = []
  const dropped: PendingKeep[] = []
  let halted = false
  for (const item of queue.toReversed()) {
    try {
      await keep(item.address)
      saved.push(item)
    } catch (why) {
      if (isPermanentRefusal(why)) dropped.push(item)
      else {
        halted = true
        break
      }
    }
  }
  return { saved, dropped, halted }
}

interface LatelyFile {
  id: number
  issue: string
}

/** A file needs the current issue ID as well as its own name. */
export function latelyIds(addresses: readonly string[], calledNow: (id: string) => string) {
  const issues = new Set<string>()
  const files = new Map<number, LatelyFile>()
  const pageFiles = new Set<number>()
  for (const address of addresses) {
    const { path } = splitAddress(address)
    const pageFile = /^\/file\/([1-9]\d{0,15})$/.exec(path)?.[1]
    if (pageFile) pageFiles.add(Number(pageFile))
    const before = issueAt(path)
    if (before === undefined) continue
    const issue = calledNow(before)
    issues.add(issue)
    const file = /^\/issue\/[^/]+\/file\/([1-9]\d{0,15})$/.exec(path)?.[1]
    if (file === undefined) continue
    const id = Number(file)
    if (!files.has(id)) files.set(id, { id, issue })
  }
  return { issues: [...issues], files: [...files.values()], pageFiles: [...pageFiles].map((id) => ({ id })) }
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
  includeStandalone?: boolean
  built: readonly Built[]
  basics: Known & { crew: readonly CrewView[] }
  rowOf: (id: string) => IssueRow | undefined
  calledNow: (id: string) => string
  icons: Readonly<Record<string, IconName | undefined>>
  folders?: readonly DocsPlace[]
  named?: ReadonlyMap<string, Pick<LatelyPlace, 'words' | 'icon' | 'note'>>
  /** Current metadata for an attachment ID, `'gone'` if trashed/missing, or `undefined` if not
      yet loaded. */
  fileOf?: (id: number) => Pick<AttachedFile, 'name' | 'issue'> | 'gone' | undefined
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
    if (key === 'words') parts.push(`“${value}”`)
    else if (key === 'view') parts.push(value === 'board' ? 'Board' : value === 'list' ? 'List' : value)
    else if (key === 'chat') {
      if (/^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))) parts.push(`Chat ${value}`)
    } else if (key === 'agent') {
      const name = crew.find(({ id }) => String(id) === value)?.name
      if (name !== undefined) parts.push(name)
    } else if (key === 'by') parts.push(byWords[value] ?? value)
    else if (key === 'days') parts.push(value === 'all' ? 'All time' : `${value} days`)
    else if (key === 'as') parts.push(value === 'table' ? 'Table' : value === 'chart' ? 'Chart' : value)
    else if (key === 'shows') parts.push(value === 'map' ? 'Map' : 'Pages')
    else if (key === 'version') parts.push(`Version ${value}`)
    else parts.push(`${key}: ${value}`)
  }
  return parts.length > 0 ? parts.join(' · ') : undefined
}

function joinNote(parts: readonly (string | undefined)[]): string | undefined {
  const kept = parts.filter((one): one is string => one !== undefined && one !== '')
  return kept.length > 0 ? kept.join(' · ') : undefined
}

export function matchScreen(built: readonly Built[], basics: Known, path: string) {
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

function canonicalIdentity(address: string, built: readonly Built[], basics: Known, calledNow: (id: string) => string): string {
  const { path, choices } = splitAddress(normalizeAddress(address))
  const matched = matchScreen(built, basics, path)
  const kept = meaningfulChoices(choices)
  if (!matched) return path + kept
  const parts = matched.at.issue === undefined ? matched.parts : { ...matched.parts, issue: calledNow(matched.at.issue) }
  return addressOf(matched.screen.address, parts) + kept
}

/** Turns raw kept addresses into up to 8 live places for "Lately", newest first, without the
    page currently shown, without overly long or gone items, and never showing two places with
    identical labels. */
export function resolveLately(
  addresses: readonly string[],
  current: string,
  { built, basics, rowOf, calledNow, icons, fileOf, named, folders, includeStandalone }: ResolveLatelyContext,
): LatelyPlace[] {
  const here = canonicalIdentity(current, built, basics, calledNow)
  const seen = new Set<string>([here])
  const seenLabels = new Set<string>()
  const out: LatelyPlace[] = []
  const push = (place: LatelyPlace): boolean => {
    const labelKey = `${place.words}\0${place.note ?? ''}`
    if (seenLabels.has(labelKey)) return false
    seenLabels.add(labelKey)
    out.push(place)
    return out.length === MOST_SHOWN
  }

  for (const raw of addresses) {
    const clean = normalizeAddress(raw)
    if (!canKeepAddress(clean)) continue
    const { path, choices } = splitAddress(clean)
    const matched = matchScreen(built, basics, path)
    if (!matched) continue
    const { screen, at, parts } = matched
    if (!includeStandalone && (screen.over === true || screen.alone === true)) continue

    const keptChoices = meaningfulChoices(choices)
    if (at.issue !== undefined) {
      const id = calledNow(at.issue)
      const row = rowOf(id)
      if (!row) continue
      const canonicalPath = addressOf(screen.address, { ...parts, issue: id })
      const identity = canonicalPath + keptChoices
      if (seen.has(identity)) continue
      const target = canonicalPath + choices
      const extra = choicesNote(keptChoices, basics.crew)
      if (screen.address === '/issue/:issue') {
        seen.add(identity)
        if (
          push({
            address: target,
            words: `${row.id}, ${row.title}`,
            note: extra,
            icon: { kind: 'status', status: row.status_kind },
          })
        ) {
          break
        }
      } else if (screen.address === '/issue/:issue/file/:file') {
        const fileWord = at.words['file'] ?? ''
        if (!/^[1-9]\d{0,15}$/.test(fileWord)) continue
        const fileId = Number(fileWord)
        const file = fileOf?.(fileId)
        if (file === 'gone') continue
        if (file !== undefined && calledNow(file.issue) !== id) continue
        seen.add(identity)
        const words = file ? plainName(file.name) : `File #${fileWord} of ${id}`
        if (
          push({
            address: target,
            words,
            note: joinNote([`${row.id}, ${row.title}`, extra]),
            icon: 'file',
          })
        ) {
          break
        }
      } else {
        seen.add(identity)
        if (
          push({
            address: target,
            words: nameOf(screen, { ...at, issue: id }, row),
            note: joinNote([row.title, extra]),
            icon: screen.address.includes('/history') ? 'away' : 'file',
          })
        ) {
          break
        }
      }
    } else {
      if (screen.address === '/crew' && keptChoices !== '') {
        const agentParam = new URLSearchParams(keptChoices).get('agent')
        if (agentParam !== null && !basics.crew.some(({ id }) => String(id) === agentParam)) continue
      }
      const canonicalPath = addressOf(screen.address, parts)
      const identity = canonicalPath + keptChoices
      if (seen.has(identity)) continue
      seen.add(identity)
      // Keep transient `?open=` on the target so Enter returns to the Inbox / Waiting entry that
      // was open last, while `identity` collapses all entries of that screen into one place.
      const target = canonicalPath + choices
      const view = screen.address === '/view/:view'
      const params = new URLSearchParams(keptChoices)
      if (screen.address === '/docs' && params.has('folder') && folders) {
        const folder = folders.find(({ id }) => String(id) === params.get('folder'))
        if (!folder) continue
        const path = params.get('path') ?? ''
        const names = path.split('/')
        if (names.some((name) => name.startsWith('.') && !folder.hidden)) continue
        const words = plainName(names.pop() || folder.name)
        const note = path ? [folder.name, ...names].map(plainName).join(' / ') : 'Docs'
        if (push({ address: target, words, note, icon: path ? 'file' : 'folder' })) break
        continue
      }
      const doc = (screen.address === '/docs' || at.page === 'pages') && params.get('doc')
      if (doc === 'home' && at.page === 'pages') {
        if (push({ address: target, words: 'Wiki home', note: at.project?.name, icon: 'docs' })) break
        continue
      }
      if (view || doc || (screen.address === '/file/:file' && named)) {
        const line = named?.get(doc ? `${canonicalPath}?doc=${doc}` : canonicalPath)
        if (!line) continue
        const note = screen.address === '/file/:file' ? joinNote([line.note, choicesNote(keptChoices, basics.crew)]) : line.note
        if (push({ ...line, note, address: target, replaces: view ? `go to ${canonicalPath}` : undefined })) break
        continue
      }
      const extra = choicesNote(keptChoices, basics.crew)
      const icon: LatelyIcon = at.project
        ? { kind: 'project', color: at.project.color }
        : screen.icon ?? icons[screen.address] ?? (screen.is === 'team-settings' ? 'display' : 'point')
      const sameNamedProject =
        at.project !== undefined && basics.projects.filter(({ name }) => name === at.project?.name).length > 1
      const teamNote =
        (screen.address === '/team/:team/issues' && basics.teams.length > 1) || sameNamedProject
          ? at.team?.name
          : undefined
      if (
        push({
          address: target,
          words: nameOf(screen, at),
          note: joinNote([teamNote, extra]),
          icon,
          caps: keptChoices === '' && screen.key !== undefined ? capsFor(screen.key) : undefined,
          replaces: keptChoices === '' ? `go to ${canonicalPath}` : undefined,
        })
      ) {
        break
      }
    }
  }
  return out
}

const issueFile = ({ id }: { id: number }) => ({ file: { id, version: null } })
const pageFile = ({ id }: { id: number }) => ({ window: { page_file: { id } } })

export function useLatelyFiles(files: readonly LatelyFile[]) {
  return usePlaceAnswers(files, issueFile)
}

export function useLatelyPageFiles(files: readonly { id: number }[]) {
  return usePlaceAnswers(files, pageFile)
}

export function pageFileNames(pageAnswers: ReturnType<typeof useLatelyPageFiles>) {
  const named = new Map<string, Pick<LatelyPlace, 'words' | 'icon' | 'note'>>()
  for (const [id, { answer, isGone }] of pageAnswers) {
    if (answer && !isGone) named.set(addressOf('/file/:file', { file: id }), { words: plainName(answer.file.name), icon: 'file', note: answer.name })
  }
  return named
}

/** Watch only the places that need a name, with a stable snapshot. */
export function usePlaceAnswers<T extends { id: number }, O extends Look & object>(places: readonly T[], op: (place: T) => O) {
  type Snapshot = Answered<AnswerTo<O>>
  const store = useStore()
  const key = JSON.stringify(places)
  useEffect(() => {
    const items = JSON.parse(key) as T[]
    const stops = items.map((item) => {
      const what = op(item)
      if ('cycles' in what) return store.watch(what, { team: what.cycles.team, parts: ['teams', 'trash'] })
      return store.watch(what, { parts: 'window' in what ? ['pages', 'trash'] : [] })
    })
    return () => {
      for (const stop of stops) stop()
    }
  }, [store, key, op])
  const cache = useRef<{
    key: string
    snaps: readonly Snapshot[]
    map: ReadonlyMap<number, Snapshot>
  }>({ key: '[]', snaps: [], map: new Map() })
  return useSyncExternalStore(store.subscribe, () => {
    const items = JSON.parse(key) as T[]
    const snaps = items.map((item) => store.answered(op(item)) as Snapshot)
    const prev = cache.current
    if (prev.key === key && prev.snaps.length === snaps.length && prev.snaps.every((one, i) => one === snaps[i])) {
      return prev.map
    }
    const map = new Map(items.map(({ id }, i) => [id, snaps[i] as Snapshot]))
    cache.current = { key, snaps, map }
    return map
  })
}

interface PendingState {
  data: number
  items: readonly PendingKeep[]
  savedOrder: Readonly<Record<string, number>>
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
  const [pending, setPending] = useState<PendingState>({ data, items: [], savedOrder: {} })
  if (pending.data !== data) setPending({ data, items: [], savedOrder: {} })

  const nextId = useRef(0)
  const nextOrder = useRef(0)
  // Bookkeeping kept in refs (never rendered) so serialized draining never calls setState inside
  // an effect. `savedOnServer` prevents re-sending an entry whose `askAgain` hasn't returned yet.
  const draining = useRef(false)
  const savedOnServer = useRef(new Set<number>())
  const pendingRef = useRef<readonly PendingKeep[]>([])
  const dataRef = useRef(data)
  const standingRef = useRef(standing.is)
  const isStillRef = useRef(isStill)
  useLayoutEffect(() => {
    dataRef.current = data
    standingRef.current = standing.is
    isStillRef.current = isStill
  })

  // Before anything else can run: what waits belongs to the data that was open until now.
  useLayoutEffect(() => {
    pendingRef.current = []
    savedOnServer.current.clear()
  }, [data])

  const drain = useEffectEvent(() => {
    if (draining.current || isStillRef.current || standingRef.current !== 'here') return
    draining.current = true
    ;(async () => {
      try {
        while (!isStillRef.current && standingRef.current === 'here') {
          const dataAtStart = dataRef.current
          const unsent = pendingRef.current.filter((one) => !savedOnServer.current.has(one.id))
          if (unsent.length === 0) {
            // An earlier pass saved to the server, but `askAgain` failed when the server went away.
            if (savedOnServer.current.size > 0) {
              try {
                await store.askAgain(LATELY_OP)
                if (dataRef.current !== dataAtStart) return
                const clear = new Set(savedOnServer.current)
                savedOnServer.current.clear()
                pendingRef.current = pendingRef.current.filter((one) => !clear.has(one.id))
                setPending((now) => ({ ...now, items: now.items.filter((one) => !clear.has(one.id)) }))
              } catch {
                // Retry on next reconnect.
              }
            }
            return
          }
          const { saved, dropped, halted } = await sendPendingLately(unsent, (address) =>
            store.call({ window: { keep_lately: { address } } }),
          )
          if (dataRef.current !== dataAtStart) return
          if (dropped.length > 0) {
            const dropIds = new Set(dropped.map(({ id }) => id))
            pendingRef.current = pendingRef.current.filter((one) => !dropIds.has(one.id))
            setPending((now) => ({ ...now, items: now.items.filter((one) => !dropIds.has(one.id)) }))
          }
          if (saved.length > 0) {
            const nextSaved: Record<string, number> = {}
            for (const item of saved) {
              savedOnServer.current.add(item.id)
              nextSaved[item.address] = item.order
            }
            try {
              await store.askAgain(LATELY_OP)
              if (dataRef.current !== dataAtStart) return
              const clear = new Set(savedOnServer.current)
              savedOnServer.current.clear()
              pendingRef.current = pendingRef.current.filter((one) => !clear.has(one.id))
              setPending((now) => ({
                ...now,
                items: now.items.filter((one) => !clear.has(one.id)),
                savedOrder: { ...now.savedOrder, ...nextSaved },
              }))
            } catch {
              // Saved on server, but list refresh failed: keep in pending (marked savedOnServer)
              // with its visit order until the next refresh succeeds.
              setPending((now) => ({ ...now, savedOrder: { ...now.savedOrder, ...nextSaved } }))
              return
            }
          }
          if (halted) return
        }
      } finally {
        draining.current = false
      }
    })().catch(() => {
      draining.current = false
    })
  })

  const keepNow = useEffectEvent((raw: string) => {
    const address = normalizeAddress(raw)
    if (!canKeepAddress(address)) return
    const item: PendingKeep = { id: ++nextId.current, address, order: ++nextOrder.current }
    const key = placeKey(address)
    const next = [item, ...pendingRef.current.filter((one) => placeKey(one.address) !== key)].slice(0, MOST_KEPT)
    pendingRef.current = next
    setPending((now) => ({
      ...now,
      items: [item, ...now.items.filter((one) => placeKey(one.address) !== key)].slice(0, MOST_KEPT),
    }))
    drain()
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

  useEffect(() => {
    if (isStill || standing.is !== 'here') return
    drain()
  }, [isStill, standing.is])

  const addresses = useMemo(
    () => mergeLately(answer, pending.items, pending.savedOrder),
    [answer, pending.items, pending.savedOrder],
  )
  return {
    addresses,
    isWaiting: answer === undefined && problem === undefined,
    current,
  }
}
