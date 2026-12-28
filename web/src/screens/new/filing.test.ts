import { afterEach, expect, test, vi } from 'vitest'
import type { Carrier } from '../../store/carrier.ts'
import { fewBasics, Listed, row, type Held } from '../../store/listed.ts'
import { textOf } from '../../store/ops.ts'
import { Store, type Patience } from '../../store/store.ts'
import { NewIssues } from './filing.ts'
import { aboutNew } from './kept.ts'

/** Waits for something, and never for a time. */
async function until(what: string, so: () => boolean) {
  const began = Date.now()
  while (!so()) {
    if (Date.now() - began > 10_000) throw new Error(`waited too long for: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}

const stores: Store[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.close()
})
async function open(server: Carrier, patience: Partial<Patience> = {}) {
  const store = new Store(server, { first: 2, longest: 5, typing: 5, ...patience })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')
  const its = new NewIssues(store)
  const [close, tells] = [vi.fn<() => void>(), vi.fn<(text: string, events: readonly number[], issues: readonly string[], note?: string) => void>()]
  its.onFiled(tells)
  return { store, its, close, tells }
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
  its.change({ ...its.draft(id), title: 'Dye', project: 7 })
  await until('the draft', () => kept(server, id) === 'Dye' && server.basics.prefs['new.open'] === id)
  const later = await open(server)
  expect(later.its.now().open).toBe(id)
  expect(later.its.draft(id)).toMatchObject({ title: 'Dye', team: 'TST', project: 7 })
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
  expect(tells).toHaveBeenCalledExactlyOnceWith('TST-2 is filed.', [2], ['TST-2'], undefined)
  expect(its.now()).toMatchObject({ creating: undefined, begins: { team: 'TST', project: 7, priority: 0 } })
  expect(its.now().open).not.toBe(id)
  await until('the drafts to go', () => server.drafts.size === 0)
  expect(filings(server)).toBe(1)
  // The next window knows where the last one was filed.
  await until('the last place', () => server.basics.prefs['new.last'] !== undefined)
  expect((await open(server)).its.now().begins).toEqual({ team: 'TST', project: 7, priority: 0 })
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
  expect(its.now().unsure[id]).toMatch(/Kept only in this window|hasn’t taken this yet/)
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
  expect(its.now().refused[id]).toMatch(/press “Create issue” again/)
  its.create(true)
  const { call } = await waiting(server)
  expect(call.op).toMatchObject({ owner: { file_issue: { anyway: true } } })
})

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
  await until('the no', () => id in its.now().refused)
  expect(store.hasUnsaved()).toBe(true)
  its.create(false)
  const again = await waiting(server)
  expect(again.call.request_id).toBe(first.call.request_id)
  again.answer()
  await until('the end', () => close.mock.calls.length === 1)
  expect(store.hasUnsaved()).toBe(false)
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
  await until('the no', () => id in its.now().refused)
  write(its, 'Dye the wool')
  expect(its.now().refused).toEqual({})
  its.create(false)
  const next = await waiting(server)
  expect(next.call.request_id).not.toBe(first.call.request_id)
  next.answer()
  await until('the end', () => close.mock.calls.length === 1)
  // The older one would be a second issue, for whoever saves it again from that list.
  expect(store.unsaved().filter(({ op }) => typeof op === 'object' && 'owner' in op)).toEqual([])
})

test('with "Create another" the next one begins at the press, and a no brings the sent one back among the drafts', async () => {
  const server = one()
  server.byHand.add('file_issue')
  const { its, close } = await open(server)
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
  const { its } = await open(server)
  write(its, 'Dye')
  const { open: id } = its.now()
  its.attach(id, [new File(['a'], 'a.csv')])
  expect(its.now().coming[id]).toBe(1)
  its.begin()
  await until('the file', () => its.draft(id).files.length === 1)
  expect(its.draft(id)).toMatchObject({ title: 'Dye', files: [{ name: 'a.csv' }] })
  expect(its.now().coming).toEqual({})
})

test('a draft with nothing but a team is let go when another one opens', async () => {
  const server = one()
  const { its } = await open(server)
  its.change({ ...its.draft(its.now().open), team: 'WEB' })
  await until('the team', () => server.drafts.size === 1)
  its.begin('Spin')
  await until('only the other', () => [...server.drafts.values()].every(({ key }) => key.includes(its.now().open)) && server.drafts.size === 2)
})
