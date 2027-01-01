import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { Sidebar as Navigation } from '../shell/sidebar.tsx'
import { linesOf } from './favorites.ts'
import { arrange, firstLayout, hide, moveIn, removeSection, reset, show } from './sidebar-order.ts'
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

test('removing a section returns its places and unpins only its links, reset keeps the sections', () => {
  const hidden = hide(saved, '/docs')
  expect(hidden.pins).toEqual(saved.pins)
  const after = removeSection(hidden, 1)
  expect(after.pins.map((one) => one.id)).toEqual([4])
  expect(show(after, after.layout.places)).toEqual(['/waiting', '/docs'])
  expect(removeSection(saved, null).pins.map((one) => one.id)).toEqual([1, 2, 3])
  expect(reset(saved).pins).toEqual(saved.pins)
  expect(show(reset(saved), usual)).toEqual(['/waiting', '/inbox'])
})

test('waiting stays, even if a saved choice asks to hide it', () => {
  const waiting = { id: 5, position: 3, name: '', href: '/waiting', folder: 1 }
  const pins = [...saved.pins, waiting]
  const window = (folded: string[]) => renderToStaticMarkup(createElement(Navigation, {
    built: usual.map((address) => ({ address, name: address, screen: () => null, place: 'news' as const })),
    team: undefined, teams: [], projects: [], rows: [], here: undefined, onTeam: vi.fn(),
    width: 236, isUsual: true, onWidth: vi.fn(), projectFold: [false, vi.fn()],
    own: {
      sidebar: { pins, layout: { ...saved.layout, folded } }, fixed: new Set<string>(), here: '/waiting',
      folders: pins.filter((one) => one.href === null),
      favorites: pins.flatMap((one) => one.href === null ? [] : [{ ...one, name: one.href, href: one.href, kind: 'view' as const }]),
      views: [], off: undefined, refused: undefined, isSaving: false, changed: vi.fn(),
      onOpen: vi.fn(), change: () => true, remove: () => true, move: () => true,
    },
  }))
  const open = window([])
  const closed = window(['1'])
  expect(open).toContain('data-tab-href="/waiting"')
  expect(open).not.toContain('data-side-key="/waiting"')
  expect(closed).not.toContain('data-tab-href="/waiting"')
  expect(closed).toContain('data-side-key="/waiting"')
  expect(hide(saved, '/waiting')).toBe(saved)
  expect(show({ pins: [], layout: { ...firstLayout, hidden: ['/waiting'] } }, usual)).toEqual(usual)
})
