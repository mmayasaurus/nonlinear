import { useRef, type DragEvent } from 'react'
import '../../parts/after-drag.ts'
import { same } from '../../store/shown.ts'
import { toast } from '../../parts/toast.tsx'
import { destination, keyOf, type DropTarget, type FavoriteLine } from './favorites.ts'
import { FAVORITE, FOLDER } from './favorites-list.tsx'
import type { OwnSidebar } from './live-favorites.tsx'
import type { Group } from './sidebar-order.ts'

interface Places {
  own: OwnSidebar | undefined
  forGroup: (key: string) => Group | undefined
  pinByKey: ReadonlyMap<string, FavoriteLine>
  putIn: (href: string, folder: number | null, to?: DropTarget) => void
  move: (group: Group, key: string, target: string, side: 'before' | 'after', fromPin?: number) => void
  names: ReadonlyMap<string, string>
}

const type = 'application/x-nonlinear-place'
const lineAt = (event: DragEvent) => event.target instanceof Element ? event.target.closest<HTMLElement>('[data-side-key]') : null

/** The pins already have a grid with its own pointer and keyboard drag. Only take drops
    between that grid and the surrounding links, or between the links themselves. */
export function useSidebarDrag({ own, forGroup, pinByKey, putIn, move, names }: Places) {
  const held = useRef<{ key: string; from: OwnSidebar['sidebar'] }>(undefined)
  const mark = useRef<HTMLElement>(null)
  const clear = () => {
    mark.current?.removeAttribute('data-side-drop')
    mark.current?.removeAttribute('data-into')
    mark.current = null
  }
  // Called only on drop. Keep accepting dragover so a stale drag can be explained.
  const source = () => {
    const drag = held.current
    if (!drag) return undefined
    if (same(drag.from, own?.sidebar)) return drag.key
    held.current = undefined
    toast({ text: 'Your sidebar changed in another window. Try moving the item again.', wrong: true })
    return undefined
  }
  const take = (event: DragEvent) => {
    clear()
    const row = lineAt(event)
    const target = row?.dataset['sideKey']
    const drag = held.current
    if (!row || !drag || !target || !own || own.off !== undefined || target === drag.key) return
    const from = pinByKey.get(drag.key)
    const to = pinByKey.get(target)
    if (from && to) return
    const key = from?.is === 'favorite' ? from.favorite.href : drag.key
    const group = forGroup(key)
    if (from?.is === 'favorite' && target === 'pinned') {
      if (from.inside === null) return
      row.dataset['sideDrop'] = 'on'
      mark.current = row
      return () => { own.move({ what: { favorite: from.favorite.id }, into: null, before: null }) }
    }
    if (!group) return
    const box = row.getBoundingClientRect()
    const y = (event.clientY - box.top) / box.height
    const side = y < 0.5 ? 'before' : 'after'
    if (forGroup(target) === group) {
      row.dataset['sideDrop'] = side
      mark.current = row
      return () => { move(group, key, target, side, from?.is === 'favorite' ? from.favorite.id : undefined) }
    }
    if (group === 'sections' || from !== undefined || (to === undefined && target !== 'pinned')) return
    const on = !to || (to.is === 'folder' && y > 0.2 && y < 0.8)
    const dropPosition = on ? 'on' : side
    const folder = to ? destination(to, dropPosition) : null
    const into = folder === null ? names.get('pinned') : own.folders.find((one) => one.id === folder)?.name
    row.dataset['sideDrop'] = dropPosition
    if (into) row.dataset['into'] = 'Into “' + into + '”'
    mark.current = row
    return () => { putIn(key, null, to ? { key: target, dropPosition } : undefined) }
  }
  return {
    grid: {
      start: (key: string) => { if (own) held.current = { key, from: own.sidebar } },
      source,
      end: () => { held.current = undefined },
      section: (key: string, to: DropTarget) => {
        if (to.dropPosition === 'on' || forGroup(key) !== 'sections') return
        const target = pinByKey.get(to.key)
        const section = target?.is !== 'favorite' ? to.key : target.inside === null ? 'pinned' : keyOf({ folder: target.inside })
        if (forGroup(section) === 'sections') move('sections', key, section, to.dropPosition)
      },
    },
    row: (key: string) => own ? { 'data-side-key': key, draggable: !own.off } : {},
    events: {
      onDragStartCapture: (event: DragEvent) => {
        const row = lineAt(event)
        const key = row?.dataset['sideKey']
        if (!key || !own || own.off !== undefined) return
        held.current = { key, from: own.sidebar }
        if (pinByKey.has(key)) return
        event.dataTransfer.setData(type, key)
        event.dataTransfer.effectAllowed = 'move'
      },
      onDragOverCapture: (event: DragEvent) => {
        if (!take(event)) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
      },
      onDragLeaveCapture: clear,
      onDropCapture: (event: DragEvent) => {
        const drop = take(event)
        clear()
        const drag = held.current
        if (!drop || !drag) return
        event.preventDefault()
        event.stopPropagation()
        const pin = pinByKey.get(drag.key)
        const format = pin ? (pin.is === 'folder' ? FOLDER : FAVORITE) : type
        if (event.dataTransfer.getData(format) === drag.key && source() === drag.key) drop()
        held.current = undefined
      },
      onDragEndCapture: () => { clear(); held.current = undefined },
    },
  }
}
