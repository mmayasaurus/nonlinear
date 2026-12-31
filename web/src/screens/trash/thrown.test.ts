import { expect, test } from 'vitest'
import type { Holds } from '../../wire/Holds.ts'
import type { TrashItem } from '../../wire/TrashItem.ts'
import { calledInTrash, draftsFor, goesOnlyWith, heldInWords, keptElsewhere, keyOf, stillThere, withoutAccount } from './thrown.ts'

const nothing: Holds = {
  open_issues: 0, finished_issues: 0, projects: 0, pages: 0, milestones: 0, updates: 0, project_leads: [], labels: 0, files: 0, versions: 0, comments: 0, canvases: 0, notes: 0, facts: 0, messages: 0,
}
const item = (more: Partial<TrashItem>, holds: Partial<Holds> = {}): TrashItem => ({
  kind: 'issue', id: 'TST-16', title: 'A title', by: 'owner', at: 1, event: 7, on: null, author: null, fact: null, project: null,
  outside: false, copy_with: [], shared_projects: [], ...more, holds: { ...nothing, ...holds },
})

test('each kind says what it is, and what goes with it', () => {
  expect(heldInWords(item({}, { files: 2, comments: 14 }))).toBe('Issue with 2 files and 14 comments')
  expect(heldInWords(item({}))).toBe('Issue')
  expect(heldInWords(item({ kind: 'file', on: 'TST-14' }, { versions: 3 }))).toBe('File on TST-14, 3 versions')
  expect(heldInWords(item({ kind: 'file', on: 'TST-14' }, { versions: 1 }))).toBe('File on TST-14')
  expect(heldInWords(item({ kind: 'link', on: 'TST-14' }))).toBe('Link on TST-14')
  expect(heldInWords(item({ kind: 'comment', on: 'TST-21', author: 'owner' }))).toBe('Comment on TST-21, by you')
  expect(heldInWords(item({ kind: 'label' }, { open_issues: 4, finished_issues: 2 }))).toBe('Label on 6 issues')
  expect(heldInWords(item({ kind: 'label' }))).toBe('Unused label')
  // A label that only projects have isn't one that nothing has.
  expect(heldInWords(item({ kind: 'label' }, { projects: 2 }))).toBe('Label on 2 projects')
  expect(heldInWords(item({ kind: 'label' }, { projects: 1, open_issues: 3 }))).toBe('Label on 3 issues and 1 project')
  expect(heldInWords(item({ kind: 'project' }, { open_issues: 1, milestones: 2, updates: 1 }))).toBe('Project with 1 issue, 2 milestones and 1 published update')
  expect(heldInWords(item({ kind: 'team' }, { projects: 2, open_issues: 9, labels: 3, facts: 1 }))).toBe(
    'Team with 2 projects, 9 issues, 3 labels and 1 entry of the shared brain',
  )
  expect(heldInWords(item({ kind: 'chat' }, { messages: 12, files: 1 }))).toBe('Chat with 1 file and 12 messages')
  expect(heldInWords(item({ kind: 'fact', fact: 'learned', author: 'agent-b' }))).toBe(
    'Learned by agent-b, in the shared brain',
  )
  expect(heldInWords(item({ kind: 'fact', fact: 'rule', project: 'Phone app' }))).toBe(
    'Rule, in the shared brain of Phone app',
  )
})

test('an issue is called by its ID too, and a comment stands in quotes', () => {
  expect(calledInTrash(item({}))).toBe('TST-16, A title')
  expect(calledInTrash(item({ kind: 'comment', id: '7' }))).toBe('“A title”')
  expect(calledInTrash(item({ kind: 'label', id: '7' }))).toBe('A title')
})

test('a shared project is shown before all its teams can go together', () => {
  const team = item({ kind: 'team', id: 'TST' })
  const shared = item({ ...team, shared_projects: [{ id: 3, title: 'Together', teams: ['TST', 'TWO'] }] })
  expect(heldInWords(shared)).toContain('“Together” goes only if you remove both TST and TWO')
  expect(keyOf(shared)).not.toBe(keyOf(team))
})

test('what was put back and thrown away again is another thing', () => {
  // The clock can say the same time twice, and the history never has the same line twice.
  expect(keyOf(item({ at: 1, event: 7 }))).not.toBe(keyOf(item({ at: 1, event: 9 })))
})

test('a yes about drafts goes with exactly the things shown, by the event that put each in the trash', () => {
  const these = [item({}), item({ kind: 'comment', id: '7' })]
  const drafts = { these, message: 'Remove these too?', shown: 'first', changed: false }
  expect(draftsFor([item({}), item({ kind: 'comment', id: '7' })], drafts)).toBe(drafts)
  expect(draftsFor([item({})], drafts)).toBeUndefined()
  expect(draftsFor([item({}), item({ kind: 'file', id: '7' })], drafts)).toBeUndefined()
  expect(draftsFor([item({ event: 8 }), item({ kind: 'comment', id: '7' })], drafts)).toBeUndefined()
})

test('who still has what is removed for good is said as it is', () => {
  expect(keptElsewhere(null, 0, true, false)).toBe('No backup has them.')
  // "Too" would say the opposite of the sentence before it.
  expect(keptElsewhere(null, 2, false, false)).toBe(
    'No backup has them. But 2 other copies of the database, from before a start or an upgrade, still have them.',
  )
  expect(keptElsewhere('December 26', 1, false, false)).toBe(
    'Existing backups still contain copies. The last one keeps them until December 26. 1 other copy of the database, from before a start or an upgrade, still has them too.',
  )
  // Only if a file is among what goes.
  expect(keptElsewhere('December 26', 0, true, false)).toBe(
    'Existing backups still contain copies. The last one keeps them until December 26. What was in files stays in the backup folder for as long as that is there.',
  )
})

test('an unreadable folder leaves the last day unknown, even with a backup here', () => {
  const warning = 'Nonlinear couldn’t read a backup folder. It may still contain copies.'
  const files = 'What was in files stays in the backup folder for as long as that is there.'
  expect(keptElsewhere(null, 0, false, true)).toBe(warning)
  expect(keptElsewhere(null, 0, true, true)).toBe(`${warning} ${files}`)
  expect(keptElsewhere('December 26', 1, true, true)).toBe(
    `${warning} 1 other copy of the database, from before a start or an upgrade, still has them. ${files}`,
  )
})

test('why something of what was removed is still there is said for each reason, and only if it is so', () => {
  const none = { sent_again: 0, maybe_of_a_newer_copy: 0 }
  expect(stillThere({ unfinished: false, files_that_stay: none, files_may_stay_longer: [] })).toEqual([])
  expect(stillThere({ unfinished: true, files_that_stay: none, files_may_stay_longer: [] })).toEqual([
    'Traces of permanently removed items may remain in Nonlinear’s files or chat folders. Nonlinear retries automatically.',
  ])
  expect(stillThere({ unfinished: false, files_that_stay: { sent_again: 1, maybe_of_a_newer_copy: 3 }, files_may_stay_longer: [] })).toEqual([
    '1 file of what you removed for good is still there, because somebody sent the same file again and hasn’t attached it yet. If nobody does, it goes by itself in a day or two.',
    // Not "it is tried again": these never go by themselves.
    '3 files of what you removed for good stay, because they may belong to a newer copy of your data. Nonlinear never removes them by itself.',
  ])
  // Why the backups keep them past the day that the question names, in the server's words.
  expect(stillThere({ unfinished: false, files_that_stay: none, files_may_stay_longer: ['The disk is full.', 'It can’t be read.'] })).toEqual([
    'Files may stay longer: The disk is full.',
    'Files may stay longer: It can’t be read.',
  ])
})

test('what is on an issue or in a team that goes for good, and wasn’t chosen, is named before', () => {
  const issue = item({})
  const comment = item({ kind: 'comment', id: '7', title: 'It takes a day', on: 'TST-16' })
  const elsewhere = item({ kind: 'comment', id: '8', on: 'TST-160' })
  const file = item({ kind: 'file', id: '3', title: 'wool.png', on: 'TST-16' })
  const all = [issue, comment, elsewhere, file]
  expect(goesOnlyWith(all, [])).toEqual([])
  expect(goesOnlyWith(all, [comment])).toEqual([])
  expect(goesOnlyWith(all, [issue, comment, file])).toEqual([])
  expect(goesOnlyWith(all, [issue, file])).toEqual([
    '“It takes a day” is on TST-16 and goes only together with it. Tick it too, or put it back first.',
  ])
  expect(goesOnlyWith(all, [issue])).toEqual([
    '“It takes a day” and wool.png are on TST-16 and go only together with it. Tick them too, or put them back first.',
  ])
  const team = item({ kind: 'team', id: 'TST', title: 'Test' })
  expect(goesOnlyWith([team, ...all], [team])).toEqual([
    'TST-16, A title, “It takes a day”, “A title” and 1 more are in the team Test and go only together with it. Tick them too, or put them back first.',
  ])
  // Of a chosen issue its own sentence says what is on it.
  expect(goesOnlyWith([team, issue, comment], [team, issue])).toEqual([
    '“It takes a day” is on TST-16 and goes only together with it. Tick it too, or put it back first.',
  ])
  expect(goesOnlyWith([item({ kind: 'team', id: 'TS', title: 'Other' }), issue], [item({ kind: 'team', id: 'TS', title: 'Other' })])).toEqual([])
})

test('whoever is back without an AI account is named, with what to do', () => {
  expect(withoutAccount([])).toBeUndefined()
  expect(withoutAccount([{ id: 1, name: 'agent-a' }])).toBe('agent-a has no AI account. Choose one under Crew and accounts.')
  expect(withoutAccount([{ id: 1, name: 'agent-a' }, { id: 2, name: 'agent-b' }])).toBe(
    'agent-a and agent-b have no AI account. Choose one under Crew and accounts.',
  )
})
