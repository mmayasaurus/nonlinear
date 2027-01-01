import { expect, test, vi } from 'vitest'
import { articles } from '../../guide/articles.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { findArticles } from '../guide/search.ts'
import { anywhere, anywhereAmong, arrange, canDo, fromTheGuide, lineOfIssue, marksFirst, mayChoose, onIssue, onSeveral, stillTrue, type LastChange, type Line, type OnIssue } from './commands.tsx'

const row = (id: string, title: string, more: Partial<IssueRow> = {}): IssueRow => ({
  id, team: 'TST', title, status: 11, status_kind: 'progress', priority: 3, type: null, area: null, project: 1, parent: null,
  labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [], pulls_in_all: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null,
  order: 1, outside: false, created_at: 0, status_since: 0, updated_at: 0, created_by: 'owner', finished_at: null, ...more,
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

  const on = commands.find(({ words }) => words === 'Flag issue')
  expect(on?.id).toBe('flag on of TST-14')
  on?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'flag', issue: 'TST-14', on: true })
  const off = onIssue({ ...claimed, flags: ['flagged'] }, [], did).commands.find(({ words }) => words === 'Remove flag')
  expect(off?.id).toBe('flag off of TST-14')
  off?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'flag', issue: 'TST-14', on: false })
  // Nobody has it: there is no claim to end.
  expect(onIssue(row('TST-35', 'Compare both sides'), [], did).commands.map(({ words }) => words)).not.toContain('End agent-a’s claim')

  const trash = commands.find(({ words }) => words === 'Move to Trash…')
  trash?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'trash', issue: 'TST-14' })
  commands.find(({ words }) => words === 'Copy as Markdown')?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'copy', issue: 'TST-14' })
})

test('what changes something at once says so, and what only opens a choice doesn’t', () => {
  const changing = all().flatMap(({ commands }) => commands).filter(({ changes }) => changes).map(({ words }) => words)
  expect(changing).toEqual(['End agent-a’s claim', 'Flag issue', 'Move to Trash…', 'Undo last change'])
})

test('while the server is away, everything that changes an issue is off, and the rest isn’t', () => {
  const away = all(undefined, claimed, 'Not now').flatMap(({ commands }) => commands)
  expect(away.filter(({ off }) => off === undefined).map(({ words }) => words)).toEqual([
    'Show history', 'Copy link', 'Copy issue ID', 'Copy as Markdown', 'Copy branch name', 'New issue', 'Search everything', 'Open guide for this screen', 'Waiting on you', 'Inbox', 'My issues', 'All issues', 'Crew and accounts', 'Trash',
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
  expect(left).not.toContain('Flag issue')
  expect(left).not.toContain('Remove flag')
  expect(left).toContain('Move to Trash…')

  // The page shows another issue now: nothing about an issue is left.
  const next = stillTrue(opened, all(undefined, row('TST-99', 'Another one')))
  expect(arrange(next, [], '').map(({ title }) => title)).toEqual(['Anywhere', 'Go to'])
})

test('“Undo last change” says which one, takes back only that, and goes when a newer one comes', () => {
  const did = vi.fn()
  const undoOf = (last: LastChange | null, off?: string) => {
    const undo = anywhere(did, last, off).flatMap(({ commands }) => commands).find(({ words }) => words === 'Undo last change')
    if (!undo) throw new Error('The line is missing.')
    return undo
  }
  const first = undoOf({ event: 7, words: 'TST-21, status', values: ['To do', 'In progress'] })
  expect(first).toMatchObject({ note: 'TST-21, status: To do → In progress', changes: true, off: undefined, caps: ['⌘', 'Z'] })
  first.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'undo', event: 7 })
  const last: LastChange = { event: 8, words: 'TST-14, title', values: ['One', 'Two'] }
  expect(words(arrange(stillTrue(anywhere(did, { ...last, event: 7 }), anywhere(did, last)), [], 'undo'))).toEqual([])
  expect(words(arrange(stillTrue(anywhere(did, last), anywhere(did, last)), [], 'undo'))).toEqual(['Undo last change'])
  // It wasn't known yet when the menu opened.
  expect(words(arrange(stillTrue(anywhere(did, null), anywhere(did, last)), [], 'undo'))).toEqual(['Undo last change'])
  // Each side is shortened by itself, or a long old title would push the new one out of sight.
  const long = undoOf({ event: 9, words: 'TST-14, title', values: ['Old one. '.repeat(30), `New one. ${'🐑'.repeat(80)}`] }).note as string
  expect(long).toMatch(/^TST-14, title: Old one\. [^→]*… → New one\. 🐑+…$/u)
  expect(Array.from(long).length).toBeLessThanOrEqual(15 + 60 + 3 + 60)
  // Some changes have no two values.
  expect(undoOf({ event: 10, words: 'TST-14, put in the trash' }).note).toBe('TST-14, put in the trash')
  // There is none.
  expect(undoOf(null).off).toBe('Nothing to undo')
  expect(undoOf(null, 'Not now').off).toBe('Not now')
})

test('new work can be paused from anywhere, and that opens a choice', () => {
  const did = vi.fn()
  const pauseOf = (off?: string) => anywhere(did, null, off).flatMap(({ commands }) => commands).find(({ words }) => words === 'Pause new work…')
  expect(pauseOf()?.changes).toBeUndefined()
  expect(pauseOf()?.caps).toBeUndefined()
  pauseOf()?.onDo()
  expect(did).toHaveBeenLastCalledWith({ what: 'pause' })
  expect(pauseOf('Not now')?.off).toBe('Not now')
})

test('what begins with the typed words stands first, whatever it is', () => {
  // The place, and not what puts an issue there.
  expect(words(arrange(all(), [], 'trash'))).toEqual(['Trash', 'Move to Trash…'])
  expect(marksFirst(arrange(all(), [], 'trash'))).toBe(true)
  // An issue too, once it is found.
  const found = [row('TST-21', 'Bring issues over'), row('TST-7', 'Change the way that claims end')]
  expect(words(arrange(all(), found, 'change the')).slice(0, 5)).toEqual(['TST-7', 'Change status', 'Change priority', 'Change project', 'Change owner'])
  expect(words(arrange(all(), found, 'tst-2'))).toEqual(['TST-21', 'TST-7'])
  const places = anywhereAmong({ makes: [], places: [{ name: 'Cloth', address: '/project/1', icon: 'folder', onlyTyped: true }] }, vi.fn(), null)
  expect(words(arrange(places, [], ''))).not.toContain('Cloth')
  expect(words(arrange(stillTrue(places, places), [], 'clot'))).toEqual(['Cloth'])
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
  const lines = arrange(all(), [], '')[0]?.lines ?? []
  const [status] = lines
  const end = lines.find(({ command }) => command?.words === 'End agent-a’s claim')
  const issue: Line = { id: lineOfIssue('TST-21'), issue: row('TST-21', 'Bring issues over') }
  if (!status || !end) throw new Error('The lines are missing.')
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
    'Change status', 'Change priority', 'Add a label', 'Change project', 'Change owner',
    'Set milestone…', 'Set start date…', 'Set due date…', 'Move to Trash…', 'Move to another team…', 'Flag selected issues', 'Copy as Markdown', 'Deselect all',
  ])
  const trash = group.commands.find(({ words }) => words === 'Move to Trash…')
  expect(trash?.note).toBe('agent-a has TST-14 and agent-b has TST-21. You’re asked before a claim ends.')
  // The bar asks, so the line itself changes nothing yet. Only the flag does.
  expect(group.commands.filter(({ changes }) => changes).map(({ words }) => words)).toEqual(['Flag selected issues'])
  trash?.onDo()
  expect(did).toHaveBeenLastCalledWith('trash', ['TST-14', 'TST-21', 'TST-35'])
  group.commands[2]?.onDo()
  expect(did).toHaveBeenLastCalledWith('labels', ['TST-14', 'TST-21', 'TST-35'])
  expect(group.commands[0]?.caps).toEqual(['S'])

  // Other issues are other lines: they go when the selection changes while the menu is open.
  const fewer = onSeveral(rows.slice(1), did)
  expect(stillTrue([group], [fewer])[0]?.commands).toEqual([])
  expect(onSeveral([row('TST-35', 'Compare both sides')], did).commands.find(({ words }) => words === 'Move to Trash…')?.note).toBe('You’re asked first.')
  // All of them have the flag: offers taking it off. Only some have it: puts it on first.
  const allFlagged = onSeveral([row('TST-35', 'Compare', { flags: ['flagged'] })], did)
  const takeOff = allFlagged.commands.find(({ words }) => words === 'Remove flag')
  expect(takeOff?.off).toBeUndefined()
  takeOff?.onDo()
  expect(did).toHaveBeenLastCalledWith('flag-off', ['TST-35'])
  // When the flag changes while the menu is open, the old line goes away.
  expect(stillTrue([allFlagged], [onSeveral([row('TST-35', 'Compare')], did)])[0]?.commands.map(({ words }) => words)).not.toContain('Remove flag')
  const mixed = onSeveral([row('TST-35', 'Compare', { flags: ['flagged'] }), row('TST-36', 'Other')], did)
  expect(mixed.commands.find(({ words }) => words === 'Flag selected issues')?.off).toBeUndefined()
  expect(onSeveral(rows, did, 'Not now').commands.filter(({ off }) => off === undefined).map(({ words }) => words)).toEqual(['Copy as Markdown', 'Deselect all'])
})

test('the guide is always in Anywhere, and “From the guide” stands last and opens its article', () => {
  const did = vi.fn()
  const [group] = anywhereAmong({ makes: [], places: [] }, did, null)
  expect(group?.commands.map(({ words }) => words)).toEqual(['Pause new work…', 'Stop everything…', 'Undo last change', 'Open guide for this screen'])
  const open = group?.commands.find(({ id }) => id === 'guide')
  expect(open).toMatchObject({ words: 'Open guide for this screen', caps: ['⌘', '?'] })
  expect(open?.off).toBeUndefined()
  open?.onDo()
  expect(did).toHaveBeenCalledWith({ what: 'guide' })

  const openArticle = vi.fn()
  const hits = findArticles(articles, 'claim', { inBody: false })
  const guide = fromTheGuide(hits, openArticle)
  const more = [{ id: 'search-everything', words: 'Search everything for “claim”', icon: 'search' as const, onDo: () => undefined }]
  const sections = arrange(all(), [], 'claim', more, guide)
  expect(sections.at(-1)?.title).toBe('From the guide')
  // Guide hits never jump ahead of the screen’s own commands, so a changing command stays unmarked.
  expect(marksFirst(sections)).toBe(false)
  sections.at(-1)?.lines[0]?.command?.onDo()
  expect(openArticle).toHaveBeenCalledWith('claims')
  const [elsewhere] = fromTheGuide([{ article: { id: 'cycles', title: 'Cycles' }, otherName: true, why: 'Called “sprint” in other apps', summary: 'A short stretch.' }], openArticle)
  expect(elsewhere?.right).toBe('Called “sprint” in other apps')
  expect(elsewhere?.note).toBeUndefined()
  // The menu scrolls through all the articles that match.
  const many = Array.from({ length: 6 }, (_, i) => ({ article: { id: `art-${String(i)}`, title: `Article ${String(i)}` }, why: 'In the title' }))
  expect(fromTheGuide(many, openArticle)).toHaveLength(many.length)
})

test('an onlyEmpty group such as Lately stands first when nothing is typed, deduplicates Go to, and hides once typing begins', () => {
  const base = anywhereAmong(
    { makes: [], places: [{ name: 'Drafts', address: '/drafts', icon: 'text' }, { name: 'Waiting on you', address: '/waiting', icon: 'waiting' }] },
    () => undefined,
    null,
  )
  const lately = {
    title: 'Lately',
    onlyEmpty: true as const,
    commands: [{ id: 'lately /drafts', words: 'Drafts', icon: 'text' as const, replaces: 'go to /drafts', onDo: () => undefined }],
  }
  const groups = [lately, ...base]
  const empty = arrange(groups, [], '')
  expect(empty.map(({ title }) => title)).toEqual(['Lately', 'Anywhere', 'Go to'])
  expect(words(empty).filter((one) => one === 'Drafts')).toHaveLength(1)
  expect(marksFirst(empty)).toBe(true)

  // Typing hides Lately, while Go to still provides Drafts from `opened`.
  const typed = arrange(stillTrue(groups, groups), [], 'draft')
  expect(typed.map(({ title }) => title)).toEqual(['Begins with what you typed'])
  expect(words(typed)).toEqual(['Drafts'])
})
