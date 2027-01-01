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
