import { expect, test, vi } from 'vitest'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { anywhere, arrange, canDo, lineOfIssue, marksFirst, mayChoose, onIssue, onSeveral, stillTrue, type LastChange, type Line, type OnIssue } from './commands.tsx'

const row = (id: string, title: string, more: Partial<IssueRow> = {}): IssueRow => ({
  id, team: 'TST', title, status: 11, status_kind: 'progress', priority: 3, type: null, area: null, project: 1, parent: null,
  labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [], pulls_in_all: 0, due_on: null,
  order: 1, outside: false, created_at: 0, updated_at: 0, created_by: 'owner', finished_at: null, ...more,
})
const claim = (crew: string) => ({ crew, kind: 'work', since: 0, last_heard: 0, running_quiet: false, ends_at: 0 })
const claimed = row('TST-14', 'Two agents can’t claim the same issue', { claim: claim('agent-a') })
const ids = (sections: readonly { lines: readonly Line[] }[]) => sections.flatMap(({ lines }) => lines.map(({ id }) => id))
const words = (sections: readonly { lines: readonly Line[] }[]) =>
  sections.flatMap(({ lines }) => lines.map(({ command, issue }) => command?.words ?? issue?.id))
const all = (did: (does: OnIssue) => void = () => undefined, issue = claimed, off?: string) => [onIssue(issue, [], did, off), ...anywhere(() => undefined, { event: 7, words: 'TST-21, status: To do → In progress' }, off)]

test('a line says whose claim ends and which way the flag goes, and hands on just that', () => {
  const did = vi.fn<(does: OnIssue) => void>()
  const { commands } = onIssue(claimed, [], did)
  const end = commands.find(({ words }) => words === 'End agent-a’s claim')
  expect(end?.id).toBe('end-claim by agent-a of TST-14')
  end?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'end-claim', issue: 'TST-14', whose: 'agent-a' })

  const on = commands.find(({ words }) => words === 'Put your flag on it')
  expect(on?.id).toBe('flag on of TST-14')
  on?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'flag', issue: 'TST-14', on: true })
  const off = onIssue({ ...claimed, flags: ['flagged'] }, [], did).commands.find(({ words }) => words === 'Take your flag off')
  expect(off?.id).toBe('flag off of TST-14')
  off?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'flag', issue: 'TST-14', on: false })
  // Nobody has it: there is no claim to end.
  expect(onIssue(row('TST-35', 'Compare both sides'), [], did).commands.map(({ words }) => words)).not.toContain('End agent-a’s claim')

  const trash = commands.find(({ words }) => words === 'Put it in the trash…')
  trash?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'trash', issue: 'TST-14' })
  commands.find(({ words }) => words === 'Copy as Markdown')?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'copy', issue: 'TST-14' })
})

test('what changes something at once says so, and what only opens a choice doesn’t', () => {
  const changing = all().flatMap(({ commands }) => commands).filter(({ changes }) => changes).map(({ words }) => words)
  expect(changing).toEqual(['End agent-a’s claim', 'Put your flag on it', 'Put it in the trash…', 'Undo the last change'])
})

test('while the server is away, everything that changes an issue is off, and the rest isn’t', () => {
  const away = all(undefined, claimed, 'Not now').flatMap(({ commands }) => commands)
  expect(away.filter(({ off }) => off === undefined).map(({ words }) => words)).toEqual([
    'Show the history', 'Copy as Markdown', 'Copy a name for its branch', 'New issue', 'Search everything', 'Waiting on you', 'Inbox', 'My issues', 'All issues', 'Crew and accounts', 'Trash',
  ])
})

test('once the menu is open, a line that means something else by now is gone, and no new one comes', () => {
  const opened = all()
  const same = stillTrue(opened, all(undefined, claimed, 'Not now'))
  expect(ids(arrange(same, [], ''))).toEqual(ids(arrange(opened, [], '')))
  // What is so now counts, such as that the server is away.
  expect(same[0]?.commands[0]?.off).toBe('Not now')

  // agent-b has it now, and the owner's flag is on it.
  const other = stillTrue(opened, all(undefined, { ...claimed, claim: claim('agent-b'), flags: ['flagged'] }))
  const left = other.flatMap(({ commands }) => commands.map(({ words }) => words))
  expect(left).not.toContain('End agent-a’s claim')
  expect(left).not.toContain('End agent-b’s claim')
  expect(left).not.toContain('Put your flag on it')
  expect(left).not.toContain('Take your flag off')
  expect(left).toContain('Put it in the trash…')

  // The page shows another issue now: nothing about an issue is left.
  const next = stillTrue(opened, all(undefined, row('TST-99', 'Another one')))
  expect(arrange(next, [], '').map(({ title }) => title)).toEqual(['Anywhere', 'Go to'])
})

test('“Undo the last change” says which one, takes back only that, and goes when a newer one comes', () => {
  const did = vi.fn()
  const undoOf = (last: LastChange | null, off?: string) => {
    const undo = anywhere(did, last, off).flatMap(({ commands }) => commands).find(({ words }) => words === 'Undo the last change')
    if (!undo) throw new Error('The line is missing.')
    return undo
  }
  const first = undoOf({ event: 7, words: 'TST-21, status', values: ['To do', 'In progress'] })
  expect(first).toMatchObject({ note: 'TST-21, status: To do → In progress', changes: true, off: undefined, caps: ['⌘', 'Z'] })
  first.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'undo', event: 7 })
  const last: LastChange = { event: 8, words: 'TST-14, title', values: ['One', 'Two'] }
  expect(words(arrange(stillTrue(anywhere(did, { ...last, event: 7 }), anywhere(did, last)), [], 'undo'))).toEqual([])
  expect(words(arrange(stillTrue(anywhere(did, last), anywhere(did, last)), [], 'undo'))).toEqual(['Undo the last change'])
  // It wasn't known yet when the menu opened.
  expect(words(arrange(stillTrue(anywhere(did, null), anywhere(did, last)), [], 'undo'))).toEqual(['Undo the last change'])
  // Each side is shortened by itself, or a long old title would push the new one out of sight.
  const long = undoOf({ event: 9, words: 'TST-14, title', values: ['Old one. '.repeat(30), `New one. ${'🐑'.repeat(80)}`] }).note as string
  expect(long).toMatch(/^TST-14, title: Old one\. [^→]*… → New one\. 🐑+…$/u)
  expect(Array.from(long).length).toBeLessThanOrEqual(15 + 60 + 3 + 60)
  // Some changes have no two values.
  expect(undoOf({ event: 10, words: 'TST-14, put in the trash' }).note).toBe('TST-14, put in the trash')
  // There is none.
  expect(undoOf(null).off).toBe('There is nothing to undo')
  expect(undoOf(null, 'Not now').off).toBe('Not now')
})

test('what begins with the typed words stands first, whatever it is', () => {
  // The place, and not what puts an issue there.
  expect(words(arrange(all(), [], 'trash'))).toEqual(['Trash', 'Put it in the trash…'])
  expect(marksFirst(arrange(all(), [], 'trash'))).toBe(true)
  // An issue too, once it is found.
  const found = [row('TST-21', 'Bring issues over'), row('TST-7', 'Change the way that claims end')]
  expect(words(arrange(all(), found, 'change the')).slice(0, 5)).toEqual(['Change the status', 'Change the priority', 'Change the project', 'Change the owner', 'TST-7'])
  expect(words(arrange(all(), found, 'tst-2'))).toEqual(['TST-21', 'TST-7'])
  // Without anything typed there are no issues, and the order is as it was given.
  expect(arrange(all(), found, '').map(({ title }) => title)).toEqual(['TST-14, Two agents can’t claim the same issue', 'Anywhere', 'Go to'])
  // What to do if it isn't there stands last, also if it begins with the same word.
  const more = [{ id: 'search-everything', words: 'Search everything for “search”', icon: 'search' as const, onDo: () => undefined }]
  expect(words(arrange(all(), [], 'search', more))).toEqual(['Search everything', 'Search everything for “search”'])
  expect(arrange(all(), [row('TST-21', 'Bring issues over')], 'bring', more).map(({ title }) => title)).toEqual(['Begins with what you typed', 'Not there?'])
})

test('typing never marks a line that changes something at once', () => {
  for (const typed of ['claim', 'end', 'put', 'undo', 'flag', 'take']) {
    const sections = arrange(all(undefined, { ...claimed, flags: typed === 'take' ? ['flagged'] : [] }), [], typed)
    expect(sections[0]?.lines[0]?.command?.changes, typed).toBe(true)
    expect(marksFirst(sections), typed).toBe(false)
  }
  // When it opens, the first line only opens a choice.
  expect(marksFirst(arrange(all(), [], ''))).toBe(true)
  expect(marksFirst([])).toBe(false)
})

test('Enter does the marked line only, and one that changes something only after somebody went to it', () => {
  const [status, , , , , end] = arrange(all(), [], '')[0]?.lines ?? []
  const issue: Line = { id: lineOfIssue('TST-21'), issue: row('TST-21', 'Bring issues over') }
  if (!status || !end) throw new Error('The lines are missing.')
  expect(end.command?.words).toBe('End agent-a’s claim')
  const enter = { byPointer: false, isMarked: true, wentTo: undefined }
  expect(mayChoose(status, enter)).toBe(true)
  expect(mayChoose(issue, enter)).toBe(true)
  expect(mayChoose(end, enter)).toBe(false)
  expect(mayChoose(end, { ...enter, wentTo: end.id })).toBe(true)
  // Somebody went to another line, and this one is marked all the same.
  expect(mayChoose(end, { ...enter, wentTo: status.id })).toBe(false)
  // A line that isn't marked is never what Enter does.
  expect(mayChoose(status, { ...enter, isMarked: false, wentTo: status.id })).toBe(false)
  // A press of the pointer was aimed.
  expect(mayChoose(end, { byPointer: true, isMarked: false, wentTo: undefined })).toBe(true)
  // A line that is off does nothing, however it is chosen.
  const [off] = arrange(all(undefined, claimed, 'Not now'), [], '')[0]?.lines ?? []
  expect(off?.command?.off).toBe('Not now')
  expect([canDo(off), canDo(status), canDo(issue), canDo(undefined)]).toEqual([false, true, true, false])
})

test('for several selected issues it offers what their bar offers, and says who is asked about', () => {
  const rows = [claimed, row('TST-21', 'Bring issues over', { claim: claim('agent-b') }), row('TST-35', 'Compare both sides')]
  const did = vi.fn<(what: string, ids: string[]) => void>()
  const group = onSeveral(rows, did)
  expect(group.title).toBe('3 issues selected: TST-14, TST-21 and TST-35')
  expect(group.commands.map(({ words }) => words)).toEqual([
    'Change the status', 'Change the priority', 'Add a label', 'Change the project', 'Change the owner',
    'Put them in the trash', 'Move them to another team…', 'Put your flag on them', 'Copy as Markdown', 'Select none',
  ])
  const trash = group.commands.find(({ words }) => words === 'Put them in the trash')
  expect(trash?.note).toBe('agent-a has TST-14 and agent-b has TST-21. You’re asked before a claim ends.')
  // The bar asks, so the line itself changes nothing yet. Only the flag does.
  expect(group.commands.filter(({ changes }) => changes).map(({ words }) => words)).toEqual(['Put your flag on them'])
  trash?.onDo()
  expect(did).toHaveBeenLastCalledWith('trash', ['TST-14', 'TST-21', 'TST-35'])
  group.commands[2]?.onDo()
  expect(did).toHaveBeenLastCalledWith('labels', ['TST-14', 'TST-21', 'TST-35'])
  expect(group.commands[0]?.caps).toEqual(['S'])

  // Other issues are other lines: they go when the selection changes while the menu is open.
  const fewer = onSeveral(rows.slice(1), did)
  expect(stillTrue([group], [fewer])[0]?.commands).toEqual([])
  expect(onSeveral([row('TST-35', 'Compare both sides')], did).commands.find(({ words }) => words === 'Put it in the trash')?.note).toBe('You’re asked first.')
  // All of them have the flag: offers taking it off. Only some have it: puts it on first.
  const allFlagged = onSeveral([row('TST-35', 'Compare', { flags: ['flagged'] })], did)
  const takeOff = allFlagged.commands.find(({ words }) => words === 'Take your flag off')
  expect(takeOff?.off).toBeUndefined()
  takeOff?.onDo()
  expect(did).toHaveBeenLastCalledWith('flag-off', ['TST-35'])
  // When the flag changes while the menu is open, the old line goes away.
  expect(stillTrue([allFlagged], [onSeveral([row('TST-35', 'Compare')], did)])[0]?.commands.map(({ words }) => words)).not.toContain('Take your flag off')
  const mixed = onSeveral([row('TST-35', 'Compare', { flags: ['flagged'] }), row('TST-36', 'Other')], did)
  expect(mixed.commands.find(({ words }) => words === 'Put your flag on them')?.off).toBeUndefined()
  expect(onSeveral(rows, did, 'Not now').commands.filter(({ off }) => off === undefined).map(({ words }) => words)).toEqual(['Copy as Markdown', 'Select none'])
})
