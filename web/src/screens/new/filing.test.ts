import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { ToastWords } from '../../parts/toast.tsx'
import { Refused, type Carrier } from '../../store/carrier.ts'
import { fewBasics, Listed, row, type Held } from '../../store/listed.ts'
import { textOf } from '../../store/ops.ts'
import { Store, type Patience } from '../../store/store.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import { readNotes } from '../files/noted.ts'
import { onTheirWay } from '../files/on-their-way.ts'
import { intoTeam, type IssueDraft } from './draft.ts'
import { NewIssues } from './filing.ts'
import { aboutNew, parts, type Texts } from './kept.ts'
import { notesIn } from './notes.ts'
import { resolveTicks, ticksToSaved, toCreateMany } from './several.ts'

/** What is said at the edge of the window, by New issue and about files. */
const says = vi.hoisted(() => vi.fn<(words: ToastWords) => () => void>(() => () => undefined))
vi.mock('../../parts/toast.tsx', () => ({ toast: says }))
beforeEach(() => {
  says.mockClear()
  // The files on their way listen to the window.
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { pathname: '/drafts' } }))
})

/** Waits for something, and never for a time. */
async function until(what: string, so: () => boolean) {
  const began = Date.now()
  while (!so()) {
    if (Date.now() - began > 4_000) throw new Error(`waited too long for: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}

const stores: Store[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.close()
  vi.unstubAllGlobals()
})
/** What a window keeps for as long as it is there, also when its page is loaded anew. */
function ofOneWindow() {
  const kept = new Map<string, string>()
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) }, removeItem: (key: string) => { kept.delete(key) }, kept }
}
async function open(server: Carrier, patience: Partial<Patience> = {}, notes: Parameters<typeof notesIn>[0] = ofOneWindow(), quick = false) {
  const store = new Store(server, { first: 2, longest: 5, typing: 5, ...patience })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')
  const its = new NewIssues(store, notesIn<Texts>(notes), undefined, quick)
  const [close, tells] = [vi.fn<() => void>(), vi.fn<(text: string, events: readonly number[], issues: readonly string[], note?: string) => void>()]
  const noted = vi.fn()
  its.onFiled({ changed: tells, noted, sent: () => undefined })
  return { store, its, close, tells, noted }
}
/** A page that can be gone from one moment to the next: whatever it sent goes on, and it hears of
    nothing any more. */
function page(server: Listed) {
  let isGone = false
  const never = new Promise<never>(() => undefined)
  const unlessGone = <T>(answer: Promise<T>) => (isGone ? never : answer.then((said) => (isGone ? never : said), (why: unknown) => { if (isGone) return never; throw why }))
  const carrier: Carrier = {
    call: (call, until) => (isGone ? never : unlessGone(server.call(call, until))),
    changes: (at, heard, until) => (isGone ? never : unlessGone(server.changes(at, (said) => { if (!isGone) heard(said) }, until))),
    file: server.file,
  }
  return { carrier, goes: () => { isGone = true } }
}
const project = { id: 7, team: 'TST', name: 'Wool' } as never
const one = () => {
  const server = new Listed([row('TST-1')], { projects: [project], teams: [...fewBasics.teams, { ...fewBasics.teams[0], id: 2, prefix: 'WEB', name: 'Website' } as never] })
  let number = 1
  server.answers['file_issue'] = () => {
    number += 1
    server.change(`TST-${String(number)}`, {})
    return { id: `TST-${String(number)}`, events: [number] }
  }
  return server
}
const filings = (server: Listed) => server.names().filter((name) => name === 'file_issue').length
const kept = (server: Listed, id: string, part = 'title') => textOf(server.drafts.get(`draft.${aboutNew(id)}.${part}`)?.value)
const waiting = async (server: Listed): Promise<Held> => {
  await until('the call', () => server.held.length > 0)
  return server.held[0] as Held
}
const write = (its: NewIssues, title: string) => {
  its.change({ ...its.draft(its.now().open), title })
}

test('what is written is kept from the first letter, and another window begins with it', async () => {
  const server = one()
  const { its } = await open(server)
  const { open: id } = its.now()
  // Nothing is kept before anybody writes.
  expect(server.drafts.size).toBe(0)
  its.change({ ...its.draft(id), title: 'Dye', project: 7, template: 2, kind: 'bug', area: 'core' })
  // The project is in the picks, which are saved by themselves.
  await until('the draft', () => kept(server, id) === 'Dye' && kept(server, id, 'picks') !== null && server.basics.prefs['new.open'] === id)
  // Opening Quick Add while writing a longer issue must leave that draft alone.
  const { its: quick } = await open(server, {}, undefined, true)
  expect(quick.now().open).not.toBe(id)
  write(quick, 'A separate thought')
  await until('the quick draft', () => server.basics.prefs['quick.open'] === quick.now().open && kept(server, quick.now().open) === 'A separate thought')
  const later = await open(server)
  expect(later.its.now().open).toBe(id)
  const draft = later.its.draft(id)
  expect(draft).toMatchObject({ title: 'Dye', team: 'TST', project: 7, template: 2, kind: 'bug', area: 'core' })
  later.its.change(intoTeam(draft, 'WEB', server.basics), draft)
  expect(later.its.draft(id).area).toBeUndefined()
  expect(later.its.draft(id).template).toBeUndefined()
})

test('filing feedback keeps its project and puts away just the words that became an issue', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, store } = await open(server)
  for (const edit of [false, true]) {
    const title = edit ? '📆'.repeat(500) : 'Check the date'
    const words = title + (edit ? ' later\non the page' : '\non the page')
    store.write('page-4', 'wrong', words)
    its.begin(words, { team: 'TST', project: 7, priority: 0, parent: null }, '', 4)
    const draft = its.draft(its.now().open)
    expect(draft).toMatchObject({ project: 7, title, description: edit ? 'later\non the page' : 'on the page', feedback: { page: 4, words } })
    its.create(false)
    const held = await waiting(server)
    expect(store.drafts('page-4').drafts['wrong']?.text).toBe(words)
    if (edit) store.write('page-4', 'wrong', 'Another note')
    held.answer()
    await until('the end', () => its.now().creating === undefined)
    expect(store.drafts('page-4').drafts['wrong']?.text).toBe(edit ? 'Another note' : undefined)
  }
})

test('it is filed once however often somebody presses, and then the draft goes', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close, tells } = await open(server)
  its.shows(close)
  its.change({ ...its.draft(its.now().open), title: 'Dye', project: 7 })
  const { open: id } = its.now()
  its.create(false)
  expect(its.now().creating).toBe(id)
  its.create(false)
  const held = await waiting(server)
  its.create(false)
  expect(close).not.toHaveBeenCalled()
  held.answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(tells).toHaveBeenCalledExactlyOnceWith('Created TST-2.', [2], ['TST-2'], undefined)
  expect(its.now()).toMatchObject({ creating: undefined, begins: { team: 'TST', project: 7, priority: 0, parent: null } })
  expect(its.now().open).not.toBe(id)
  await until('the drafts to go', () => server.drafts.size === 0)
  expect(filings(server)).toBe(1)
  // The next window knows where the last one was filed.
  await until('the last place', () => server.basics.prefs['new.last'] !== undefined)
  expect((await open(server)).its.now().begins).toEqual({ team: 'TST', project: 7, priority: 0, parent: null })
})

test('an answer that gets lost files nothing twice, and the fields wake up meanwhile', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, store } = await open(server, { slow: 5 })
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  const held = await waiting(server)
  // It was filed, and nobody hears of it.
  server.isGone = true
  server.cut()
  held.lose({ done: true })
  await until('the fields to wake up', () => its.now().creating === undefined)
  expect(its.now().unsure[id]).toMatch(/only in this window|hasn’t confirmed the save/)
  // Nothing goes twice, whatever somebody presses.
  its.create(false)
  write(its, 'Dye the wool')
  server.comeBack()
  store.tryNow()
  const again = await waiting(server)
  expect(again.call.request_id).toBe(held.call.request_id)
  again.answer()
  await until('the answer', () => Object.keys(its.now().unsure).length === 0)
  await until('no more', () => !store.hasUnsaved())
  expect(new Set(server.sent.filter(({ op }) => typeof op === 'object' && 'owner' in op).map(({ request_id }) => request_id)).size).toBe(1)
  expect(server.rows.size).toBe(2)
  // What was written since stays, as a whole.
  expect(its.draft(its.now().open)).toMatchObject({ id, title: 'Dye the wool' })
  expect(kept(server, id, 'picks')).toBe('team TST')
})

test('a no stands at its draft, and goes with the next letter', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close, store } = await open(server)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  ;(await waiting(server)).refuse(400, 'The server’s own sentence.')
  await until('the no', () => its.now().refused[id] === 'The server’s own sentence.')
  expect(its.now().creating).toBeUndefined()
  expect(close).not.toHaveBeenCalled()
  // The words are in the draft, so the window may close.
  await until('nothing to be left', () => !store.hasUnsaved())
  write(its, 'Dye it')
  expect(its.now().refused).toEqual({})
  its.create(false)
  ;(await waiting(server)).answer()
  await until('the end', () => close.mock.calls.length === 1)
})

test('likely copies are said in words for whoever sits here, and the next press files it', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its } = await open(server)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  ;(await waiting(server)).refuse(409, 'File it again and add anyway.', { issues: [{ id: 'TST-1' }] })
  await until('the no', () => id in its.now().refused)
  expect(its.now().refused[id]).toMatch(/choose “Create issue” again/)
  its.create(true)
  const { call } = await waiting(server)
  expect(call.op).toMatchObject({ owner: { file_issue: { anyway: true } } })
})

const isFault = (its: NewIssues, id: string) => until('the fault', () => id in its.now().unclear)
const calls = (server: Listed) => server.sent.filter(({ op }) => typeof op === 'object' && 'owner' in op)

test('after a fault only the same call goes again, because it may have been filed', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close, store } = await open(server)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  const first = await waiting(server)
  first.refuse(500, 'Something broke.')
  await isFault(its, id)
  // Nobody knows that it wasn't filed.
  expect(its.now().refused).toEqual({})
  expect(its.now().unclear[id]).toMatch(/^Something broke\. /)
  expect(store.hasUnsaved()).toBe(true)
  // It was, and by now it stands there itself as a likely copy.
  its.create(true)
  const again = await waiting(server)
  expect(again.call).toEqual(first.call)
  again.answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(store.hasUnsaved()).toBe(false)
  expect(its.now().unclear).toEqual({})
})

test('after a fault and another word in it, only the newer one can still be filed', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close, store } = await open(server)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  const first = await waiting(server)
  first.refuse(500, 'Something broke.')
  await isFault(its, id)
  write(its, 'Dye the wool')
  expect(its.now().unclear).toEqual({})
  its.create(false)
  const next = await waiting(server)
  expect(next.call.request_id).not.toBe(first.call.request_id)
  next.answer()
  await until('the end', () => close.mock.calls.length === 1)
  // The older one would be a second issue, for whoever saves it again from that list.
  expect(store.unsaved().filter(({ op }) => typeof op === 'object' && 'owner' in op)).toEqual([])
})

test('the page is loaded anew before the answer, and the same words go out as the same request', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const old = page(server)
  const before = await open(old.carrier, {}, notes)
  write(before.its, 'Dye')
  const { open: id } = before.its.now()
  // All of it: a page that goes before that has other words than it sent, and that is the next test.
  await until('the draft', () => kept(server, id) === 'Dye' && kept(server, id, 'picks') !== null && server.basics.prefs['new.open'] === id)
  before.its.create(false)
  const first = await waiting(server)
  old.goes()
  first.answer()
  await until('the issue', () => server.rows.size === 2)
  const { its, close, tells, store } = await open(server, {}, notes)
  its.shows(close)
  expect(its.draft(id).title).toBe('Dye')
  await until('the word', () => id in its.now().unclear)
  expect(its.now().unclear[id]).toMatch(/page reloaded/)
  its.create(true)
  ;(await waiting(server)).answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(new Set(calls(server).map((call) => JSON.stringify(call))).size).toBe(1)
  expect(server.rows.size).toBe(2)
  expect(tells.mock.calls[0]?.[0]).toBe('Created TST-2.')
  await until('the draft to go', () => server.drafts.size === 0 && !store.hasUnsaved())
  // Once there is an answer, there is no note.
  expect([...notes.kept.values()].join()).not.toContain(id)
})

test('loaded anew, the longest description that there can be is known too', async () => {
  // So much WebKit keeps for a page, in letters, if one of them isn't Latin.
  const most = 2_621_093
  const box = ofOneWindow()
  const notes = { ...box, setItem: (key: string, value: string) => {
    if (value.length > most) throw new Error('The quota has been exceeded.')
    box.setItem(key, value)
  } }
  const server = one()
  server.byHand.add('file_issue')
  const old = page(server)
  const before = await open(old.carrier, {}, notes)
  const { open: id } = before.its.now()
  before.its.change({ ...before.its.draft(id), title: 'Dye', description: `“${'With indigo. '.repeat(153_000)}”`, doneMeans: [{ id: 'a', text: 'It is blue' }] })
  await until('the draft', () => parts.every((part) => kept(server, id, part) !== null))
  before.its.create(false)
  const first = await waiting(server)
  old.goes()
  first.answer()
  await until('the issue', () => server.rows.size === 2)
  const { its } = await open(server, {}, notes)
  await until('the word', () => id in its.now().unclear)
  its.create(true)
  expect((await waiting(server)).call).toEqual(first.call)
})

test('a browser that keeps nothing: the draft from before says that it may be filed, until somebody goes on', async () => {
  const box = { getItem: () => null, setItem: () => { throw new Error('The operation is insecure.') }, removeItem: () => undefined }
  const server = one()
  const before = await open(server, {}, box)
  // An empty one says nothing.
  expect(before.its.now().unclear).toEqual({})
  write(before.its, 'Dye')
  const { open: id } = before.its.now()
  await until('the draft', () => kept(server, id) === 'Dye' && kept(server, id, 'picks') !== null && server.basics.prefs['new.open'] === id)
  const { its } = await open(server, {}, box)
  expect(its.now().unclear).toEqual({ [id]: 'This browser doesn’t save information for this page. If you chose “Create issue” before reloading, check for the issue first.' })
  write(its, 'Dye it')
  expect(its.now().unclear).toEqual({})
})

test('loaded anew, the last part of the draft can come after the page, and it is known all the same', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const old = page(server)
  const before = await open(old.carrier, {}, notes)
  write(before.its, 'Dye')
  const { open: id } = before.its.now()
  await until('the draft', () => kept(server, id) === 'Dye' && kept(server, id, 'picks') === 'team TST' && server.basics.prefs['new.open'] === id)
  before.its.create(false)
  const first = await waiting(server)
  old.goes()
  first.lose({ done: true })
  const other = await open(server)
  other.store.write(aboutNew(id), 'picks', null)
  await until('a part of it to be missing', () => !kept(server, id, 'picks'))
  const { its } = await open(server, {}, notes)
  expect(its.now().unclear).toEqual({})
  other.store.write(aboutNew(id), 'picks', 'team TST')
  await until('the word', () => id in its.now().unclear)
  its.create(true)
  expect((await waiting(server)).call.request_id).toBe(first.call.request_id)
})

test('loaded anew, other words are another issue, and a plain no leaves no note', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const old = page(server)
  const before = await open(old.carrier, {}, notes)
  write(before.its, 'Dye')
  const { open: id } = before.its.now()
  await until('the draft', () => kept(server, id) === 'Dye' && server.basics.prefs['new.open'] === id)
  before.its.create(false)
  const first = await waiting(server)
  old.goes()
  first.lose()
  const { its } = await open(server, {}, notes)
  write(its, 'Dye the wool')
  expect(its.now().unclear).toEqual({})
  its.create(false)
  const next = await waiting(server)
  expect(next.call.request_id).not.toBe(first.call.request_id)
  next.refuse(400, 'No.')
  await until('the no', () => its.now().refused[id] === 'No.')
  expect([...notes.kept.values()].join()).not.toContain(id)
})

/** What was filed as TST-2 goes into the trash. */
const intoTrash = (server: Listed) => { server.change('TST-2', null) }
const requests = (server: Listed) => new Set(calls(server).map(({ request_id }) => request_id)).size
/** The server files it, and breaks before it says so. */
async function breaksAfter(server: Listed, held: Held) {
  server.byHand.delete('file_issue')
  await server.call(held.call, new AbortController().signal)
  server.byHand.add('file_issue')
  held.refuse(500, 'Something broke.')
}

test('after a fault, what is in the trash by now is filed anew once somebody presses again', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const { its, close, tells } = await open(server, {}, notes)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  const first = await waiting(server)
  await breaksAfter(server, first)
  await isFault(its, id)
  intoTrash(server)
  its.create(false)
  const again = await waiting(server)
  expect(again.call).toEqual(first.call)
  again.answer()
  // The old answer names an issue that is in the trash. So the same goes out under a new number.
  await until('the new one', () => requests(server) === 2)
  expect(its.now().creating).toBe(id)
  expect([close, tells].map((one) => one.mock.calls)).toEqual([[], []])
  expect([...notes.kept.values()].join()).not.toContain(first.call.request_id)
  const anew = await waiting(server)
  expect(anew.call.op).toEqual(first.call.op)
  expect([...notes.kept.values()].join()).toContain(anew.call.request_id)
  anew.answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(tells.mock.calls.map(([text]) => text)).toEqual(['Created TST-3.'])
  await until('the draft to go', () => server.drafts.size === 0)
  expect([...server.rows.keys()]).toEqual(['TST-1', 'TST-3'])
  expect([...notes.kept.values()].join()).not.toContain(id)
})

test('loaded anew, the same words written again are filed anew if the issue is in the trash by now', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const old = page(server)
  const before = await open(old.carrier, {}, notes)
  write(before.its, 'Dye')
  const { open: id } = before.its.now()
  await until('the draft', () => kept(server, id) === 'Dye' && server.basics.prefs['new.open'] === id)
  before.its.create(false)
  const first = await waiting(server)
  old.goes()
  first.answer()
  await until('the issue', () => server.rows.has('TST-2'))
  const { its, tells } = await open(server, {}, notes)
  write(its, '')
  intoTrash(server)
  write(its, 'Dye')
  its.create(false)
  ;(await waiting(server)).answer()
  await until('the new one', () => requests(server) === 2)
  ;(await waiting(server)).answer()
  await until('the end', () => tells.mock.calls.length === 1)
  expect(tells.mock.calls[0]?.[0]).toBe('Created TST-3.')
})

test('what went into the trash before anybody heard that it is filed stays there, and the draft stays too', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const { its, store, close, tells } = await open(server, { slow: 5 }, notes)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  const held = await waiting(server)
  server.isGone = true
  server.cut()
  held.lose({ done: true })
  await until('the fields to wake up', () => its.now().creating === undefined)
  server.comeBack()
  intoTrash(server)
  store.tryNow()
  ;(await waiting(server)).answer()
  await until('the word', () => says.mock.calls.length === 1)
  expect(says).toHaveBeenCalledWith(expect.objectContaining({ text: 'TST-2 is no longer there.', note: expect.stringContaining('still a draft') as string }))
  expect(its.now()).toMatchObject({ open: id, creating: undefined, unsure: {}, unclear: {}, refused: {} })
  expect(its.draft(id).title).toBe('Dye')
  expect([close, tells].map((one) => one.mock.calls)).toEqual([[], []])
  expect(requests(server)).toBe(1)
  expect([...notes.kept.values()].join()).not.toContain(id)
  // Whoever wants it all the same presses, and that is another request.
  its.create(false)
  ;(await waiting(server)).answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(tells.mock.calls[0]?.[0]).toBe('Created TST-3.')
})

test('an answer that comes straight away is taken at its word, and holds up nobody', async () => {
  const server = one()
  const { its, store, close, tells } = await open(server)
  its.shows(close)
  its.setAnother(true)
  write(its, 'Dye')
  await until('the draft', () => !store.hasUnsaved())
  server.byHand.add('rows')
  its.create(false)
  await until('the first', () => its.now().filed?.id === 'TST-2')
  // The next one can go at once.
  write(its, 'Spin')
  its.setAnother(false)
  its.create(false)
  await until('the end', () => tells.mock.calls.length === 1)
  expect(tells.mock.calls[0]?.[0]).toBe('Created TST-3.')
})

test('if nobody can say whether it is in the trash, the draft stays, and the next press asks again', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const notes = ofOneWindow()
  const { its, store, close, tells } = await open(server, {}, notes)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  await until('the draft', () => !store.hasUnsaved())
  its.create(false)
  await breaksAfter(server, await waiting(server))
  await isFault(its, id)
  its.create(false)
  const held = await waiting(server)
  server.byHand.add('rows')
  held.answer()
  await until('the question', () => server.held.some(({ name }) => name === 'rows'))
  // Nothing is sent twice meanwhile.
  expect(its.now().creating).toBe(id)
  its.create(false)
  server.byHand.delete('rows')
  for (const one of server.held.filter(({ name }) => name === 'rows')) one.refuse(500, 'Something broke.')
  await isFault(its, id)
  expect(its.now().unclear[id]).toMatch(/^Something broke\. .*won’t create a duplicate/)
  expect(its.draft(id).title).toBe('Dye')
  expect(tells).not.toHaveBeenCalled()
  its.create(false)
  ;(await waiting(server)).answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(requests(server)).toBe(1)
  expect(tells.mock.calls.map(([text]) => text)).toEqual(['Created TST-2.'])
})

test('if the server goes away while it is asked whether the issue is there, the fields wake up', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, store, close, tells } = await open(server)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  await until('the draft', () => !store.hasUnsaved())
  its.create(false)
  await breaksAfter(server, await waiting(server))
  await isFault(its, id)
  its.create(false)
  const held = await waiting(server)
  server.byHand.add('rows')
  held.answer()
  await until('the question', () => server.held.some(({ name }) => name === 'rows'))
  server.goAway()
  await isFault(its, id)
  expect(its.now().creating).toBeUndefined()
  expect(its.draft(id).title).toBe('Dye')
  server.byHand.delete('rows')
  server.comeBack()
  store.tryNow()
  await until('the server', () => store.standing().is === 'here')
  its.create(false)
  ;(await waiting(server)).answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(requests(server)).toBe(1)
  expect(tells.mock.calls.map(([text]) => text)).toEqual(['Created TST-2.'])
})

test('with "Create another" a request that goes again makes room for the next one too', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close } = await open(server)
  its.shows(close)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.create(false)
  ;(await waiting(server)).refuse(500, 'Something broke.')
  await isFault(its, id)
  its.setAnother(true)
  its.create(true)
  expect(its.now().open).not.toBe(id)
  ;(await waiting(server)).answer()
  await until('it to be filed', () => its.now().filed?.id === 'TST-2')
  expect(close).not.toHaveBeenCalled()
})

test('two windows file the same draft at once, and the second one hears that it is filed', async () => {
  const server = one()
  const [here, there] = [await open(server), await open(server)]
  write(here.its, 'Dye')
  const { open: id } = here.its.now()
  await until('the draft', () => kept(server, id) === 'Dye')
  there.its.openDraft(id)
  await until('the other window', () => there.its.draft(id).title === 'Dye')
  server.byHand.add('file_issue')
  here.its.create(false)
  there.its.create(false)
  await until('both calls', () => server.held.length === 2)
  const [first, second] = server.held
  first?.answer()
  second?.refuse(409, 'File it again and add anyway.', { issues: [{ id: 'TST-9', title: 'Dye it all' }, { id: 'TST-2', title: 'Dye' }] })
  await until('the word', () => says.mock.calls.length === 1)
  expect(says).toHaveBeenCalledWith({ text: 'TST-2 was already created in another window.' })
  await until('nothing more to be said', () => !(id in there.its.now().refused))
})

test('what New issue shows by itself is no line of its own in what isn’t saved', async () => {
  const server = one()
  const { its, store } = await open(server)
  server.goAway()
  write(its, 'Dye')
  const { open: id } = its.now()
  store.write('TST-1', 'comment', 'Another one')
  await until('all to wait', () => store.unsaved().length >= 4)
  const names = (which: boolean) => store.unsaved().filter((one) => its.isShownHere(one) === which).map((one) => JSON.stringify(one.op))
  expect(names(true).every((op) => op.includes(id))).toBe(true)
  expect(names(true)).toHaveLength(3)
  expect(names(false)).toHaveLength(1)
})

test('with "Create another" the next one begins at the press, and a no brings the sent one back among the drafts', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close, noted } = await open(server)
  its.shows(close)
  its.setAnother(true)
  its.change({ ...its.draft(its.now().open), title: 'Dye', team: 'WEB', priority: 2, owners: ['owner'] })
  const { open: first } = its.now()
  its.create(false)
  const { open: second } = its.now()
  expect(second).not.toBe(first)
  expect(its.draft(second)).toMatchObject({ title: '', team: 'WEB', priority: 2, owners: [] })
  write(its, 'Spin')
  ;(await waiting(server)).answer()
  await until('the first', () => its.now().filed !== undefined)
  expect(its.now().filed).toEqual({ id: 'TST-2', hasOwner: true })
  expect(noted).toHaveBeenCalledExactlyOnceWith([2], ['TST-2'])
  expect(close).not.toHaveBeenCalled()
  its.create(false)
  ;(await waiting(server)).refuse(400, 'No.')
  await until('the no', () => its.now().refused[second] === 'No.')
  expect(its.draft(second)).toMatchObject({ title: 'Spin' })
  expect(its.now().open).not.toBe(second)
})

test('two windows write in the same draft, and nothing of either is lost', async () => {
  const server = one()
  const [here, there] = [await open(server), await open(server)]
  write(here.its, 'Dye')
  const { open: id } = here.its.now()
  await until('the draft', () => kept(server, id) === 'Dye')
  there.its.openDraft(id)
  await until('the other window', () => there.its.draft(id).title === 'Dye')
  // Both at once, each in a part of its own, and both in the same one.
  here.its.change({ ...here.its.draft(id), description: 'From here', labels: [1] })
  there.its.change({ ...there.its.draft(id), description: 'From there', priority: 1, labels: [2], doneMeans: [{ id: 'a', text: 'It is blue' }] })
  await until('all to be saved', () => !here.store.hasUnsaved() && !there.store.hasUnsaved())
  await until('both to show the same', () => JSON.stringify(here.store.drafts(aboutNew(id)).drafts) === JSON.stringify(there.store.drafts(aboutNew(id)).drafts))
  const draft = here.its.draft(id)
  expect(draft.description).toContain('From here')
  expect(draft.description).toContain('From there')
  expect(new Set(draft.labels)).toEqual(new Set([1, 2]))
  expect(draft).toMatchObject({ title: 'Dye', team: 'TST', doneMeans: [{ text: 'It is blue' }] })
})

test('a form that is older than what another window has written gives back only what was changed in it', async () => {
  const server = one()
  const [here, there] = [await open(server), await open(server)]
  here.its.change({ ...here.its.draft(here.its.now().open), title: 'Dye', description: 'Old words', labels: [1], priority: 2 })
  const { open: id } = here.its.now()
  await until('the draft', () => kept(server, id, 'picks')?.includes('label 1') === true && kept(server, id, 'description') === 'Old words')
  there.its.openDraft(id)
  await until('the other window', () => there.its.draft(id).description === 'Old words')
  // What the form shows here, at the moment when the other window writes on.
  const had = here.its.draft(id)
  there.its.change({ ...there.its.draft(id), description: 'Newer words, and many of them', labels: [1, 2], files: [{ sha: 'a'.repeat(64), name: 'a.csv' }] })
  await until('the newer words here', () => here.its.draft(id).description.startsWith('Newer') && here.its.draft(id).files.length === 1)
  here.its.change({ ...had, title: 'Dye the wool', dueOn: '2026-12-31' }, had)
  await until('all to be saved', () => !here.store.hasUnsaved() && kept(server, id) === 'Dye the wool')
  expect(here.its.draft(id)).toMatchObject({
    title: 'Dye the wool', dueOn: '2026-12-31', description: 'Newer words, and many of them', priority: 2, labels: [1, 2], files: [{ name: 'a.csv' }],
  })
  expect(kept(server, id, 'description')).toBe('Newer words, and many of them')
})

test('a title alone writes no other part anew, also if two windows have written that one together', async () => {
  const server = one()
  const { its, store } = await open(server)
  its.change({ ...its.draft(its.now().open), title: 'Dye', doneMeans: [{ id: 'a', text: 'One' }] })
  const { open: id } = its.now()
  // As the store puts two texts together.
  store.write(aboutNew(id), 'done_means', '- One\n\n- Two')
  await until('both', () => kept(server, id, 'done_means') === '- One\n\n- Two' && !store.hasUnsaved())
  const before = server.names().filter((name) => name === 'set_draft').length
  write(its, 'Dye it')
  await until('the title', () => kept(server, id) === 'Dye it' && !store.hasUnsaved())
  expect(server.names().filter((name) => name === 'set_draft')).toHaveLength(before + 1)
  expect(kept(server, id, 'done_means')).toBe('- One\n\n- Two')
})

test('what was thrown away comes back as a whole, below nothing newer', async () => {
  const server = one()
  const { its, store } = await open(server)
  its.change({ ...its.draft(its.now().open), title: 'Dye', description: 'All of it' })
  const { open: id } = its.now()
  await until('the draft', () => kept(server, id, 'description') === 'All of it')
  its.throwAway(id, store.allDrafts())
  expect(its.now().open).not.toBe(id)
  await until('it to be gone', () => server.drafts.size === 0)
  its.putBack(id)
  await until('it to be back', () => kept(server, id, 'description') === 'All of it')
  expect(its.draft(id)).toMatchObject({ title: 'Dye', description: 'All of it' })
  its.throwAway(id, store.allDrafts())
  its.forget([id])
  its.putBack(id)
  await until('it to be gone', () => server.drafts.size === 0)
})

test('a file goes into the draft that it was chosen for, also when another one is open by then', async () => {
  const server = one()
  const { its, store } = await open(server)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.attach(id, [new File(['a'], 'a.csv')])
  expect(going(store, id)).toEqual(['a.csv going'])
  its.begin()
  await until('the file', () => its.draft(id).files.length === 1)
  expect(its.draft(id)).toMatchObject({ title: 'Dye', files: [{ name: 'a.csv' }] })
  expect(going(store, id)).toEqual(['a.csv attached'])
})

test('after a draft save fails and the page loads again, only the missing file is offered again', async () => {
  vi.stubGlobal('sessionStorage', ofOneWindow())
  const server = one()
  const first = page(server)
  const { its, store } = await open(first.carrier)
  server.byHand.add('set_draft')
  const { open: id } = its.now()
  its.attach(id, [new File(['a'], 'a.csv')])
  ;(await waiting(server)).refuse(400, 'Try again.')
  await until('the no', () => store.drafts(aboutNew(id)).states['picks']?.state === 'refused')
  // Another draft gets there, but the page goes before it hears the answer.
  its.begin()
  const other = its.now().open
  its.attach(other, [new File(['b'], 'b.csv')])
  const saved = await waiting(server)
  expect(readNotes().map(({ name }) => name)).toEqual(['a.csv', 'b.csv'])
  first.goes()
  saved.answer()
  store.close()
  const next = await open(server)
  expect(next.its.draft(other).files).toMatchObject([{ name: 'b.csv' }])
  expect(next.its.draft(id).files).toEqual([])
  vi.useFakeTimers()
  try {
    onTheirWay(next.store).saysWhatWasLost(vi.fn())
    await vi.advanceTimersByTimeAsync(5_000)
  } finally {
    vi.useRealTimers()
  }
  expect(says.mock.calls.map(([{ text }]) => text)).toEqual(['“a.csv” wasn’t attached.'])
  expect(readNotes().map(({ name }) => name)).toEqual(['a.csv'])
  says.mock.calls[0]?.[0].onGone?.()
  expect(readNotes()).toEqual([])
})

test('the same contents under two names are two files, and under one name one', async () => {
  const server = one()
  const { its } = await open(server)
  const { open: id } = its.now()
  const names = () => its.draft(id).files.map(({ name }) => name)
  its.attach(id, [new File(['a'], 'notes.txt'), new File(['a'], 'copy of notes.txt'), new File(['a'], 'notes.txt')])
  await until('the files', () => names().length === 2)
  its.attach(id, [new File(['b'], 'last.txt')])
  await until('the last one', () => names().includes('last.txt'))
  expect(names()).toEqual(['notes.txt', 'copy of notes.txt', 'last.txt'])
  // Another window reads the same.
  await until('the draft', () => kept(server, id, 'picks')?.includes('last.txt') === true)
  expect((await open(server)).its.draft(id).files).toEqual(its.draft(id).files)
})

test('a draft with nothing but a team is let go when another one opens', async () => {
  const server = one()
  const { its } = await open(server)
  its.change({ ...its.draft(its.now().open), team: 'WEB' })
  await until('the team', () => server.drafts.size === 1)
  its.begin('Spin')
  await until('only the other', () => [...server.drafts.values()].every(({ key }) => key.includes(its.now().open)) && server.drafts.size === 2)
})

test('what comes back stands there once, if somebody wrote on behind it meanwhile', async () => {
  const server = one()
  const [here, there] = [await open(server), await open(server)]
  here.its.change({ ...here.its.draft(here.its.now().open), title: 'Dye', description: 'A first sentence.' })
  const { open: id } = here.its.now()
  await until('the draft', () => kept(server, id, 'description') === 'A first sentence.')
  here.its.throwAway(id, here.store.allDrafts())
  await until('it to be gone', () => server.drafts.size === 0)
  there.store.write(aboutNew(id), 'description', 'A first sentence. And a second one.')
  await until('the other words', () => here.its.draft(id).description !== '')
  here.its.putBack(id)
  await until('it to be back', () => kept(server, id) === 'Dye')
  expect(here.its.draft(id).description).toBe('A first sentence. And a second one.')
})

/** The files on their way to a draft, and how far each is. */
const going = (store: Store, id: string) => onTheirWay(store).of(aboutNew(id)).map(({ name, state }) => `${name} ${state}`)
/** A file that is on its way until the test says so. */
function slowFile(store: Store) {
  let come: () => void = () => undefined
  let fail: () => void = () => undefined
  vi.spyOn(store, 'sendFile').mockReturnValueOnce(new Promise((kept, lost) => {
    come = () => { kept({ sha: 'a'.repeat(64), size: 1 }) }
    fail = () => { lost(new Error('The disk is full.')) }
  }))
  return { come: () => { come() }, fail: () => { fail() } }
}

test('a file that comes after its draft was thrown away makes no draft of its own, and says so', async () => {
  const server = one()
  const { its, store } = await open(server)
  const { come } = slowFile(store)
  write(its, 'Dye')
  const { open: id } = its.now()
  await until('the draft', () => kept(server, id) === 'Dye')
  its.attach(id, [new File(['x'], 'colors.txt')])
  its.throwAway(id, store.allDrafts())
  its.forget([id])
  come()
  await until('the word', () => says.mock.calls.length === 1)
  expect(says).toHaveBeenCalledWith(expect.objectContaining({ text: '“colors.txt” wasn’t attached.', note: 'The draft for this file is no longer available.' }))
  expect(its.draft(id).files).toEqual([])
  // It is nowhere else, so the window has it until somebody lets it go.
  expect(going(store, id)).toEqual(['colors.txt refused'])
})

test('a file that comes after another window has filed the draft names the issue', async () => {
  const server = one()
  const { its, store } = await open(server)
  const { come } = slowFile(store)
  write(its, 'Dye')
  const { open: id } = its.now()
  await until('the draft', () => kept(server, id) === 'Dye')
  its.attach(id, [new File(['x'], 'colors.txt')])
  store.write(aboutNew(id), 'description', 'Blue')
  await until('its description', () => its.draft(id).description === 'Blue')
  server.change('TST-7', { title: 'Dye', created_at: Date.now() + 1 })
  // It goes in two steps, and the file can come in between.
  store.write(aboutNew(id), 'title', null)
  await until('the issue', () => store.row('TST-7') !== undefined && its.draft(id).title === '')
  come()
  store.write(aboutNew(id), 'description', null)
  await until('the word', () => says.mock.calls.length === 1)
  expect(says).toHaveBeenCalledWith(expect.objectContaining({ text: '“colors.txt” wasn’t attached.', note: 'TST-7 was filed meanwhile. Attach it there.' }))
  expect(its.draft(id).files).toEqual([])
})

test('a file that is on its way keeps its draft, also if nothing else is in it', async () => {
  const server = one()
  const { its, store } = await open(server)
  const { come } = slowFile(store)
  its.change({ ...its.draft(its.now().open), team: 'WEB' })
  const { open: id } = its.now()
  its.attach(id, [new File(['x'], 'colors.txt')])
  its.begin('Another')
  come()
  await until('the file', () => its.draft(id).files.length === 1)
  expect(its.draft(id).team).toBe('WEB')
})

test('a file that can be tried again keeps its draft too, and goes into it then', async () => {
  const server = one()
  const { its, store } = await open(server)
  const { fail } = slowFile(store)
  its.change({ ...its.draft(its.now().open), team: 'WEB' })
  const { open: id } = its.now()
  its.attach(id, [new File(['x'], 'colors.txt')])
  fail()
  await until('the no', () => going(store, id)[0] === 'colors.txt refused')
  its.begin('Another')
  expect(its.draft(id).team).toBe('WEB')
  const [refused] = onTheirWay(store).of(aboutNew(id))
  onTheirWay(store).again(refused?.key ?? '')
  await until('the file', () => its.draft(id).files.length === 1)
  expect(its.draft(id).team).toBe('WEB')
})

test('a sub-issue keeps what it belongs to, and never takes the place of another draft', async () => {
  const server = one()
  server.byHand.add('file_issue')
  server.change('TST-1', { project: 7 })
  const { its } = await open(server)
  write(its, 'Something else')
  const { open: other } = its.now()
  its.opens('TST-1')
  const { open: id } = its.now()
  expect(id).not.toBe(other)
  expect(its.draft(id)).toMatchObject({ team: 'TST', project: 7, parent: 'TST-1', title: '' })
  write(its, 'Card the fleece')
  await until('the draft', () => kept(server, id) === 'Card the fleece')
  // The same address once more, as after the page was loaded anew.
  its.opens('TST-1')
  expect(its.now().open).toBe(id)
  its.create(false)
  expect((await waiting(server)).call.op).toMatchObject({ owner: { file_issue: { issue: { parent: 'TST-1', project: 7 } } } })
})

test('a sub-issue of an older or trashed parent gets that parent’s team and project, never the last filed one’s', async () => {
  const webProject = { id: 9, team: 'WEB', name: 'Site' } as never
  const finishedLongAgo = { ...row('WEB-1'), team: 'WEB', project: 9, finished_at: Date.now() - 15 * 24 * 60 * 60_000 }
  const server = new Listed([row('TST-1'), finishedLongAgo], {
    projects: [project, webProject],
    teams: [...fewBasics.teams, { ...fewBasics.teams[0], id: 2, prefix: 'WEB', name: 'Website' } as never],
    prefs: { 'new.last': { team: 'TST', project: 7 } },
  })
  const { its, store } = await open(server)
  expect(store.row('WEB-1')).toBeUndefined()
  // Finished more than 14 days ago.
  its.opens('WEB-1', { team: 'WEB', project: 9 })
  expect(its.draft(its.now().open)).toMatchObject({ team: 'WEB', project: 9, parent: 'WEB-1', title: '' })
  // Also when the parent is in the trash and has no project: never inherits the last project (7).
  its.opens('WEB-2', { team: 'WEB', project: null })
  expect(its.draft(its.now().open)).toMatchObject({ team: 'WEB', project: null, parent: 'WEB-2', title: '' })
})

test('after a reload, an untouched sub-issue of an older parent is not taken for something written, while a changed pick stays', async () => {
  const webProject = { id: 9, team: 'WEB', name: 'Site' } as never
  const finishedLongAgo = { ...row('WEB-1'), team: 'WEB', project: 9, finished_at: Date.now() - 15 * 24 * 60 * 60_000 }
  const server = new Listed([row('TST-1'), finishedLongAgo], {
    projects: [project, webProject],
    teams: [...fewBasics.teams, { ...fewBasics.teams[0], id: 2, prefix: 'WEB', name: 'Website' } as never],
    prefs: { 'new.last': { team: 'TST', project: 7 } },
  })
  const { its } = await open(server)
  its.opens('WEB-1', { team: 'WEB', project: 9 })
  const { open: untouched } = its.now()
  write(its, 'Buy')
  await until('the draft', () => kept(server, untouched) === 'Buy' && kept(server, untouched, 'picks') !== null)
  write(its, '')
  await until('the title to go', () => kept(server, untouched) === null)
  // Reloaded in a new window: the store still has no row for WEB-1, yet C opens a blank issue.
  const reloaded = await open(server)
  expect(reloaded.store.row('WEB-1')).toBeUndefined()
  expect(reloaded.its.now().open).toBe(untouched)
  expect(reloaded.its.draft(untouched)).toMatchObject({ team: 'WEB', project: 9, parent: 'WEB-1', title: '' })
  reloaded.its.opens()
  expect(reloaded.its.draft(reloaded.its.now().open)).toMatchObject({ team: 'TST', project: 7, parent: null, title: '' })

  // Whereas picking "No project" on WEB-1 stays after a reload, even when new.last is WEB with no project.
  server.basics = { ...server.basics, prefs: { ...server.basics.prefs, 'new.last': { team: 'WEB', project: null } } }
  const again = await open(server)
  again.its.opens('WEB-1', { team: 'WEB', project: 9 })
  const { open: picked } = again.its.now()
  again.its.change({ ...again.its.draft(picked), project: null })
  await until('the pick', () => kept(server, picked, 'picks') === 'team WEB\nparent WEB-1' && server.basics.prefs['new.open'] === picked)
  const afterPickedReload = await open(server)
  afterPickedReload.its.opens()
  expect(afterPickedReload.its.now().open).toBe(picked)
  expect(afterPickedReload.its.draft(picked)).toMatchObject({ team: 'WEB', project: null, parent: 'WEB-1' })
})

test('when the parent’s team or project has changed since, what is there now counts for an untouched sub-issue', async () => {
  const otherProject = { id: 8, team: 'TST', name: 'Dye' } as never
  const server = new Listed([row('TST-1')], {
    projects: [project, otherProject],
    teams: [...fewBasics.teams, { ...fewBasics.teams[0], id: 2, prefix: 'WEB', name: 'Website' } as never],
  })
  server.change('TST-1', { project: 7 })
  const { its, store } = await open(server)
  its.opens('TST-1', { team: 'TST', project: 7 })
  expect(its.draft(its.now().open)).toMatchObject({ team: 'TST', project: 7, parent: 'TST-1' })
  // The parent moves to project 8; what is in the store now wins even over a stale passed place.
  server.change('TST-1', { project: 8 })
  await until('the project change', () => store.row('TST-1')?.project === 8)
  its.opens('TST-1', { team: 'TST', project: 7 })
  expect(its.draft(its.now().open)).toMatchObject({ team: 'TST', project: 8, parent: 'TST-1' })
  // Once somebody wrote in the draft, its team and project stay as written.
  write(its, 'Card the fleece')
  const { open: written } = its.now()
  server.change('TST-1', { project: null })
  await until('no project', () => store.row('TST-1')?.project === null)
  its.opens('TST-1', { team: 'TST', project: null })
  expect(its.now().open).toBe(written)
  expect(its.draft(written)).toMatchObject({ team: 'TST', project: 8, parent: 'TST-1', title: 'Card the fleece' })
})

const blank = { parent: null, title: '' }
/** A window whose server knows TST-1 in the project 7. */
async function withParent() {
  const server = one()
  server.change('TST-1', { project: 7 })
  return { server, ...(await open(server)) }
}

test('ordinary New issue drops untouched column, day and milestone choices but keeps a written draft', async () => {
  const { its } = await withParent()
  const place = { team: 'TST', project: 7 }
  for (const choice of [{ status: 2 }, { dueOn: '2026-12-28' }, { milestone: 3 }]) {
    its.beginAt({ ...place, ...choice })
    its.opens()
    expect(its.draft(its.now().open)).toMatchObject(choice)
    its.opens(null, 'milestone' in choice ? place : undefined)
    const draft = its.draft(its.now().open)
    expect(draft).toMatchObject({ status: null, dueOn: null })
    expect(draft.milestone).toBeUndefined()
    if ('milestone' in choice) expect(draft.project).toBe(7)
  }
  its.beginAt({ ...place, status: 2 })
  its.opens()
  write(its, 'Keep this')
  its.opens()
  expect(its.draft(its.now().open)).toMatchObject({ title: 'Keep this', status: 2 })
})

test('"New issue" belongs to nothing after a sub-issue in which nobody wrote', async () => {
  const { its } = await withParent()
  its.opens('TST-1')
  expect(its.draft(its.now().open).parent).toBe('TST-1')
  its.opens()
  expect(its.draft(its.now().open)).toMatchObject(blank)
  its.begin('', { team: 'TST', cycle: 5, priority: 0, parent: null, project: null })
  its.opens(null, undefined, 5)
  expect(its.draft(its.now().open).cycle).toBe(5)
  its.opens()
  expect(its.draft(its.now().open).cycle).toBeFalsy()
  its.begin('', { team: 'TST', cycle: 5, priority: 0, parent: null, project: null })
  write(its, 'Keep this')
  its.opens()
  expect(its.draft(its.now().open)).toMatchObject({ cycle: 5, title: 'Keep this' })
  // Also if somebody wrote and took it back: only what it began with is left.
  its.opens('TST-1')
  write(its, 'Buy')
  write(its, '')
  its.opens()
  expect(its.draft(its.now().open)).toMatchObject(blank)
})

test('"New issue" belongs to the page that shows, and to none once that has gone', async () => {
  const { its } = await open(one())
  const now = () => its.draft(its.now().open)
  const last = { team: 'TST', project: null }
  // The form asks once more when it opens.
  const press = (title?: string) => {
    const address = its.opensHere(title)
    its.opens(null, undefined, Number(new URL(address, 'http://x').searchParams.get('cycle') ?? ''))
    return address
  }
  const gone = its.showsPage({ team: 'WEB' })
  expect(press()).toBe('/new')
  expect(now()).toMatchObject({ team: 'WEB', project: null })
  // Nobody wrote, and nobody is on that page any more.
  gone()
  press()
  expect(now()).toMatchObject(last)
  const leaves = [its.showsPage({ team: 'WEB' }), its.showsPage({ team: 'TST', project: 7 })]
  press()
  expect(now()).toMatchObject({ team: 'TST', project: 7 })
  leaves[1]?.()
  press('Dye the wool')
  expect(now()).toMatchObject({ team: 'WEB', title: 'Dye the wool' })
  const written = its.now().open
  // What was written for this team is what somebody goes on with, in any project of it.
  press()
  expect(its.now().open).toBe(written)
  leaves[0]?.()
  // Elsewhere it stays open, as every draft in which somebody wrote.
  press()
  expect(its.now().open).toBe(written)
  const end = its.showsPage({ team: 'TST', cycle: 5 })
  expect(press()).toBe('/new?cycle=5')
  expect(now()).toMatchObject({ team: 'TST', cycle: 5, title: '' })
  expect(press('Card the fleece')).toBe('/new?cycle=5')
  expect(now()).toMatchObject({ team: 'TST', cycle: 5, title: 'Card the fleece' })
  expect(its.draft(written).title).toBe('Dye the wool')
  // Here, too, they go on with what they wrote for this cycle. Another one begins anew.
  const ofCycle = its.now().open
  expect(press()).toBe('/new?cycle=5')
  expect(its.now().open).toBe(ofCycle)
  end()
  const next = its.showsPage({ team: 'TST', cycle: 6 })
  expect(press()).toBe('/new?cycle=6')
  expect(now()).toMatchObject({ team: 'TST', cycle: 6, title: '' })
  expect(its.draft(ofCycle).title).toBe('Card the fleece')
  next()
})

test('"New issue" belongs to nothing after sub-issues that were filed with "Create another"', async () => {
  const { its, close, server } = await withParent()
  its.shows(close)
  its.opens('TST-1')
  its.setAnother(true)
  its.change({ ...its.draft(its.now().open), title: 'Buy the dye', priority: 2 })
  its.create(false)
  await until('it to be filed', () => its.now().filed !== undefined)
  // The next one is of the same kind, as long as New issue is open.
  expect(its.draft(its.now().open)).toMatchObject({ parent: 'TST-1', priority: 2, title: '' })
  its.opens()
  expect(its.draft(its.now().open)).toMatchObject(blank)
  expect(filings(server)).toBe(1)
})

test.each<[string, Partial<IssueDraft>]>([
  ['a title', { title: 'Buy' }],
  ['a text', { description: 'Blue' }],
  ['a line of "Done means"', { doneMeans: [{ id: 'line-0', text: 'It is here' }] }],
  ['a file', { files: [{ sha: 'a'.repeat(64), name: 'colors.txt' }] }],
  ['a priority', { priority: 1 }],
  ['a status', { status: 3 }],
  ['a label', { labels: [1] }],
  ['an owner', { owners: ['owner'] }],
  ['a day', { dueOn: '2026-12-31' }],
  ['another team', { team: 'WEB', project: null }],
  ['no project', { project: null }],
])('a sub-issue that got %s stays, and "New issue" goes on with it', async (_, change) => {
  const { its } = await withParent()
  its.opens('TST-1')
  const { open: id } = its.now()
  its.change({ ...its.draft(id), ...change })
  its.opens()
  expect(its.now().open).toBe(id)
  expect(its.draft(id)).toMatchObject({ parent: 'TST-1', ...change })
})

test('a sub-issue stays while a file is on its way to it', async () => {
  const { its, store } = await withParent()
  const { come } = slowFile(store)
  its.opens('TST-1')
  const { open: id } = its.now()
  its.attach(id, [new File(['x'], 'colors.txt')])
  its.opens()
  expect(its.now().open).toBe(id)
  come()
  await until('the file', () => its.draft(id).files.length === 1)
})

test('what comes back stands there as a whole, if there is only its beginning by now', async () => {
  const server = one()
  const [here, there] = [await open(server), await open(server)]
  here.its.change({ ...here.its.draft(here.its.now().open), title: 'Dye', description: 'A first sentence. And a second one.' })
  const { open: id } = here.its.now()
  await until('the draft', () => kept(server, id, 'description') === 'A first sentence. And a second one.')
  here.its.throwAway(id, here.store.allDrafts())
  await until('it to be gone', () => server.drafts.size === 0)
  there.store.write(aboutNew(id), 'description', 'A first sentence.')
  await until('the other words', () => here.its.draft(id).description !== '')
  here.its.putBack(id)
  await until('it to be back', () => kept(server, id) === 'Dye')
  expect(here.its.draft(id).description).toBe('A first sentence. And a second one.')
})

test('while New issue is closed, one typed title is one line in what isn’t saved', async () => {
  const server = one()
  const { its, store } = await open(server)
  server.goAway()
  write(its, 'Dye')
  const { open: id } = its.now()
  await until('all to wait', () => store.unsaved().length === 3)
  const said = () => store.unsaved().filter((one) => !its.isBeside(one)).map(({ op }) => JSON.stringify(op))
  expect(said()).toEqual([expect.stringContaining(`${id}.title`)])
  // Whoever lets the title go has let go of all that they wrote.
  store.unsaved().find((one) => !its.isBeside(one))?.drop()
  expect(said()).toEqual([])
})

test('a choice in a new issue that is saved already is a line of its own in what isn’t saved', async () => {
  const server = one()
  const { its, store } = await open(server)
  write(its, 'Dye')
  const { open: id } = its.now()
  await until('the draft', () => kept(server, id) === 'Dye' && !store.hasUnsaved())
  server.goAway()
  its.change({ ...its.draft(id), priority: 1 })
  await until('it to wait', () => store.unsaved().length === 1)
  expect(store.unsaved().filter(its.isBeside)).toEqual([])
})

const listItem = (title: string, ticked = false) => ({ line: { title, text: '', under: null, ticked }, duplicates: [] as string[] })

/** A server that adds lists as the real one does, and a window with a pasted list of two lines. */
async function pasted() {
  const server = one()
  const made: string[] = []
  server.answers['create_many'] = (op) => {
    const { issues, anyway } = (op as { create_many: { issues: NewIssue[]; anyway: boolean } }).create_many
    const likely = [...server.rows.values()].filter(({ title }) => issues.some((issue) => issue.title === title))
    if (!anyway && likely.length > 0) throw new Refused(409, { message: 'It looks like these.', detail: { issues: likely.map(({ id, title }) => ({ id, title })) }, life: null })
    return issues.map(({ title }) => {
      const id = `TST-${String(made.length + 2)}`
      made.push(id)
      server.change(id, { title })
      return id
    })
  }
  const lines = [listItem('Alpha'), listItem('Beta')]
  const windows = async (more: { patience?: Partial<Patience>; notes?: ReturnType<typeof ofOneWindow> } = {}) => {
    const { carrier, goes } = page(server)
    const its = await open(carrier, more.patience, more.notes)
    its.its.shows(its.close)
    return { ...its, goes }
  }
  type Window = Awaited<ReturnType<typeof windows>>
  const notes = ofOneWindow()
  const first = await windows({ notes })
  const id = first.its.now().open
  first.its.change({ ...first.its.draft(id), description: '- Alpha\n- Beta', list: 'title' })
  await until('the draft to be kept', () => kept(server, id, 'picks')?.includes('list title') === true && !first.store.hasUnsaved())
  /** As the page does it: with the ticks of the draft, and `anyway` if it showed likely copies. */
  const press = (at: Window, how: { ticks?: boolean[]; anew?: boolean } = {}) => {
    const draft = at.its.draft(id)
    const { issues, under } = toCreateMany(lines, how.ticks ?? resolveTicks(lines, draft.listTicks), draft, [], [])
    const isShown = at !== first && [...server.rows.values()].some(({ title }) => issues.some((issue) => issue.title === title))
    at.its.createMany(issues, under, isShown || how.anew === true, how.anew)
  }
  const answered = (at: Window) => until('the answer', () => at.its.now().creating === undefined && Object.keys(at.its.now().unsure).length === 0)
  /** It is added, and nobody hears of it: the server has a fault right after. */
  const pressAndLose = async (ticks?: boolean[]) => {
    server.byHand.add('create_many')
    press(first, { ...(ticks && { ticks }) })
    ;(await waiting(server)).lose({ done: true })
    ;(await waiting(server)).refuse(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
    server.byHand.delete('create_many')
    await answered(first)
  }
  return { server, made, id, lines, notes, first, windows, press, pressAndLose, answered }
}
type Pasted = Awaited<ReturnType<typeof pasted>>
type AtTheEnd = Pasted['first']

/** What happens, how many issues were made in all, how many are there, and what the last window says. */
const inBetween: [string, (now: Pasted) => Promise<AtTheEnd>, number, number, 'added' | 'already'][] = [
  ['the answer is lost, then the same press', async ({ first, press, pressAndLose }) => {
    await pressAndLose()
    press(first)
    return first
  }, 2, 2, 'already'],
  ['the answer is lost, then other ticks', async ({ first, press, pressAndLose }) => {
    await pressAndLose()
    press(first, { ticks: [true, false] })
    return first
  }, 2, 2, 'already'],
  ['the page is loaded anew before the answer, and the tick wasn’t saved', async ({ server, id, lines, notes, first, windows, press }) => {
    first.goes()
    const slow = await windows({ patience: { typing: 60_000 }, notes })
    server.byHand.add('create_many')
    slow.its.change({ ...slow.its.draft(id), listTicks: ticksToSaved(lines, [true, false]) })
    press(slow)
    const held = await waiting(server)
    slow.goes()
    held.answer()
    server.byHand.delete('create_many')
    const again = await windows({ notes })
    expect(resolveTicks(lines, again.its.draft(id).listTicks)).toEqual([true, true])
    press(again)
    return again
  }, 1, 1, 'already'],
  ['another window adds the same after the answer was lost', async ({ first, windows, press, pressAndLose }) => {
    await pressAndLose()
    first.goes()
    const other = await windows()
    press(other)
    return other
  }, 2, 2, 'already'],
  ['two windows at once', async ({ first, windows, press }) => {
    const other = await windows()
    press(first)
    press(other)
    return other
  }, 2, 2, 'added'],
  ['two windows at once, with other ticks', async ({ server, first, windows, press }) => {
    const other = await windows()
    server.byHand.add('create_many')
    press(first)
    press(other, { ticks: [true, false] })
    await until('both', () => server.held.length === 2)
    // The answer to the first is still on its way when the second one is refused.
    server.held.find(({ call }) => (call.op as { create_many: { issues: unknown[] } }).create_many.issues.length === 2)?.lose({ done: true })
    server.held.find(({ call }) => (call.op as { create_many: { issues: unknown[] } }).create_many.issues.length === 1)?.answer()
    return other
  }, 2, 2, 'already'],
  ['one of two goes into the trash, the page is loaded anew, then Add twice', async ({ server, notes, first, windows, press, pressAndLose, answered }) => {
    await pressAndLose()
    server.change('TST-2', null)
    first.goes()
    const again = await windows({ notes })
    press(again)
    await answered(again)
    press(again)
    return again
  }, 2, 1, 'already'],
  ['the same, and the owner wants the first line as a new issue', async ({ server, first, press, pressAndLose, answered }) => {
    await pressAndLose()
    server.change('TST-2', null)
    press(first)
    await answered(first)
    press(first, { ticks: [true, false], anew: true })
    return first
  }, 3, 2, 'added'],
  ['all go into the trash, then Add', async ({ server, first, press, pressAndLose }) => {
    await pressAndLose()
    server.change('TST-2', null)
    server.change('TST-3', null)
    press(first)
    return first
  }, 4, 2, 'added'],
  ['it is refused as likely, then added anyway', async ({ server, id, first, press, answered }) => {
    server.change('TST-1', { title: 'Alpha' })
    press(first)
    await answered(first)
    expect(first.its.now().refused[id]).toMatch(/choose Add again/)
    press(first)
    return first
  }, 2, 2, 'added'],
  ['“Save it again” after a no, a day later, then Add', async ({ server, first, windows, press, notes, answered }) => {
    server.byHand.add('create_many')
    press(first)
    ;(await waiting(server)).refuse(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
    await answered(first)
    server.byHand.delete('create_many')
    const again = () => {
      const [one] = first.store.unsaved().filter(({ op }) => typeof op === 'object' && 'create_many' in op)
      one?.again()
    }
    // It wasn't added, and another window has filed the first line since.
    server.change('TST-1', { title: 'Alpha' })
    again()
    await until('the no', () => first.store.unsaved().some(({ state, mayBeDone }) => state === 'refused' && !mayBeDone))
    server.change('TST-1', null)
    again()
    // The page goes before it can put the draft away.
    first.goes()
    await until('both', () => server.names().filter((name) => name === 'create_many').length === 3)
    const other = await windows({ notes })
    press(other)
    return other
  }, 2, 2, 'already'],
  ['all go into the trash, a second round is only saved, and the first one comes back', async ({ server, id, first, windows, press, pressAndLose, answered }) => {
    await pressAndLose()
    const rows = ['TST-2', 'TST-3'].map((one) => server.rows.get(one))
    for (const one of ['TST-2', 'TST-3']) server.change(one, null)
    server.byHand.add('create_many')
    press(first)
    ;(await waiting(server)).refuse(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
    await answered(first)
    await until('the round to be kept', () => kept(server, id, 'picks')?.includes('round 1') === true)
    server.byHand.delete('create_many')
    first.goes()
    for (const one of rows) if (one) server.change(one.id, one)
    const other = await windows()
    press(other)
    return other
  }, 2, 2, 'already'],
  ['a list with a likely copy is added, the answer is lost, then the same press', async ({ server, windows, press }) => {
    server.change('TST-1', { title: 'Alpha' })
    const one = await windows()
    server.byHand.add('create_many')
    press(one)
    ;(await waiting(server)).lose({ done: true })
    one.goes()
    server.byHand.delete('create_many')
    const other = await windows()
    press(other)
    return other
  }, 2, 2, 'already'],
]

test('a second Add confirms only the lines that were refused', async () => {
  const { server, id, first, lines, made, press, answered } = await pasted()
  server.change('TST-1', { title: 'Alpha' })
  first.its.change({ ...first.its.draft(id), listTicks: ticksToSaved(lines, [true, false]) })
  press(first)
  await answered(first)
  expect(first.its.now().refused[id]).toMatch(/choose Add again/)
  server.change('TST-1', { title: 'Beta' })
  first.its.change({ ...first.its.draft(id), listTicks: ticksToSaved(lines, [false, true]) })
  expect(first.its.now().refused[id]).toBeUndefined()
  press(first)
  await answered(first)
  expect(made).toEqual([])
  expect(first.its.now().refused[id]).toMatch(/choose Add again/)
})

test.each(inBetween)('a pasted list is added once: %s', async (_name, happens, made, there, says) => {
  const now = await pasted()
  const last = await happens(now)
  await now.answered(last)
  expect({ made: now.made.length, there: now.made.filter((id) => now.server.rows.has(id)).length }).toEqual({ made, there })
  const { added } = last.its.now()
  if (says === 'already') {
    expect(added[now.id]?.made).toHaveLength(made)
    expect(last.tells).not.toHaveBeenCalled()
    expect(last.its.draft(now.id).list).toBe('title')
  } else {
    expect(last.tells).toHaveBeenCalledOnce()
    expect(added).toEqual({})
    await until('the draft to go', () => last.its.now().open !== now.id && kept(now.server, now.id, 'description') === null)
  }
})

test('a stale paste conversion never overwrites newer words, and a second window’s title survives list filing', async () => {
  const server = one()
  server.answers['create_many'] = () => {
    server.change('TST-2', {})
    server.change('TST-3', {})
    return ['TST-2', 'TST-3']
  }

  const [here, there] = [await open(server), await open(server)]
  const { open: id } = here.its.now()
  const landed = { id, team: 'TST', from: 'title', text: '- Alpha\n- Beta', title: '- Alpha - Beta', description: '' } as const
  // User pasted into Title, then replaced it (or cleared it or switched teams) before ReadList arrived.
  here.its.change({ ...here.its.draft(id), title: 'Replaced title' })
  expect(await here.its.convertToList(landed)).toBe(false)
  expect(here.its.draft(id)).toMatchObject({ title: 'Replaced title', description: '' })
  expect(here.its.draft(id).list).toBeUndefined()

  here.its.change({ ...here.its.draft(id), title: '' })
  expect(await here.its.convertToList(landed)).toBe(false)
  expect(here.its.draft(id).list).toBeUndefined()

  here.its.change({ ...here.its.draft(id), title: '- Alpha - Beta', team: 'WEB' })
  expect(await here.its.convertToList(landed)).toBe(false)

  // Valid conversion succeeds, then a second window writes a title while create_many is in flight.
  expect(await here.its.convertToList({ ...landed, team: 'WEB' })).toBe(true)
  await until('list draft synced', () => there.its.draft(id).list === 'title')

  server.byHand.add('create_many')
  const { issues, under } = toCreateMany([listItem('Alpha'), listItem('Beta')], [true, true], here.its.draft(id), [], [])
  here.its.createMany(issues, under, false)
  const held = await waiting(server)

  there.its.change({ ...there.its.draft(id), title: 'Independent title from window 2' })
  await until('title arrived in window 1', () => here.its.draft(id).title === 'Independent title from window 2')
  held.answer()
  await until('filing done', () => here.tells.mock.calls.length === 1)
  expect(here.tells).toHaveBeenCalledWith('2 issues added', [expect.any(Number)], ['TST-2', 'TST-3'], 'Later edits are still in your draft.')
  expect(here.its.draft(id).title).toBe('Independent title from window 2')
})

test('whatever stops a list on its way from the title into the description or back, its words are there once', async () => {
  const text = '- Alpha\n- Beta'
  const title = '- Alpha - Beta'
  const single = { title, description: '', list: undefined }
  const many = { title: '', description: text, list: 'title' }
  for (const way of ['to a list', 'back']) {
    for (let saves = 0; saves <= 3; saves += 1) {
      const server = one()
      const its = await open(server)
      const { open: id } = its.its.now()
      const landed = { id, team: 'TST', from: 'title', text, title, description: '' } as const
      const isSettled = () => !its.store.hasUnsaved() && server.drafts.size === 2
      its.its.change({ ...its.its.draft(id), title })
      await until('the title', isSettled)
      if (way === 'back') {
        expect(await its.its.convertToList(landed)).toBe(true)
        await until('the title to go', isSettled)
      }
      const { carrier, goes } = page(server)
      let left = saves
      const stopped = await open({ ...carrier, call: (call, end) => {
        if (typeof call.op !== 'object' || !('window' in call.op) || typeof call.op.window !== 'object' || !('set_draft' in call.op.window)) return carrier.call(call, end)
        if (left === 0) goes()
        left -= 1
        return carrier.call(call, end)
      } })
      stopped.its.shows(() => undefined)
      const moving = way === 'back' ? stopped.its.writeOne(id) : stopped.its.convertToList(landed)
      moving.catch(() => undefined)
      await until('it to stop', () => left < 0 || (saves === 3 && left === 0))
      const after = await open(server)
      const seen = after.its.draft(id)
      const what = ({ title, description, list }: IssueDraft) => ({ title, description, list })
      // The second save decides, in either direction.
      expect(what(seen), `${way}, ${String(saves)} saves`).toEqual((way === 'back') === (saves < 2) ? many : single)
      // Then the other field is cleared, and nothing changes for whoever reads it.
      await until('the rest to go', () => !after.store.hasUnsaved() && server.drafts.size === 2)
      expect(what(after.its.draft(id))).toEqual(what(seen))
    }
  }
})

test('saved list ticks survive reopening in another window and follow a line’s words', async () => {
  const server = one()
  const first = await open(server)
  const { open: id } = first.its.now()
  const lines = [listItem('Alpha'), listItem('Beta'), listItem('Gamma', true)]
  const saved = ticksToSaved(lines, [false, true, true])
  first.its.change({ ...first.its.draft(id), description: '- Alpha\n- Beta\n- [x] Gamma', list: 'title', listTicks: saved })
  await until('ticks synced', () => kept(server, id, 'picks')?.includes('untick 1 Alpha') === true && !first.store.hasUnsaved())

  const second = await open(server)
  expect(second.its.now().open).toBe(id)
  expect(resolveTicks(lines, second.its.draft(id).listTicks)).toEqual([false, true, true])
  // Adding a new line above or renaming a line moves ticks by words, not by position.
  expect(resolveTicks([listItem('Added'), ...lines], second.its.draft(id).listTicks)).toEqual([true, false, true, true])
  expect(resolveTicks([listItem('Alpha edited'), listItem('Beta'), listItem('Gamma', true)], second.its.draft(id).listTicks)).toEqual([true, true, true])
})
