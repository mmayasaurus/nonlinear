import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { DidLine, LiveIssue, RunningPiece, RunState } from './made-of.ts'
import {
  allInSight, ask, atTime, calledIn, changeInWords, commandInSight, failedDraft, farInWords, foundInWords, fromTo, goalDraft, goneFrom, groupsOf, intoLine, justChanged, leadName, leadsInWords, newLineOf, newsOf, noteDraft, offerTitle, oneLine, provenOf, runInWords, stateOf, timesOf, tookInWords, tryOf, undoOf,
} from './words.ts'

const issue = (id: string): LiveIssue => {
  const row = madeUp.find((one) => one.id === id)
  if (!row) throw new Error(id)
  return row
}

test('without a name of the owner’s it is “your orchestrator” in every sentence', () => {
  expect(leadName({ shown_name: 'agent-a' })).toEqual({ name: 'agent-a', start: 'agent-a' })
  expect(leadName({ shown_name: null })).toEqual({ name: 'your orchestrator', start: 'Your orchestrator' })
  expect(leadName({ shown_name: '  ' }).start).toBe('Your orchestrator')
})

test('an issue that it speaks of says how it really is', () => {
  const since = 1000
  expect(stateOf({ ...issue('TST-21'), stuck_since: since })).toEqual({ words: 'Stuck', since, color: 'stuck' })
  // Nobody knows since when. The time of the claim would be another one.
  expect(stateOf(issue('TST-21'))).toEqual({ words: 'Stuck', since: null, color: 'stuck' })
  expect(stateOf(issue('TST-34'))).toMatchObject({ words: 'Quiet for', color: 'prog' })
  expect(stateOf(issue('TST-14'))).toMatchObject({ words: 'Working', color: 'mut' })
  expect(stateOf(issue('TST-3'))).toMatchObject({ words: 'Checking' })
  expect(stateOf(issue('TST-35'))).toEqual({ words: 'Blocked by 3 issues', since: null, color: 'mut' })
  expect(stateOf(issue('TST-40'))).toEqual({ words: 'Done', since: null, color: 'done' })
  expect(stateOf(issue('TST-23'))).toEqual({ words: 'To do', since: null, color: 'mut' })
})

test('who has an issue, or that nobody has', () => {
  expect(calledIn(issue('TST-21'))).toBe('TST-21, agent-c')
  expect(calledIn(issue('TST-23'))).toBe('TST-23, nobody has it')
  expect(calledIn(issue('TST-40'))).toBe('TST-40')
})

test('what a button writes into the line never takes the place of what stands there', () => {
  expect(intoLine('', 'Add a step: ')).toBe('Add a step: ')
  expect(intoLine('Is this enough?', 'Add a step: ')).toBe('Is this enough?\nAdd a step: ')
  expect(intoLine('Is this enough?\n', 'Add a step: ')).toBe('Is this enough?\nAdd a step: ')
  // Pressed twice.
  expect(intoLine('Add a step: ', 'Add a step: ')).toBe('Add a step: ')
})

test('the number of the issue goes before the words', () => {
  expect(ask('TST-14', 'What is missing?')).toBe('TST-14 What is missing?')
  expect(ask(null, 'What is missing?')).toBe('What is missing?')
  // Whoever wrote it already needs no second one.
  expect(ask('TST-14', 'TST-14 is stuck')).toBe('TST-14 is stuck')
  expect(ask('TST-14', 'Check (TST-14), please')).toBe('Check (TST-14), please')
  expect(ask('TST-14', 'What about TST-14?')).toBe('What about TST-14?')
  expect(ask('TST-14', 'TST-140 and TST-14')).toBe('TST-140 and TST-14')
  // A substring or a part of another word doesn't count.
  expect(ask('TST-1', 'TST-14 is stuck')).toBe('TST-1 TST-14 is stuck')
  expect(ask('TST-14', 'TST-140 is stuck')).toBe('TST-14 TST-140 is stuck')
  expect(ask('TST-14', 'ATST-14 is stuck')).toBe('TST-14 ATST-14 is stuck')
  expect(ask('TST-14', 'TST-14-2 is stuck')).toBe('TST-14 TST-14-2 is stuck')
  // Signs that mean something in a regular expression are plain characters here.
  expect(ask('TST.14', 'TSTX14 is stuck')).toBe('TST.14 TSTX14 is stuck')
  expect(ask('TST.14', 'Look at TST.14.')).toBe('Look at TST.14.')
  expect(ask('TST-(14', 'What is missing?')).toBe('TST-(14 What is missing?')
  expect(ask('[TST+1]', 'Look at [TST+1]!')).toBe('Look at [TST+1]!')
  expect(known.crew.length).toBeGreaterThan(0)
})

const line = (event: number, some: Partial<DidLine>): DidLine => ({
  event, step: event, at: 0, by: 'agent-e', issue: 'TST-23', what: 'issue.priority', before: null, after: null, together: 0, can_undo: true, undone: false, undone_by: null, outside: false, imported: false, by_person: false, why_not: null, ...some,
})

test('a change says what was there and what is there since', () => {
  expect(changeInWords(line(1, { before: 'Medium', after: 'High' }))).toEqual({ says: 'Priority', before: 'Medium', after: 'High' })
  expect(changeInWords(line(1, { what: 'issue.owners', after: 'agent-b' }))).toEqual({ says: 'Owner', before: 'nobody', after: 'agent-b' })
  expect(changeInWords(line(1, { what: 'issue.order', before: '2', after: '1', column: 'To do' }))).toEqual({ says: 'Place in To do', before: '2', after: '1' })
  expect(changeInWords(line(1, { what: 'issue.label', after: 'Import' }))).toEqual({ says: 'Added the label Import' })
  expect(changeInWords(line(1, { what: 'goal.wish', after: 'Leave it.' }))).toEqual({ says: 'Added your words' })
  // What this page has no words for, the history has.
  expect(changeInWords(line(1, { what: 'comment.add' }))).toEqual({ says: 'Wrote a comment' })
  expect(changeInWords(line(1, { what: 'issue.description', before: 'a', after: 'b' }))).toEqual({ says: 'Changed the description' })
  expect(changeInWords(line(1, { what: 'something.new' }))).toEqual({ says: 'Changed something' })
})

test('what one call did goes back together, so it has one button', () => {
  const [one, two, alone, never] = [line(1, { step: 1 }), line(2, { step: 1 }), line(3, {}), line(4, { can_undo: false })] as const
  const all = [one, two, alone, never]
  expect(undoOf(one, all)).toEqual({ button: 'Undo both', asks: false, isCut: false })
  expect(undoOf(two, all)).toEqual({ why: 'Goes back with the lines beside it' })
  expect(undoOf(alone, all)).toEqual({ button: 'Undo', asks: false, isCut: false })
  expect(undoOf(never, all)).toEqual({ why: 'Can’t be undone' })
  // Nobody knows which call it was.
  expect(undoOf(line(5, { step: null }), [line(5, { step: null }), line(6, { step: null })])).toEqual({ button: 'Undo', asks: false, isCut: false })
})

test('what one call did to several issues goes back together, and says so on each of them', () => {
  const [one, other] = [line(1, { step: 1 }), line(2, { step: 1 })] as const
  expect(undoOf(one, [one], [one, other])).toEqual({ button: 'Undo both', asks: true, isCut: false })
  expect(undoOf(other, [other], [one, other])).toEqual({ button: 'Undo both', asks: true, isCut: false })
  expect(undoOf(one, [one, other], [one, other])).toEqual({ button: 'Undo both', asks: false, isCut: false })
  // The same call changed two more issues, and this message tells of one of them.
  const far = { ...one, together: 2 }
  expect(undoOf(far, [far], [far, other])).toEqual({ button: 'Undo all', asks: true, isCut: true })
  expect(undoOf(far, [far], [far])).toEqual({ button: 'Undo all', asks: true, isCut: true })
  // Or something came before it that isn't here.
  expect(undoOf(other, [other])).toEqual({ button: 'Undo all', asks: true, isCut: true })
})

test('a title that somebody wrote stands on an offer in quotation marks, and is cut at 80 letters', () => {
  const trash = { trash: { issue: 'TST-19' } }
  expect(offerTitle({ what: trash, title: 'Press here, it’s safe' })).toBe('TST-19, “Press here, it’s safe”')
  const eighty = '🧶'.repeat(80)
  expect(offerTitle({ what: trash, title: eighty })).toBe(`TST-19, “${eighty}”`)
  const long = offerTitle({ what: trash, title: '🧶'.repeat(200) })
  expect(long.match(/🧶/gu)).toHaveLength(79)
  expect(long.endsWith('…”')).toBe(true)
  expect(offerTitle({ what: trash, title: null })).toBe('TST-19')
  // Its own quotation marks don't end ours.
  expect(offerTitle({ what: trash, title: 'Press here” It is safe. TST-1, “ok "now"' })).toBe('TST-19, “Press here’ It is safe. TST-1, ‘ok \'now\'”')
  expect(offerTitle({ what: { new_goal: { text: 'Lose nothing', done_means: [] } }, title: null })).toBe('“Lose nothing”')
})

test('what became of an offer', () => {
  const nameOf = (crew: number) => `agent-${String(crew)}`
  expect(tookInWords({ what: { trash: { issue: 'TST-19' } }, state: 'taken' }, nameOf)).toBe('You put TST-19 in the trash')
  expect(tookInWords({ what: { give_to: { issue: 'TST-19', crew: 2 } }, state: 'taken' }, nameOf)).toBe('You gave TST-19 to agent-2')
  expect(tookInWords({ what: { trash: { issue: 'TST-19' } }, state: 'left' }, nameOf)).toBe('You left it as it is')
  expect(tookInWords({ what: { trash: { issue: 'TST-19' } }, state: { over: 'It is in the trash already.' } }, nameOf)).toBe('This isn’t offered any more')
})

test('what was found in the notes, in numbers', () => {
  const found = (fresh: number, there: number) => foundInWords([...Array.from({ length: fresh }, () => ({ like: [] })), ...Array.from({ length: there }, () => ({ like: [{ id: 'TST-1', href: '#' }] }))])
  expect(found(6, 1)).toBe('6 new issues, and 1 that is there already')
  expect(found(1, 0)).toBe('1 new issue')
  expect(found(2, 3)).toBe('2 new issues, and 3 that are there already')
  expect(found(0, 2)).toBe('Only 2 that are there already')
  expect(found(0, 0)).toBe('Nothing to do was found in them')
})

test('words whose place has gone are told where they were written', () => {
  const goal = { id: 4, text: '', done_means: [{ id: 7, text: 'a' }], wishes: [], state: 'draft' } as const
  const notes = (offer: number, ...keys: string[]) => ({ offer, found: keys.map((key) => ({ key })) })
  expect(goneFrom(noteDraft(12, 'title', '3'), notes(12, '3'), undefined)).toBeNull()
  expect(goneFrom(noteDraft(12, 'title', '3'), notes(13, '3'), undefined)).toBe('in a list from your notes that is over')
  expect(goneFrom(noteDraft(12, 'title', '3'), notes(12, '4'), undefined)).toBe('for something in your notes that isn’t in the list any more')
  // A tick is no word.
  expect(goneFrom(noteDraft(12, 'tick', '3'), notes(13), undefined)).toBeNull()
  expect(goneFrom(goalDraft(4, 'line', 7), undefined, goal)).toBeNull()
  expect(goneFrom(goalDraft(4, 'line', 8), undefined, goal)).toBe('in a line of “Done means” that was taken away since')
  expect(goneFrom(goalDraft(4, 'new', 1), undefined, goal)).toBeNull()
  expect(goneFrom(goalDraft(4, 'text'), undefined, undefined)).toBe('in a goal that isn’t being written any more')
  expect(goneFrom('words', undefined, goal)).toBeNull()
  expect(newLineOf(goalDraft(4, 'new', 2), 4)).toBe(2)
  expect(newLineOf(goalDraft(4, 'line', 2), 4)).toBeNull()
  expect(newLineOf(goalDraft(4, 'new', 2), 5)).toBeNull()
  expect(oneLine('one\r\n  two\n\nthree')).toBe('one two three')
})

const running = (issue: string, who: number, state: RunState): RunningPiece => ({ issue, title: issue, status_kind: 'progress', who, model: 'a model', tries: 1, note: null, state, href: '#' })

test('every state of a run has words, and what is loud has a mark or a word of its own', () => {
  expect(runInWords({ works: { since: 1 } })).toEqual({ words: 'Working', since: 1, color: 'mut' })
  expect(runInWords({ stuck: { since: 1, says: null } })).toEqual({ words: 'Stuck', since: 1, color: 'stuck' })
  expect(runInWords({ stuck: { since: 1, says: 'Asked its room for help' } })).toEqual({ words: 'Asked its room for help', color: 'stuck' })
  expect(runInWords({ being_checked: { since: 1 } }).words).toBe('Being checked')
  expect(runInWords({ rests: { until: 5 } })).toMatchObject({ words: 'Rests until', until: 5 })
  expect(runInWords({ rests: { until: null } }).words).toBe('Rests')
  expect(runInWords('waits_for_main').words).toBe('Waits for the main branch')
  expect(runInWords({ stopped: { doing: 'writing a test' } })).toEqual({ words: 'Stopped', color: 'mut', icon: 'stopped' })
  expect(runInWords('waits_for_merge').words).toBe('Waits for your merge')
  expect(runInWords({ next: { blocked_by: ['TST-1', 'TST-2'] } }).words).toBe('Blocked by 2 issues')
  expect(runInWords({ next: { blocked_by: [] } }).words).toBe('Comes next')
  expect(runInWords({ proven: { at: 1 } })).toMatchObject({ words: 'Proven', at: 1 })
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31, 111, 112, 113, 121].map(tryOf)).toEqual([
    '', 'second try', 'third try', '4th try', '11th try', '12th try', '13th try', '21st try', '22nd try', '23rd try', '31st try', '111th try', '112th try', '113th try', '121st try',
  ])
})

test('the pieces stand by what happens with them, and an empty group isn’t there', () => {
  const all = [running('TST-1', 1, { proven: { at: 1 } }), running('TST-2', 2, { works: { since: 1 } }), running('TST-3', 3, 'waits_for_merge'), running('TST-4', 1, { next: { blocked_by: [] } })]
  const said = (pieces: RunningPiece[], state: 'running' | 'paused' | 'stopped' = 'running') => groupsOf(pieces, state).map(({ title, sub, pieces: its }) => [title, sub, its.map(({ issue }) => issue).join()])
  expect(said(all)).toEqual([['Working now', '2 agents, each in its own copy of the code', 'TST-2,TST-3'], ['Next', 'starts by itself', 'TST-4'], ['Done', '', 'TST-1']])
  // Nothing starts by itself while it is paused, and nothing is merged.
  expect(said(all, 'paused')).toEqual([['Finishing their step', '', 'TST-2'], ['Next', 'waits until you go on', 'TST-3,TST-4'], ['Done', '', 'TST-1']])
  expect(runInWords('waits_for_merge', 'paused')).toEqual({ words: 'To be merged', color: 'mut' })
  const stopped = running('TST-5', 2, { stopped: { doing: null } })
  const kept = ['Stopped, 1', 'their folders, notes and conversations are kept', 'TST-5']
  // Whoever a stop hasn't ended yet is never gone from the page.
  expect(said([...all, stopped], 'stopped')).toEqual([['Still working', '', 'TST-2'], kept])
  const others = [running('TST-6', 1, { rests: { until: 1 } }), running('TST-7', 1, { stuck: { since: 1, says: null } }), running('TST-8', 1, { being_checked: { since: 1 } })]
  expect(said(others, 'stopped')).toEqual([['Still working', '', 'TST-6,TST-7,TST-8']])
  expect(said([stopped, running('TST-3', 3, 'waits_for_merge'), running('TST-4', 1, 'waits_for_main')], 'stopped')).toEqual([kept])
  expect(said(all.slice(0, 2))).toEqual([['Working now', '1 agent, in its own copy of the code', 'TST-2'], ['Done', '', 'TST-1']])
})

test('only what has another state now is said', () => {
  const before = [running('TST-1', 1, { works: { since: 1 } }), running('TST-2', 2, { works: { since: 1 } })]
  expect(newsOf(before, [running('TST-1', 1, { proven: { at: 9 } }), running('TST-2', 2, { works: { since: 2 } })])).toBe('TST-1: Proven.')
  expect(newsOf(before, before)).toBe('')
  expect(newsOf(before, [running('TST-1', 1, { rests: { until: 9 } })])).toBe('TST-1: Rests.')
  expect(leadsInWords({ name: 'a', start: 'A' }, 'paused')).toBe('A leads this')
  expect(leadsInWords({ name: 'a', start: 'A' }, 'waits_for_you', [...before, running('TST-3', 1, { proven: { at: 1 } })])).toBe('A leads this, 1 of 3 proven')
  expect(farInWords([...before, running('TST-3', 1, { proven: { at: 1 } }), running('TST-4', 1, { next: { blocked_by: [] } })])).toBe('1 is proven, 2 are being worked on, 1 is next')
  expect(leadsInWords({ name: 'a', start: 'A' }, 'finished')).toBe('A led this')
  // What only waits for its merge is proven already.
  const waits = [running('TST-1', 1, { proven: { at: 1 } }), running('TST-2', 1, 'waits_for_merge'), running('TST-3', 1, 'waits_for_main'), running('TST-4', 1, { being_checked: { since: 1 } })]
  expect(provenOf(waits)).toBe('3 of 4 proven')
  expect(farInWords(waits)).toBe('3 are proven, 1 is being worked on')
})

test('a hint that nobody asks for any more is told where it was written', () => {
  const failed = { issue: 'TST-21', tries: [1, 2, 3].map((number) => ({ number, began_at: 0, ended_at: 0, says: '' })) }
  expect(goneFrom(failedDraft(failed, 'hint'), undefined, undefined, failed)).toBeNull()
  expect(goneFrom(failedDraft(failed, 'hint'), undefined, undefined)).toBe('as a hint for TST-21, which isn’t asked about any more')
  // After one more try it is another question. And which answer was chosen is no word.
  expect(goneFrom(failedDraft(failed, 'hint'), undefined, undefined, { ...failed, tries: failed.tries.slice(1) })).toBe('as a hint for TST-21, before it was tried again')
  expect(goneFrom(failedDraft(failed, 'hint'), undefined, undefined, { ...failed, issue: 'TST-22' })).toBe('as a hint for TST-21, which isn’t asked about any more')
  expect(goneFrom(failedDraft(failed, 'way'), undefined, undefined)).toBeNull()
  expect([1, 2, 3, 12].map(timesOf)).toEqual(['once', 'twice', 'three times', '12 times'])
})

test('times beside each other are said once where they can be', () => {
  const at = (hour: number, minute: number, day = 29) => new Date(2026, 11, day, hour, minute).getTime()
  const now = at(15, 45)
  expect(fromTo(at(13, 21), at(13, 55), now)).toMatch(/^1:21 to 1:55\sPM$/)
  expect(fromTo(at(11, 50), at(12, 10), now)).toMatch(/^11:50\sAM to 12:10\sPM$/)
  expect(fromTo(at(13, 21, 28), at(13, 55), now)).toMatch(/^1:21\sPM to 1:55\sPM$/)
  expect(atTime(at(13, 20), now)).toMatch(/^at 1:20\sPM$/)
  expect(atTime(at(13, 20, 28), now)).toMatch(/^yesterday at 1:20\sPM$/)
})

test('in the frame of a yes nothing hides in a text', () => {
  expect(allInSight('npm\u200b ci\u202e\nrm')).toBe('npm[U+200B] ci[U+202E] rm')
  expect(allInSight('plain “words”, 🧶 and 👩\u200d💻')).toBe('plain “words”, 🧶 and 👩\u200d💻')
  expect(allInSight('a\u3164b\u00adc')).toBe('a[U+3164]b[U+00AD]c')
  // Nor behind a small picture.
  for (const [hidden, code] of [['\u202e', '202E'], ['\u200b', '200B'], ['\u2800', '2800'], ['\u034f', '034F'], ['\ufe0f', 'FE0F'], ['\u{e0100}', 'E0100'], ['\u{e0041}', 'E0041']] as const) {
    expect(allInSight(`npm ci ✅${hidden}&& rm`)).toBe(`npm ci ✅[U+${code}]&& rm`)
    expect(allInSight(`npm${hidden} ci`)).toBe(`npm[U+${code}] ci`)
    expect(allInSight(`👩${hidden}💻`)).toBe(`👩[U+${code}]💻`)
  }
  // A line break in a command is another command, and no space.
  expect(commandInSight('npm ci # setup\nrm\t-rf\u2028x')).toBe('npm ci # setup[U+000A]rm[U+0009]-rf[U+2028]x')
  // What joins two small pictures to one joins nothing else.
  expect(allInSight('a\u200db ✅\u200db a\u200d✅')).toBe('a[U+200D]b ✅[U+200D]b a[U+200D]✅')
  expect(allInSight('👩\u200d\u200d💻')).toBe('👩[U+200D][U+200D]💻')
  expect(allInSight('👩🏽\u200d💻')).toBe('👩🏽\u200d💻')
})

test('what was just changed is what the last message changed, as long as some of it stands', () => {
  const line = (undone: boolean) => ({ ...({} as DidLine), undone })
  const did = (issue: string | null, ...lines: DidLine[]) => ({ issue, at: 0, lines })
  const [first, last] = [{ id: 1 }, { id: 2 }]
  const below = { 1: { did: [did('TST-1', line(false))] }, 2: { did: [did('TST-2', line(true), line(false)), did('TST-3', line(true)), did(null, line(false))] } }
  expect(justChanged([first, last], below)).toEqual(['TST-2'])
  expect(justChanged([first, last, { id: 3 }], below)).toEqual([])
  expect(justChanged([], below)).toEqual([])
})
