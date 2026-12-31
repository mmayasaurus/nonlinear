import { useEffect, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { FavoriteItem } from '../../wire/FavoriteItem.ts'
import type { SavedView } from '../../wire/SavedView.ts'
import { canKeepAddress, latelyIds, normalizeAddress, resolveLately, splitAddress, useLatelyFiles } from '../command/lately.ts'
import { useLook } from '../find/look.ts'
import { useGo } from '../shell/router.tsx'
import type { Built } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { afterMove } from './favorites.ts'
import { Favorites, FavoriteStar } from './favorites-list.tsx'
import type { Favorite, FavoriteMove } from './made-of.ts'
import { useOwnKey } from './own-key.ts'
import { viewAddress } from './saved-views.tsx'

export function useFavorites(built: readonly Built[], views: SavedView[] | undefined, address: string, name: string | undefined) {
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
  const pages = from.flatMap((item) => item.href === null ? [] : [{ ...item, href: item.href }])
  const { issues, files } = latelyIds(pages.map(({ href }) => href), store.calledNow)
  const fileAnswers = useLatelyFiles(files)
  const older = issues.filter((id) => !store.row(id))
  const lookup = useLook(older.length === 0 ? undefined : { window: { rows: { these: older } } }, { issues: older })
  const asked = lookup?.answer
  const favorites: Favorite[] = pages.map((item) => {
    const [target] = resolveLately([item.href], '', {
      fileOf: (id) => {
        const got = fileAnswers.get(id)
        return got?.answer ?? (got?.problem !== undefined && off === undefined ? 'gone' : undefined)
      },
      built, basics, icons: {}, calledNow: store.calledNow, rowOf: (id) => store.row(id) ?? asked?.rows.find((row) => row.id === id),
    })
    const { path } = splitAddress(item.href)
    const icon = target?.icon
    const unavailable = { ...item, kind: 'view' as const, name: 'Page unavailable. Check Trash.' }
    const loading = { ...unavailable, name: 'Loading…' }
    if (path.startsWith('/view/')) {
      if (!views) return loading
      const view = views.find(({ id }) => viewAddress(id) === path)
      return view ? { ...item, kind: 'view', name: view.name, icon: view.icon } : unavailable
    }
    if (!target && lookup && !lookup.answer && !lookup.problem && latelyIds([item.href], store.calledNow).issues.length) return loading
    if (!target || !icon) return unavailable
    const page = { ...item, href: target.address, name: target.words }
    if (typeof icon === 'string') return { ...page, kind: 'view', icon }
    return icon.kind === 'status' ? { ...page, kind: 'issue', status_kind: icon.status } : { ...page, kind: 'project', color: icon.color }
  })
  const here = normalizeAddress(address)
  const selected = favorites.find(({ href }) => href === here)
  const change = (to: FavoriteItem[], message: string, then?: () => void) => {
    const form = then ? folderForm : sending
    form.send({ owner: { set_favorites: { from, to } } }, (events) => {
      undoing.changed(message, events ?? [], [])
      then?.()
    })
  }
  const add = (href: string | null, folder: string, then?: () => void) => {
    const id = from.reduce((next, one) => Math.max(next, one.id + 1), 1)
    change([...from, { id, name: folder, href, position: from.length + 1, folder: null }], href ? 'Added to Favorites.' : 'Created a folder.', then)
  }
  const remove = (id: number) => {
    change(from.filter((one) => one.id !== id).map((one) => one.folder === id ? { ...one, folder: null } : one), 'Removed from Favorites.')
  }
  const move = (move: FavoriteMove) => {
    const after = afterMove(favorites, folders, move)
    change(from.map((one) => {
      const page = after.favorites.find(({ id }) => id === one.id)
      const now = page ?? after.folders.find(({ id }) => id === one.id)
      return now ? { ...one, position: now.position, folder: page?.folder ?? null } : one
    }), 'Moved a favorite.')
  }
  const toggle = () => { if (selected) remove(selected.id); else add(here, '') }
  const show = answer && name && canKeepAddress(here)
  useOwnKey({ place: 'KeyF' }, show && !off ? () => {
    if (document.querySelector('.favorite-star')) return false
    toggle()
    return true
  } : undefined)
  const star = show && name ? <FavoriteStar isOn={!!selected} onChange={toggle} isGoing={sending.isSaving} off={off} /> : null
  const hasFavorites = from.length > 0
  const list = hasFavorites && (
    <Favorites {...{ favorites, folders, closed, here, off }} onMove={move} onRemove={remove}
      onOpen={(href) => {
        if (canKeepAddress(href)) go.to(href)
        else toast({ text: 'This page is unavailable.' })
      }}
      onFold={(id, close) => { const next = new Set(closed); if (close) next.add(id); else next.delete(id); fold(next) }}
      onNewFolder={(folder, then) => { add(null, folder, then) }}
      isAddingFolder={folderForm.isSaving} folderRefused={folderForm.refused} />
  )
  return { star, list, hasFavorites }
}
