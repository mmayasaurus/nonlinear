import { afterEach, expect, test } from 'vitest'
import type { Edit } from '../wire/Edit.ts'
import type { Field } from '../wire/Field.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { Lost, Refused } from './carrier.ts'
import { Listed, row, type Held } from './listed.ts'
import { Store } from './store.ts'
import { words } from './words.ts'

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

async function open(server: Listed) {
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')
  return store
}

const one = () => new Listed([row('TST-1'), row('TST-2')])

const edit = (id: string, field: Field, from: JsonValue, to: JsonValue): Edit[] => [
  { what: { issue: id }, changes: [{ field, from, to }] },
]

/** Every title that a screen gets to see. */
function titles(store: Store, id = 'TST-1'): (string | undefined)[] {
  const seen = [store.row(id)?.title]
  store.subscribe(() => {
    const now = store.row(id)?.title
    if (now !== seen.at(-1)) seen.push(now)
  })
  return seen
}

const held = (server: Listed): Held => {
  const [first] = server.held
  if (!first) throw new Error('nothing waits')
  return first
}

const outcome = (promise: Promise<unknown>) => promise.then(() => 'kept', (why: unknown) => why)

test('a change by an agent shows without a reload', async () => {
  const server = one()
  const store = await open(server)
  const [, second] = store.rows()
  server.change('TST-1', { title: 'By an agent' })
  await until('the title', () => store.row('TST-1')?.title === 'By an agent')
  expect(store.rows().map(({ title }) => title)).toEqual(['By an agent', 'The issue TST-2'])
  // What didn't change is the same object, so it isn't drawn again.
  expect(store.rows()[1]).toBe(second)
  server.change('TST-3', {})
  await until('the new one', () => store.rows().length === 3)
  server.change('TST-1', null)
  await until('it to go', () => store.row('TST-1') === undefined)
})

test('an edit shows at once, and stays without a jump when the server has it', async () => {
  const server = one()
  const store = await open(server)
  const seen = titles(store)
  const saved = store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine'))
  expect(store.row('TST-1')?.title).toBe('Mine')
  expect(store.unsaved()).toMatchObject([{ state: 'saving' }])
  await saved
  await until('all to be here', () => store.unsaved().length === 0)
  server.change('TST-2', { title: 'x' })
  await until('the next change', () => store.row('TST-2')?.title === 'x')
  expect(seen).toEqual(['The issue TST-1', 'Mine'])
})

test('an edit that is refused is taken back with the server’s own sentence', async () => {
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const seen = titles(store)
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  held(server).refuse(400, 'A title can have 200 characters at most.')
  expect(await saved).toBeInstanceOf(Refused)
  await until('it to be taken back', () => store.row('TST-1')?.title === 'The issue TST-1')
  expect(seen).toEqual(['The issue TST-1', 'Mine', 'The issue TST-1'])
  // And what was typed is still there, until somebody lets it go.
  const [left] = store.unsaved()
  expect(left).toMatchObject({ state: 'refused', says: 'A title can have 200 characters at most.' })
  expect(left?.op).toEqual({ edit: edit('TST-1', 'title', 'The issue TST-1', 'Mine') })
  left?.drop()
  expect(store.unsaved()).toEqual([])
})

test('both values are there when the field has moved on, and either can win', async () => {
  for (const which of ['mine', 'theirs'] as const) {
    const server = one()
    const store = await open(server)
    server.byHand.add('edit')
    const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
    server.change('TST-1', { title: 'Theirs' })
    held(server).answer()
    expect(await saved).toBeInstanceOf(Refused)
    await until('theirs to show', () => store.row('TST-1')?.title === 'Theirs')
    const [changed] = store.unsaved()
    expect(changed).toMatchObject({
      state: 'changed',
      both: { about: 'TST-1', field: 'title', now: 'Theirs', mine: 'Mine' },
    })
    server.byHand.clear()
    changed?.answer(which)
    await until('it to be over', () => store.unsaved().length === 0)
    expect(server.rows.get('TST-1')?.title).toBe(which === 'mine' ? 'Mine' : 'Theirs')
    // The text that lost is kept as a draft, and the server has it.
    if (which === 'theirs') {
      await until('the draft', () => store.drafts('TST-1').states['title']?.state === 'saved')
      expect(store.drafts('TST-1').drafts).toEqual({ title: { from: 'Theirs', text: 'Mine' } })
      expect(server.basics.prefs['draft.TST-1.title']).toEqual({ from: 'Theirs', text: 'Mine' })
    }
  }
})

test('of two edits to one field the last one counts, also if the first is slow or refused', async () => {
  for (const first of ['answered late', 'refused', 'changed'] as const) {
    const server = one()
    const store = await open(server)
    server.byHand.add('edit')
    const seen = titles(store)
    const both = [
      outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'First'))),
      outcome(store.edit(edit('TST-1', 'title', 'First', 'Second'))),
    ]
    // The second waits, so no two answers can overtake each other.
    expect(server.held).toHaveLength(1)
    if (first === 'refused') held(server).refuse(400, 'No.')
    else {
      if (first === 'changed') server.change('TST-1', { title: 'Theirs' })
      held(server).answer()
    }
    await until('the second to be sent', () => server.held.length === 1)
    held(server).answer()
    await Promise.all(both)
    if (first === 'changed') {
      await until('both values', () => store.unsaved()[0]?.state === 'changed')
      expect(store.unsaved()).toHaveLength(1)
      expect(store.unsaved()[0]?.both).toMatchObject({ now: 'Theirs', mine: 'Second' })
      continue
    }
    await until('all to be here', () => store.unsaved().length === 0)
    expect(server.rows.get('TST-1')?.title).toBe('Second')
    expect(store.row('TST-1')?.title).toBe('Second')
    expect(seen).toEqual(['The issue TST-1', 'First', 'Second'])
  }
})

test('nothing jumps while somebody else changes the same row', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const seen = titles(store)
  const saved = store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine'))
  for (const priority of [1, 2, 3]) {
    server.change('TST-1', { priority })
    await until('the priority', () => store.row('TST-1')?.priority === priority)
  }
  held(server).answer()
  await saved
  await until('all to be here', () => store.unsaved().length === 0)
  expect(store.row('TST-1')).toMatchObject({ title: 'Mine', priority: 3 })
  expect(seen).toEqual(['The issue TST-1', 'Mine'])
})

test('an answer that got lost: it is sent again as the same request, and done once', async () => {
  for (const done of [true, false]) {
    const server = one()
    const store = await open(server)
    server.byHand.add('comment')
    const saved = store.call({ comment: { id: 'TST-1', body: 'Some words' } })
    let count = 0
    server.answers = { comment: () => ++count }
    held(server).lose({ done })
    server.goAway()
    await until('the window to notice', () => store.standing().is === 'away')
    expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.onlyHere }])
    server.byHand.clear()
    server.comeBack('two')
    expect(await saved).toBe(1)
    expect(count).toBe(1)
    const ids = server.sent.filter(({ op }) => typeof op === 'object' && 'comment' in op).map(({ request_id }) => request_id)
    // It may go more than once before the window notices that nobody is there.
    expect(ids.length).toBeGreaterThan(1)
    expect(new Set(ids).size).toBe(1)
    expect(store.unsaved()).toEqual([])
  }
})

test('what opens something on the Mac is never asked for twice', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('pick_folder')
  const picked = outcome(store.call({ window: { pick_folder: { why: 'Where to' } } }))
  held(server).lose()
  expect(await picked).toEqual(new Lost(words.unsureOnce))
  expect(server.names().filter((name) => name === 'pick_folder')).toHaveLength(1)
})

test('while the server is away everything stays, and it comes back by itself', async () => {
  const server = one()
  const store = await open(server)
  const before = store.rows()
  expect(store.notNow()).toBeUndefined()
  const left = Date.now()
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const standing = store.standing()
  expect(standing.is === 'away' && standing.asOf).toBeGreaterThanOrEqual(left - 1000)
  expect(store.rows()).toBe(before)
  expect(store.notNow()).toBe(words.notWhileAway)
  expect(await outcome(store.call({ search: { words: 'x', limit: 5 } }))).toEqual(new Lost(words.away))
  server.change('TST-1', { title: 'Meanwhile' })
  server.comeBack()
  await until('it to be back', () => store.standing().is === 'here')
  expect(store.row('TST-1')?.title).toBe('Meanwhile')
  expect(store.notNow()).toBeUndefined()
})

test('what was typed while the server was away is saved as soon as it is back', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', { from: '', text: 'Half a sentence' })
  const saved = store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine'))
  const { drafts, states } = store.drafts('TST-1')
  expect(drafts).toEqual({ comment: { from: '', text: 'Half a sentence' } })
  expect(states).toEqual({ comment: { state: 'only_here', says: words.onlyHere } })
  server.comeBack('two')
  await saved
  await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  expect(server.basics.prefs['draft.TST-1.comment']).toEqual({ from: '', text: 'Half a sentence' })
  expect(server.rows.get('TST-1')?.title).toBe('Mine')
})

test('a server with other data: all is loaded anew, and nothing typed goes there by itself', async () => {
  const server = one()
  const store = await open(server)
  for (let i = 0; i < 5; i++) server.change('TST-2', { priority: i })
  await until('the priority', () => store.row('TST-2')?.priority === 4)
  for (const at of [2, 40]) {
    // An older one, and one that has gone further than this window had seen.
    server.goAway()
    await until('the window to notice', () => store.standing().is === 'away')
    const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', `Mine ${String(at)}`)))
    store.write('TST-1', 'comment', { from: '', text: 'Half a sentence' })
    const other = `Of the backup ${String(at)}`
    server.comeBack(`life ${String(at)}`, { rows: [row('TST-1', { title: other })], at })
    await until('the other data', () => store.standing().is === 'here')
    expect(await saved).toEqual(new Lost(words.otherData))
    expect(store.rows()).toHaveLength(1)
    expect(server.rows.get('TST-1')?.title).toBe(other)
    expect(server.basics.prefs).not.toHaveProperty('draft.TST-1.comment')
    expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Half a sentence')
    expect(store.drafts('TST-1').states['comment']).toEqual({ state: 'only_here', says: words.otherData })
    // Whoever looks at it can still save it, for what is there now.
    const mine = store.unsaved().find(({ op }) => typeof op === 'object' && 'edit' in op)
    expect(mine).toMatchObject({ state: 'only_here', says: words.otherData })
    mine?.again()
    await until('it to be saved', () => server.rows.get('TST-1')?.title === `Mine ${String(at)}`)
    // Typing on saves it in the usual way.
    store.write('TST-1', 'comment', { from: '', text: 'A whole sentence.' })
    await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
    store.write('TST-1', 'comment', null)
    await until('no draft', () => server.basics.prefs['draft.TST-1.comment'] === null)
    await until('all to be here', () => store.unsaved().length === 0)
    server.change('TST-1', { title: 'The issue TST-1' })
    await until('the old title', () => store.row('TST-1')?.title === 'The issue TST-1')
  }
})

test('Nonlinear was started again: this window says so, and keeps what is only here', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const comment = outcome(store.call({ comment: { id: 'TST-1', body: 'Some words' } }))
  store.write('TST-1', 'description', { from: '', text: 'A long text' })
  server.isOver = true
  server.goAway()
  server.isGone = false
  await until('the window to notice', () => store.standing().is === 'over')
  expect(store.standing()).toMatchObject({ is: 'over', says: 'Nonlinear was started again.' })
  expect(await comment).toEqual(new Lost(words.overUnsure))
  expect(store.notNow()).toBe(words.notInThisWindow)
  expect(store.drafts('TST-1').drafts['description']?.text).toBe('A long text')
  expect(store.drafts('TST-1').states['description']).toEqual({ state: 'only_here', says: words.over })
  expect(store.unsaved().map(({ says }) => says).sort()).toEqual([words.over, words.overUnsure].sort())
  // What is typed after that is kept, and called by its name too.
  store.write('TST-1', 'description', { from: '', text: 'A longer text' })
  await until('it to be in the list', () => JSON.stringify(store.unsaved()).includes('A longer text'))
  expect(store.rows()).toHaveLength(2)
})

test('after a break the window asks from the last number it saw, and misses nothing', async () => {
  const server = one()
  const store = await open(server)
  for (let i = 1; i <= 500; i++) {
    server.change(`TST-${String((i % 40) + 1)}`, i % 7 === 0 ? null : { title: `Title ${String(i)}` })
    if (i % 25 === 0) server.cut()
    if (i % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const fresh = await open(server)
  await until('the same as a fresh load', () => JSON.stringify(store.rows()) === JSON.stringify(fresh.rows()))
  // It never loaded everything again.
  const all = server.sent.filter(({ op }) => JSON.stringify(op).includes('"current"'))
  expect(all).toHaveLength(2)
})

test('after too many changes it loads everything anew', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.rows = new Map([['TST-9', row('TST-9')]])
  server.at = 0
  server.comeBack()
  await until('it to be back', () => store.standing().is === 'here')
  expect(store.rows().map(({ id }) => id)).toEqual(['TST-9'])
})

test('a choice shows at once, and the last one counts', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_pref')
  for (const value of ['one', 'two', 'three']) {
    store.setPref('list.height', value)
    expect(store.pref('list.height')).toBe(value)
  }
  held(server).answer()
  await until('the last one to be sent', () => server.held.length === 1)
  held(server).answer()
  await until('all to be here', () => store.unsaved().length === 0)
  expect(server.basics.prefs['list.height']).toBe('three')
  expect(store.pref('list.height')).toBe('three')
  expect(server.names().filter((name) => name === 'set_pref')).toHaveLength(2)
  // One that is refused is taken back.
  store.setPref('list.height', 'too long')
  held(server).refuse(400, 'Make it shorter.')
  await until('it to be taken back', () => store.pref('list.height') === 'three')
  expect(store.unsaved()).toMatchObject([{ state: 'refused', says: 'Make it shorter.' }])
})

test('a draft that is refused stays in its field', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_pref')
  store.write('TST-1', 'description', { from: '', text: 'Much too long' })
  await until('it to be sent', () => server.held.length === 1)
  held(server).refuse(400, 'Make it shorter.')
  await until('the answer', () => store.drafts('TST-1').states['description']?.state === 'refused')
  expect(store.drafts('TST-1').drafts['description']?.text).toBe('Much too long')
  expect(store.unsaved()).toHaveLength(1)
})

test('what a screen watches is asked for again when what it goes by changes', async () => {
  const server = one()
  let count = 0
  server.answers = { ask_list: () => ++count, view: () => ({ id: 'TST-1', title: `View ${String(++count)}`, comments: [] }) }
  const store = await open(server)
  const stop = store.watch('ask_list', { parts: ['asks'] })
  await until('an answer', () => store.answered('ask_list').answer === 1)
  server.change('TST-1', { priority: 1 })
  await until('the row', () => store.row('TST-1')?.priority === 1)
  expect(store.answered('ask_list').answer).toBe(1)
  server.changePart('asks', {})
  await until('the next answer', () => store.answered('ask_list').answer === 2)
  stop()
  server.changePart('asks', {})
  server.change('TST-1', { priority: 2 })
  await until('the row', () => store.row('TST-1')?.priority === 2)
  expect(server.names().filter((name) => name === 'ask_list')).toHaveLength(2)
})
