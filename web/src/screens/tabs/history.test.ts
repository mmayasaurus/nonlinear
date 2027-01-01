import { keepLayout, readLayout } from './layouts.ts'
import { dockAgain, fillPage, putAt, putAway, viewOf } from '../../parts/panes/layout.ts'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { addressOfTab, begin, change, current, mirror, saved, snapshot } from './history.ts'

test('browser Back and Forward return to the visits on either side of a tab switch', () => {
  const browser = mirror(0)
  let row = begin('/waiting')
  browser.show(current(row), false)
  row = change(row, { push: '/inbox' })
  browser.show(current(row), true)
  const first = row.active
  row = change(row, { open: '/crew' })
  const second = row.active
  const back = browser.show(current(row), false)
  row = change(row, { push: '/preferences' })
  browser.show(current(row), true)
  row = change(row, { select: first })
  const forward = browser.show(current(row), false)
  row = browser.pop(row, back)
  expect([row.active, addressOfTab(current(row))]).toEqual([second, '/crew'])
  browser.show(current(row), false)
  row = browser.pop(row, forward)
  expect([row.active, addressOfTab(current(row))]).toEqual([first, '/inbox'])
})

test('every address can have its own history and the last twenty closed tabs come back in order', () => {
  const addresses = readFileSync(new URL('../addresses.txt', import.meta.url), 'utf8').trim().split('\n')
  let row = begin('/waiting')
  for (const href of addresses) {
    row = change(row, { open: href })
    row = change(row, { push: '/inbox' })
    row = change(row, { by: -1 })
    expect(current(row).entries[0]).toBe(href)
  }
  const last = row.active
  row = change(row, { pin: last })
  expect(row.tabs[0]?.id).toBe(last)
  const opened = change(row, { push: '/waiting' })
  expect(opened.active).not.toBe(last)
  expect(opened.tabs[0]).toEqual(current(row))
  row = change(change(row, { pin: last }), { move: last, to: row.tabs.length - 1 })
  const kept = saved(row)
  row = begin('/', kept)
  expect(saved(row)).toEqual(kept)
  for (let left = addresses.length; left > 0; left--) row = change(row, { close: row.active })
  expect(row.tabs).toHaveLength(1)
  for (const href of addresses.slice(0, 20)) {
    row = change(row, 'reopen')
    expect(current(row).entries).toEqual([href, '/inbox'])
    expect(current(row).at).toBe(0)
  }
  expect(change(row, 'reopen')).toBe(row)
  for (let i = 1; i <= 100; i++) row = change(row, { push: `/issue/TST-${String(i)}` })
  expect(current(row).entries).toHaveLength(100)
  expect(current(row).at).toBe(99)
})

test('a reload keeps the whole tab row ahead of a slow save without replacing a newer layout', () => {
  const board = '/team/TST/issues?view=board'
  const old = change(begin('/inbox'), { open: board })
  let row = old
  for (const push of ['/preferences', '/preferences/look', '/crew/hooks']) row = change(row, { push })
  const active = row.active
  row = change(row, { open: '/waiting' })
  const pin = row.active
  row = change(row, { open: '/crew' })
  row = change(row, { move: row.active, to: 0 })
  row = change(row, { select: active })
  row = change(row, { close: 1 })
  row = change(row, { pin })
  const entry = snapshot(row, [1, 10])
  const loaded = begin('/crew/hooks', { ...saved(old), revision: [1, 1] }, entry)
  expect(saved(loaded)).toEqual(saved(row))
  expect(addressOfTab(current(change(loaded, { by: -3 })))).toBe(board)
  // Long background histories can stay on disk. The pin and its place still come from the entry.
  const long = change(row, { select: pin })
  let many = change(long, { pin })
  for (let i = 0; i < 30; i++) many = change(many, { push: '/docs?q=' + 'a'.repeat(1000) })
  const moved = change(change(many, { select: active }), { pin })
  const small = snapshot(moved, [1, 43])
  expect(JSON.stringify(small).length).toBeLessThan(5000)
  expect(saved(begin('/crew/hooks', saved(many), small))).toEqual(saved(moved))
  const newer = change(old, { push: '/waiting' })
  expect(saved(begin('/crew/hooks', { ...saved(newer), revision: [2, 1] }, entry))).toEqual(saved(newer))
})

test('folding, filling, moving and closing panes keep the visits and the unabridged layout', () => {
  let row = begin('/waiting')
  const first = row.active
  row = change(row, { push: '/inbox' })
  row = change(row, { open: '/chats?chat=1', beside: { side: 'right', of: [first] } })
  const second = row.active
  row = change(row, { open: '/issue/TST-1', beside: { side: 'below', of: [second] } })
  const third = row.active
  const view = (width: number, height: number) => viewOf(row.panes, undefined, { width, height }, row.recent)
  const full = () => [...view(649, 609).rects.keys()]
  expect(full()).toEqual([first, second, third])
  expect([...view(648, 300).rects.keys()]).toEqual([third])
  row = change(row, { select: first })
  expect([...view(320, 300).rects.keys()]).toEqual([first])
  row = change(row, { by: -1 })
  expect(addressOfTab(current(row))).toBe('/waiting')
  row = begin('/waiting', saved(row), snapshot(row, [2, 1]))
  expect(full()).toEqual([first, second, third])
  row = change(row, { arrange: fillPage(second) })
  expect(full()).toEqual([second])
  row = change(row, { arrange: dockAgain(second) })
  row = change(row, { arrange: putAt(first, { side: 'right', of: [second, third] }) })
  expect(full()).toEqual([second, third, first])
  row = change(row, { arrange: putAway(first) })
  expect(full()).toEqual([second, third])
  expect(row.active).not.toBe(first)
  row = change(row, { close: row.active })
  expect(full()).toEqual([row.active])
  expect(row.active).not.toBe(first)
  row = change(row, { select: first })
  expect(addressOfTab(current(change(row, { by: 1 })))).toBe('/inbox')
  row = change(row, 'reopen')
  expect(row.active).not.toBe(first)
  expect(full()).toEqual([row.active])
})

test('saved layouts match addresses once each and never take over an unrelated tab with an old number', () => {
  let row = begin('/docs?doc=1')
  row = change(row, { open: '/docs?doc=1', beside: { side: 'right', of: [row.active] } })
  row = change(row, { open: '/issue/TST-1', beside: { side: 'below', of: [row.active] } })
  const kept = keepLayout(row, 'A pair')
  const layout = readLayout(kept)
  if (!layout) throw new Error('Could not read the saved arrangement.')
  const other = change(begin('/inbox'), { open: '/docs?doc=1' })
  const restored = change(other, { layout })
  expect(restored.tabs.map(addressOfTab)).toEqual(['/inbox', '/docs?doc=1', '/docs?doc=1', '/issue/TST-1'])
  expect(restored.tabs[1]).toBe(other.tabs[1])
  expect([...viewOf(restored.panes, undefined, { width: 1200, height: 800 }, restored.recent).rects.keys()]).toEqual([2, 3, 4])
  expect(addressOfTab(current(restored))).toBe('/issue/TST-1')
  expect(change(restored, { layout }).tabs).toHaveLength(4)
  if (!kept || typeof kept !== 'object' || Array.isArray(kept)) throw new Error('No layout.')
  // The last place has no address in this version. Its neighbor takes its room.
  const partial = readLayout({ ...kept, addresses: ['/docs?doc=1', '/docs?doc=1'] })
  if (!partial) throw new Error('The two readable panes were lost.')
  const left = change(other, { layout: partial })
  expect(left.tabs.map(addressOfTab)).toEqual(['/inbox', '/docs?doc=1', '/docs?doc=1'])
  expect(left.panes.places).toEqual({ along: 'across', parts: [{ is: 2, share: 0.5 }, { is: 3, share: 0.5 }] })
  const unsafe = { ...kept, addresses: ['//bad', '/docs', '/inbox'] }
  expect(readLayout(unsafe, { saving: true })).toBeUndefined()
  expect(Array.from(readLayout(unsafe)?.at.values() ?? [])).toEqual(['/docs', '/inbox'])
  expect(readLayout(kept, { available: (href) => href !== '/issue/TST-1' })).toEqual(partial)
})
