import { Children, createElement, isValidElement, type DragEvent, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { Sidebar as Navigation } from '../shell/sidebar.tsx'
import { linesOf } from './favorites.ts'
import { useOwnSidebar } from './own-sidebar.tsx'
import type { OwnSidebar } from './live-favorites.tsx'
import { toast } from '../../parts/toast.tsx'
import { addPin, arrange, firstLayout, hide, moveIn, removeSection, reset, show } from './sidebar-order.ts'
import type { Sidebar } from '../../wire/Sidebar.ts'

const saved: Sidebar = {
  layout: { ...firstLayout, places: ['/inbox', '/waiting', '/docs'], hidden: ['/inbox'] },
  pins: [
    { id: 1, name: 'Daily', href: null, position: 1, folder: null },
    { id: 2, name: '', href: '/docs', position: 2, folder: 1 },
    { id: 3, name: '', href: '/project/1', position: 1, folder: 1 },
    { id: 4, name: '', href: '/view/1', position: 2, folder: null },
  ],
}
const usual = ['/waiting', '/inbox', '/docs']

test('a new place gets its usual slot even with hidden and temporarily unavailable neighbors', () => {
  const changed = arrange(['/waiting', '/rooms', '/inbox', '/docs'], saved.layout.places)
  expect(changed).toEqual(['/inbox', '/rooms', '/waiting', '/docs'])
  expect(arrange(['/waiting', '/docs'], changed)).toEqual(changed)
  expect(arrange(usual, [])).toEqual(usual)
  expect(arrange(usual, ['/team/TST/issues', '/docs', '/waiting'])).toEqual(['/team/TST/issues', '/docs', '/inbox', '/waiting'])
  expect(moveIn(changed, '/docs', '/rooms', 'before')).toEqual(['/inbox', '/docs', '/rooms', '/waiting'])
})

test('a folder keeps its order and each link stands once, even with the folder closed', () => {
  const folders = saved.pins.filter((one) => one.href === null)
  const pins = saved.pins.flatMap((one) => one.href === null ? [] : [{ ...one, kind: 'view' as const, href: one.href }])
  expect(linesOf(pins, folders, new Set()).map((line) => line.key)).toEqual(['folder 1', 'favorite 3', 'favorite 2', 'favorite 4'])
  expect(show(saved, [...usual, '/project/1', '/view/1'])).toEqual(['/waiting'])
  expect(show({ ...saved, layout: { ...saved.layout, folded: ['1'] } }, usual)).toEqual(['/waiting'])
})

test('removing a section returns its places and keeps its links in order under Pinned', () => {
  const hidden = hide(saved, '/docs')
  expect(hidden.pins).toEqual(saved.pins)
  const extra = { id: 5, name: '', href: '/issue/TST-1', position: 3, folder: 1 }
  const after = removeSection({ ...hidden, pins: [extra, ...hidden.pins] }, 1, new Set(usual))
  expect(after.pins.sort((a, b) => a.position - b.position).map(({ id, folder }) => [id, folder])).toEqual([[4, null], [3, null], [5, null]])
  expect(show(after, after.layout.places)).toEqual(['/waiting', '/docs'])
  expect(removeSection(saved, null).pins.map((one) => one.id)).toEqual([1, 2, 3])
})

test('reset keeps names and pins', () => {
  const names = { pinned: 'Often', projects: 'Now', views: 'Lists' }
  expect(reset({ ...saved, layout: { ...saved.layout, names } }).layout.names).toEqual(names)
  expect(reset(saved).pins).toEqual(saved.pins)
  expect(show(reset(saved), usual)).toEqual(['/waiting', '/inbox'])
})

test('a replacement section never opens the old section’s rename draft', () => {
  const first = addPin(saved, null, null, 'Another')
  const id = first.pins.at(-1)?.id
  if (!id) throw new Error('Missing section')
  expect(addPin(removeSection(first, id, new Set(usual)), null, null, 'Another').pins.at(-1)?.id).not.toBe(id)
})

test('Waiting and the projects page each keep one visible way in when a pin disappears', () => {
  const waiting = { id: 5, position: 3, name: '', href: '/waiting', folder: 1 }
  const project = { ...waiting, id: 6, href: '/projects', position: 4 }
  const window = (folded: string[], hidden: string[] = [], folder: number | null = 1) => {
    const pins = [...saved.pins, waiting, { ...project, folder }]
    return renderToStaticMarkup(createElement(Navigation, {
      built: [...usual.map((address) => ({ address, name: address, screen: () => null, place: 'news' as const })),
        { address: '/projects', name: 'Projects', screen: () => null }],
      team: undefined, teams: [], projects: [], rows: [], here: undefined, onTeam: vi.fn(), onNew: vi.fn(),
      width: 236, isUsual: true, onWidth: vi.fn(), projectFold: [false, vi.fn()],
      own: {
        sidebar: { pins, layout: { ...saved.layout, folded, hidden } }, fixed: new Set<string>(), here: '/waiting',
        folders: pins.filter((one) => one.href === null),
        favorites: pins.flatMap((one) => one.href === null ? [] : [{ ...one, name: one.href, href: one.href, kind: 'view' as const }]),
        views: [], off: undefined, refused: undefined, isSaving: false, changed: vi.fn(),
        onOpen: vi.fn(), change: () => true, remove: () => true, move: () => true,
      },
    }))
  }
  const open = window([])
  const closed = window(['1'])
  for (const html of [open, closed, window([], ['/projects']), window(['pinned'], [], null), window(['1'], ['projects'])]) {
    expect(html.match(/href="\/projects"/g)).toHaveLength(1)
  }
  expect(open).toContain('data-tab-href="/waiting"')
  expect(open).not.toContain('data-side-key="/waiting"')
  expect(closed).not.toContain('data-tab-href="/waiting"')
  expect(closed).toContain('data-side-key="/waiting"')
  expect(hide(saved, '/waiting')).toBe(saved)
  expect(show({ pins: [], layout: { ...firstLayout, hidden: ['/waiting'] } }, usual)).toEqual(usual)
})

vi.mock('../../parts/toast.tsx', () => ({ toast: vi.fn() }))
vi.mock('../../store/hooks.tsx', async (original) => ({
  ...await original<typeof import('../../store/hooks.tsx')>(),
  useDrafts: () => ({ drafts: {} }),
}))

afterEach(() => { vi.unstubAllGlobals() })

// Exercise the actual menu and drag callbacks without mounting a window.
function navigation(sidebar: Sidebar, here = '/waiting', views: OwnSidebar['views'] = []) {
  const { pins } = sidebar
  const change = vi.fn<OwnSidebar['change']>(() => true)
  const move = vi.fn<OwnSidebar['move']>(() => true)
  const own: OwnSidebar = {
    sidebar, fixed: new Set(), here, change, move, remove: () => true,
    folders: pins.filter((one) => one.href === null),
    favorites: pins.flatMap((one) => one.href === null ? [] : [{ ...one, name: one.href, href: one.href, kind: 'view' as const }]),
    views, off: undefined, refused: undefined, isSaving: false, changed: vi.fn(), onOpen: vi.fn(),
  }
  const places = usual.map((address) => ({ address, name: address, screen: () => null, place: 'news' as const }))
  let side!: ReturnType<typeof useOwnSidebar>
  function Read() {
    side = useOwnSidebar(own, places, [], undefined, [false, vi.fn()], () => null)
    return null
  }
  renderToStaticMarkup(createElement(Read))
  const down = (key: string) => {
    const pin = linesOf(own.favorites, own.folders, new Set()).find((line) => line.key === key)
    const menu: ReactElement<{ children: ReactNode }> | null = side.menu(key, pin ? undefined : 'places', pin)
    for (const item of Children.toArray(menu?.props.children)) {
      if (isValidElement<{ children: string; onAction: () => void }>(item) && item.props.children === 'Move down') {
        item.props.onAction()
        return
      }
    }
    throw new Error('Missing Move down')
  }
  return { own, change, move, down, drag: side.drag, side }
}

test('a layout keeps a saved view beyond the first eight in sight and marks its pin when pinned', () => {
  const views = Array.from({ length: 10 }, (_, id) => ({
    id: id + 1, name: String(id + 1), icon: 'list', team: null, project: null, revision: 1, table: {}, view: {},
  }))
  const { side } = navigation(saved, '/view/10?view=board', views)
  expect(renderToStaticMarkup(side.links)).toMatch(/<a (?=[^>]*href="\/view\/10")[^>]*aria-current="page"/)
  for (const href of ['/view/1', '/project/1']) {
    const { side } = navigation(saved, href + '?view=board', views)
    expect(renderToStaticMarkup(side.pinned('pinned'))).toContain('data-here="true"')
  }
})

const withWaiting = { pins: [...saved.pins, { id: 5, position: 3, name: '', href: '/waiting', folder: 1 }], layout: { ...firstLayout, folded: ['1'] } }

test('reordering Waiting while its section is closed leaves its pin alone', () => {
  const { down, change } = navigation(withWaiting)
  down('/waiting')
  expect(change.mock.calls[0]?.[0].pins).toEqual(withWaiting.pins)
})

test('Move down on a loose pin crosses just the next folder in the original list', () => {
  const { down, move } = navigation({ ...saved, pins: [...saved.pins, { id: 5, name: '', href: '/search', position: 0, folder: null }] })
  down('favorite 5')
  expect(move).toHaveBeenCalledWith({ what: { favorite: 5 }, into: null, before: { favorite: 4 } })
})

class Row {
  dataset: Record<string, string>
  constructor(key: string) { this.dataset = { sideKey: key } }
  closest() { return this }
  getBoundingClientRect() { return { top: 0, height: 100 } }
  removeAttribute() { /* Only the preview before the drop is read. */ }
}

function dropFrom(sidebar: Sidebar, key: string) {
  const { drag, ...rest } = navigation(sidebar)
  const transfer = new Map<string, string>()
  const event = (target: Row, clientY: number) => ({
    target, clientY, dataTransfer: { setData: transfer.set.bind(transfer), getData: transfer.get.bind(transfer) },
    preventDefault: vi.fn(), stopPropagation: vi.fn(),
  }) as unknown as DragEvent
  vi.stubGlobal('Element', Row)
  drag.events.onDragStartCapture(event(new Row(key), 0))
  return { ...rest, drag, over: (target: string, y: number) => {
    const row = new Row(target)
    const at = event(row, y)
    drag.events.onDragOverCapture(at)
    return { into: row.dataset['into'], drop: () => { drag.events.onDropCapture(at) } }
  } }
}

test('an existing pin dropped after a closed folder stays outside it', () => {
  const { over, move } = dropFrom(withWaiting, '/waiting')
  over('folder 1', 95).drop()
  expect(move).toHaveBeenCalledWith({ what: { favorite: 5 }, into: null, before: { favorite: 4 } })
})

test('the preview and saved destination agree at both edges and the center of a folder', () => {
  for (const folded of [[], ['1']]) {
    for (const y of [5, 50, 95]) {
      const { over, change } = dropFrom({ ...saved, layout: { ...firstLayout, folded } }, '/inbox')
      const { into, drop } = over('folder 1', y)
      const inside = y === 50 || (y === 95 && !folded.length)
      expect(into).toBe(inside ? 'Into “Daily”' : 'Into “Pinned”')
      drop()
      expect(change.mock.calls[0]?.[0].pins.at(-1)?.folder).toBe(inside ? 1 : null)
    }
  }
})

test('a stale place or grid drag reports the conflict just once at drop', () => {
  const { own, drag, over, change, move } = dropFrom({ ...saved, layout: firstLayout }, '/waiting')
  vi.mocked(toast).mockClear()
  own.sidebar = hide(own.sidebar, '/docs')
  const { drop } = over('/inbox', 95)
  expect(toast).not.toHaveBeenCalled()
  drop()
  expect(toast).toHaveBeenCalledTimes(1)
  drag.grid.start('favorite 4')
  own.sidebar = saved
  expect(drag.grid.source()).toBeUndefined()
  expect(drag.grid.source()).toBeUndefined()
  expect(toast).toHaveBeenCalledTimes(2)
  expect(change).not.toHaveBeenCalled()
  expect(move).not.toHaveBeenCalled()
})
