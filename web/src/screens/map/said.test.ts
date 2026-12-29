import { expect, test } from 'vitest'
import { known, linkedRows, today } from '../../gallery/map-samples.ts'
import { row } from './made-rows.ts'
import type { LinkedRow } from './links.ts'
import { outline } from './outline.ts'
import { aloneSaid, boxSaid, chainHead, chainNote, circleSaid, tieGoneSaid, tieSaid, willWait } from './said.ts'

const shown = linkedRows.filter(({ team }) => team === 'TST')
const map = outline(linkedRows, shown, { measure: 'steps', opened: [], isAll: false })
const first = linkedRows.find(({ id }) => id === map.begins?.id)
/** All of it, as a window with enough room has it. */
const whole = (...of: Parameters<typeof chainNote>) => Object.values(chainNote(...of)).filter(Boolean).join(' ')

test('the made-up issues give what the drawing says', () => {
  expect(chainHead(map.chain, 'steps')).toBe('Longest chain, 5 steps')
  expect(whole(map, first)).toBe('It begins with TST-21, and that one is stuck. Once it moves, 5 other issues can follow.')
  // The smallest window has only the first half.
  expect(chainNote(map, first).short).toBe('It begins with TST-21, and that one is stuck.')
  expect(aloneSaid(map.alone)).toBe('8 more issues wait for nothing, and nothing waits for them.')
  expect(map.boxes.filter(({ isHidden }) => isHidden).map(({ id }) => id)).toEqual(['OTH-12'])
})

test('one of something, and a chain in days with issues that have no dates', () => {
  expect(aloneSaid(1)).toBe('1 more issue waits for nothing, and nothing waits for it.')
  expect(aloneSaid(0)).toBe('')
  expect(chainHead({ ids: ['TST-1', 'TST-2'], length: 1, undated: 0 }, 'days')).toBe('Longest chain, 1 day')
  const two = [row('TST-1'), row('TST-2', ['TST-1'])]
  const inDays = outline(two, two, { measure: 'days', opened: [], isAll: false })
  // Only what can follow goes in the smallest window, never that some have no dates.
  expect(chainNote(inDays, two[0])).toMatchObject({ rest: 'Once it is finished, 1 other issue can follow.', undated: '2 of its issues have no start or no due date, so each counts as 1 day.' })
  expect(whole(inDays, two[0])).toBe('It begins with TST-1. Once it is finished, 1 other issue can follow. 2 of its issues have no start or no due date, so each counts as 1 day.')
})

test('a box says in words what it waits for and what it holds up', () => {
  const said = (id: string) => {
    const [one, box] = [linkedRows.find((its) => its.id === id), map.boxes.find((its) => its.id === id)]
    return one && box && boxSaid(one, { box, steps: map.chain.ids.length, isInCircle: false, team: one.team === 'TST' ? null : 'Website' }, known, today)
  }
  expect(said('TST-35')).toBe('TST-35, Compare both sides and list anything missing, To do, High priority, step 4 of 5 of the longest chain, waits for OTH-12 and TST-34, holds up TST-36')
  expect(said('TST-14')).toContain('holds up TST-17')
  expect(said('TST-14')).not.toContain('waits for')
  expect(said('OTH-12')).toContain('team Website, not in this view, holds up TST-35')
})

test('a line says who will wait for whom, and a circle who is in it', () => {
  expect(tieSaid({ from: 'TST-21', to: 'TST-19' })).toBe('TST-19 waits for TST-21')
  expect(willWait({ from: 'TST-21', to: 'TST-19' })).toBe('TST-19 will wait for TST-21.')
  expect(tieGoneSaid({ from: 'TST-21', to: 'TST-19' })).toBe('TST-19 doesn’t wait for TST-21 any more.')
  expect(circleSaid(['TST-1', 'TST-2'])).toBe('TST-1 and TST-2 wait for each other in a circle, so none of them can begin. Take one line away.')
  expect(circleSaid(['TST-1'])).toBe('TST-1 waits for itself, so it can’t begin. Take that line away.')
})

test('a chain that waits for a circle doesn’t say that it begins', () => {
  const ring = [row('TST-1', ['TST-2']), row('TST-2', ['TST-1'])]
  const said = (rows: LinkedRow[]) => {
    const its = outline(rows, rows, { measure: 'steps', opened: [], isAll: false })
    return whole(its, rows.find(({ id }) => id === its.begins?.id))
  }
  const chain = [...ring, row('TST-3', ['TST-1']), row('TST-4', ['TST-3'])]
  expect(said(chain)).toBe('It can’t begin: TST-3 waits for TST-1, and that one waits in a circle. Nothing else here can begin either.')
  // One that no line leads to waits for nothing, so it can begin. The foot of the map counts those.
  expect(said([...chain, row('TST-5')])).toBe('It can’t begin: TST-3 waits for TST-1, and that one waits in a circle.')
  expect(said([...chain.filter(({ id }) => id !== 'TST-3'), row('TST-3', ['TST-1', 'TST-2'])])).toBe('It can’t begin: TST-3 waits for TST-1 and TST-2, and those wait in a circle. Nothing else here can begin either.')
  // Of a piece that isn't drawn whole nobody knows it.
  const its = outline(chain, chain, { measure: 'steps', opened: [], isAll: false })
  expect(chainNote({ ...its, cut: [600] }, undefined).short).toBe('It can’t begin: TST-3 waits for TST-1, and that one waits in a circle.')
  const other = [...chain, row('TST-7'), row('TST-9', ['TST-7'])]
  // Both chains are as long, and the one with the lower number counts.
  expect(said(other)).toBe('It can’t begin: TST-3 waits for TST-1, and that one waits in a circle. What can begin is TST-7. Once it is finished, 1 other issue can follow.')
  expect(said([...ring.slice(1), row('TST-1', ['TST-2', 'TST-6']), row('TST-6', [], { flags: ['stuck'] })])).toBe('What can begin is TST-6, and that one is stuck.')
})
