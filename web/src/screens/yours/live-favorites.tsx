import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { FavoriteItem } from '../../wire/FavoriteItem.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { SavedView } from '../../wire/SavedView.ts'
import { canKeepAddress, latelyIds, normalizeAddress, pageFileNames, resolveLately, splitAddress, useLatelyFiles, useLatelyPageFiles } from '../command/lately.ts'
import { anId } from '../../parts/pieces.ts'
import { roomKey } from '../../store/ops.ts'
import { byRoom } from '../rooms/live.tsx'
import { useOlder } from '../history/titles.ts'
import { fitsView, rowsBySnooze } from '../issues/arrange.ts'
import { newerView, viewFrom } from '../issues/kept-view.ts'
import { useGo } from '../shell/router.tsx'
import type { Built } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { afterMove } from './favorites.ts'
import { Favorites, FavoriteStar } from './favorites-list.tsx'
import type { Favorite, FavoriteMove } from './made-of.ts'
import { useOwnKey } from './own-key.ts'
import { viewAddress } from './saved-views.tsx'

export function useFavorites(built: readonly Built[], views: SavedView[] | undefined, address: string, name: string | undefined,
  rows: readonly IssueRow[], snoozed: ReadonlyMap<string, unknown> | undefined, tabAddresses: readonly string[] = []) {
  const { answer } = useAnswer({ window: 'favorites' }, { parts: ['views', 'teams', 'trash'] })
  const basics = useBasics()
  const store = useStore()
  const off = useNotNow()
  const go = useGo()
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  useEffect(() => {
    if (sending.refused) toast({ text: 'Couldn’t update Favorites.', note: sending.refused })
  }, [sending.refused])
  const folderForm = useSend(undoing.sent)
  const [closed, fold] = useState(new Set<number>())
  const from = answer ?? []
  const folders = from.filter(({ href }) => href === null)
  const kept = from.flatMap((item) => item.href === null ? [] : [{ ...item, href: item.href }])
  // Resolve both lists together. A page in several tabs needs only one answer.
  const pages = [...kept, ...tabAddresses.map((href, position) => ({ href, position, id: -1 - position, name: '', folder: null }))]
  const { issues, files, pageFiles } = latelyIds(pages.map(({ href }) => href), store.calledNow)
  const fileAnswers = useLatelyFiles(files)
  const pageAnswers = useLatelyPageFiles(pageFiles)
  const named = pageFileNames(pageAnswers)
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
  const places = pages.map((item) => {
    const { path, choices } = splitAddress(item.href)
    const params = new URLSearchParams(choices)
    const doc = path === '/docs' || /^\/project\/\d+\/pages$/.test(path) ? params.get('doc') : null
    const project = /^\/project\/(\d+)\/room$/.exec(path)?.[1]
    const room = path === '/rooms' ? params.get('room') : project ? roomKey({ project: Number(project) }) : null
    const canvas = /^\/canvas\/(\d+)$/.exec(path)?.[1]
    if (room && anId.test(room)) issues.push(store.calledNow(room))
    return { item, path, doc, room, canvas, folder: path === '/docs' && params.has('folder') }
  })
  const older = useOlder(issues)
  const rowOf = (id: string) => store.row(id) ?? older.rows.get(id)
  const docs = useAnswer(places.some(({ doc }) => doc) ? { pages: { project: null, words: '' } } : undefined, { parts: ['pages', 'trash'] })
  const rooms = useAnswer(places.some(({ room }) => room) ? 'rooms' : undefined, byRoom)
  const drawings = useAnswer(places.some(({ canvas }) => canvas) ? { canvas_list: 'all' } : undefined, { parts: ['canvases', 'trash'] })
  const { answer: trash } = useAnswer(places.some(({ doc, room, canvas }) => doc || room || canvas) || issues.some((id) => !rowOf(id)) ? { window: 'trash' } : undefined, { parts: ['trash'] })
  const resolved: Favorite[] = places.map(({ item, path, doc, room, canvas, folder }) => {
    const unavailable = { ...item, kind: 'view' as const, name: 'Page unavailable. Check Trash.' }
    const loading = { ...unavailable, name: 'Loading…' }
    const missing = (kind: string, id: string) => {
      const gone = trash?.items.find((one) => one.kind === kind && one.id === id)
      if (!gone) return unavailable
      const title = kind === 'issue' ? `${id}, ${gone.title}` : gone.title
      return { ...unavailable, icon: 'trash', name: `${title} (in Trash)` }
    }
    if (doc && /^[1-9]\d{0,15}$/.test(doc)) {
      if (!docs.answer && !docs.problem) return loading
      const page = docs.answer?.find(({ id }) => String(id) === doc)
      return page ? { ...item, kind: 'view', name: page.name, icon: 'docs' } : missing('page', doc)
    }
    if (canvas) {
      if (!drawings.answer && !drawings.problem) return loading
      const drawing = drawings.answer?.find(({ id }) => String(id) === canvas)
      return drawing ? { ...item, kind: 'view', name: drawing.title, icon: 'point' } : missing('canvas', canvas)
    }
    if (room) {
      const key = store.calledNow(room)
      const issue = anId.test(key) ? rowOf(key) : undefined
      const label = issue ? `${issue.id}, ${issue.title}` : rooms.answer?.find((one) => roomKey(one.room) === key)?.name
      if (label) return { ...item, kind: 'view', name: label, icon: 'rooms' }
      if ((!rooms.answer && !rooms.problem) || (anId.test(key) && older.isLoading)) return loading
      if (key.startsWith('room-project-')) return missing('project', key.slice(13))
      if (key.startsWith('room-one-')) return missing('crew', key.slice(9))
      return missing('issue', key)
    }
    if (folder && needsFolders && !locations.answer && !locations.problem) return loading
    if (path.startsWith('/file/')) {
      const file = pageAnswers.get(Number(path.slice(6)))
      if (file && !file.answer && !file.problem && !file.isGone) return loading
    }
    const [target] = resolveLately([item.href], '', {
      includeStandalone: true, named, folders: locations.answer ?? [],
      fileOf: (id) => {
        const got = fileAnswers.get(id)
        return got?.answer ?? (got?.problem !== undefined && off === undefined ? 'gone' : undefined)
      },
      built, basics, icons: {}, calledNow: store.calledNow, rowOf,
    })
    const icon = target?.icon
    // Each favorite goes by its own team, and not by the one that the sidebar shows.
    const cycles = /^\/team\/([^/]+)\/cycles$/.exec(path)?.[1]
    if (cycles !== undefined && !basics.teams.find(({ prefix }) => prefix === cycles)?.cycles) return unavailable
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
  const favorites = resolved.slice(0, kept.length)
  const tabNames = resolved.slice(kept.length)
  const here = normalizeAddress(address)
  const change = (to: FavoriteItem[], message: string, then?: () => void) => {
    const form = then ? folderForm : sending
    return form.send({ owner: { set_favorites: { from, to } } }, (events) => {
      undoing.changed(message, events ?? [], [])
      then?.()
    })
  }
  const add = (href: string | null, name: string, then?: () => void, folder: number | null = null) => {
    const id = from.reduce((next, one) => Math.max(next, one.id + 1), 1)
    return change([...from, { id, name, href, position: from.length + 1, folder }], href ? 'Added to Favorites.' : 'Created a folder.', then)
  }
  const remove = (id: number) => {
    change(from.filter((one) => one.id !== id).map((one) => one.folder === id ? { ...one, folder: null } : one), 'Removed from Favorites.')
  }
  const move = (move: FavoriteMove) => {
    const after = afterMove(favorites, folders, move)
    return change(from.map((one) => {
      const page = after.favorites.find(({ id }) => id === one.id)
      const now = page ?? after.folders.find(({ id }) => id === one.id)
      return now ? { ...one, position: now.position, folder: page?.folder ?? null } : one
    }), 'Moved a favorite.')
  }
  // A save can finish after another window has changed Favorites.
  const latest = useRef({ answer, favorites, folders, move, add })
  useLayoutEffect(() => { latest.current = { answer, favorites, folders, move, add } })
  const putIn = (href: string, into: number | null) => {
    const now = latest.current
    if (!now.answer || (into !== null && !now.folders.some(({ id }) => id === into))) {
      toast({ text: 'The view was saved. Choose a folder in Favorites again.', wrong: true })
      return
    }
    const selected = now.favorites.find((one) => splitAddress(one.href).path === href)
    if (selected?.folder === into) return
    const sent = selected
      ? now.move({ what: { favorite: selected.id }, into, before: null })
      : now.add(href, '', undefined, into)
    if (!sent) toast({ text: 'The view was saved. Open it and try updating Favorites again.', wrong: true })
  }
  const favoriteFor = (href: string) => {
    const selected = favorites.find((one) => one.href === href)
    return {
      isOn: !!selected,
      toggle: () => { if (selected) remove(selected.id); else add(href, '') },
      off: off ?? (!answer ? 'Favorites aren’t available yet' : sending.isSaving ? 'Saving Favorites…' : undefined),
    }
  }
  const favorite = favoriteFor(here)
  const show = answer && name && canKeepAddress(here)
  useOwnKey({ place: 'KeyF' }, show && !off ? () => {
    if (document.querySelector('.favorite-star')) return false
    favorite.toggle()
    return true
  } : undefined)
  const star = show && name ? <FavoriteStar isOn={favorite.isOn} onChange={favorite.toggle} isGoing={sending.isSaving} off={off} /> : null
  const hasFavorites = from.length > 0
  const list = hasFavorites && (
    <Favorites {...{ favorites, folders, closed, here, off }} onMove={move} onRemove={remove}
      renameOff={sending.isSaving || folderForm.isSaving ? 'Saving Favorites…' : undefined}
      onOpen={(href) => {
        if (canKeepAddress(href)) go.to(href)
        else toast({ text: 'This page is unavailable.' })
      }}
      onFold={(id, close) => { const next = new Set(closed); if (close) next.add(id); else next.delete(id); fold(next) }}
      onRename={(id, name) => {
        change(from.map((one) => one.id === id ? { ...one, name } : one), 'Renamed the folder.')
      }}
      onNewFolder={(folder, then) => { add(null, folder, then) }}
      isAddingFolder={folderForm.isSaving} folderRefused={folderForm.refused} />
  )
  return { star, list, hasFavorites, tabNames, favoriteFor, favoriteFolders: answer && { folders, putIn } }
}
