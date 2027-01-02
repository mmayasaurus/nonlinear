import { activeScreen } from '../../parts/panes/active.ts'
import { layoutKey, readLayout, useLayouts } from '../tabs/layouts.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { isNotice } from '../../parts/actions/actions.tsx'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { Sidebar } from '../../wire/Sidebar.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { SavedView } from '../../wire/SavedView.ts'
import { canKeepAddress, chatAt, latelyIds, matchScreen, normalizeAddress, pageFileNames, resolveLately, splitAddress, useLatelyFiles, useLatelyPageFiles, usePlaceAnswers } from '../command/lately.ts'
import { anId } from '../../parts/pieces.ts'
import { roomKey } from '../../store/ops.ts'
import { chatName } from '../chats/words.ts'
import { openChat } from '../chats/list.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import { byRoom } from '../rooms/live.tsx'
import { useOlder } from '../history/titles.ts'
import { fitsView, rowsBySnooze } from '../issues/arrange.ts'
import { newerView, viewFrom } from '../issues/kept-view.ts'
import { useGo, useTabs } from '../shell/router.tsx'
import { entryOf, nameOf, type Built } from '../shell/screen.ts'
import { addressOfTab, current, type Row } from '../tabs/history.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { addPin, movePin, firstLayout } from './sidebar-order.ts'
import { FavoriteStar } from './favorites-list.tsx'
import type { Favorite, FavoriteMove } from './made-of.ts'
import { useOwnKey } from './own-key.ts'
import { viewAddress } from './saved-views.tsx'

const cycleOf = ({ team, id }: { team: string; id: number }) => ({ cycles: { team, show: id } })

export function useFavorites(built: readonly Built[], views: SavedView[] | undefined, address: string, name: string | undefined,
  rows: readonly IssueRow[], snoozed: ReadonlyMap<string, unknown> | undefined, row?: Row) {
  const { answer: sidebar } = useAnswer({ window: 'favorites' }, { parts: ['views', 'teams', 'trash'] })
  const answer = sidebar?.pins
  const basics = useBasics()
  const store = useStore()
  const off = useNotNow()
  const go = useGo()
  const tabs = useTabs()
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  useEffect(() => {
    if (sending.refused) toast({ text: 'Couldn’t update the sidebar.', note: sending.refused })
  }, [sending.refused])
  const folderForm = useSend(undoing.sent)
  const layout = sidebar?.layout ?? firstLayout
  const from = answer ?? []
  const folders = from.filter(({ href }) => href === null)
  const tab = row && current(row)
  const href = tab && addressOfTab(tab)
  // Only Favorites and the page in front may ask the server for names.
  const pages = useMemo(() => {
    const kept = (answer ?? []).flatMap((item) => item.href === null ? [] : [{ ...item, href: item.href }])
    return href === undefined ? kept : [...kept, { href, position: 0, id: -1, name: '', folder: null }]
  }, [answer, href])
  const { issues, files, pageFiles } = latelyIds(pages.map(({ href }) => href), store.calledNow)
  const fileAnswers = useLatelyFiles(files)
  const pageAnswers = useLatelyPageFiles(pageFiles)
  const needsFolders = typeof basics.copy !== 'object' && pages.some(({ href }) => href.startsWith('/docs?') && /[?&]folder=/.test(href))
  const locations = useAnswer(needsFolders ? 'folders' : undefined, { parts: ['pages', 'trash', 'projects'] })
  const today = useClock(dayAt)
  const counts = useMemo(() => {
    const results = new Map<number, number>()
    if (!answer?.length || !views?.length) return results
    const paths = new Set(answer.map(({ href }) => href && splitAddress(href).path))
    const hidden = new Set(basics.teams.flatMap(({ statuses }) => statuses.filter((s) => s.hidden).map((s) => s.id)))
    for (const saved of views) {
      if (!paths.has(viewAddress(saved.id)) || newerView(saved.view)) continue
      const stored = viewFrom(saved.view)
      const view = stored.layout === 'map' ? { ...stored, finished: 'none' as const } : stored
      // Older finished issues aren't in the window. Don't give a partial count.
      if (view.finished === 'all' || (!snoozed && view.snoozed !== 'show')) continue
      const project = basics.projects.find(({ id }) => id === saved.project)
      const team = basics.teams.find(({ id }) => id === saved.team)
      if ((saved.project !== null && !project) || (saved.team !== null && !team)) continue
      const prefix = project?.partner_teams?.length ? undefined : team?.prefix
      const fits = fitsView(view, today, hidden)
      let count = 0
      for (const row of rowsBySnooze(rows, view.snoozed, snoozed)) {
        if (prefix && row.team !== prefix) continue
        if (project && row.project !== project.id) continue
        if (fits(row)) count++
      }
      results.set(saved.id, count)
    }
    return results
  }, [answer, views, rows, snoozed, basics, today])
  const places = useMemo(() => pages.map((item) => {
    const { path, choices } = splitAddress(item.href)
    const params = new URLSearchParams(choices)
    const doc = path === '/docs' || /^\/project\/\d+\/pages$/.test(path) ? params.get('doc') : null
    const project = /^\/project\/(\d+)\/room$/.exec(path)?.[1]
    const room = path === '/rooms' ? params.get('room') : project ? roomKey({ project: Number(project) }) : null
    const canvas = /^\/canvas\/(\d+)$/.exec(path)?.[1]
    const team = /^\/team\/([^/]+)\/cycles$/.exec(path)?.[1]
    const id = Number(params.get('cycle'))
    const cycle = team && Number.isSafeInteger(id) && id > 0 ? { team, id } : undefined
    const milestone = /^\/project\/\d+$/.test(path) ? Number(params.get('milestone')) : 0
    return { item, path, cycle, milestone, doc: doc === 'home' ? null : doc, room, canvas, folder: path === '/docs' && params.has('folder') }
  }), [pages])
  for (const { room } of places) if (room && anId.test(room)) issues.push(store.calledNow(room))
  const cycleAnswers = usePlaceAnswers(places.flatMap(({ cycle }) => cycle ?? []), cycleOf)
  const plans = useAnswer(places.some(({ milestone }) => milestone) ? 'roadmap' : undefined, { parts: ['projects', 'trash'] })
  const older = useOlder(issues)
  const docs = useAnswer(places.some(({ doc }) => doc) ? { pages: { project: null, words: '' } } : undefined, { parts: ['pages', 'trash'] })
  const rooms = useAnswer(places.some(({ room }) => room) ? 'rooms' : undefined, byRoom)
  const drawings = useAnswer(places.some(({ canvas }) => canvas) ? { canvas_list: 'all' } : undefined, { parts: ['canvases', 'trash'] })
  const { answer: trash } = useAnswer(places.some(({ doc, room, canvas }) => doc || room || canvas) || issues.some((id) => !store.row(id) && !older.rows.has(id)) ? { window: 'trash' } : undefined, { parts: ['trash'] })
  // Read names already known here. Neither a pin nor a folded tab starts a conversation watch.
  const chats = useMemo(() => new Set([...pages.map(({ href }) => href), ...(row?.tabs.map(addressOfTab) ?? [])]
    .flatMap((href) => chatAt(splitAddress(href)) ?? [])), [pages, row])
  const names = useRef(new Map<number, string>())
  const chatNames = useSyncExternalStore(store.subscribe, () => {
    const next = new Map<number, string>()
    for (const id of chats) {
      const answer = store.answered(openChat(id)).answer as ChatPage | null | undefined
      next.set(id, answer ? chatName(answer.chat) : `Chat ${String(id)}`)
    }
    if (next.size !== names.current.size || [...next].some(([id, name]) => names.current.get(id) !== name)) names.current = next
    return names.current
  })
  const layouts = useLayouts()
  const resolved = useMemo((): Favorite[] => {
    const named = pageFileNames(pageAnswers)
    const rowOf = (id: string) => store.row(id) ?? older.rows.get(id)
    return places.map(({ item, path, doc, room, canvas, folder, milestone, cycle }) => {
      const unavailable = { ...item, kind: 'view' as const, name: item.id === -1 ? 'Nothing here' : 'Page unavailable. Check Trash.' }
      const chat = chatAt(splitAddress(item.href))
      if (chat) return { ...item, kind: 'view', name: chatNames.get(chat) ?? 'Chats', icon: 'comment' }
      const key = layoutKey(item.href)
      if (key) {
        const layout = layouts.find((one) => one.key === key)?.layout
        return { ...item, kind: 'view', name: layout?.name ?? 'Layout unavailable', icon: 'beside' }
      }
      const loading = { ...unavailable, name: 'Loading…' }
      const missing = (kind: string, id: string) => {
        const gone = trash?.items.find((one) => one.kind === kind && one.id === id)
        if (!gone) return unavailable
        const title = kind === 'issue' ? `${id}, ${gone.title}` : gone.title
        return { ...unavailable, icon: 'trash', name: `${title} (in Trash)` }
      }
      if (doc && /^[1-9]\d{0,15}$/.test(doc)) {
        if (!docs.answer && !docs.isGone) return loading
        const page = docs.answer?.find(({ id }) => String(id) === doc)
        return page ? { ...item, kind: 'view', name: page.name, icon: 'docs' } : missing('page', doc)
      }
      if (canvas) {
        if (!drawings.answer && !drawings.isGone) return loading
        const drawing = drawings.answer?.find(({ id }) => String(id) === canvas)
        return drawing ? { ...item, kind: 'view', name: drawing.title, icon: 'point' } : missing('canvas', canvas)
      }
      if (room) {
        const key = store.calledNow(room)
        const issue = anId.test(key) ? rowOf(key) : undefined
        const label = issue ? `${issue.id}, ${issue.title}` : rooms.answer?.find((one) => roomKey(one.room) === key)?.name
        if (label) return { ...item, kind: 'view', name: label, icon: 'rooms' }
        if ((!rooms.answer && !rooms.isGone) || (anId.test(key) && older.isLoading)) return loading
        if (key.startsWith('room-project-')) return missing('project', key.slice(13))
        if (key.startsWith('room-one-')) return missing('crew', key.slice(9))
        return missing('issue', key)
      }
      if (folder && needsFolders && !locations.answer && !locations.isGone) return loading
      if (path.startsWith('/file/')) {
        const file = pageAnswers.get(Number(path.slice(6)))
        if (file && !file.answer && !file.isGone) return loading
      }
      const issueFile = /^\/issue\/[^/]+\/file\/(\d+)$/.exec(path)?.[1]
      if (issueFile) {
        const file = fileAnswers.get(Number(issueFile))
        if (file && !file.answer && !file.isGone) return loading
      }
      const [target] = resolveLately([item.href], '', {
        includeStandalone: true, named, folders: locations.answer ?? [],
        fileOf: (id) => {
          const got = fileAnswers.get(id)
          return got?.answer ?? (got?.isGone ? 'gone' : undefined)
        },
        built, basics, icons: {}, calledNow: store.calledNow, rowOf,
      })
      const icon = target?.icon
      // Each favorite goes by its own team, and not by the one that the sidebar shows.
      const cycles = /^\/team\/([^/]+)\/cycles$/.exec(path)?.[1]
      if (cycles !== undefined && !basics.teams.find(({ prefix }) => prefix === cycles)?.cycles) return unavailable
      if (cycle) {
        const got = cycleAnswers.get(cycle.id)
        if (!got?.answer && !got?.isGone) return loading
        const one = got.answer?.find(({ id }) => id === cycle.id)
        return one ? { ...item, name: `Cycle ${String(one.number)}`, kind: 'view', icon: 'cycle' } : unavailable
      }
      if (milestone) {
        if (!plans.answer && !plans.isGone) return loading
        const plan = plans.answer?.planned.find(({ project }) => path === '/project/' + String(project.id))
        const one = plan?.milestones.find(({ id }) => id === milestone)
        return one ? { ...item, name: one.name, kind: 'project', color: plan?.project.color ?? null } : unavailable
      }
      if (path.startsWith('/view/')) {
        if (!views) return loading
        const view = views.find(({ id }) => viewAddress(id) === path)
        if (!view) return unavailable
        const count = counts.get(view.id)
        return { ...item, kind: 'view', name: view.name, icon: view.icon, ...(count !== undefined && { count }) }
      }
      if (!target) {
        const [issue] = latelyIds([item.href], store.calledNow).issues
        if (issue && !rowOf(issue)) return older.isLoading ? loading : missing('issue', issue)
      }
      if (!target || !icon) return unavailable
      const page = { ...item, href: target.address, name: target.note ? `${target.words} · ${target.note}` : target.words }
      if (typeof icon === 'string') return { ...page, kind: 'view', icon }
      return icon.kind === 'status' ? { ...page, kind: 'issue', status_kind: icon.status } : { ...page, kind: 'project', color: icon.color }
    })
  }, [chatNames, layouts, places, cycleAnswers, plans.answer, plans.isGone, store, older, pageAnswers, fileAnswers, built, basics, views, counts, needsFolders, trash,
    docs.answer, docs.isGone, rooms.answer, rooms.isGone, drawings.answer, drawings.isGone, locations.answer, locations.isGone])
  const favorites = tab ? resolved.slice(0, -1) : resolved
  const front = tab && resolved.at(-1)
  // The history survives reordering and reopening. When it goes, so does its label.
  const [labels] = useState(() => new WeakMap<string[], { at: number; page: Favorite }>())
  useLayoutEffect(() => {
    if (tab && front && front.name !== 'Loading…') labels.set(tab.entries, { at: tab.at, page: front })
  }, [tab, front, labels])
  const tabNames = useMemo(() => row?.tabs.map((one): Favorite => {
    const href = addressOfTab(one)
    const chat = chatAt(splitAddress(href))
    if (chat) return { id: -1, position: 0, folder: null, href, kind: 'view', name: chatNames.get(chat) ?? 'Chats', icon: 'comment' }
    const last = labels.get(one.entries)
    if (one === tab && front && (front.name !== 'Loading…' || last?.at !== one.at)) return front
    if (last?.at === one.at) return last.page
    // After a restart only the address is known. Use the names already in this window.
    const { path } = splitAddress(normalizeAddress(href))
    const leads = matchScreen(built, basics, path)
    const item = { id: -1, href, position: 0, folder: null, kind: 'view' as const }
    if (!leads) return { ...item, name: 'Nothing here' }
    const { screen, at } = leads
    if (at.project) return { ...item, kind: 'project', name: nameOf(screen, at), color: at.project.color }
    const issue = at.issue && store.row(store.calledNow(at.issue))
    if (issue) return { ...item, kind: 'issue', name: nameOf(screen, at, issue), status_kind: issue.status_kind }
    return { ...item, name: nameOf(screen, at), icon: screen.icon ?? 'point' }
  }) ?? [], [chatNames, row, tab, front, labels, built, basics, store])
  const here = normalizeAddress(address)
  const change = (next: Sidebar, message: string, then?: () => void) => {
    if (!sidebar || off !== undefined) return false
    const form = then ? folderForm : sending
    return form.send({ owner: { set_favorites: { from, to: next.pins, layout: [layout, next.layout] } } }, (events) => {
      undoing.changed(message, events ?? [], [])
      then?.()
    })
  }
  const saved = { pins: from, layout }
  const add = (href: string, folder: number | null = null) => change(addPin(saved, href, folder), 'Pinned to sidebar.')
  const without = (id: number) => {
    const href = from.find((one) => one.id === id)?.href
    return { layout: { ...layout, hidden: layout.hidden.filter((key) => key !== href) }, pins: from.filter((one) => one.id !== id) }
  }
  const remove = (id: number) => change(without(id), 'Unpinned from sidebar.')
  const unpin = (id: number, then: (event?: number) => void) => {
    const next = without(id)
    sending.send({ owner: { set_favorites: { from, to: next.pins, layout: [layout, next.layout] } } }, (events) => { then(events?.[0]) })
  }
  const move = (move: FavoriteMove) => change(movePin(saved, favorites, folders, move), 'Moved a sidebar pin.')
  // A save can finish after another window has changed Favorites.
  const latest = useRef({ answer, favorites, folders, move, add })
  useLayoutEffect(() => { latest.current = { answer, favorites, folders, move, add } })
  const putIn = (href: string, into: number | null) => {
    const now = latest.current
    if (!now.answer || (into !== null && !now.folders.some(({ id }) => id === into))) {
      toast({ text: 'Your view was saved, but it couldn’t be pinned. Choose a section and try again.', wrong: true })
      return
    }
    const selected = now.favorites.find((one) => splitAddress(one.href).path === href)
    if (selected?.folder === into) return
    const sent = selected
      ? now.move({ what: { favorite: selected.id }, into, before: null })
      : now.add(href, into)
    if (!sent) toast({ text: 'Your view was saved. Open it and try pinning it again.', wrong: true })
  }
  const fixed = new Set(built.filter((line) => line.place === 'foot' || line.place === 'head').map((line) => entryOf(line, undefined)))
  const favoriteFor = (address: string) => {
    const href = normalizeAddress(address)
    const selected = favorites.find((one) => normalizeAddress(one.href) === href)
    return {
      isOn: !!selected,
      ...(selected && { unpin: (then: (event?: number) => void) => { unpin(selected.id, then) } }),
      show: !!answer && canKeepAddress(href) && (!!selected || (!fixed.has(href) && !isNotice(href))),
      toggle: () => { if (selected) remove(selected.id); else add(href) },
      off: off ?? (fixed.has(href) && !selected ? 'This place stays in the sidebar' : !answer ? 'Sidebar pins aren’t available yet' : sending.isSaving ? 'Saving sidebar pins…' : undefined),
    }
  }
  const favorite = favoriteFor(here)
  const show = name && favorite.show
  useOwnKey({ place: 'KeyF' }, show && !off ? () => {
    if (activeScreen().querySelector('.favorite-star')) return false
    favorite.toggle()
    return true
  } : undefined)
  const star = show && name ? <FavoriteStar isOn={favorite.isOn} onChange={favorite.toggle} isGoing={sending.isSaving} off={off} /> : null
  const hasFavorites = from.length > 0
  const openLayout = (key: string) => {
    const layout = readLayout(store.pref(key), {
      available: (href) => {
        const { path } = splitAddress(normalizeAddress(href))
        return path === '/' || matchScreen(built, basics, path) !== undefined
      },
    })
    if (!layout || !tabs) {
      toast({ text: 'This layout isn’t available. Choose another saved layout.', wrong: true })
      return
    }
    tabs.act({ layout })
    toast({ text: `Opened layout “${layout.name}”.`, ...(layout.at.size < layout.page.tabs.length && { note: 'Some pages couldn’t be opened.' }) })
  }
  const own = sidebar && {
    sidebar, favorites, folders, fixed, here, change, move, remove, views,
    off: off ?? (sending.isSaving || folderForm.isSaving ? 'Saving the sidebar…' : undefined),
    isSaving: folderForm.isSaving, refused: folderForm.refused, changed: folderForm.changed,
    onOpen: (href: string) => {
      const key = layoutKey(href)
      if (key) openLayout(key)
      else if (canKeepAddress(href)) go.to(href)
      else toast({ text: 'This page is unavailable. Check Trash or try another page.' })
    },
  }
  return { star, own, openLayout, hasFavorites, tabNames, favoriteFor, favoriteFolders: answer && { folders, putIn, pinned: layout.names['pinned'] ?? 'Pinned' } }
}

export type OwnSidebar = NonNullable<ReturnType<typeof useFavorites>['own']>
