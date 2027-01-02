import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { goesWithOthers, goingBack, hasValues, inDays, inSteps, isAllHere, isLong, isOf, pastInWords, takenBackBy, whichIssues, whyNotUndone, type PastLine } from './past.ts'

const line = (what: string, more: Partial<PastLine> = {}): PastLine => ({
  event: 1, at: 0, by: 'agent-a', by_person: false, issue: 'TST-14', what, before: null, after: null, step: null, can_undo: false, undone: false,
  outside: false, together: 0, undone_by: null, why_not: null, imported: false, ...more,
})
const says = (what: string, more?: Partial<PastLine>) => pastInWords(line(what, more))

describe('what happened, in words', () => {
  test('says who did it', () => {
    expect(says('issue.priority')).toBe('agent-a changed the priority')
    expect(says('issue.priority', { by: 'owner' })).toBe('You changed the priority')
    expect(says('folder.name', { by: 'owner' })).toBe('You decided whether to use an agent name from a folder')
    expect(says('folders.ask', { by: 'owner' })).toBe('You changed whether you are asked about new folders')
    expect(says('owner.waits_for_me', { by: 'owner' })).toBe('You changed the limit on new work')
    expect(says('claim.end')).toBe('agent-a released the claim')
    expect(says('claim.end', { by: 'system' })).toBe('Nonlinear ended the claim')
    expect(says('claim.end', { by: 'owner' })).toBe('You ended the claim')
    expect(says('account.add', { by: 'owner', after: 'Second' })).toBe('You added an AI account')
    expect(says('account.rename', { by: 'owner', before: 'Second', after: 'Work' })).toBe('You renamed an AI account')
    expect(says('account.remove', { by: 'owner', before: 'Work' })).toBe('You removed an AI account')
    expect(says('hooks.add', { by: 'owner', after: 'Claude' })).toBe('You added the hooks')
    expect(says('hooks.take_away', { by: 'owner', before: 'Claude' })).toBe('You removed hooks')
  })

  test('tells what came from what went', () => {
    expect(says('issue.label', { after: 'Size › Big' })).toBe('agent-a added a label')
    expect(says('issue.label', { before: 'Size › Big' })).toBe('agent-a took off a label')
    expect(says('issue.label', { after: 'Database, Small' })).toBe('agent-a added labels')
    expect(says('issue.label', { before: 'Size › Big', after: 'Size › Small' })).toBe('agent-a changed the label')
    expect(says('issue.flag', { after: 'Flagged' })).toBe('agent-a flagged it')
    expect(says('issue.flag', { before: 'Flagged' })).toBe('agent-a removed the flag')
    expect(says('issue.stuck', { after: 'No idea.' })).toBe('agent-a said that it is stuck')
    expect(says('issue.stuck', { before: 'No idea.' })).toBe('agent-a cleared the stuck flag')
    expect(says('issue.outside', { after: 'Includes text from outside the crew' })).toBe('agent-a marked that it includes text from outside the crew')
    expect(says('issue.outside', { before: 'Includes text from outside the crew', by: 'owner' })).toBe('You took off the mark that it includes text from outside the crew')
    expect(says('issue.project', { before: 'Look and feel', after: 'Browser version' })).toBe('agent-a moved it to another project')
    expect(says('issue.project', { before: 'Look and feel' })).toBe('agent-a took it out of its project')
    expect(says('issue.project', { after: 'Look and feel' })).toBe('agent-a put it into a project')
  })

  test('says in plain words what is set on something that is no issue', () => {
    expect(says('status.rename')).toBe('agent-a changed the name of a status')
    expect(says('status.hidden')).toBe('agent-a changed whether a status is shown')
    expect(says('label.pick_one')).toBe('agent-a changed how many labels of a group an issue can have')
    expect(says('brain.check_again_on')).toBe('agent-a changed the day on which an entry of the shared brain is checked again')
    expect(says('brain.checked_by')).toBe('agent-a changed who checked an entry of the shared brain')
    expect(says('project.agreement')).toBe('agent-a changed the text “How to work here” of a project')
    expect(says('team.who_checks')).toBe('agent-a changed who checks an agent’s work in a team')
    expect(says('team.proof_rules')).toBe('agent-a changed what counts as done for a team')
  })

  test('names what isn’t an issue', () => {
    expect(says('issue.trash')).toBe('agent-a moved it to Trash')
    expect(says('attachment.put_back')).toBe('agent-a restored a file from Trash')
    expect(says('label.color')).toBe('agent-a changed the color of a label')
    expect(says('chat.name', { by: 'owner', after: 'Chat number 3' })).toBe('You changed the name of a chat')
    expect(says('chat.trash', { by: 'owner' })).toBe('You moved a chat to Trash')
  })

  test('says little about what it doesn’t know, and never the name of the event', () => {
    expect(says('moon.landing')).toBe('agent-a changed something')
    expect(says('issue.something_new')).toBe('agent-a changed something')
  })
})

test('Nonlinear itself is no agent', () => {
  const by = (who: string) => line('issue.status', { by: who })
  const whose = (which: 'agents' | 'you' | 'everyone') => ['owner', 'agent-a', 'system'].map((who) => isOf(which, by(who)))
  expect(whose('agents')).toEqual([false, true, false])
  expect(whose('you')).toEqual([true, false, false])
  expect(whose('everyone')).toEqual([true, true, true])
})

test('an external person is no agent, imported lines have words, and import cannot be undone', () => {
  const outside = line('title', { by: '“person-a” (from outside)', by_person: true, imported: true, outside: true })
  expect(isOf('agents', outside)).toBe(false)
  expect(isOf('everyone', outside)).toBe(true)
  expect(isOf('you', outside)).toBe(false)
  expect(pastInWords(outside)).toBe('“person-a” (from outside) changed the title')
  expect(pastInWords(line('assigned', { by: 'system', after: '“person-a” (from outside)', imported: true, outside: true }))).toBe('Assigned before the import')
  expect(pastInWords(line('archived', { by: '“person-a” (from outside)', by_person: true, imported: true, outside: true }))).toBe('“person-a” (from outside): archived')
  expect(whyNotUndone([line('import.batch'), line('import.page'), outside])).toEqual([
    'An import can’t be undone. Check the original and make another copy.',
  ])
  // Its own event says so too, without another line of the source beside it.
  expect(whyNotUndone([line('import.batch')])).toEqual(['An import can’t be undone. Check the original and make another copy.'])
})

test('a check that came with an import is said as one, and other imported lines keep their own words', () => {
  const imported = (what: string, more: Partial<PastLine> = {}) => pastInWords(line(what, { imported: true, ...more }))
  expect(imported('check.pass', { by: 'owner' })).toBe('The import records a check by you')
  expect(imported('check.pass')).toBe('The import records a check by agent-a')
  expect(imported('assigned')).toBe('agent-a assigned it')
  expect(imported('status')).toBe('agent-a changed the status')
  // The same kind of check that was done here has the words of one that was.
  expect(pastInWords(line('check.pass'))).not.toContain('import')
})

test('a description stands below its line, and a title in it', () => {
  expect(isLong(line('issue.description', { after: 'Short.' }))).toBe(true)
  expect(isLong(line('issue.title', { after: 'Short' }))).toBe(false)
  expect(isLong(line('ask.new', { after: 'Which one?\n- First\n- Second' }))).toBe(true)
  expect(isLong(line('issue.description', { before: 'Gone' }))).toBe(false)
})

test('what went into the trash shows no value that it has since, and a new priority shows both', () => {
  expect(hasValues(line('issue.trash', { before: 'Try a second layout' }))).toBe(false)
  expect(hasValues(line('label.put_back', { after: 'Maybe later' }))).toBe(false)
  expect(hasValues(line('issue.priority', { before: 'High', after: 'Medium' }))).toBe(true)
  expect(hasValues(line('claim.start'))).toBe(false)
  expect(hasValues(line('issue.outside', { after: 'Includes text from outside the crew' }))).toBe(false)
  // The server gives the key that the draft is kept under. That says nothing to anybody.
  expect(hasValues(line('draft.set', { after: 'draft.TST-14.description' }))).toBe(false)
  expect(hasValues(line('draft.set', { before: 'draft.TST-14.description', after: 'draft.TST-14.description' }))).toBe(false)
})

test('a day that comes twice has two keys, and what is new on top changes none of them', () => {
  const noon = new Date(2026, 11, 28, 12).getTime()
  const day = 24 * 60 * 60_000
  // The newest first: today, yesterday, today, yesterday, and the day before.
  const lines = [0, 0, -day, 0, -day, -2 * day].map((from, i) => ({ at: noon + from, event: 9 - i }))
  const days = inDays(lines)
  expect(days.map((one) => one.lines.map(({ event }) => event))).toEqual([[9, 8], [7], [6], [5], [4]])
  const keys = days.map(({ key }) => key)
  expect(new Set(keys).size).toBe(5)
  expect(inDays([{ at: noon + day, event: 10 }, ...lines]).slice(1).map(({ key }) => key)).toEqual(keys)
  expect(inDays(lines.slice(1)).map(({ key }) => key)).toEqual(keys)
})

test('who took back several changes meanwhile is said, or only that somebody did', () => {
  expect(takenBackBy({ undone_by: 'owner' })).toBe('You already undid these changes.')
  expect(takenBackBy({ undone_by: 'agent-a' })).toBe('agent-a already undid these changes.')
  expect(takenBackBy({ undone_by: null })).toBe('These changes were already undone.')
})

describe('what goes back with a line', () => {
  const made = (event: number, step: number | null, more: Partial<PastLine> = {}) => line('issue.priority', { event, step, can_undo: true, ...more })

  test('one issue can’t tell whether the same call changed something else', () => {
    const one = made(12, 12)
    const goes = goingBack([one], false)
    // The server counts issues only. A project or an agent isn't among them.
    expect(goesWithOthers(goes(one))).toBe(true)
    expect(goes(one)).toEqual({ others: 0, issues: 0, isAll: false, isCut: false })
    expect(goes({ ...one, together: 3 })).toEqual({ others: 0, issues: 3, isAll: false, isCut: true })
  })

  test('one change goes back alone in the full history, also if something came along with it', () => {
    const lines = [made(12, 12), made(11, 10), line('claim.end', { event: 10, step: 10 }), made(9, null)]
    const asks = (all: boolean) => lines.map((one) => goesWithOthers(goingBack(lines, all)(one)))
    expect(asks(true)).toEqual([false, false, false, false])
    expect(asks(false)).toEqual([true, true, false, false])
  })

  test('the whole call is counted if its first line is here, and a number is said only if nothing can be missing', () => {
    const lines = [made(12, 10), made(11, 10), made(10, 10)]
    expect(goingBack(lines, true)(lines[0] as PastLine)).toEqual({ others: 2, issues: 0, isAll: true, isCut: false })
    // The same call may have changed something else, whose lines aren't in the history of this one.
    expect(goingBack(lines, false)(lines[0] as PastLine)).toEqual({ others: 2, issues: 0, isAll: false, isCut: false })
    // Its first line is further back: there are surely more, and nobody knows how many.
    const cut = goingBack(lines.slice(0, 1), true)(lines[0] as PastLine)
    expect(cut).toEqual({ others: 0, issues: 0, isAll: false, isCut: true })
    expect(goesWithOthers(cut)).toBe(true)
  })

  test('one change of this issue takes along those of other issues, and what is taken back takes nothing along', () => {
    // Of a call that set the priority of twenty issues, the history of one of them has one line.
    const lines = [made(12, 12, { together: 19 }), made(11, 11, { can_undo: false, undone: true, together: 19 }), made(9, 3, { can_undo: false })]
    const goes = goingBack(lines, false)
    expect(lines.map((one) => goes(one))).toEqual([
      { others: 0, issues: 19, isAll: false, isCut: true }, { others: 0, issues: 0, isAll: true, isCut: false }, { others: 0, issues: 0, isAll: true, isCut: false },
    ])
    expect(lines.map((one) => goesWithOthers(goes(one)))).toEqual([true, false, false])
    // In the history of everything their lines are here as well.
    expect(goingBack(lines, true)(lines[0] as PastLine)).toEqual({ others: 0, issues: 19, isAll: true, isCut: false })
  })

  test('the question counts the issues only if none can be missing', () => {
    expect(whichIssues(20, { isWhole: true, isOfOne: false })).toBe('They are about 20 issues:')
    expect(whichIssues(1, { isWhole: true, isOfOne: false })).toBe('They are about 1 issue:')
    expect(whichIssues(1, { isWhole: false, isOfOne: false })).toBe('On this page they are about:')
    expect(whichIssues(0, { isWhole: true, isOfOne: false })).toBe('None of them is about an issue.')
    expect(whichIssues(0, { isWhole: false, isOfOne: false })).toBe('None of those on this page is about an issue.')
    // The history of one issue says of itself which one it is.
    expect(whichIssues(1, { isWhole: false, isOfOne: true })).toBe('Some of them may be about other issues.')
    expect(whichIssues(1, { isWhole: true, isOfOne: true })).toBe('')
  })

  test('all lines of a call are here only if there are as many as it made', () => {
    const lines = [made(12, 10), made(11, 10), made(10, 10)]
    const isHere = (all: PastLine[], isEverything: boolean) => isAllHere(all[0] as PastLine, all, goingBack(all, isEverything))
    expect(isHere(lines, true)).toBe(true)
    expect(isHere(lines, false)).toBe(false)
    expect(isHere(lines.slice(0, 2), true)).toBe(false)
  })

  test('lines stand together if one call made them, and what nobody asked for stands alone', () => {
    const lines = [made(12, 10), made(11, 10), made(9, 9), made(8, null), made(7, null)]
    expect(inSteps(lines).map((step) => step.map(({ event }) => event))).toEqual([[12, 11], [9], [8], [7]])
  })
})

test('why something can’t be undone is said once for all that have it, and not for what can be', () => {
  expect(whyNotUndone([line('claim.start'), line('proof.add'), line('issue.create')])).toEqual([
    'You can’t undo claims, answers, final checks, or proof because an agent has continued the work.',
    'If there’s no Undo for a new item, you can move it to Trash.',
  ])
  expect(whyNotUndone([line('canvas.new'), line('note.add'), line('look.add'), line('font.add')])).toEqual([
    'If there’s no Undo for a new item, you can move it to Trash.',
  ])
  expect(whyNotUndone([line('account.add'), line('account.remove'), line('hooks.add'), line('hooks.take_away')])).toEqual([
    'You can’t undo adding an account. Remove it in AI accounts.',
    'You can’t undo removing an account. Add it again in AI accounts.',
    'Activity updates use hooks stored in another program’s settings. You can’t undo those changes here. Go to Settings > AI accounts > Activity from each program to add or remove hooks.',
  ])
  expect(whyNotUndone([line('folder.name'), line('folders.ask')])).toEqual([
    'You can’t undo a folder decision. Change your answer for that folder instead.',
    'Change this setting in Settings > Permissions > Folders that name an agent.',
  ])
  expect(whyNotUndone([line('issue.priority', { can_undo: true }), line('claim.start', { undone: true })])).toEqual([])
})

test('a check that waits can be undone once its issue is back', () => {
  const why = 'TST-14 is in Trash.'
  const cameAlong = 'This was part of another change. Undo that change to undo both.'
  expect(whyNotUndone([
    line('check.pass', { why_not: why, undo_reason: 'check_in_trash' }),
    line('claim.end', { why_not: cameAlong, undo_reason: 'came_along' }),
    line('comment.add', { why_not: cameAlong, undo_reason: 'came_along' }),
    line('check.wait', { why_not: why, undo_reason: 'check_in_trash' }),
  ])).toEqual([why])
  expect(whyNotUndone([line('comment.trash', { why_not: why, undo_reason: 'check_in_trash' }), line('comment.put_back', { why_not: why, undo_reason: 'check_in_trash' })])).toEqual([why])
  expect(whyNotUndone([
    line('check.pass', { can_undo: true }),
    line('claim.end', { why_not: cameAlong, undo_reason: 'came_along' }),
    line('comment.add', { why_not: cameAlong, undo_reason: 'came_along' }),
  ])).toEqual([])
})

test('deciding, imported and emptied checks each give only their true reason', () => {
  const checked = "A check can't be undone, because an agent has already acted on it. Give the issue another status instead."
  const claimed = "A claim can't be undone, because an agent has already acted on it. End the claim instead."
  const imported = "An import can't be undone. Check the original and make another copy."
  const removed = "This can't be undone, because what it was about was permanently removed."
  const wentOn = 'You can’t undo claims, answers, final checks, or proof because an agent has continued the work.'
  expect(whyNotUndone([line('check.pass', { why_not: checked }), line('check.fail', { why_not: checked }), line('claim.start', { why_not: claimed })])).toEqual([wentOn])
  expect(whyNotUndone([line('check.pass', { imported: true, why_not: imported })])).toEqual([
    'An import can’t be undone. Check the original and make another copy.',
  ])
  expect(whyNotUndone([line('check.pass', { why_not: removed, undo_reason: 'removed' }), line('comment.trash', { why_not: removed, undo_reason: 'removed' })])).toEqual([
    'Emptying Trash is permanent. You can’t undo it.',
  ])
})

/** What the core writes down for itself, and nobody looks for in a history. */
const bookkeeping = [
  'ask.told', 'backup.told', 'board.renumber', 'claim.ask_handoff', 'claim.told', 'session.clear', 'session.lapse',
  'session.run', 'session.run_end', 'session.take_over', 'session.watch', 'trash.finished',
]
/** Between quotes in the core and two words with a dot, but no kind of event: as in the core's
    own test, `crates/core/tests/changes.rs`. The last five are names of values that are kept. */
const noKinds = ['a.b', 's.kind', 'cs.kind', 'projects.id', 'pass.step', 'welcome.step', 'backup.second_copied', 'backup.read_parts', 'backup.doubted', 'backup.mending']

/** Every kind of event that the core writes, by its sources, found as the core's own test finds
    them: everything between quotes that is two words with a dot between them. */
function kindsOfTheCore(): string[] {
  const sources = join(import.meta.dirname, '../../../../crates/core/src')
  const found = new Set<string>()
  for (const name of readdirSync(sources)) {
    // These two only read events, and the tests are no part of the core.
    if (!name.endsWith('.rs') || name === 'changes.rs' || name === 'history.rs' || name.endsWith('_tests.rs')) continue
    for (const quoted of readFileSync(join(sources, name), 'utf8').split('"')) {
      if (/^[a-z_]+\.[a-z_]+$/.test(quoted) && !/\.(?:db|rs|lock|txt)$/.test(quoted)) found.add(quoted)
    }
  }
  return [...found].filter((kind) => !noKinds.includes(kind)).sort()
}

test('every kind of event that the core writes has words, or is bookkeeping', () => {
  const kinds = kindsOfTheCore()
  // As many as there were when this was written, so that it can't pass by finding none.
  expect(kinds.length).toBeGreaterThanOrEqual(39)
  expect(kinds).toEqual(expect.arrayContaining(['issue.label', 'issue.flag', 'issue.stuck', 'status.rename']))
  const without = kinds.filter((what) => says(what, { after: 'X' }) === 'agent-a changed something' && !bookkeeping.includes(what))
  // A new kind needs its words in past.ts, or a place among the bookkeeping here.
  expect(without).toEqual([])
})
