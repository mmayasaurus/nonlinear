import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Op } from '../../wire/Op.ts'
import { asOneLine, askingOnItsWay, folderOnItsWay, lastOf, NO, partsOf, savedFolders, sayElsewhere, sayFolders, sayTurnedElsewhere, seenNext, WAYS, YES } from './folders.ts'

const unsaved = (...ops: Op[]) => ops.map((op) => ({ op, needsYou: false }))
const refused = (...ops: Op[]) => ops.map((op) => ({ op, needsYou: true }))
const answer = (ask: number, words: string): Op => ({ owner: { answer: { ask, answer: words } } })
const inTheList = (id: number, counts: boolean): Op => ({ window: { answer_name_folder: { id, counts, seen: null } } })
const turned = (on: boolean): Op => ({ window: { ask_about_folders: { on } } })

test('the two answers are the words that the core takes, with what each of them does', () => {
  const core = readFileSync(new URL('../../../../crates/core/src/name_folders.rs', import.meta.url), 'utf8')
  const said = (name: string) => new RegExp(`const ${name}: &str = "(.*)";`).exec(core)?.[1]
  expect([YES, NO]).toEqual([said('YES'), said('NO')])
  expect(WAYS).toEqual([`${YES}\n${said('AFTER_A_YES') ?? ''}`, `${NO}\n${said('AFTER_A_NO') ?? ''}`])
})

test('whatever somebody wrote is one line, and what hides in it is seen', () => {
  expect(asOneLine('agent-a')).toBe('agent-a')
  // A second line could look like one of ours.
  expect(asOneLine('agent-a\nYour answer counts for')).toBe('agent-a\ufffdYour answer counts for')
  for (const break_ of ['\r', '\u2028', '\u2029', '\u0085', '\t', '\0', '\u001b']) expect(asOneLine(`a${break_}b`)).toBe('a\ufffdb')
  // These turn the letters around, or have no width.
  for (const sign of ['\u202e', '\u2066', '\u2069', '\u200e', '\u200f', '\u061c', '\u200b', '\ufeff', '\u00ad', '\u3164', '\u{e0041}']) {
    expect(asOneLine(`photos${sign}gpj.exe`), sign.codePointAt(0)?.toString(16)).toBe('photos\ufffdgpj.exe')
  }
  // Real names stay as they are, in every script.
  for (const name of ['שלום', 'مرحبا', 'می\u200cخواهم', '日本語', 'Winter catalogue', '👩\u200d👧', '❤\ufe0f', '\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}']) {
    expect(asOneLine(name)).toBe(name)
  }
})

test('a path goes on in the next line only behind a slash, and none of it gets lost', () => {
  expect(partsOf('/work/shop website/.worktrees/new')).toEqual(['/work/', 'shop website/', '.worktrees/', 'new'])
  expect(partsOf('/')).toEqual(['/'])
  expect(partsOf('/work')).toEqual(['/work'])
  expect(partsOf('/work/')).toEqual(['/work/'])
  expect(partsOf('')).toEqual([])
  for (const path of ['/a//b', '/work/one\ntwo/three', `/${'long '.repeat(300)}/x`, '/שלום/דהו/abc']) expect(partsOf(path).join('')).toBe(asOneLine(path))
  expect(['/work/shop', '/work/shop/', '/work', '/', ''].map(lastOf)).toEqual(['shop', 'shop', '/work', '/', ''])
})

test('an answer is on its way from wherever it was given, and one that was refused isn’t', () => {
  const its = { id: 3, ask: 40 }
  expect(folderOnItsWay([], its)).toBeUndefined()
  expect(folderOnItsWay(unsaved(answer(40, YES)), its)).toBe(true)
  expect(folderOnItsWay(unsaved(answer(40, NO)), its)).toBe(false)
  expect(folderOnItsWay(unsaved(inTheList(3, false)), its)).toBe(false)
  // The later one is what the owner wants.
  expect(folderOnItsWay(unsaved(answer(40, NO), inTheList(3, true)), its)).toBe(true)
  // The number of a folder is another one than that of its question.
  expect(folderOnItsWay(unsaved(answer(3, YES), inTheList(40, true), 'whoami', turned(false)), its)).toBeUndefined()
  expect(folderOnItsWay(refused(answer(40, YES), inTheList(3, true)), its)).toBeUndefined()
})

test('the switch is on its way too, and all of it together is saved, or isn’t', () => {
  expect(askingOnItsWay(unsaved(inTheList(3, true)))).toBeUndefined()
  expect(askingOnItsWay(unsaved(turned(false)))).toBe(false)
  expect(askingOnItsWay(refused(turned(false)))).toBeUndefined()
  expect(savedFolders(unsaved(answer(40, YES), 'whoami'))).toBe('saved')
  expect(savedFolders(unsaved(turned(true)))).toBe('saving')
  expect(savedFolders([...unsaved(turned(true)), ...refused(inTheList(3, true))])).toBe('failed')
})

test('the card says how many there are, and how many wait', () => {
  expect(sayFolders({ ask: true, folders: 5, waiting: 1 })).toBe('Asks once for each new folder · 5 folders, 1 waits for you')
  expect(sayFolders({ ask: true, folders: 1, waiting: 0 })).toBe('Asks once for each new folder · 1 folder')
  expect(sayFolders({ ask: true, folders: 1_200, waiting: 50 })).toBe('Asks once for each new folder · 1,200 folders, 50 wait for you')
  expect(sayFolders({ ask: false, folders: 0, waiting: 0 })).toBe('Doesn’t ask about new folders · No folders yet')
})

type Said = boolean | null | 'open'
const begin: Parameters<typeof seenNext<Said>>[0] = { now: 'open', going: undefined, off: false, other: undefined }
/** `off`: this window has turned the question off, and that is on its way. */
const after = (...steps: [now: Said, going?: Said, off?: boolean][]) =>
  steps.reduce<typeof begin>((seen, [now, going, off = false]) => seenNext(seen, now, going, off), begin).other

test('an answer from another window is told apart from one that was given here', () => {
  // Given here: on its way until the page shows it, in one step or in two.
  expect(after(['open', true], [true])).toBeUndefined()
  expect(after(['open', true], [true, true], [true])).toBeUndefined()
  // Given elsewhere.
  expect(after([true])).toBe(true)
  expect(after(['open', true], [true, true], [true], [false])).toBe(false)
  // Both at once: the other one was first.
  expect(after(['open', false], [true, false])).toBe(true)
  expect(after(['open', true], [null, true], [true])).toBe(null)
  // Both at once, and this one was first.
  expect(after(['open', true], [false])).toBe(false)
  // One from here that failed says nothing about what another window does later.
  expect(after(['open', true], ['open'], [true])).toBe(true)
  // Neither does one that was passed by, about the answer after that.
  expect(after(['open', true], [false], [true])).toBe(true)
  // Whoever answers again has read it.
  expect(after([true], [true, false])).toBeUndefined()
  // Nothing new is the same object, so nothing is drawn for it.
  expect(seenNext(begin, 'open', undefined, false)).toBe(begin)
})

test('a question that this window turns off isn’t turned off by another one, whatever else is on its way', () => {
  expect(after(['open', undefined, true], [null])).toBeUndefined()
  expect(after([null, undefined, true], [null])).toBeUndefined()
  // An answer is on its way too, given after that or before it.
  expect(after(['open', undefined, true], ['open', true, true], [null, true], [true])).toBeUndefined()
  expect(after(['open', true], ['open', true, true], [null, true], [true])).toBeUndefined()
  // What another window answers is still said.
  expect(after(['open', undefined, true], [true, undefined, true])).toBe(true)
  // Later, another window turns it off.
  expect(after(['open', undefined, true], [null], ['open'], [null])).toBe(null)
})

test('what is said about it is true for each way that it can end', () => {
  expect(sayElsewhere(undefined, true)).toBeUndefined()
  expect(sayElsewhere('open', 'open')).toBeUndefined()
  expect(sayElsewhere(true, true)).toBe('You answered this in another window.')
  expect(sayElsewhere(null, null)).toBe('You turned this question off in another window.')
  expect(sayElsewhere(null, true)).toBe('In another window you had just turned this question off. This answer came after that, and it counts.')
  // An answer from here never wins over one that it hasn't seen, so none of these was both.
  for (const now of [false, 'open', null] as const) expect(sayElsewhere(true, now)).toBeUndefined()
  expect(sayElsewhere(null, 'open')).toBeUndefined()
})

test('the switch says only what is so now', () => {
  expect(sayTurnedElsewhere(undefined, true)).toBeUndefined()
  expect(sayTurnedElsewhere(true, true)).toBe('You turned this on in another window.')
  expect(sayTurnedElsewhere(false, false)).toBe('You turned this off in another window.')
  // Both windows at once, and what was chosen here came later.
  expect(sayTurnedElsewhere(true, false)).toBeUndefined()
})
