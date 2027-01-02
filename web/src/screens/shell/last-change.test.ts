import { expect, test } from 'vitest'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { decide, type Made } from './last-change.ts'

const line = (event: number, more: Partial<HistoryLine> = {}): HistoryLine => ({
  event, step: event, at: 1, by: 'owner', by_person: false, imported: false, issue: 'TST-1', what: 'issue.priority', before: 'None', after: 'High', together: 0,
  can_undo: true, undone: false, undone_by: null, outside: false, why_not: null, ...more,
})
const undone = { can_undo: false, undone: true, undone_by: 'owner' }
const mine = (event: number, ...issues: string[]): Made => ({ event, issues: issues.length > 0 ? issues : ['TST-1'] })
const all = (lines: HistoryLine[]) => ({ lines, lookedTo: null })

test('without a change of this window it is the newest of the owner’s that can go back, and never the undo of another', () => {
  expect(decide([], all([]))).toEqual({ last: null, needsMore: false })
  expect(decide([], all([line(4)])).last).toEqual({ event: 4, words: 'TST-1, you changed the priority', values: ['None', 'High'], others: 0, issues: ['TST-1'], isMine: false })
  const taken = [line(6, { undoes: 5 }), line(5, undone), line(4, { what: 'issue.trash', before: 'Dye', after: null })]
  expect(decide([], all(taken)).last).toMatchObject({ event: 4, words: 'TST-1, you moved it to Trash', others: 0 })
  expect(decide([], all([line(5, { can_undo: false, why_not: 'No.' }), line(4, { by: 'agent-a' })])).last).toBeNull()
})

test('a change of this window comes before a newer one from another window', () => {
  const lines = all([line(9, { issue: 'TST-9' }), line(5), line(4)])
  expect(decide([mine(4), mine(5)], lines).last).toMatchObject({ event: 5, isMine: true, words: 'TST-1, you changed the priority' })
  // One that was taken back meanwhile, somewhere else, is passed over. So is one that is in no history.
  expect(decide([mine(3), mine(4), mine(5), mine(7)], all([line(9), line(5, undone), line(4)])).last).toMatchObject({ event: 4, isMine: true })
  expect(decide([mine(5)], all([line(9, { issue: 'TST-9' }), line(5, undone)])).last).toMatchObject({ event: 9, isMine: false })
})

test('a filing of this window goes back too, though the history doesn’t offer it', () => {
  const filed = { what: 'issue.create', before: null, after: 'Dye the wool', can_undo: false, why_not: 'Put it in the trash.' }
  expect(decide([mine(4), mine(5)], all([line(5, filed), line(4)])).last).toMatchObject({ event: 5, words: 'TST-1, you filed it' })
  expect(decide([mine(4), mine(5)], all([line(5, { ...filed, ...undone }), line(4)])).last).toMatchObject({ event: 4 })
  // One that was filed in another window is no change that a key takes back.
  expect(decide([], all([line(5, filed), line(4)])).last).toMatchObject({ event: 4 })
})

test('a change that the history doesn’t show yet counts all the same: ⌘Z comes right behind it', () => {
  expect(decide([mine(4), mine(12, 'TST-1', 'TST-2')], all([line(9)])).last).toEqual({ event: 12, words: 'TST-1 and TST-2, just now', others: 1, issues: ['TST-1', 'TST-2'], isMine: true })
  expect(decide([mine(12)], all([])).last).toMatchObject({ event: 12 })
})

test('what is being taken back isn’t taken back once more: the next ⌘Z comes before the history knows', () => {
  const lines = all([line(9, { step: 8 }), line(8, { step: 8, what: 'claim.end', can_undo: false }), line(5)])
  expect(decide([], lines, new Set([8])).last).toMatchObject({ event: 5 })
  expect(decide([mine(5)], lines, new Set([5])).last).toMatchObject({ event: 9 })
  expect(decide([], all([line(5)]), new Set([5])).last).toBeNull()
})

test('of what one call did, any of its lines that can go back stands for all', () => {
  const lines = all([line(8, { step: 7 }), line(7, { step: 7, what: 'claim.end', can_undo: false })])
  expect(decide([mine(7)], lines).last).toMatchObject({ event: 7, words: 'TST-1, you changed the priority' })
})

test('it asks for more lines as long as the answer can be further back', () => {
  const some = (lines: HistoryLine[]) => ({ lines, lookedTo: lines.at(-1)?.event ?? 0 })
  expect(decide([], some([line(6, { undoes: 5 }), line(5, undone)]))).toEqual({ last: null, needsMore: true })
  expect(decide([], some([line(6), line(5)]))).toMatchObject({ last: { event: 6 }, needsMore: false })
  // The last change of this window is older than all of these. Until it is there, it counts by itself.
  expect(decide([mine(3)], some([line(6), line(5)]))).toMatchObject({ last: { event: 3, isMine: true }, needsMore: true })
})

test('it says how many other issues go back with it, and what it is about if that is no issue', () => {
  const words = (more: Partial<HistoryLine>) => decide([], all([line(4, more)])).last
  const batch = [line(5, { step: 3, together: 1 }), line(4, { step: 3 }), line(3, { issue: 'TST-2' }), line(2, { issue: 'TST-3' })]
  expect(decide([], all(batch)).last?.issues).toEqual(['TST-1', 'TST-2'])
  expect(words({ together: 1 })).toMatchObject({ words: 'TST-1, you changed the priority, and another issue', others: 1 })
  expect(words({ together: 3 })?.words).toBe('TST-1, you changed the priority, and 3 other issues')
  expect(words({ issue: null, what: 'project.goal' })).toMatchObject({ words: 'You changed the goal of a project', issues: [] })
})

test('what was added goes back by ⌘Z only in the window that added it, and a change finds its issue in the history', () => {
  const team = line(5, { issue: null, what: 'team.add', before: null, after: 'Dyeing (DYE)' })
  expect(decide([], all([team])).last).toBeNull()
  expect(decide([], all([line(6, { step: 5, what: 'status.type' }), team, line(4)])).last).toMatchObject({ event: 4 })
  expect(decide([{ event: 5, issues: [] }], all([team])).last).toMatchObject({ event: 5, issues: [], isMine: true })
  expect(decide([{ event: 7, issues: [] }], all([line(7, { what: 'note.state' }), team])).last).toMatchObject({ event: 7, issues: ['TST-1'] })
})
