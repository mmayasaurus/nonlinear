import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { begin, change, current, saved } from './history.ts'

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
