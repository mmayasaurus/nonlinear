import { afterEach, expect, test, vi } from 'vitest'
import type { Drafting } from '../parts/drafts.ts'
import * as notifications from '../parts/toast.tsx'
import { CODE_QUOTES_DRAFT, readQuotesDraft } from '../parts/side-tabs/code-quote.ts'
import { Drafts } from '../screens/code/drafts.ts'
import { noteOnFile } from '../screens/code/use-notes.tsx'
import { writeRuleWords, WORDS } from '../screens/house-rules/composer.tsx'
import { ruleScope, WHOM } from '../screens/house-rules/who.tsx'
import { keptThings, saidOf } from '../screens/new/kept-things.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Edit } from '../wire/Edit.ts'
import type { Field } from '../wire/Field.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import type { Op } from '../wire/Op.ts'
import type { Reply } from '../wire/Reply.ts'
import { asksOthers, callName } from './calls.ts'
import { Lost, Refused, type Carrier } from './carrier.ts'
import { fewBasics, filing, Listed, row, type Held } from './listed.ts'
import { asKept, changesLinks, insideOf, isKeptIn, prefOf, textOf, writtenIn } from './ops.ts'
import { basicsWith, rowWith, same, viewWith } from './shown.ts'
import { Store, type Patience, type PutAway } from './store.ts'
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
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function open(server: Carrier, patience: Partial<Patience> = {}) {
  const store = new Store(server, { first: 2, longest: 5, typing: 5, ...patience })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')
  return store
}

const one = () => new Listed([row('TST-1'), row('TST-2')])

test('settings and models of one chat reach the server in order, even after leaving the chat', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('chats')
  const tune = (effort: string) => ({ window: { chats: { tune: { chat: 1, tuning: { effort }, instructions: null } } } })
  const model = (id: number) => ({ window: { chats: { model: { chat: 1, model: id } } } })
  const changes = [tune('high'), tune('low'), model(2), model(3)]
  const saved = changes.map((op) => store.send(op).answer)
  for (const op of changes) {
    await until('a change of the chat', () => server.held.length > 0)
    expect(server.held.map(({ call }) => call.op)).toEqual([op])
    held(server).answer(null)
  }
  await Promise.all(saved)
})

/** One window's own way to the server. It can be cut for this window alone, and its stream can
    be held up, as when the news of a change is still on its way to it. */
function wayOf(server: Listed) {
  let isGone = false
  let isDeaf = false
  const waiting: (() => void)[] = []
  const streams = new Set<AbortController>()
  const carrier: Carrier = {
    call: (call, ends) => (isGone ? Promise.reject(new Lost('gone')) : server.call(call, ends)),
    changes: (at, heard, ends) => {
      if (isGone) return Promise.reject(new Lost('gone'))
      const mine = new AbortController()
      ends.addEventListener('abort', () => { mine.abort() })
      streams.add(mine)
      const hears = (said: Reply | null) => {
        if (isDeaf) waiting.push(() => { heard(said) })
        else heard(said)
      }
      return server.changes(at, hears, mine.signal)
    },
    file: server.file,
  }
  return {
    carrier,
    away: () => {
      isGone = true
      for (const stream of streams) stream.abort()
      streams.clear()
    },
    back: () => { isGone = false },
    deaf: () => { isDeaf = true },
    hears: () => {
      isDeaf = false
      for (const tell of waiting.splice(0)) tell()
    },
  }
}

const draftOn = (server: Listed, key: string) => (server.drafts.get(key)?.value as { text?: string } | undefined)?.text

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

/** Each text that the window says it put away, as `<NotSaved />` hears of it. */
function putAwayIn(store: Store): PutAway[] {
  const all: PutAway[] = []
  store.onPutAway((one) => all.push(one))
  return all
}

/** The owner types a title and presses Enter. Somebody else was first, so the window asks. */
async function asksAboutTheTitle(server: Listed, store: Store, field: 'title' | 'area' = 'title') {
  store.write('TST-1', field, 'Mine', 'As it was')
  server.change('TST-1', { [field]: 'Theirs' })
  await until('their text', () => store.row('TST-1')?.[field] === 'Theirs')
  store.saveField({ issue: 'TST-1' }, field, 'shown')?.catch(() => undefined)
  await until('the question', () => store.unsaved().some(({ state }) => state === 'changed'))
  const asked = store.unsaved().find(({ state }) => state === 'changed')
  if (!asked) throw new Error('nothing is asked')
  return asked
}

test('a change by an agent shows without a reload', async () => {
  const server = one()
  const store = await open(server)
  const [, second] = store.rows()
  server.change('TST-1', { title: 'By an agent' })
  await until('the title', () => store.row('TST-1')?.title === 'By an agent')
  expect(store.rows().map(({ title }) => title)).toEqual(['By an agent', 'The issue TST-2'])
  // What didn't change is the same object, so it isn't drawn again.
  expect(store.rows()[1]).toBe(second)
  // Also if it was named, and came again as it was.
  server.change('TST-2', {})
  server.change('TST-3', {})
  await until('the new one', () => store.rows().length === 3)
  expect(store.rows()[1]).toBe(second)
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
    const said = putAwayIn(store)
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
    // The text that lost is put away, and the window says so. It is no draft of the field.
    expect(said).toMatchObject(which === 'theirs' ? [{ what: { issue: 'TST-1' }, field: 'title', text: 'Mine' }] : [])
    expect(store.drafts('TST-1').drafts).toEqual({})
    expect(server.drafts.has('draft.TST-1.title')).toBe(false)
  }
})

test('two successive cycle picks go onto the settings shown when the owner answers', async () => {
  const server = one()
  const what = { team: 'TST' }
  const first = { weeks: 2, weekday: 1, ahead: 2, carry: true }
  const other = { ...first, weekday: 3 }
  const latest = { ...other, carry: false }
  const teams = (cycles: typeof first) => server.basics.teams.map((team) => ({ ...team, cycles }))
  server.basics = { ...server.basics, teams: teams(first) }
  const store = await open(server)
  server.byHand.add('edit')
  const edit = (from: typeof first, to: typeof first): Edit[] => [{ what, changes: [{ field: 'cycles', from, to }] }]
  const longer = { ...first, weeks: 3 }
  const oneMore = { ...longer, ahead: 3 }
  const saved = [outcome(store.edit(edit(first, longer))), outcome(store.edit(edit(longer, oneMore)))]
  const conflict = () => { held(server).refuse(409, 'Changed.', { field: 'cycles', changed: what, now: other }) }
  server.basics = { ...server.basics, teams: teams(other) }
  conflict()
  await until('the second pick', () => server.held.length === 1)
  conflict()
  await Promise.all(saved)
  server.changePart('teams', { teams: teams(latest) })
  await until('the latest settings', () => same(store.unsaved()[0]?.both?.now, latest))
  const [change] = store.unsaved()
  const combined = { ...latest, weeks: 3, ahead: 3 }
  expect(change?.both?.mine).toEqual(combined)
  change?.answer('mine', latest)
  expect(held(server).call.op).toEqual({ edit: edit(latest, combined) })
  held(server).answer([])
})

/** Two issues get a new title in one call, and somebody else changes one of them first. */
async function oneOfTwoClashes(which: 'TST-1' | 'TST-2') {
  const server = new Listed([row('TST-1', { title: 'One' }), row('TST-2', { title: 'Two' })])
  const store = await open(server)
  const said = putAwayIn(store)
  server.byHand.add('edit')
  const saved = outcome(
    store.edit([
      { what: { issue: 'TST-1' }, changes: [{ field: 'title', from: 'One', to: 'Mine for TST-1' }] },
      { what: { issue: 'TST-2' }, changes: [{ field: 'title', from: 'Two', to: 'Mine for TST-2' }] },
    ]),
  )
  server.change(which, { title: 'Theirs' })
  held(server).answer()
  expect(await saved).toBeInstanceOf(Refused)
  await until('theirs to show', () => store.row(which)?.title === 'Theirs')
  server.byHand.clear()
  const [asked] = store.unsaved()
  const edits = () => server.sent.flatMap(({ op }) => (typeof op === 'object' && 'edit' in op ? [op.edit] : []))
  return { server, store, said, asked, edits }
}

for (const which of ['TST-1', 'TST-2'] as const) {
  const other = which === 'TST-1' ? 'TST-2' : 'TST-1'
  test(`a conflict in an edit of several issues is about the one that somebody else changed: ${which}`, async () => {
    // What is shown is that issue's, and not the first one's that has such a field.
    const { asked } = await oneOfTwoClashes(which)
    expect(asked).toMatchObject({
      state: 'changed',
      both: { about: which, what: { issue: which }, field: 'title', now: 'Theirs', mine: `Mine for ${which}` },
    })

    // "Mine" expects what was shown of that issue. Of the other one, what it expected before.
    const mine = await oneOfTwoClashes(which)
    mine.asked?.answer('mine', 'Theirs')
    await until('it to be saved', () => mine.store.unsaved().length === 0)
    expect([mine.server.rows.get(which)?.title, mine.server.rows.get(other)?.title]).toEqual([`Mine for ${which}`, `Mine for ${other}`])
    const from = (id: string) => mine.edits().at(-1)?.find(({ what }) => same(what, { issue: id }))?.changes[0]?.from
    expect([from(which), from(other)]).toEqual(['Theirs', other === 'TST-1' ? 'One' : 'Two'])
    expect(mine.said).toEqual([])

    // "Both" is made of that issue's two texts.
    const both = await oneOfTwoClashes(which)
    both.asked?.answer('both', 'Theirs')
    await until('it to be saved', () => both.store.unsaved().length === 0)
    expect([both.server.rows.get(which)?.title, both.server.rows.get(other)?.title]).toEqual([`Theirs Mine for ${which}`, `Mine for ${other}`])

    // "Theirs" puts that issue's text away, and says so. Nobody asked about the other issue:
    // its title is saved.
    const theirs = await oneOfTwoClashes(which)
    theirs.asked?.answer('theirs', 'Theirs')
    await until('the rest to be saved', () => theirs.store.unsaved().length === 0 && theirs.server.rows.get(other)?.title === `Mine for ${other}`)
    expect(theirs.server.rows.get(which)?.title).toBe('Theirs')
    expect(theirs.said).toMatchObject([{ what: { issue: which }, field: 'title', text: `Mine for ${which}` }])
    expect(theirs.said).toHaveLength(1)
    expect(theirs.edits().at(-1)).toEqual([{ what: { issue: other }, changes: [{ field: 'title', from: other === 'TST-1' ? 'One' : 'Two', to: `Mine for ${other}` }] }])
  })
}

test('which thing a conflict is about is what the server says, in the words of the call', async () => {
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const refusedWith = async (edits: Edit[], detail: JsonValue) => {
    const saved = outcome(store.edit(edits))
    held(server).refuse(409, 'Another one by now.', detail)
    await saved
    const asked = store.unsaved().at(-1)
    return asked?.both
  }
  const goals: Edit[] = [
    { what: { project: 7 }, changes: [{ field: 'goal', from: 'Old', to: 'Mine for 7' }] },
    { what: { project: 8 }, changes: [{ field: 'goal', from: 'Old', to: 'Mine for 8' }] },
  ]
  // A project is called by its name in a sentence. Only `changed` says which one it is.
  expect(await refusedWith(goals, { what: 'the project "Eight"', field: 'goal', now: 'Theirs', changed: { project: 8 } })).toMatchObject({
    what: { project: 8 }, mine: 'Mine for 8',
  })
  // An issue that has another ID by now is named as the call named it.
  const titles: Edit[] = [edit('TST-1', 'title', 'a', 'Mine for TST-1')[0], edit('TST-2', 'title', 'a', 'Mine for TST-2')[0]].flatMap((one) => one ?? [])
  expect(await refusedWith(titles, { what: 'OTH-1', field: 'title', now: 'Theirs', changed: { issue: 'TST-2' } })).toMatchObject({
    what: { issue: 'TST-2' }, mine: 'Mine for TST-2',
  })
  // A server that doesn't say it: then by the ID in its sentence, if the call has that.
  expect(await refusedWith(titles, { what: 'TST-2', field: 'title', now: 'Theirs' })).toMatchObject({ what: { issue: 'TST-2' }, mine: 'Mine for TST-2' })
  // And a field of another thing in the same call is never taken for it.
  const mixed: Edit[] = [
    { what: { issue: 'TST-1' }, changes: [{ field: 'title', from: 'a', to: 'A title' }, { field: 'priority', from: 0, to: 1 }] },
    { what: { issue: 'TST-2' }, changes: [{ field: 'priority', from: 0, to: 2 }] },
  ]
  expect(await refusedWith(mixed, { what: 'TST-2', field: 'priority', now: 3, changed: { issue: 'TST-2' } })).toMatchObject({ what: { issue: 'TST-2' }, mine: 2 })
})

test('a conflict about a project, a team or a comment shows what is there now, and not only what was there at the refusal', async () => {
  const project = { id: 7, team: 'TST', name: 'Seven', goal: 'Old', color: null, state: 'planned', priority: 0, labels: [], lead: null, starts_on: null, due_on: null, health: null, agreement: '', orchestrator: null, shown_name: null }
  const team = fewBasics.teams[0]
  if (!team) throw new Error('There is no team.')
  const cases = [
    { what: { project: 7 }, field: 'goal', part: 'projects', now: (goal: string) => ({ projects: [{ ...project, goal }] }) },
    { what: { team: 'TST' }, field: 'name', part: 'teams', now: (name: string) => ({ teams: [{ ...team, name }] }) },
  ] as const
  for (const { what, field, part, now } of cases) {
    const server = new Listed([row('TST-1')], now('Old'))
    const store = await open(server)
    server.byHand.add('edit')
    const saved = outcome(store.edit([{ what, changes: [{ field, from: 'Old', to: 'Mine' }] }]))
    server.changePart(part, now('First'))
    held(server).refuse(409, 'Another one by now.', { what: 'it', field, now: 'First', changed: what })
    await saved
    expect(store.unsaved()[0]?.both).toMatchObject({ what, now: 'First', mine: 'Mine' })
    server.changePart(part, now('Latest'))
    await until('the latest to be known', () => store.unsaved()[0]?.both?.now === 'Latest')
    // "Mine" expects what is there, so it isn't refused a second time for that.
    server.byHand.clear()
    server.answers = { edit: () => [1] }
    store.unsaved()[0]?.answer('mine', store.unsaved()[0]?.both?.now)
    await until('it to be saved', () => store.unsaved().length === 0)
    const last = server.sent.flatMap(({ op }) => (typeof op === 'object' && 'edit' in op ? [op.edit] : [])).at(-1)
    expect(last).toEqual([{ what, changes: [{ field, from: 'Latest', to: 'Mine' }] }])
  }

  // A comment is on the page of its issue, if a screen shows that.
  const server = new Listed([row('TST-1')])
  let body = 'Old'
  server.answers = { view: () => ({ id: 'TST-1', title: 'The issue TST-1', comments: [{ id: 5, body }] }) }
  const store = await open(server)
  store.watch({ view: { id: 'TST-1' } }, { issues: ['TST-1'] })
  server.byHand.add('edit')
  const saved = outcome(store.edit([{ what: { comment: 5 }, changes: [{ field: 'body', from: 'Old', to: 'Mine' }] }]))
  body = 'First'
  held(server).refuse(409, 'Another one by now.', { what: 'the comment', field: 'body', now: 'First', changed: { comment: 5 } })
  await saved
  expect(store.unsaved()[0]?.both).toMatchObject({ now: 'First', mine: 'Mine' })
  body = 'Latest'
  server.change('TST-1', {})
  await until('the latest to be known', () => store.unsaved()[0]?.both?.now === 'Latest')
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

test('keeping the other orchestrator leaves its settings alone and saves the other edits', async () => {
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const goal = { field: 'goal', from: '', to: 'Check the list' } as const
  const other: Edit = { what: { project: 8 }, changes: [{ field: 'shown_name', from: null, to: 'New' }] }
  const saved = outcome(store.edit([{ what: { project: 7 }, changes: [
    { field: 'orchestrator', from: null, to: 'agent-a' },
    { field: 'shown_name', from: null, to: 'New' },
    { field: 'orchestrator_face', from: null, to: 'blue' },
    { field: 'orchestrator_model', from: null, to: 'one' },
    { field: 'orchestrator_tuning', from: {}, to: { effort: 'high' } },
    goal,
  ] }, other]))
  held(server).refuse(409, 'Changed.', { field: 'orchestrator', changed: { project: 7 }, now: 'agent-b' })
  await saved
  store.unsaved()[0]?.answer('theirs', 'agent-b')
  expect(held(server).call.op).toEqual({ edit: [{ what: { project: 7 }, changes: [goal] }, other] })
})

test('keeping the other status also cancels the duplicate link that would close the issue', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit_issue')
  const id = 'TST-1'
  const closing = outcome(store.call({ edit_issue: {
    id, changes: [{ field: 'status', from: 1, to: 4 }], duplicate: ['TST-2'], blocked_by: [], not_blocked_by: [],
  } }))
  held(server).refuse(409, 'Changed.', { field: 'status', what: id, now: 2 })
  await closing
  const [conflict] = store.unsaved()
  expect(conflict?.state).toBe('changed')
  conflict?.answer('theirs', 2)
  expect(server.held).toHaveLength(0)
  expect(store.unsaved()).toHaveLength(0)
})

test('a later title leaves refused links in the list', async () => {
  for (const link of ['not_blocked_by', 'related', 'not_related', 'duplicate']) {
    expect(changesLinks({ edit_issue: { id: 'TST-1', changes: [], blocked_by: [], not_blocked_by: [], [link]: ['TST-2'] } }), link).toBe(true)
  }
  for (const which of ['blocked_by', 'not_duplicate']) {
    const server = one()
    const store = await open(server)
    server.byHand.add('edit_issue')
    const ties = { id: 'TST-1', blocked_by: [], not_blocked_by: [], [which]: ['TST-2'] }
    const first = outcome(store.call({ edit_issue: { ...ties, changes: [{ field: 'title', from: 'The issue TST-1', to: 'First' }] } }))
    const second = store.edit(edit('TST-1', 'title', 'First', 'Second'))
    held(server).refuse(400, 'Try again.')
    expect(await first).toBeInstanceOf(Refused)
    await second
    expect(server.rows.get('TST-1')?.title).toBe('Second')
    expect(store.unsaved()).toMatchObject([{ state: 'refused', op: { edit_issue: ties } }])
    store.unsaved()[0]?.again()
    expect(held(server).call.op).toEqual({ edit_issue: { ...ties, changes: [] } })
  }
})

const listOf = { window: 'name_folders' } as const satisfies Op
const toFolder = (id: number, counts: boolean, seen: number | null = null) => ({ window: { answer_name_folder: { id, counts, seen } } }) satisfies Op
const asking = (on: boolean) => ({ window: { ask_about_folders: { on } } }) satisfies Op

/** A window that shows the folders, with a server that keeps what is said about them. No news of a
    change comes to the window: it has to ask by itself. */
async function withFolders() {
  const server = one()
  const now = { ask: true, folders: [{ id: 3, counts: null as boolean | null }, { id: 4, counts: null as boolean | null }] }
  server.answers = {
    name_folders: () => structuredClone(now),
    ask_list: () => [],
    answer_name_folder: (op) => {
      const { id, counts } = insideOf(op) as { id: number; counts: boolean }
      now.folders = now.folders.map((one) => (one.id === id ? { id, counts } : one))
      return null
    },
    ask_about_folders: (op) => {
      now.ask = insideOf(op)['on'] === true
      return null
    },
  }
  const store = await open(server)
  store.watch(listOf, { parts: ['asks', 'prefs', 'crew'] })
  const shown = () => store.answered(listOf).answer as unknown as typeof now | undefined
  await until('the folders', () => shown() !== undefined)
  return { server, store, shown }
}

test('what is said about a folder stays in the line until the window shows it, and is asked for by itself', async () => {
  for (const [op, isShown] of [
    [toFolder(3, true), (now: { folders: { id: number; counts: boolean | null }[] }) => now.folders[0]?.counts === true],
    [asking(false), (now: { ask: boolean }) => !now.ask],
  ] as const) {
    const { server, store, shown } = await withFolders()
    server.byHand.add('name_folders')
    await store.call(op)
    // The server has it, and the window still shows what was there before.
    expect(store.unsaved()).toMatchObject([{ op, state: 'said', needsYou: false }])
    await until('the window to ask', () => server.held.length > 0)
    const now = shown()
    expect(now && isShown(now)).toBe(false)
    // Both in one step: there is no moment in which neither says it.
    const steps: [isInLine: boolean, isShown: boolean][] = []
    store.subscribe(() => {
      const then = shown()
      steps.push([store.unsaved().length > 0, then !== undefined && isShown(then)])
    })
    held(server).answer()
    await until('it to be over', () => store.unsaved().length === 0)
    expect(steps.at(-1)).toEqual([false, true])
    expect(steps.filter(([isInLine, isThere]) => !isInLine && !isThere)).toEqual([])
  }
})

/** What the server says to an answer that hasn't seen the newest one. */
const newer = (counts: boolean, answered_at: number) => ({
  message: `Meanwhile you also answered "${counts ? 'Yes' : 'No'}". It stays so until you answer again.`,
  detail: { folder: 3, counts, answered_at },
})

test('an answer that waited in a window without a connection doesn’t win over a later one', async () => {
  for (const late of [true, false]) {
    const server = one()
    const took: boolean[] = []
    let now: { counts: boolean | null; answered_at: number | null } = { counts: null, answered_at: null }
    server.answers = {
      name_folders: () => ({ ask: true, folders: [{ id: 3, ...now }] }),
      answer_name_folder: (op) => {
        const { counts, seen } = insideOf(op) as { counts: boolean; seen: number | null }
        if (now.counts !== null && now.counts !== counts && seen !== now.answered_at) {
          const { message, detail } = newer(now.counts, now.answered_at ?? 0)
          throw new Refused(409, { message, detail, life: server.life })
        }
        took.push(counts)
        now = { counts, answered_at: (now.answered_at ?? 0) + 5 }
        return null
      },
    }
    const way = wayOf(server)
    const [mine, theirs] = [await open(way.carrier), await open(server)]
    mine.watch(listOf, { parts: ['asks'] })
    // The connection breaks as the owner answers here, and they say the other thing over there.
    way.away()
    const waited = outcome(mine.call(toFolder(3, late)))
    await until('the window to notice', () => mine.standing().is === 'away')
    expect(mine.unsaved()).toMatchObject([{ needsYou: false }])
    await theirs.call(toFolder(3, !late))
    way.back()
    expect(await waited).toBeInstanceOf(Refused)
    expect(took).toEqual([!late])
    expect(mine.unsaved()).toMatchObject([{ needsYou: true, says: newer(!late, 5).message, mayBeDone: false }])
    // Whoever saves it again has read which answer is there. So that counts, once.
    mine.unsaved()[0]?.again()
    await until('it to be saved', () => mine.unsaved().length === 0)
    expect(took).toEqual([!late, late])
  }
})

test('after going back to a backup an answer about a folder can only be let go: its number can be another folder’s', async () => {
  const server = one()
  const took: Op[] = []
  server.answers = { answer_name_folder: (op) => { took.push(op); return null }, comment: () => 1 }
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const waited = [outcome(store.call(toFolder(3, true))), outcome(store.call({ comment: { id: 'TST-1', body: 'Some words' } }))]
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  expect(await Promise.all(waited)).toEqual([new Lost(words.otherData), new Lost(words.otherData)])
  await until('the window to be here', () => store.standing().is === 'here')
  const [answer, comment] = store.unsaved()
  expect(answer).toMatchObject({ op: toFolder(3, true), needsYou: true, canDrop: true, canAgain: false, says: words.otherFolder })
  expect(answer?.says).toContain('“Waiting on you”')
  // Everything else is as it was.
  expect(comment).toMatchObject({ canAgain: true, says: words.otherData })
  answer?.again()
  await store.call(asking(false))
  expect(took).toEqual([])
  answer?.drop()
  expect(store.unsaved().map(({ op }) => op)).not.toContainEqual(toFolder(3, true))
})

test('a later answer to the same folder replaces the one that the server didn’t take, and no other', async () => {
  for (const [first, again, other] of [
    [toFolder(3, true), toFolder(3, false), toFolder(4, true)],
    [asking(false), asking(true), toFolder(3, true)],
  ] as const) {
    const { server, store } = await withFolders()
    server.byHand.add(callName(first))
    const refused = outcome(store.call(first))
    held(server).refuse(400, 'Not now.')
    await refused
    server.byHand.clear()
    expect(store.unsaved()).toMatchObject([{ op: first, needsYou: true }])
    await store.call(other)
    expect(store.unsaved().some(({ op, needsYou }) => needsYou && same(op, first))).toBe(true)
    await store.call(again)
    expect(store.unsaved().some(({ needsYou }) => needsYou)).toBe(false)
    await until('all to be here', () => store.unsaved().length === 0)
  }
})

test('a title passed on after a conflict leaves the other fields and blockers to retry', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit_issue')
  const ties = { id: 'TST-1', blocked_by: ['TST-2'], not_blocked_by: [] }
  const priority = { field: 'priority' as const, from: 0, to: 2 }
  const first = outcome(store.call({ edit_issue: { ...ties, changes: [{ field: 'title', from: 'Before', to: 'First' }, priority] } }))
  const second = outcome(store.edit(edit('TST-1', 'title', 'First', 'Second')))
  held(server).refuse(409, 'The title changed.', { field: 'title', now: 'The issue TST-1', what: 'TST-1' })
  await Promise.all([first, second])
  expect(store.unsaved()).toMatchObject([
    { state: 'refused', op: { edit_issue: { ...ties, changes: [priority] } } },
    { state: 'changed', both: { mine: 'Second' } },
  ])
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
    expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.notTakenYet, mayBeDone: true }])
    server.byHand.clear()
    server.comeBack('two')
    expect(await saved).toBe(1)
    expect(count).toBe(1)
    const ids = server.sent.filter(({ op }) => typeof op === 'object' && 'comment' in op).map(({ request_id }) => request_id)
    // It may go more than once before the window notices that nobody is there.
    expect(ids.length).toBeGreaterThan(1)
    expect(new Set(ids).size).toBe(1)
    expect(store.hasUnsaved()).toBe(false)
    await until('the comment to load', () => store.unsaved().length === 0)
  }
})

test('what somebody suggests for a page is kept and never goes into the page by itself', async () => {
  const server = one()
  const store = await open(server)
  const other = await open(server)
  server.byHand.add('write_page')
  // An edit that isn't saved yet, and then a suggestion in the same window.
  store.write('page-1', store.pageDraft, 'My edit', 'First')
  store.write('page-1', store.pageSuggestion, 'My suggestion', 'First')
  expect(store.leave()).toBe('saving')
  const done = { done: { at: 2, version: 2, sha: 'a', text: null, beside: [], cuts: null } }
  expect(held(server).call.op).toMatchObject({ write_page: { start: 'First', text: 'My edit' } })
  held(server).answer(done)
  await until('the window to close', () => store.leave('ask') === 'done')
  store.savePage(1)
  expect(server.held).toHaveLength(0)
  expect(server.sent.filter(({ op }) => typeof op === 'object' && 'write_page' in op)).toHaveLength(1)
  // Another window finds it, and has one of its own all the same.
  await until('the suggestion in the other window', () => !!other.drafts('page-1').drafts[store.pageSuggestion])
  expect(other.drafts('page-1').drafts).toMatchObject({ [store.pageSuggestion]: { from: 'First', text: 'My suggestion' } })
  expect(other.pageSuggestion).not.toBe(store.pageSuggestion)
})

test('closing a window saves the last page edit even while an earlier one is in flight', async () => {
  const server = one()
  const store = await open(server)
  const other = await open(server)
  server.byHand.add('write_page')
  store.write('page-1', store.pageDraft, 'Second', 'First')
  await until('the draft in the other window', () => !!other.drafts('page-1').drafts[store.pageDraft])
  other.write('page-1', store.pageDraft, null)
  await until('the saved draft to go', () => !other.hasUnsaved() && !store.allDrafts().length)
  expect(store.drafts('page-1').drafts[store.pageDraft]?.text).toBe('Second')
  expect(store.leave()).toBe('saving')
  expect(held(server).call.op).toMatchObject({ write_page: { start: 'First', text: 'Second' } })
  store.write('page-1', store.pageDraft, 'Third', 'First')
  expect(store.leave()).toBe('saving')
  expect(server.held).toHaveLength(1)
  const done = { done: { at: 2, version: 2, sha: 'a', text: null, beside: [], cuts: null } }
  held(server).answer(done)
  await until('the last edit', () => server.held.length > 0)
  expect(held(server).call.op).toMatchObject({ write_page: { start: 'Second', text: 'Third' } })
  held(server).answer(done)
  await until('the window to close', () => store.leave('ask') === 'done')
  expect(store.drafts('page-1').drafts[store.pageDraft]).toBeUndefined()
})

const firstAnswers: [string, Op, JsonValue][] = [
  ['write_page', { write_page: { page: 1, start: 'First', text: 'Second', from: null, section: null, append: false, take_out: false, beside: false, cuts: false } },
    { done: { at: 2, version: 2, sha: 'a', text: null, beside: [], cuts: null } }],
  ['file_issue', filing, { id: 'TST-3', events: [7] }],
  ['join_labels', { owner: { join_labels: { from: 1, into: 2, seen: null } } }, [8]],
  ['call_owner', { owner: { call_owner: { name: null } } }, [9]],
  ['set_waits_for_me', { owner: { set_waits_for_me: { limit: 6 } } }, [10]],
]
for (const [name, op, reply] of firstAnswers) {
  test(name + ' gets the first answer back when it was lost', async () => {
    const server = one()
    const store = await open(server)
    let count = 0
    server.answers[name] = () => {
      count += 1
      return reply
    }
    server.byHand.add(name)
    const saved = store.call(op)
    const first = held(server)
    first.lose({ done: true })
    await until('the same request', () => server.held.length > 0)
    expect(held(server).call).toEqual(first.call)
    held(server).answer()
    expect(await saved).toEqual(reply)
    expect(count).toBe(1)
  })
}

test('the owner’s name shows at once, stays through the answer and goes back on refusal', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('call_owner')
  const name = () => store.basics()?.owner_name
  const first = store.call({ owner: { call_owner: { name: 'A' } } })
  expect(name()).toBe('A')
  const second = outcome(store.call({ owner: { call_owner: { name: null } } }))
  expect(name()).toBeNull()
  expect(server.held).toHaveLength(1)
  server.changePart('crew', { owner_name: 'A' })
  held(server).answer([1])
  await first
  expect(name()).toBeNull()
  held(server).refuse(400, 'No.')
  await second
  await until('the saved name', () => name() === 'A')
})

const called = (name: string | null, from?: string | null): Op => ({ owner: { call_owner: { name, ...(from !== undefined && { from }) } } })

test('a name for the owner that is another one by now is asked about, and a yes is for what was shown', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('call_owner')
  const saved = outcome(store.call(called('A', null)))
  for (const now of ['B', 'C']) {
    server.changePart('crew', { owner_name: now })
    held(server).refuse(409, 'The owner has another name by now.', { what: 'the owner', field: 'name', now, changed: null })
    await until('the question', () => store.unsaved()[0]?.state === 'changed')
    const [asked] = store.unsaved()
    expect(asked?.both).toMatchObject({ field: 'name', now })
    asked?.answer('mine', now)
    expect(held(server).call.op).toEqual(called('A', now))
  }
  held(server).answer([1])
  await until('saved', () => !store.hasUnsaved())
  await saved
})

test('the question about the owner’s name shows the one that is there now, also after a third one', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('call_owner')
  const saved = outcome(store.call(called('A', null)))
  server.changePart('crew', { owner_name: 'B' })
  held(server).refuse(409, 'The owner has another name by now.', { what: 'the owner', field: 'name', now: 'B', changed: null })
  await until('the question', () => store.unsaved()[0]?.both?.now === 'B')
  server.changePart('crew', { owner_name: 'C' })
  await until('the third name', () => store.unsaved()[0]?.both?.now === 'C')
  // Somebody took the name away again.
  server.changePart('crew', { owner_name: null })
  await until('no name', () => store.unsaved()[0]?.both?.now === null)
  store.unsaved()[0]?.answer('mine', null)
  expect(held(server).call.op).toEqual(called('A', null))
  held(server).answer([1])
  await saved
})

test('a second name for the owner expects what the first one did, if that never got there', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('call_owner')
  const all = [store.call(called('A', null)), store.call(called('B', 'A')), store.call(called('C', 'B'))].map(outcome)
  held(server).refuse(400, 'Somebody of the crew has that name.')
  await until('the next one', () => server.held.length > 0)
  // The one in the middle was never sent.
  expect(held(server).call.op).toEqual(called('C', null))
  held(server).answer([1])
  await Promise.all(all)
})

test('what opens something on the Mac is never asked for twice', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('pick_folder')
  const picked = outcome(store.call({ window: { pick_folder: { why: 'Where to' } } }))
  held(server).lose()
  expect(await picked).toEqual(new Lost(words.unsureOnce, true))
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

test('a draft as the last event still identifies the same data after a restart', async () => {
  const server = one()
  const store = await open(server)
  store.write('TST-1', 'comment', 'Half a sentence')
  await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  server.change('TST-2', { priority: 1 })
  server.comeBack('two')
  expect(await saved).toBe('kept')
  expect(server.rows.get('TST-1')?.title).toBe('Mine')
})

test('what was typed while the server was away is saved as soon as it is back', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'Half a sentence')
  const saved = store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine'))
  const { drafts, states } = store.drafts('TST-1')
  expect(drafts).toEqual({ comment: { from: '', text: 'Half a sentence' } })
  expect(states).toEqual({ comment: { state: 'only_here', says: words.onlyHere } })
  server.comeBack('two')
  await saved
  await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  expect(server.drafts.get('draft.TST-1.comment')?.value).toEqual({ from: '', text: 'Half a sentence' })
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
    store.write('TST-1', 'comment', 'Half a sentence')
    const other = `Of the backup ${String(at)}`
    server.comeBack(`life ${String(at)}`, { rows: [row('TST-1', { title: other })], at })
    await until('the other data', () => store.standing().is === 'here')
    expect(await saved).toEqual(new Lost(words.otherData))
    expect(store.rows()).toHaveLength(1)
    expect(server.rows.get('TST-1')?.title).toBe(other)
    // Nor does the row say so: in the other data it can be another issue.
    expect(store.row('TST-1')?.title).toBe(other)
    expect(server.drafts.has('draft.TST-1.comment')).toBe(false)
    expect(store.drafts('TST-1').drafts['comment']).toBeUndefined()
    expect(JSON.stringify(opsOf(store))).toContain('Half a sentence')
    // Taking it along still asks about the different title.
    const mine = store.unsaved().find(({ op }) => typeof op === 'object' && 'edit' in op)
    expect(mine).toMatchObject({ state: 'only_here', says: words.otherData, needsYou: true })
    mine?.again()
    await until('the question', () => store.unsaved().some(({ both }) => both?.now === other))
    store.unsaved().find(({ both }) => both)?.answer('mine', other)
    await until('it to be saved', () => server.rows.get('TST-1')?.title === `Mine ${String(at)}`)
    // Typing on saves it in the usual way.
    store.write('TST-1', 'comment', 'A whole sentence.')
    await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
    store.write('TST-1', 'comment', null)
    await until('no draft', () => !server.drafts.has('draft.TST-1.comment'))
    const heldDraft = store.unsaved().find(({ says }) => says === words.otherData)
    expect(JSON.stringify(heldDraft?.op)).toContain('Half a sentence')
    heldDraft?.drop()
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
  store.write('TST-1', 'description', 'A long text')
  server.isOver = true
  server.goAway()
  server.isGone = false
  await until('the window to notice', () => store.standing().is === 'over')
  expect(store.standing()).toMatchObject({ is: 'over', says: 'Nonlinear was started again.' })
  expect(await comment).toEqual(new Lost(words.overUnsure, true))
  expect(store.notNow()).toBe(words.notInThisWindow)
  expect(store.drafts('TST-1').drafts['description']?.text).toBe('A long text')
  expect(store.drafts('TST-1').states['description']).toEqual({ state: 'only_here', says: words.over })
  expect(store.unsaved().map(({ says }) => says).sort()).toEqual([words.over, words.overUnsure].sort())
  // What is typed after that is kept, and called by its name too.
  store.write('TST-1', 'description', 'A longer text')
  await until('it to be in the list', () => JSON.stringify(store.unsaved()).includes('A longer text'))
  expect(store.rows()).toHaveLength(2)
})

test('changes during one reload take at most two more reloads', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('rows')
  server.change('TST-1', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  const before = server.names().filter((name) => name === 'rows').length
  for (let i = 1; i <= 500; i++) server.change(`TST-${String(i)}`, { title: String(i) })
  server.byHand.clear()
  held(server).answer()
  await until('the last change', () => store.row('TST-500')?.title === '500')
  expect(server.names().filter((name) => name === 'rows').length - before).toBeLessThanOrEqual(2)
  expect(store.rows()).toEqual((await open(server)).rows())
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
  server.byHand.add('set_draft')
  store.write('TST-1', 'description', 'Much too long')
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
  // Whoever comes back to it gets what is so now, and not what was.
  store.watch('ask_list', { parts: ['asks'] })
  await until('a new answer', () => store.answered('ask_list').answer === 3)
})

test('a window in which nobody does anything notices too that Nonlinear was started again', async () => {
  const server = one()
  const store = await open(server)
  server.isOver = true
  server.cut()
  await until('the window to notice', () => store.standing().is === 'over')
})

test('what was heard of just before a break is asked for after it', async () => {
  const server = one()
  const [store, other] = [await open(server), await open(server)]
  const breaks = async (name: string, change: () => void) => {
    server.byHand.add(name)
    change()
    await until(`${name} to be asked for`, () => server.held.length === 2)
    server.goAway()
    await until('the windows to notice', () => store.standing().is === 'away' && other.standing().is === 'away')
    server.byHand.clear()
    server.comeBack()
    await until('all to be here', () => store.standing().is === 'here' && other.standing().is === 'here')
  }
  await breaks('rows', () => { server.change('TST-1', { title: 'By an agent' }) })
  expect(store.row('TST-1')?.title).toBe('By an agent')
  const [team] = server.basics.teams
  await breaks('basics', () => { server.changePart('teams', { teams: team ? [{ ...team, name: 'Another name' }] : [] }) })
  expect(store.basics()?.teams[0]?.name).toBe('Another name')
  await breaks('drafts_named', () => { other.write('TST-1', 'comment', 'Hm') })
  expect(store.drafts('TST-1').drafts).toEqual({ comment: { from: '', text: 'Hm' } })
})

test('a backup that ends just before what this window has heard of is other data', async () => {
  const server = one()
  const store = await open(server)
  // It hears of an event, and is cut off before it has loaded anything for it.
  server.byHand.add('rows')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.byHand.clear()
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  // Up to there the backup is the same.
  server.comeBack('two', { rows: [row('TST-1'), row('TST-2')], at: 1, aBackup: true })
  expect(await saved).toEqual(new Lost(words.otherData))
})

test('a server that stops just after this window has heard of something is the same one when it is back', async () => {
  const server = one()
  const store = await open(server)
  // It hears of an event, and is cut off before anything that it asks because of it is answered.
  server.byHand.add('rows').add('has_event')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.some(({ name }) => name === 'rows'))
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.byHand.clear()
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  server.comeBack('two')
  // Nobody has to save it again.
  expect(await saved).toBe('kept')
  expect(store.unsaved()).toEqual([])
  expect(store.row('TST-2')?.priority).toBe(1)
})

test('data without an event that this window was only shown, and never told of, is other data', async () => {
  const server = one()
  const store = await open(server)
  // An agent changes something, and the stream says nothing, as after the Mac has slept. A
  // screen asks for the issue meanwhile, and so the window shows what the agent did.
  server.isSilent = true
  server.change('TST-2', { title: 'By an agent' })
  const seen: unknown[] = []
  store.watch({ view: { id: 'TST-2' } }, { issues: ['TST-2'] })
  server.answers['view'] = () => ({ id: 'TST-2', title: 'By an agent' })
  store.subscribe(() => seen.push(store.answered({ view: { id: 'TST-2' } }).answer))
  await until('the issue to be shown', () => seen.some((one) => one !== undefined))
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  // A backup from before the agent's change, in which something else has happened since: it
  // has as many events as the window was shown.
  server.isSilent = false
  server.comeBack('two', { rows: [row('TST-1'), row('TST-2')], at: 1, aBackup: true })
  server.change('TST-1', { priority: 4 })
  expect(await saved).toEqual(new Lost(words.otherData))
  expect(server.rows.get('TST-1')?.title).toBe('The issue TST-1')
})

test('what is typed while the window still shows the data that is gone is held back as well', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  store.write('TST-1', 'title', 'Before the backup', 'The issue TST-1')
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  // Another day's data. The window finds that out, and what it loads of it doesn't come yet.
  server.byHand.add('rows')
  server.comeBack('two', { rows: [row('TST-1', { title: 'Of another day' })], at: 40 })
  await until('the rows to be asked for', () => server.held.some(({ name }) => name === 'rows'))
  expect(store.row('TST-1')?.title).toBe('The issue TST-1')
  // Somebody types into what they still see.
  store.write('TST-1', 'comment', 'For the old')
  store.saveDrafts()
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('For the old')
  store.write('TST-1', 'comment', 'For the old board')
  store.write('TST-2', 'comment', 'About the second one')
  const saved = outcome(store.call({ comment: { id: 'TST-2', body: 'About the second one' } }))
  expect(await saved).toEqual(new Lost(words.otherData))
  server.byHand.clear()
  held(server).answer()
  await until('the window to be here', () => store.standing().is === 'here')
  store.saveDrafts()
  expect(store.drafts('TST-1').drafts['comment']).toBeUndefined()
  expect(JSON.stringify(opsOf(store))).toContain('For the old board')
  expect(opsOf(store).filter((op) => prefOf(op)?.key === 'draft.TST-1.comment')).toHaveLength(1)
  expect(JSON.stringify(opsOf(store)).split('About the second one')).toHaveLength(2)
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(server.names()).not.toContain('comment')
  // What is typed into what the window shows of the new data goes.
  expect(await outcome(store.edit(edit('TST-1', 'title', 'Of another day', 'Mine')))).toBe('kept')
})

test('older data that has grown again past what this window had only heard of is other data too', async () => {
  const server = one()
  const store = await open(server)
  // It hears of an event, and is cut off before it has loaded anything for it.
  server.byHand.add('rows')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.byHand.clear()
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  // Up to there the backup is the same. And something else has happened in it since, so it has
  // as many events as the window had heard of.
  server.comeBack('two', { rows: [row('TST-1'), row('TST-2')], at: 1, aBackup: true })
  server.change('TST-2', { priority: 4 })
  expect(await saved).toEqual(new Lost(words.otherData))
  expect(server.rows.get('TST-1')?.title).toBe('The issue TST-1')
})

test('an event that changes nothing on a screen is no reason to take the same data for other data', async () => {
  const server = one()
  const store = await open(server)
  // Such as a sign that an agent was told something.
  server.changePart('inbox', {})
  // One turn of the clock: the window has heard of it by then.
  await new Promise((resolve) => setTimeout(resolve, 1))
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  server.comeBack('two')
  expect(await saved).toBe('kept')
  expect(server.names()).toContain('has_event')
})

test('once its stream has ended, a window sends nothing more on its word, also while it still waits for something', async () => {
  const server = one()
  const store = await open(server)
  // Something changes, and the rows that the window asks for because of it don't come.
  server.byHand.add('rows')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  const first = held(server)
  const sent = () => server.names().filter((name) => name === 'edit').length
  server.cut()
  // One turn of the clock: the window has heard of the end of its stream by then.
  await new Promise((resolve) => setTimeout(resolve, 1))
  // Who answers at that address from now on is not known: it could be a server with other
  // data. So what is typed now is not sent.
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  expect(sent()).toBe(0)
  // It gives up what it had asked, finds the server again, and asks for the rows anew. They
  // still don't come, and it still sends nothing.
  await until('the rows to be asked for again', () => server.streams === 1 && server.held.length === 1 && server.held[0] !== first)
  expect(sent()).toBe(0)
  // The rows come at last, and with the same data it sends.
  server.byHand.clear()
  held(server).answer()
  expect(await saved).toBe('kept')
  expect(sent()).toBe(1)
})

test('a window whose stream has ended doesn’t wait for what it had asked before it looks for the server again', async () => {
  const server = one()
  const store = await open(server)
  // Something changes, and the rows that the window asks for because of it don't come.
  server.byHand.add('rows')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  // The stream ends, and the server is gone. What was asked stays without an answer.
  server.cut()
  server.isGone = true
  expect(server.held).toHaveLength(1)
  // It says that Nonlinear is away, and not for a minute more that all is well.
  await until('the window to notice', () => store.standing().is === 'away')
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  expect(store.unsaved()[0]).toMatchObject({ state: 'only_here', says: words.onlyHere })
  // The server is back, and the old question still has no answer.
  server.byHand.clear()
  server.isGone = false
  expect(await saved).toBe('kept')
  expect(store.standing().is).toBe('here')
  expect(store.row('TST-2')?.priority).toBe(1)
})

test.each([false, true])('stopping leaves the answer open, even after a lost reply (saved before: %s)', async (done) => {
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  const request = held(server).call.request_id
  if (done) {
    held(server).lose({ done })
    await until('the repeat', () => server.held.length === 1)
    expect(server.rows.get('TST-1')?.title).toBe('Mine')
  }
  held(server).refuse(503, 'Nonlinear is stopping. Check what was saved once it runs again.')
  await until('the next try', () => server.held.length === 1)
  expect(held(server).call.request_id).toBe(request)
  expect(store.unsaved()).toMatchObject([{
    state: 'only_here', needsYou: false, mayBeDone: true,
    says: 'Nonlinear hasn’t confirmed the save. This window keeps your change and retries automatically.',
  }])
  held(server).answer()
  expect(await saved).toBe('kept')
})

test('what was refused just before a break doesn’t stay on the screen', async () => {
  const server = one()
  server.byHand.add('edit').add('rows')
  const opened = open(server)
  await until('the rows to be asked for', () => server.held.length === 1)
  held(server).answer()
  const store = await opened
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  held(server).refuse(400, 'No.')
  expect(await saved).toBeInstanceOf(Refused)
  expect(store.row('TST-1')?.title).toBe('Mine')
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  expect(store.row('TST-1')?.title).toBe('The issue TST-1')
})

test('drafts of the last time are there from the start', async () => {
  const server = one()
  server.drafts.set('draft.TST-1.comment', { key: 'draft.TST-1.comment', value: { from: '', text: 'Hm' }, at: 5 })
  const store = await open(server)
  expect(store.drafts('TST-1')).toEqual({ drafts: { comment: { from: '', text: 'Hm' } }, states: { comment: { state: 'saved' } } })
  expect(store.allDrafts()).toEqual([{ about: 'TST-1', name: 'comment', from: '', text: 'Hm', at: 5 }])
})

test('an answer that is a no says why, and only what isn’t there is gone', async () => {
  const server = one()
  server.byHand.add('view')
  const store = await open(server)
  for (const [id, status, isGone] of [['TST-1', 400, false], ['TST-9', 404, true]] as const) {
    const op = { view: { id } }
    store.watch(op, { issues: [id] })
    held(server).refuse(status, 'The reason.')
    await until('the reason', () => store.answered(op).problem !== undefined)
    expect(store.answered(op)).toEqual({ answer: undefined, problem: 'The reason.', isGone })
  }
})

test('nothing is asked of the Mac while the server is away, and it says so', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  expect(await outcome(store.call({ window: { pick_folder: { why: 'Where to' } } }))).toEqual(new Lost(words.away))
  expect(server.names()).not.toContain('pick_folder')
})

test('an answer that never comes is no reason to wait for ever', async () => {
  const server = one()
  const store = await open(server, { answer: 20 })
  server.byHand.add('edit')
  const saved = store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine'))
  await until('it to be sent again', () => server.names().filter((name) => name === 'edit').length > 1)
  server.byHand.clear()
  await saved
  expect(server.rows.get('TST-1')?.title).toBe('Mine')
})

test('of two answers to one question the newer one counts', async () => {
  const server = one()
  let count = 0
  server.answers = { ask_list: () => ++count }
  const store = await open(server)
  server.byHand.add('ask_list')
  store.watch('ask_list', { parts: ['asks'] })
  server.changePart('asks', {})
  await until('it to be asked again', () => server.held.length === 2)
  const [first, second] = server.held
  second?.answer('new')
  await until('the new answer', () => store.answered('ask_list').answer === 'new')
  first?.answer('old')
  server.change('TST-1', { priority: 1 })
  await until('the next change', () => store.row('TST-1')?.priority === 1)
  expect(store.answered('ask_list').answer).toBe('new')
})

test('whoever wants to close the window hears of each letter that isn’t saved', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  expect(store.hasUnsaved()).toBe(false)
  store.write('TST-1', 'comment', 'x')
  expect(store.hasUnsaved()).toBe(true)
  // The window goes out of sight, or is closed: then it is saved without a pause.
  store.saveDrafts()
  await until('the draft', () => !store.hasUnsaved())
  expect(server.drafts.get('draft.TST-1.comment')?.value).toEqual({ from: '', text: 'x' })
  store.write('TST-1', 'comment', 'xy')
  store.close()
  expect(server.drafts.get('draft.TST-1.comment')?.value).toEqual({ from: '', text: 'xy' })
})

test('a server whose stream ends at once isn’t asked without a pause', async () => {
  const server = one()
  const store = await open(server, { first: 60_000, longest: 60_000 })
  let asked = 0
  const { changes } = server
  server.changes = async (at, heard, stop) => {
    asked += 1
    const ends = changes(at, heard, stop)
    setTimeout(() => { server.cut() }, 5)
    await ends
  }
  server.cut()
  // There is nothing to wait for: it is about what doesn't happen.
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(asked).toBeLessThan(2)
  expect(store.rows()).toHaveLength(2)
})

/** Moves the clock on, and has the page look at it. Everything else goes on as usual. */
function onAClock() {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval'] })
  return (ms: number) => { vi.advanceTimersByTime(ms) }
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 5))

test.each(['sleep', 'a clock correction'])('a connection that has died without a word is noticed after %s', async (after) => {
  const pass = onAClock()
  const server = one()
  const store = await open(server)
  const heard = vi.fn()
  const stop = store.followWords(1, heard)
  const count = () => server.names().filter((name) => name === 'rows').length
  // With a sign of life every 15 seconds nothing happens.
  let asked = 0
  const { changes } = server
  server.changes = (...all) => {
    asked += 1
    return changes(...all)
  }
  for (let i = 0; i < 6; i++) {
    server.beat()
    pass(15_000)
  }
  await settled()
  expect(asked).toBe(0)
  expect(count()).toBe(1)
  // Only changes had a sign of life. Words must reconnect on their own.
  server.sayNews({ chat: 1, state: 'writes' })
  expect(heard).toHaveBeenCalledWith({ chat: 1, state: 'writes' })
  const words = vi.spyOn(server, 'words')
  server.beat()
  if (after === 'sleep') {
    vi.setSystemTime(Date.now() + 3_600_000)
    pass(10_000)
  } else {
    vi.setSystemTime(Date.now() - 3_600_000)
    pass(10_000)
    expect(words).not.toHaveBeenCalled()
    expect(asked).toBe(0)
    pass(50_000)
  }
  // Check words before the changes stream can restart both.
  expect.soft(words).toHaveBeenCalled()
  await settled()
  expect(asked).toBe(1)
  stop()
})

test('when an agent was last heard comes without an event, once a minute', async () => {
  const pass = onAClock()
  const claim = { crew: 'agent-a', kind: 'work', since: 0, last_heard: 1, ends_at: 100, running_quiet: false }
  const server = new Listed([row('TST-1', { claim }), row('TST-2')])
  // The first rows arrive after the clock was set back. The minute must still come.
  const opening = open(server)
  vi.setSystemTime(Date.now() - 3_600_000)
  const store = await opening
  server.rows.set('TST-1', row('TST-1', { claim: { ...claim, last_heard: 2 } }))
  for (let i = 0; i < 5; i++) {
    server.beat()
    pass(15_000)
  }
  await until('the time', () => store.row('TST-1')?.claim?.last_heard === 2)
  const named = server.sent.filter(({ op }) => JSON.stringify(op).includes('"these"'))
  expect(JSON.stringify(named.map(({ op }) => op))).not.toContain('TST-2')
})

test('an agent whose session ran out leaves shift without an event, once a minute, and is back the same way', async () => {
  const pass = onAClock()
  const member = (on_shift: boolean) => ({
    id: 1, name: 'agent-a', family: 'one', portrait: null, strengths: '', account: null,
    teams: [], teams_in_trash: [], on_shift,
  })
  const server = new Listed([row('TST-1')], { crew: [member(true)] })
  let onShift = true
  server.answers['crew'] = () => [{ crew: member(onShift), working: false, last_heard: 1, work: { has: [], checks: [], asks: [], stuck: [] } }]
  const store = await open(server)
  const crewOp = { window: 'crew' as const }
  store.watch(crewOp, { parts: ['crew'] })
  await until('the crew', () => store.answered(crewOp).answer !== undefined)
  expect(store.basics()?.crew[0]?.on_shift).toBe(true)

  // The session expires by time alone, with no event.
  onShift = false
  server.basics = { ...server.basics, crew: [member(false)] }
  const basicsBefore = server.names().filter((name) => name === 'basics').length
  // Less than a minute: not asked yet.
  for (let i = 0; i < 3; i++) {
    server.beat()
    pass(15_000)
  }
  await settled()
  expect(server.names().filter((name) => name === 'basics').length).toBe(basicsBefore)
  // After a minute: both basics and the watched crew answer refresh.
  for (let i = 0; i < 2; i++) {
    server.beat()
    pass(15_000)
  }
  await until('shift to end', () => store.basics()?.crew[0]?.on_shift === false)
  await until('crew answer to update', () => {
    const list = store.answered(crewOp).answer as { crew: { on_shift: boolean } }[] | undefined
    return list?.[0]?.crew.on_shift === false
  })

  // It is heard from again, and that is no event either. Whoever was alone on shift is back too.
  onShift = true
  server.basics = { ...server.basics, crew: [member(true)] }
  for (let i = 0; i < 5; i++) {
    server.beat()
    pass(15_000)
  }
  await until('back on shift', () => store.basics()?.crew[0]?.on_shift === true)
  await until('crew answer to say so', () => {
    const list = store.answered(crewOp).answer as { crew: { on_shift: boolean } }[] | undefined
    return list?.[0]?.crew.on_shift === true
  })

  // Returning to a crew read that was unwatched while the shift ended doesn't keep the stale answer.
  const stopAccounts = store.watch({ window: 'accounts' }, { parts: ['crew'] })
  await until('accounts loaded', () => store.answered({ window: 'accounts' }).answer !== undefined)
  stopAccounts()
  onShift = false
  server.basics = { ...server.basics, crew: [member(false)] }
  const sentBefore = server.names().filter((name) => name === 'accounts').length
  for (let i = 0; i < 5; i++) {
    server.beat()
    pass(15_000)
  }
  await until('second shift end', () => store.basics()?.crew[0]?.on_shift === false)
  // Unwatched: forgotten rather than refetched while away, then fetched fresh on return.
  expect(server.names().filter((name) => name === 'accounts').length).toBe(sentBefore)
  store.watch({ window: 'accounts' }, { parts: ['crew'] })
  await until('accounts refreshed on return', () => server.names().filter((name) => name === 'accounts').length === sentBefore + 1)
  // Each time that would start the owner's AI programs. So the clock alone never does it.
  for (let i = 0; i < 5; i++) {
    server.beat()
    pass(15_000)
  }
  await settled()
  expect(server.names().filter((name) => name === 'accounts').length).toBe(sentBefore + 1)
})

test.each(['a refresh', 'an edit'])('a finished issue returns when the clock goes back across the cutoff after %s', async (after) => {
  const pass = onAClock()
  const now = Date.now()
  const finished_at = now - 14 * 86_400_000 + 30_000
  const server = new Listed([row('TST-1', { finished_at, status_kind: 'done' })])
  const store = await open(server)
  expect(store.rows()).toHaveLength(1)
  if (after === 'a refresh') {
    vi.setSystemTime(now + 3_600_000)
    server.beat()
    pass(10_000)
  } else {
    pass(40_000)
    server.change('TST-1', { title: 'Later' })
    await settled()
  }
  expect(store.rows()).toHaveLength(0)
  vi.setSystemTime(now + 5_000)
  server.beat()
  pass(10_000)
  const fresh = await open(server)
  expect(store.rows()).toEqual(fresh.rows())
})

test('without a crew nothing is asked each minute', async () => {
  const pass = onAClock()
  const server = new Listed([row('TST-1')])
  const store = await open(server)
  expect(store.basics()?.crew).toEqual([])
  const asked = server.sent.length
  vi.setSystemTime(Date.now() - 12_000)
  pass(10_000)
  for (let i = 0; i < 9; i++) {
    server.beat()
    pass(15_000)
  }
  await settled()
  expect(server.sent.length).toBe(asked)
})

test('a window that nobody sees asks for nobody each minute, and at once when it is seen again', async () => {
  const pass = onAClock()
  const page = Object.assign(new EventTarget(), { documentElement: new EventTarget(), visibilityState: 'visible' })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', new EventTarget())
  const member = (on_shift: boolean) => ({
    id: 1, name: 'agent-a', family: 'one', portrait: null, strengths: '', account: null,
    teams: [], teams_in_trash: [], on_shift,
  })
  const claim = { crew: 'agent-a', kind: 'work', since: 0, last_heard: 1, ends_at: 100, running_quiet: false }
  const server = new Listed([row('TST-1', { claim })], { crew: [member(true)] })
  const store = await open(server)
  const see = (visibilityState: string) => {
    page.visibilityState = visibilityState
    page.dispatchEvent(new Event('visibilitychange'))
  }
  see('hidden')
  await settled()
  server.basics = { ...server.basics, crew: [member(false)] }
  const asked = server.sent.length
  for (let i = 0; i < 9; i++) {
    server.beat()
    pass(15_000)
  }
  await settled()
  expect(server.sent.length).toBe(asked)
  expect(store.basics()?.crew[0]?.on_shift).toBe(true)
  // Not a minute later: whoever looks at it now sees how it is now.
  see('visible')
  await until('the shift to end', () => store.basics()?.crew[0]?.on_shift === false)
})

test('both texts can go into one, one below the other', async () => {
  const server = one()
  const store = await open(server)
  const add = (text: string) => { server.rows.set('TST-1', { ...row('TST-1'), description: text } as never) }
  for (const [field, there, both] of [
    ['description', 'Theirs.\n', 'Theirs.\n\nMine.'],
    ['title', 'Theirs', 'Theirs Mine.'],
  ] as const) {
    if (field === 'description') add(there)
    else server.change('TST-1', { title: there })
    await outcome(store.edit(edit('TST-1', field, 'What I saw', 'Mine.')))
    const [changed] = store.unsaved()
    expect(changed?.both).toMatchObject({ now: there, mine: 'Mine.' })
    changed?.answer('both')
    await until('it to be over', () => store.unsaved().length === 0)
    expect((server.rows.get('TST-1') as unknown as Record<string, unknown>)[field]).toBe(both)
  }
})

test.each(['mine', 'both'] as const)('the saved draft stays until the edit is saved after choosing %s', async (which) => {
  const server = one()
  const store = await open(server)
  const key = 'draft.TST-1.title'
  store.write('TST-1', 'title', 'Mine', 'Before')
  await until('the draft', () => draftOn(server, key) === 'Mine')
  await outcome(store.saveField({ issue: 'TST-1' }, 'title', 'typed') ?? Promise.resolve())
  server.byHand.add('edit')
  store.unsaved()[0]?.answer(which)
  expect(draftOn(server, key)).toContain('Mine')
  held(server).refuse(400, 'Shorten the title.')
  await until('the refusal', () => store.unsaved()[0]?.state === 'refused')
  expect(draftOn(server, key)).toContain('Mine')
  store.unsaved()[0]?.again()
  held(server).answer()
  await until('the draft to go', () => !server.drafts.has(key))
  expect(server.rows.get('TST-1')?.title).toBe(which === 'both' ? 'The issue TST-1 Mine' : 'Mine')
})

test('two values that are no texts can’t be put into one, and nothing is lost by asking', async () => {
  const server = one()
  const store = await open(server)
  server.change('TST-1', { priority: 3 })
  await outcome(store.edit(edit('TST-1', 'priority', 0, 1)))
  store.unsaved()[0]?.answer('both')
  expect(store.unsaved()).toMatchObject([{ state: 'changed', both: { now: 3, mine: 1 } }])
  expect(server.rows.get('TST-1')?.priority).toBe(3)
})

test('an answer can go by any issue, and two who watch the same go each by their own', async () => {
  const server = one()
  let count = 0
  server.answers = { ask_list: () => ++count }
  const store = await open(server)
  const answer = () => store.answered('ask_list').answer
  store.watch('ask_list', { issues: ['TST-1'] })
  const stop = store.watch('ask_list', { issues: ['TST-2'] })
  await until('an answer', () => answer() === 1)
  server.change('TST-2', { priority: 1 })
  await until('the answer for the second', () => answer() === 2)
  stop()
  server.change('TST-2', { priority: 2 })
  await until('the row', () => store.row('TST-2')?.priority === 2)
  expect(answer()).toBe(2)
  store.watch('ask_list', { anyIssue: true })
  server.change('TST-77', {})
  await until('the answer for any issue', () => answer() === 3)
})

test('a call without an answer is never sent as a new one, whatever somebody presses', async () => {
  const server = one()
  let count = 0
  server.answers = { comment: () => ++count }
  const store = await open(server)
  server.byHand.add('comment')
  const saved = store.call({ comment: { id: 'TST-1', body: 'Some words' } })
  held(server).lose({ done: true })
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.unsaved()[0]?.again()
  expect(store.unsaved()).toHaveLength(1)
  server.byHand.clear()
  server.comeBack('two')
  expect(await saved).toBe(1)
  expect(count).toBe(1)
})

test('what only waits because Nonlinear is away can be let go, so that the window can be closed, and taken back', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.edit(edit('TST-1', 'priority', 0, 2)).catch(() => undefined)
  store.write('TST-1', 'comment', 'Half a')
  store.saveDrafts()
  // The window stays for them, and would for as long as Nonlinear is away.
  expect(store.leave()).toBe('needs_you')
  const left = store.unsaved()
  expect(left).toMatchObject([
    { state: 'only_here', needsYou: false, canDrop: true, mayBeDone: false },
    { state: 'only_here', needsYou: false, canDrop: true, mayBeDone: false },
  ])
  const undo = left.map((one) => one.drop())
  expect(store.unsaved()).toEqual([])
  expect(store.row('TST-1')?.priority).toBe(0)
  expect(store.drafts('TST-1').drafts).toEqual({})
  expect(store.leave()).toBe('done')
  // Whoever takes that back has them again, and they go once Nonlinear is back.
  for (const back of undo) back()
  expect(store.unsaved()).toHaveLength(2)
  expect(store.leave()).toBe('needs_you')
  server.comeBack()
  await until('both to be saved', () => server.rows.get('TST-1')?.priority === 2 && draftOn(server, 'draft.TST-1.comment') === 'Half a')
})

test('what was sent and has no answer can be let go while Nonlinear is away, and says that it may have been done', async () => {
  const server = one()
  let count = 0
  server.answers = { comment: () => ++count }
  const store = await open(server)
  server.byHand.add('comment')
  store.call({ comment: { id: 'TST-1', body: 'Some words' } }).catch(() => undefined)
  // While it is on its way and Nonlinear is there, its answer comes: nothing to let go.
  expect(store.unsaved()).toMatchObject([{ state: 'saving', canDrop: false, mayBeDone: false }])
  store.unsaved()[0]?.drop()
  expect(store.unsaved()).toHaveLength(1)
  // The server does it, and stops before it says so.
  held(server).lose({ done: true })
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const [left] = store.unsaved()
  expect(left).toMatchObject({ state: 'only_here', canDrop: true, mayBeDone: true })
  const undo = left?.drop()
  expect(store.unsaved()).toEqual([])
  expect(store.leave()).toBe('done')
  // Taken back, it goes as the same request, and isn't done a second time.
  undo?.()
  server.byHand.clear()
  server.comeBack()
  await until('it to be saved', () => store.standing().is === 'here' && store.unsaved().length === 0)
  expect(count).toBe(1)
})

test('whoever waits for a change that is let go hears of it', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const saved = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  store.unsaved()[0]?.drop()
  expect(await saved).toEqual(new Lost(words.letGo))
  expect(store.row('TST-1')?.title).toBe('The issue TST-1')
})

test.each([
  ['a yes', (late: Held) => { late.answer([2]) }],
  ['a no', (late: Held) => { late.refuse(409, 'It is something else now.', { draft: 'draft.TST-1.comment', now: null }) }],
])('%s that comes from the old data once there is other data changes nothing about a draft', async (_, says) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Half a sentence')
  store.saveDrafts()
  await until('the draft to be on its way', () => server.held.length === 1)
  // The connection breaks, and this one answer is still on its way.
  const [late] = server.held.splice(0)
  if (!late) throw new Error('nothing was sent')
  server.byHand.clear()
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.comeBack('two', { rows: [row('TST-1', { title: 'Of the backup' })], at: 40 })
  await until('the other data', () => store.standing().is === 'here')
  const isHeld = () => {
    expect(store.drafts('TST-1').drafts['comment']).toBeUndefined()
    expect(JSON.stringify(opsOf(store))).toContain('Half a sentence')
    expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.otherData, needsYou: true }])
  }
  isHeld()
  says(late)
  // And all is loaded once more after it.
  server.change('TST-1', { priority: 3 })
  await until('the priority', () => store.row('TST-1')?.priority === 3)
  isHeld()
  expect(server.drafts.has('draft.TST-1.comment')).toBe(false)
  // Typing on saves it there in the usual way.
  store.write('TST-1', 'comment', 'A whole sentence.')
  await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  expect(draftOn(server, 'draft.TST-1.comment')).toBe('A whole sentence.')
  expect(store.unsaved()).toMatchObject([{ says: words.otherData, needsYou: true }])
  expect(JSON.stringify(opsOf(store))).toContain('Half a sentence')
})

test('a change that is held back doesn’t hold up the next one', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const old = outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))
  server.comeBack('two', { rows: [row('TST-1', { title: 'Of the backup' })], at: 40 })
  expect(await old).toEqual(new Lost(words.otherData))
  await until('the other data', () => store.standing().is === 'here')
  await store.edit(edit('TST-1', 'priority', 0, 2))
  expect(server.rows.get('TST-1')).toMatchObject({ title: 'Of the backup', priority: 2 })
  expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.otherData }])
})

const move = (from: number, status: number) => ({ id: 'TST-1', from, status, after: null, had: null })

const taken = { crew: 'agent-a', since: 7 }
const takenAgain = { ...taken, since: 8 }
const claimed = { ...taken, kind: 'work', last_heard: 9, ends_at: 100, running_quiet: false }

for (const drag of [true, false]) {
  const id = 'TST-1'
  const name = drag ? 'place' : 'edit'
  const sent = (from: number, had: typeof taken | null): Op => drag
    ? { owner: { place: { ...move(from, 4), had } } }
    : { edit: edit(id, 'status', { status: from, had }, 4) }

  test(name + ' waits for a yes to the claim shown after reconnecting', async () => {
    const server = new Listed([row(id, { status: 2 })])
    const way = wayOf(server)
    const store = await open(way.carrier)
    way.away()
    await until('away', () => store.standing().is === 'away')
    const saved = outcome(store.call(sent(2, null)))
    server.change(id, { claim: claimed })
    server.byHand.add(name)
    way.back()
    await until('the original press', () => server.held.length > 0)
    expect(held(server).call.op).toEqual(sent(2, null))
    const now = { status: 2, had: taken }
    held(server).refuse(409, 'agent-a has TST-1 by now.', { field: 'status', what: id, now })
    await saved
    const [one] = store.unsaved()
    expect(one).toMatchObject({ state: 'changed', both: { now, mine: 4 } })
    expect(store.valueNow({ issue: id }, 'status')).toEqual(now)
    const view = { id, team: 'TST', status: 'Status progress', claim: { ...claimed, ...takenAgain } } as IssueView
    const shown = store.issueValue('status', view)
    expect(shown).toEqual({ status: 2, had: takenAgain })
    one?.answer('mine', shown)
    expect(held(server).call.op).toEqual(sent(2, takenAgain))
    held(server).answer([9])
    await until('saved', () => !store.hasUnsaved())
  })

  test(name + ' follows a refused edit with the claim of the second press', async () => {
    const server = one()
    const store = await open(server)
    server.byHand.add('edit').add(name)
    const first = outcome(store.edit(edit(id, 'status', { status: 1, had: taken }, 2)))
    const next = store.call(sent(2, takenAgain))
    held(server).refuse(400, 'No.')
    await first
    expect(held(server).call.op).toEqual(sent(1, takenAgain))
    held(server).answer([9])
    await next
    expect(store.unsaved()).toEqual([])
  })
}

test('a plain retry never agrees to a claim learned in the background', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('place')
  const sent = outcome(store.place(move(1, 4)))
  const moved = store.row('TST-1')
  expect(moved?.status_since).toBe(moved?.finished_at)
  // While it waits its time stays, whatever else is drawn meanwhile.
  await new Promise((done) => setTimeout(done, 5))
  server.change('TST-2', { title: 'x' })
  await until('the other change', () => store.row('TST-2')?.title === 'x')
  expect(store.row('TST-1')).toBe(moved)
  held(server).refuse(400, 'No.')
  await sent
  server.change('TST-1', { status: 2, claim: claimed })
  await until('the changed row', () => store.row('TST-1')?.claim !== null && store.row('TST-1')?.status === 2)
  store.unsaved()[0]?.again()
  expect(held(server).call.op).toEqual({ owner: { place: move(2, 4) } })
})

for (const [field, from, to] of [['pick_one', false, true], ['group', 'Size', 'Other']] as const) {
  test('a yes to changing ' + field + ' keeps the counts of issues and projects that would lose a label', async () => {
    const label = { id: 1, team: 'TST', name: 'Small', color: null, group: 'Size', pick_one: false }
    const server = new Listed([], { labels: [label] })
    const store = await open(server)
    server.byHand.add('edit')
    const what = { label: label.id }
    const saved = outcome(store.edit([{ what, changes: [{ field, from, to }] }]))
    const now = { [field]: from, issues: 2, projects: 1 }
    held(server).refuse(409, 'Three would lose a label.', { field, now, changed: what })
    await saved
    server.changePart('labels', { labels: [{ ...label, name: 'Tiny' }] })
    await until('the labels have loaded again', () => store.basics()?.labels[0]?.name === 'Tiny')
    const [asked] = store.unsaved()
    asked?.answer('mine', asked.both?.now)
    expect(held(server).call.op).toEqual({ edit: [{ what, changes: [{ field, from: now, to }] }] })
  })
}

test('a join without a mark to confirm stays refused', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('join_labels')
  const saved = outcome(store.call({ owner: { join_labels: { from: 1, into: 2, seen: null } } }))
  held(server).refuse(409, 'Look again.', { field: 'labels', now: { issues: 1, projects: 0 } })
  await saved
  expect(store.unsaved()[0]?.state).toBe('refused')
})

test('a yes to joining labels goes with the losses the owner saw', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('join_labels')
  const join = { from: 1, into: 2, seen: 'first' }
  const saved = outcome(store.call({ owner: { join_labels: join } }))
  const now = { issues: 1, projects: 1, mark: 'second' }
  held(server).refuse(409, 'Two would lose a label.', { field: 'labels', what: 'Size', now })
  await saved
  store.unsaved()[0]?.answer('mine')
  expect(held(server).call.op).toEqual({ owner: { join_labels: { ...join, seen: now.mark } } })
  // The same counts can be for different issues and projects.
  const latest = { ...now, mark: 'third' }
  held(server).refuse(409, 'Two would lose a label.', { field: 'labels', what: 'Size', now: latest })
  await until('asked again', () => store.unsaved()[0]?.state === 'changed')
  const [asked] = store.unsaved()
  asked?.answer('mine', asked.both?.now)
  expect(held(server).call.op).toEqual({ owner: { join_labels: { ...join, seen: latest.mark } } })
  held(server).answer([8])
  await until('joined', () => !store.hasUnsaved())
})

for (const [wanted, met] of [
  [{ still_met: true }, null],
  [{ met: { proof: 'Mine' } }, { proof: 'Theirs', by: 'owner', at: 12, attachment: null, version: null }],
] as const) {
  test('a yes cannot ' + (met ? 'replace another proof' : 'keep a missing proof'), async () => {
    const server = one()
    const store = await open(server)
    server.byHand.add('edit')
    const line = { id: 7, text: 'It works' }
    const now = [{ ...line, met }]
    const saved = outcome(store.edit(edit('TST-1', 'done_means', now, [{ ...line, ...wanted }])))
    held(server).refuse(409, 'The proof changed.', { field: 'done_means', what: 'TST-1', now })
    await saved
    expect(store.unsaved()[0]?.state).toBe('refused')
  })
}

test('a yes to ending a claim by hand goes with that claim', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('end_claim')
  const end = { id: 'TST-1', move_to: null, had: taken }
  const saved = outcome(store.call({ owner: { end_claim: end } }))
  const now = { status: 2, had: takenAgain }
  held(server).refuse(409, 'Claimed.', { field: 'status', what: end.id, now })
  await saved
  store.unsaved()[0]?.answer('mine')
  expect(held(server).call.op).toEqual({ owner: { end_claim: { ...end, had: takenAgain } } })
})

test.each([takenAgain, null])('a yes to a team move uses the requested ID and only the claim shown: %j', async (shown) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('move_to_team')
  const move = { ids: ['TST-1', 'TST-2'], team: 'OTH', had: { 'TST-1': taken, 'TST-2': taken } }
  const saved = outcome(store.call({ owner: { move_to_team: move } }))
  const now = { status: 2, had: takenAgain }
  held(server).refuse(409, 'Claimed.', { field: 'status', what: 'NEW-1', changed: { issue: 'TST-2' }, now })
  await saved
  store.unsaved()[0]?.answer('mine', shown ? now : 2)
  const had = { 'TST-1': taken, ...(shown && { 'TST-2': shown }) }
  expect(held(server).call.op).toEqual({ owner: { move_to_team: { ...move, had } } })
})

test('a dragged card: the second drag expects what the first one found, and either can win', async () => {
  // The first is refused, and the second goes on from where the card really is.
  const server = one()
  const places: JsonValue[] = []
  const answers = {
    place: (op: unknown) => {
      const { place } = (op as { owner: { place: { id: string; from: number; status: number } } }).owner
      places.push([place.from, place.status])
      const now = server.rows.get('TST-1')?.status ?? 0
      if (now !== place.from && now !== place.status) {
        throw new Refused(409, { message: 'It is in another column.', life: 'one', detail: { what: 'TST-1', field: 'status', now: { status: now, finished_at: 5 } } })
      }
      server.change('TST-1', { status: place.status })
      return [server.at]
    },
  }
  server.answers = answers
  const store = await open(server)
  server.byHand.add('place')
  const [first, second] = [outcome(store.place(move(1, 2))), outcome(store.place(move(2, 3)))]
  expect(store.row('TST-1')?.status).toBe(3)
  held(server).refuse(400, 'Not now.')
  await first
  await until('the second', () => server.held.length === 1)
  held(server).answer()
  await second
  expect(places).toEqual([[1, 3]])

  // Somebody else moved it. What is there now has more in it than what is asked for.
  server.change('TST-1', { status: 4 })
  await until('the column', () => store.row('TST-1')?.status === 4)
  server.byHand.clear()
  server.change('TST-1', { status: 2 })
  await outcome(store.place(move(4, 1)))
  const [changed] = store.unsaved()
  expect(changed).toMatchObject({ state: 'changed', both: { field: 'status', now: 2, mine: 1 } })
  changed?.answer('mine')
  await until('it to be over', () => store.unsaved().length === 0)
  expect(places.at(-1)).toEqual([2, 1])
})

for (const [field, from, mine, refused, now] of [
  ['proof_level', 'checks', 'owner', 'agent', null],
  ['proof_level', null, 'checks', 'agent', 'owner'],
  ['area', null, 'Mine', 'First', 'Second'],
  ['priority', 0, 1, 2, 3],
  ['status', 1, 2, 3, 4],
] as const) {
  test(`a question about ${field} uses the newer value ${String(now)} even without a row`, async () => {
    const id = 'TST-1'
    const server = new Listed([row(id, { finished_at: 1, status: 4, status_kind: 'done' })])
    server.byHand.add('edit')
    const store = await open(server)
    expect(store.row(id)).toBeUndefined()
    const saved = outcome(store.edit(edit(id, field, from, mine)))
    held(server).refuse(409, 'Another one by now.', { what: id, field, now: refused, changed: { issue: id } })
    await saved
    const [one] = store.unsaved()
    expect(one?.both?.now).toEqual(refused)
    // Another window has changed it once more. The team's level still applies if ours was cleared.
    const level = field === 'proof_level' ? now : null
    server.answers['view'] = () => ({
      id, team: 'TST', comments: [], status: 'Status done', area: 'Second', priority: 3, proof_level: level ?? 'checks', own_proof_level: level,
    })
    const op = { view: { id } }
    store.watch(op, { issues: [id] })
    await until('the new value', () => store.said(op).answer !== undefined)
    const shown = store.issueValue(field, store.said(op).answer as IssueView)
    one?.answer('mine', shown)
    expect(held(server).call.op).toEqual({ edit: edit(id, field, now, mine) })
  })
}

test('an answer is for the value that the question showed, and for no other', async () => {
  const server = one()
  const store = await open(server)
  const sent = () => server.sent.flatMap(({ op }) => (typeof op === 'object' && 'edit' in op ? [op.edit[0]?.changes[0]] : []))
  const clash = async (mine: string, id = 'TST-1') => {
    // Somebody else was first, and the window hasn't loaded that yet when it sends.
    server.isSilent = true
    const there = server.rows.get(id)?.title ?? ''
    server.change(id, { title: 'Of the refusal' })
    await outcome(store.edit(edit(id, 'title', there, mine)))
    server.isSilent = false
    const [changed] = store.unsaved()
    expect(changed).toMatchObject({ state: 'changed', both: { field: 'title', now: 'Of the refusal', mine } })
    // And once more, before anybody looks at the question.
    server.change(id, { title: 'Shown' })
    await until('the row to be there', () => store.row(id)?.title === 'Shown')
    return changed
  }
  // Mine: it is saved over what was shown, and not asked a second time.
  ;(await clash('Mine'))?.answer('mine', 'Shown')
  await until('it to be saved', () => store.unsaved().length === 0)
  expect(sent().at(-1)).toEqual({ field: 'title', from: 'Shown', to: 'Mine' })
  expect(server.rows.get('TST-1')?.title).toBe('Mine')
  // Both: made of what was shown.
  ;(await clash('Mine too'))?.answer('both', 'Shown')
  await until('it to be saved', () => store.unsaved().length === 0)
  expect(sent().at(-1)).toMatchObject({ from: 'Shown' })
  expect(server.rows.get('TST-1')?.title).toContain('Shown')
  expect(server.rows.get('TST-1')?.title).not.toContain('Of the refusal')
  // Theirs: what was written into the field since counts as written over what was shown.
  const third = await clash('Mine again')
  store.write('TST-1', 'title', 'Written since', 'Shown')
  third?.answer('theirs', 'Shown')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Shown', text: 'Written since' })
  // Without it, it is what the refusal said.
  const last = await clash('The last one', 'TST-2')
  store.write('TST-2', 'title', 'Written since too', 'Shown')
  last?.answer('theirs')
  expect(store.drafts('TST-2').drafts['title']).toEqual({ from: 'Of the refusal', text: 'Written since too' })
})

/** A screen has the issue open under the ID that it had, and the answer names the one that it
    has now. */
async function learnsTheNewId(server: Listed, store: Store): Promise<() => void> {
  server.answers['view'] = () => ({ id: 'OTH-1', title: 'In another team now', comments: [] })
  const close = store.watch({ view: { id: 'TST-1' } }, { issues: ['TST-1'] })
  let has = false
  store.subscribe(() => (has ||= store.answered({ view: { id: 'TST-1' } }).answer !== undefined))
  await until('the issue to be shown', () => has)
  return close
}

const movedAway = { events: [9], issues: [{ from: 'TST-1', to: 'OTH-1', left_project: null, left_labels: [], hidden_status: null }] }
const moveAway: Op = { owner: { move_to_team: { ids: ['TST-1'], team: 'OTH', had: {} } } }
const heldViews = (server: Listed): Held[] => server.held.filter(({ name }) => name === 'view')
const pageOf = (id: string): JsonValue => ({ id, title: `The page of ${id}`, comments: [] })

test('an answer that was asked for before the window heard what an issue is called now changes no name', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('view')
  // The page of the issue is asked for, and the answer takes its time.
  store.watch({ view: { id: 'TST-1' } }, { issues: ['TST-1'] })
  await until('the page to be asked for', () => heldViews(server).length === 1)
  const [before] = heldViews(server)
  // Meanwhile the owner moves the issue to another team, and the window hears its new ID.
  server.answers['move_to_team'] = () => movedAway
  await store.call(moveAway)
  store.write('TST-1', 'comment', 'Hello')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.comment'))
  // Now the answer from before the move comes.
  before?.answer(pageOf('TST-1'))
  await until('the answer to be here', () => store.answered({ view: { id: 'TST-1' } }).answer !== undefined)
  // The field still has its draft.
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Hello')
  // The answer says another ID than the window knows, and nothing in it says which of the two
  // is the newer one. So the window asks, and goes by what it knew until then.
  await until('the window to ask', () => heldViews(server).length === 1)
  store.write('TST-1', 'comment', 'Hello again')
  await until('the longer draft', () => draftOn(server, 'draft.OTH-1.comment') === 'Hello again')
  heldViews(server)[0]?.answer(pageOf('OTH-1'))
  await until('all to be saved', () => !store.hasUnsaved())
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Hello again')
  expect(server.drafts.has('draft.TST-1.comment')).toBe(false)
  expect(heldViews(server)).toHaveLength(0)
})

test('an answer from before an issue came back doesn’t send what is written for it to the ID that it had meanwhile', async () => {
  const server = one()
  const store = await open(server)
  const stop = await learnsTheNewId(server, store)
  // Only the questions about the name, without the page also asking for its contents.
  stop()
  server.byHand.add('view')
  // Twice something happens to the issue, and each time the window asks what it is called.
  server.change('OTH-1', { comments: 1 })
  await until('the first question', () => heldViews(server).length === 1)
  server.change('OTH-1', { comments: 2 })
  await until('the second question', () => heldViews(server).length === 2)
  const [first, second] = heldViews(server)
  // Between the two the move was taken back. The later answer comes first.
  second?.answer(pageOf('TST-1'))
  await until('the window to know', () => store.unsaved().length === 0 && heldViews(server).length === 1)
  first?.answer(pageOf('OTH-1'))
  // That one says another ID than the window knows, so the window asks once more.
  await until('the window to ask', () => heldViews(server).length === 1 && heldViews(server)[0] !== first)
  heldViews(server)[0]?.answer(pageOf('TST-1'))
  await until('no question to be open', () => heldViews(server).length === 0)
  store.write('TST-1', 'comment', 'Under the ID that it has again')
  await until('the draft to be saved', () => server.drafts.has('draft.TST-1.comment'))
  expect(server.drafts.has('draft.OTH-1.comment')).toBe(false)
})

test('whoever hears of changes hears of each that is sent, and once the server has it, also long after a no', async () => {
  const server = one()
  server.byHand.add('comment')
  const store = await open(server)
  const heard: string[] = []
  const stop = store.hears((op) => {
    const name = callName(op)
    if (name === 'edit') return undefined
    return {
      sent: (answer) => { answer.then(() => heard.push(`${name}: yes`), () => heard.push(`${name}: no`)) },
      saved: () => { heard.push(`${name}: saved`) },
    }
  })
  store.call({ comment: { id: 'TST-1', body: 'So' } }).catch(() => undefined)
  store.call({ search: { words: 'wool', limit: 1 } }).catch(() => undefined)
  await until('the comment to be sent', () => server.held.some(({ name }) => name === 'comment'))
  held(server).refuse(400, 'Not this one.')
  await until('the no', () => heard.length > 0)
  expect(heard).toEqual(['comment: no'])
  store.unsaved()[0]?.again()
  await until('it to be sent again', () => server.held.some(({ name }) => name === 'comment'))
  held(server).answer()
  await until('the yes', () => heard.length > 2)
  // The second try is one of its own, for whoever waits.
  expect(heard).toEqual(['comment: no', 'comment: yes', 'comment: saved'])
  stop()
  store.call({ comment: { id: 'TST-1', body: 'More' } }).catch(() => undefined)
  await until('another to be sent', () => server.held.some(({ name }) => name === 'comment'))
  held(server).answer()
  await until('all to be saved', () => !store.hasUnsaved())
  expect(heard).toHaveLength(3)
})

test('whoever hears of changes is told of one from before a backup, once somebody saves it there', async () => {
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const heard: unknown[] = []
  store.hears((op, how) => (callName(op) === 'edit' ? { sent: () => { heard.push(how) }, saved: (answer) => { heard.push(answer) } } : undefined))
  const then = vi.fn()
  store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine'), then).catch(() => undefined)
  held(server).refuse(400, 'Not this one.')
  await until('the no', () => store.unsaved()[0]?.needsYou === true)
  await loadBackup(server, store)
  expect(heard).toEqual(['first'])
  store.unsaved()[0]?.again()
  await until('it to be sent there', () => server.held.some(({ name }) => name === 'edit'))
  held(server).answer([12])
  await until('it to be saved', () => heard.length > 2)
  expect(heard).toEqual(['first', 'taken along', [12]])
  // Whoever sent it did that in other data.
  expect(then).not.toHaveBeenCalled()
})

test('the answer to a move that was sent a second time names nothing by itself: the window asks what the issue is called by then', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('move_to_team').add('view')
  const sent = outcome(store.call(moveAway))
  held(server).refuse(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
  expect(await sent).toBeInstanceOf(Refused)
  // It was done, and somebody took it back since. Then the owner says "Save it again": the
  // server knows that request, and answers what it answered then.
  store.unsaved()[0]?.again()
  await until('it to be sent again', () => server.held.length === 1)
  held(server).answer(movedAway)
  await until('the window to ask', () => heldViews(server).length === 1)
  heldViews(server)[0]?.answer(pageOf('TST-1'))
  await until('no question to be open', () => server.held.length === 0)
  store.write('TST-1', 'comment', 'Hello')
  await until('the draft to be saved', () => server.drafts.has('draft.TST-1.comment'))
  expect(server.drafts.has('draft.OTH-1.comment')).toBe(false)
})

test('the window knows whether it works with other data than before', async () => {
  const server = one()
  const store = await open(server)
  const before = store.whichData()
  const goes = async () => {
    server.goAway()
    await until('the window to notice', () => store.standing().is === 'away')
  }
  await goes()
  // Started again with the same data.
  server.comeBack('two')
  await until('the same data', () => store.standing().is === 'here')
  expect(store.whichData()).toBe(before)
  await goes()
  server.comeBack('three', { rows: [row('TST-1', { title: 'Of the backup' })], at: 40 })
  await until('the other data', () => store.standing().is === 'here')
  expect(store.whichData()).not.toBe(before)
})

test('an answer from before Nonlinear came back with other data names nothing there', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('view')
  const close = store.watch({ view: { id: 'TST-1' } }, { issues: ['TST-1'] })
  await until('the page to be asked for', () => heldViews(server).length === 1)
  const [before] = heldViews(server)
  if (!before) throw new Error('nothing was asked')
  // That answer is on its way, and takes its time. The screen that asked is closed meanwhile.
  server.held = []
  close()
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.comeBack('two', { rows: [row('TST-1', { title: 'Of the backup' })], at: 40 })
  await until('the other data', () => store.standing().is === 'here' && store.row('TST-1')?.title === 'Of the backup')
  // What the data of before said: there the issue had gone to another team.
  before.answer(pageOf('OTH-1'))
  // The window asks what it is called in this data.
  await until('the window to ask', () => heldViews(server).length > 0)
  // What is written for it is kept under the ID that it was written for.
  store.write('TST-1', 'comment', 'Hello')
  expect(store.drafts('OTH-1').drafts['comment']).toBeUndefined()
  server.byHand.delete('view')
  for (const one of heldViews(server)) one.answer(pageOf('TST-1'))
  await until('the draft to be saved', () => server.drafts.size === 1)
  expect([...server.drafts.keys()]).toEqual(['draft.TST-1.comment'])
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Hello')
})

test('a code note follows its issue and only belongs on its own file in its own folder', async () => {
  const server = one()
  const store = await open(server)
  const place = { folder: '1', path: 'before.rs' }
  store.write('TST-1', 'code note place', JSON.stringify(place), undefined, 'choice')
  store.write('TST-1', 'code note', 'Why twice?')
  await learnsTheNewId(server, store)
  const drafts = store.drafts('OTH-1').drafts
  expect(drafts['code note']?.text).toBe('Why twice?')
  expect(drafts['code note place']?.text).toBe(JSON.stringify(place))
  const file = { path: 'after.rs', was: place.path, how: null, at: null }
  expect(noteOnFile(place, '1', file)).toBe(true)
  expect(noteOnFile(place, '2', file)).toBe(false)
  expect(noteOnFile(place, '1', { ...file, was: null })).toBe(false)
  expect(noteOnFile(place, '1', undefined)).toBe(false)
})

test('what is written for an issue that has another ID by now is kept under that ID', async () => {
  const server = one()
  const store = await open(server)
  await learnsTheNewId(server, store)
  // The screen still says the old ID, as a page does that was open before the move.
  store.write('TST-1', 'comment', 'Hello')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.comment'))
  expect(server.drafts.has('draft.TST-1.comment')).toBe(false)
  // It is read under either.
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Hello')
  expect(store.drafts('OTH-1').drafts['comment']?.text).toBe('Hello')
  store.putAway('TST-1', 'comment', 'Hello')
  await until('the draft to be put away', () => !server.drafts.has('draft.OTH-1.comment'))
  expect(store.drafts('TST-1').drafts).toEqual({})
})

for (const when of ['before', 'after'] as const) {
  test(`a draft whose save is on its way under the old ID goes along at once, and its saved half never comes back, if that is saved ${when} the rest`, async () => {
    const server = one()
    const store = await open(server)
    server.byHand.add('set_draft')
    store.write('TST-1', 'comment', 'Hello th')
    // Whoever types on a slow Mac pauses in the middle of a word.
    await until('the draft to be on its way', () => server.held.length === 1)
    const [first] = server.held
    const shown = new Set<string | undefined>()
    store.subscribe(() => shown.add(store.drafts('TST-1').drafts['comment']?.text))
    await learnsTheNewId(server, store)
    // Not for a moment was the field without it.
    expect([...shown]).toEqual(['Hello th'])
    expect(store.drafts('OTH-1').drafts['comment']?.text).toBe('Hello th')
    store.write('TST-1', 'comment', 'Hello there')
    server.byHand.clear()
    if (when === 'before') first?.answer()
    await until('the rest to be saved or to wait', () => when === 'before' ? server.drafts.has('draft.OTH-1.comment') : store.hasUnsaved())
    if (when === 'after') first?.answer()
    await until('all to be saved, and the old one to be gone', () => !store.hasUnsaved() && !server.drafts.has('draft.TST-1.comment'))
    expect((server.drafts.get('draft.OTH-1.comment')?.value as { text?: string }).text).toBe('Hello there')
    expect([...shown].filter((text) => !['Hello th', 'Hello there'].includes(text ?? ''))).toEqual([])
  })
}

for (const then of ['goes on writing', 'sends it'] as const) {
  test(`the server takes the half of a word along by itself, and whoever wrote it ${then}: it is nobody else’s`, async () => {
    const server = one()
    const store = await open(server)
    server.byHand.add('set_draft')
    store.write('TST-1', 'comment', 'Hello th')
    await until('the draft to be on its way', () => server.held.length === 1)
    const [first] = server.held
    server.byHand.clear()
    // As the server does it, here by another window: what it had under the old ID has the new one.
    const other = await open(server)
    other.write('OTH-1', 'comment', 'Hello th')
    await until('it to be there', () => server.drafts.has('draft.OTH-1.comment'))
    await learnsTheNewId(server, store)
    store.write('TST-1', 'comment', 'Hello there')
    if (then === 'sends it') store.putAway('TST-1', 'comment', 'Hello there')
    first?.answer()
    const left = () => [...server.drafts].map(([key, { value }]) => [key, (value as { text?: string }).text])
    const wanted = then === 'sends it' ? [] : [['draft.OTH-1.comment', 'Hello there']]
    await until('only the whole to be left', () => !store.hasUnsaved() && JSON.stringify(left()) === JSON.stringify(wanted))
    expect(store.drafts('OTH-1').drafts['comment']?.text).toBe(then === 'sends it' ? undefined : 'Hello there')
  })
}

test('a draft that somebody emptied goes along too, and nothing stays under the old ID', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', '', 'As it was')
  await until('the draft to be on its way', () => server.held.length === 1)
  server.byHand.clear()
  held(server).answer()
  await until('it to be saved', () => !store.hasUnsaved() && server.drafts.has('draft.TST-1.comment'))
  await learnsTheNewId(server, store)
  await until('the old one to be gone', () => !store.hasUnsaved() && [...server.drafts.keys()].join() === 'draft.OTH-1.comment')
  expect(store.drafts('OTH-1').drafts['comment']).toEqual({ from: 'As it was', text: '' })
})

test('a draft that was taken along and sent doesn’t come back from under the old ID', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Hello th')
  await until('the draft to be on its way', () => server.held.length === 1)
  const [first] = server.held
  await learnsTheNewId(server, store)
  store.write('TST-1', 'comment', 'Hello there')
  server.byHand.clear()
  // It was sent, and goes before the half of it is saved.
  store.putAway('TST-1', 'comment', 'Hello there')
  first?.answer()
  await until('nothing to be left', () => !store.hasUnsaved() && server.drafts.size === 0)
  expect(store.drafts('OTH-1').drafts).toEqual({})
})

for (const page of ['is still open', 'was closed meanwhile']) {
  test(`an issue that is back under its old ID has its drafts there again, if its page ${page}`, async () => {
  const server = one()
  const store = await open(server)
  const close = await learnsTheNewId(server, store)
  if (page === 'was closed meanwhile') close()
  store.write('TST-1', 'comment', 'Under the new one')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.comment'))
  // The move is taken back. The window is told that something happened to the issue, and the
  // page of the issue names the old ID again. The server has put the draft back under it,
  // which another window does here in its place.
  server.answers['view'] = () => ({ id: 'TST-1', title: 'Back again' })
  server.change('TST-1', { title: 'Back again' })
  await until('the window to hear of it', () => store.row('TST-1')?.title === 'Back again')
  const other = await open(server)
  other.putAway('OTH-1', 'comment', 'Under the new one')
  other.write('TST-1', 'comment', 'Back under the old one')
  await until('the draft to be back', () => server.drafts.has('draft.TST-1.comment') && !server.drafts.has('draft.OTH-1.comment'))
  await until('the window to read it under the old ID', () => store.drafts('TST-1').drafts['comment']?.text === 'Back under the old one')
  // And it stays there: this window doesn't take it along to the other ID once more.
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(server.drafts.has('draft.OTH-1.comment')).toBe(false)
  // It stays there, and what is written now goes there too.
  store.write('TST-1', 'comment', 'Back under the old one, and more')
  await until('the draft to be saved', () => (server.drafts.get('draft.TST-1.comment')?.value as { text?: string } | undefined)?.text === 'Back under the old one, and more')
  expect(server.drafts.has('draft.OTH-1.comment')).toBe(false)
  // Whoever still has the page of the issue open under the ID of the meantime means the same.
  store.watch({ view: { id: 'OTH-1' } }, { issues: ['OTH-1'] })
  await until('that page to say what it is called', () => store.drafts('OTH-1').drafts['comment'] !== undefined)
  expect(store.drafts('OTH-1').drafts['comment']?.text).toBe('Back under the old one, and more')
  })
}

test('a screen that still has the old ID keeps its drafts when something happens to the issue', async () => {
  const server = one()
  const store = await open(server)
  await learnsTheNewId(server, store)
  store.write('TST-1', 'comment', 'Half a comment')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.comment'))
  // An agent comments on it, under the ID that it has now. The screen goes by the old one.
  server.change('OTH-1', { comments: 1 })
  await until('the window to hear of it', () => store.row('OTH-1')?.comments === 1)
  await until('the draft to be in the screen', () => store.drafts('TST-1').drafts['comment']?.text === 'Half a comment')
  // And what is written on goes to the same draft.
  store.write('TST-1', 'comment', 'Half a comment, and more')
  await until('the longer draft', () => draftOn(server, 'draft.OTH-1.comment') === 'Half a comment, and more')
  expect(server.drafts.has('draft.TST-1.comment')).toBe(false)

  // If Nonlinear doesn't answer when the window asks what the issue is called now, it asks
  // again when it is back.
  server.byHand.add('view')
  server.change('OTH-1', { comments: 2 })
  await until('the window to ask', () => server.held.some(({ name }) => name === 'view'))
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  // Meanwhile it goes on by what it knew: the draft doesn't leave the screen.
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Half a comment, and more')
  // The move was taken back by then.
  server.answers['view'] = () => ({ id: 'TST-1', title: 'Back again', comments: [] })
  server.byHand.clear()
  const asked = server.names().filter((name) => name === 'view').length
  server.comeBack()
  await until('the window to ask again', () => server.names().filter((name) => name === 'view').length > asked)
  await until('the window to be here', () => store.standing().is === 'here')
  // So what is written now is kept under the ID that the issue has again.
  store.write('TST-1', 'comment', 'Under the old ID again')
  await until('the draft under the old ID', () => draftOn(server, 'draft.TST-1.comment') === 'Under the old ID again')
})

test('while the window asks what an issue is called now, it takes no draft along to the ID that it knew', async () => {
  const server = one()
  const store = await open(server)
  const close = await learnsTheNewId(server, store)
  close()
  // The move is taken back, and the answer about the issue's ID takes its time.
  server.answers['view'] = () => ({ id: 'TST-1', title: 'Back again', comments: [] })
  server.byHand.add('view')
  server.change('TST-1', { title: 'Back again' })
  await until('the window to ask', () => server.held.some(({ name }) => name === 'view'))
  // The server has put a draft back under the old ID, which another window does here.
  const other = await open(server)
  other.write('TST-1', 'comment', 'Back under the old one')
  await until('this window to have loaded it', () => store.allDrafts().some(({ about, at }) => about === 'TST-1' && at !== null))
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect([...server.drafts.keys()]).toEqual(['draft.TST-1.comment'])
  server.byHand.clear()
  for (const one of [...server.held]) one.answer()
  await until('the window to read it under the old ID', () => store.drafts('TST-1').drafts['comment']?.text === 'Back under the old one')
  expect([...server.drafts.keys()]).toEqual(['draft.TST-1.comment'])
})

test('the draft of a field is put away also when the news of the save comes before its answer', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.answers['move_to_team'] = () => ({ events: [9], issues: [{ from: 'TST-1', to: 'OTH-1', left_project: null, left_labels: [], hidden_status: null }] })
  server.answers['view'] = () => ({ id: 'OTH-1', title: server.rows.get('TST-1')?.title ?? '', comments: [] })
  await store.call({ owner: { move_to_team: { ids: ['TST-1'], team: 'OTH', had: {} } } })
  store.write('TST-1', 'title', 'Mine', 'As it was')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.title'))
  server.byHand.add('edit').add('view')
  store.saveField({ issue: 'TST-1' }, 'title', 'typed')?.catch(() => undefined)
  await until('the edit to be on its way', () => server.held.length === 1)
  // The real server tells of a change over the stream before it answers the call: here the
  // news that something happened to the issue is there first, under the ID that it has now.
  // The window asks what the issue is called, and the answer to the edit is here before that.
  server.change('OTH-1', { updated_at: 5 })
  await until('the window to ask what it is called', () => server.held.some(({ name }) => name === 'view'))
  server.held.find(({ name }) => name === 'edit')?.answer()
  await until('the edit to be saved', () => !store.unsaved().some(({ op }) => typeof op === 'object' && 'edit' in op))
  server.byHand.clear()
  for (const one of [...server.held]) one.answer()
  await until('all to be saved', () => !store.hasUnsaved())
  expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
  expect(store.drafts('OTH-1').drafts['title']).toBeUndefined()
  expect(server.drafts.has('draft.OTH-1.title')).toBe(false)
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
})

test('a field that is saved from a screen with the old ID lets go of its draft', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.answers['move_to_team'] = () => ({ events: [9], issues: [{ from: 'TST-1', to: 'OTH-1', left_project: null, left_labels: [], hidden_status: null }] })
  server.answers['view'] = () => ({ id: 'OTH-1', title: server.rows.get('TST-1')?.title ?? '', comments: [] })
  await store.call({ owner: { move_to_team: { ids: ['TST-1'], team: 'OTH', had: {} } } })
  // The page of the issue still says TST-1, and the owner changes the title there.
  store.write('TST-1', 'title', 'Mine', 'As it was')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.title'))
  await store.saveField({ issue: 'TST-1' }, 'title', 'typed')
  await until('all to be saved', () => !store.hasUnsaved())
  // The server has the title, so the draft has done its work: the field isn't "written" for
  // good, and leaving it once more sends nothing.
  expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
  expect(server.drafts.has('draft.OTH-1.title')).toBe(false)
  const edits = server.names().filter((name) => name === 'edit').length
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
  expect(server.names().filter((name) => name === 'edit')).toHaveLength(edits)
})

test('the window that moves an issue knows its new ID from the answer', async () => {
  const server = one()
  const store = await open(server)
  server.answers['move_to_team'] = () => ({ events: [9], issues: [{ from: 'TST-1', to: 'OTH-1', left_project: null, left_labels: [], hidden_status: null }] })
  await store.call({ owner: { move_to_team: { ids: ['TST-1'], team: 'OTH', had: {} } } })
  store.write('TST-1', 'comment', 'Hello')
  await until('the draft to be saved', () => server.drafts.has('draft.OTH-1.comment'))
  expect(server.drafts.has('draft.TST-1.comment')).toBe(false)
})

test('what was begun under the old ID goes along as soon as the window knows the new one', async () => {
  const server = one()
  // One text is still being typed, and one is saved under the old ID: the server has moved
  // its drafts before that one got there.
  const store = await open(server, { typing: 60_000 })
  store.write('TST-1', 'comment', 'Still being typed')
  store.write('TST-1', 'description', 'Saved too late')
  store.saveDrafts()
  await until('the late one', () => server.drafts.has('draft.TST-1.description'))
  store.write('TST-1', 'comment', 'Still being typed, and more')
  // Another window wrote under the new ID meanwhile.
  const other = await open(server)
  other.write('OTH-1', 'description', 'There already')
  await until('the other one', () => store.drafts('OTH-1').drafts['description'] !== undefined)

  await learnsTheNewId(server, store)
  // Nothing is written over: it is added below.
  const textOf = (key: string) => (server.drafts.get(key)?.value as { text?: string } | undefined)?.text
  await until('both in one', () => textOf('draft.OTH-1.description') === 'There already\n\nSaved too late')
  await until('the old one to be gone', () => !server.drafts.has('draft.TST-1.description'))
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Still being typed, and more')
  store.saveDrafts()
  await until('what was typed', () => server.drafts.has('draft.OTH-1.comment'))
  expect(server.drafts.has('draft.TST-1.comment')).toBe(false)
})

test('a draft that comes along isn’t lost because its word is a piece of another one there', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  store.write('TST-1', 'comment', 'cat')
  store.saveDrafts()
  await until('the late one', () => server.drafts.has('draft.TST-1.comment'))
  const other = await open(server)
  other.write('OTH-1', 'comment', 'concatenate')
  await until('the other one', () => store.drafts('OTH-1').drafts['comment'] !== undefined)
  await learnsTheNewId(server, store)
  await until('both in one', () => draftOn(server, 'draft.OTH-1.comment') === 'concatenate\n\ncat')
  await until('the old one to be gone', () => !server.drafts.has('draft.TST-1.comment'))
})

test.each([
  ['The same', 'The same', true],
  ['One\n  Two \nThree', 'Three\n\nOne', true],
  // Somebody went on writing.
  ['A sentence, and more', 'A sentence', true],
  ['Done. And more', 'Done. ', true],
  ['Anything', ' \n', true],
  // A piece of a word, or of a line.
  ['concatenate', 'cat', false],
  ['category', 'cat', false],
  ['I have no idea', 'no', false],
  ['A sentence', 'A sentence, and more', false],
])('in %j nothing of %j is lost: %j', (kept, text, is) => {
  expect(isKeptIn(kept, text)).toBe(is)
})

test('nothing is sent while it isn’t known whether the server has other data', async () => {
  const server = one()
  const store = await open(server, { first: 1, longest: 1 })
  server.byHand.add('comment')
  const saved = outcome(store.call({ comment: { id: 'TST-1', body: 'Some words' } }))
  // The server is another one within a moment, and the window hears of that late.
  server.byHand.add('has_event')
  held(server).lose()
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  server.cut()
  await until('the window to look', () => server.held.some(({ name }) => name === 'has_event'))
  await settled()
  expect(server.names().filter((name) => name === 'comment')).toHaveLength(1)
  server.byHand.clear()
  for (const one of [...server.held]) one.answer()
  expect(await saved).toEqual(new Lost(words.otherData))
})

test('drafts of a hundred things at once are the same objects until they change', async () => {
  const store = await open(one())
  const about = Array.from({ length: 100 }, (_, i) => `TST-${String(i)}`)
  store.write('TST-7', 'comment', 'x')
  const first = about.map((id) => store.drafts(id))
  expect(about.map((id) => store.drafts(id)).every((one, i) => one === first[i])).toBe(true)
  store.write('TST-8', 'comment', 'x')
  const then = about.map((id) => store.drafts(id))
  expect(then.filter((one, i) => one !== first[i])).toEqual([store.drafts('TST-8')])
})

test('when the server says why it can’t go on, the window has its words', async () => {
  const server = one()
  const store = await open(server)
  server.changes = () => Promise.reject(new Refused(503, { message: '40 windows are open already.', detail: null, life: null }))
  server.cut()
  await until('the window to notice', () => store.standing().is === 'away')
  await until('the words', () => {
    const now = store.standing()
    return now.is === 'away' && now.says === '40 windows are open already.'
  })
})

test('a draft that is saved makes nobody load anything but the drafts', async () => {
  const server = one()
  const [store, other] = [await open(server), await open(server)]
  const count = (name: string) => server.names().filter((one) => one === name).length
  const [basics, rows] = [count('basics'), count('rows')]
  store.write('TST-1', 'comment', 'x')
  await until('the other window to have it', () => other.drafts('TST-1').states['comment']?.state === 'saved')
  await until('all to be here', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  expect([count('basics'), count('rows')]).toEqual([basics, rows])
  expect(other.drafts('TST-1').drafts).toEqual({ comment: { from: '', text: 'x' } })
  store.write('TST-1', 'comment', null)
  await until('it to be gone everywhere', () => other.allDrafts().length === 0 && server.drafts.size === 0)
})

test('with long drafts lying around, a window loads only the one that changed', async () => {
  const server = one()
  const long = 'A long text. '.repeat(1_000)
  for (let i = 0; i < 20; i++) server.drafts.set(`draft.OLD-${String(i)}.description`, { key: `draft.OLD-${String(i)}.description`, value: { from: '', text: long }, at: i })
  const [store, other] = [await open(server), await open(server)]
  expect(other.allDrafts()).toHaveLength(20)
  const before = server.sent.length
  store.write('TST-1', 'comment', 'A short one')
  await until('the other window to have it', () => other.drafts('TST-1').states['comment']?.state === 'saved')
  await until('all to be here', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  // Not all of them once more, for each window.
  const looks = server.sent.slice(before).map(({ op }) => JSON.stringify(op)).filter((op) => op.includes('drafts'))
  expect(looks.length).toBeGreaterThan(0)
  expect(new Set(looks)).toEqual(new Set(['{"window":{"drafts_named":{"keys":["draft.TST-1.comment"]}}}']))
  expect(other.allDrafts().map(({ about }) => about)).toHaveLength(21)
  // The newest one is at the top of the list, as when all are loaded.
  expect(other.allDrafts()[0]).toMatchObject({ about: 'TST-1', name: 'comment', text: 'A short one' })
  // One that is put away elsewhere goes here too.
  other.putAway('TST-1', 'comment', 'A short one')
  await until('it to be gone everywhere', () => store.allDrafts().length === 20 && !server.drafts.has('draft.TST-1.comment'))
  expect(server.sent.slice(before).map(({ op }) => JSON.stringify(op))).not.toContain('{"window":"drafts"}')
})

test('all drafts in one list, the last one first, and with those that aren’t saved', async () => {
  const server = one()
  const store = await open(server)
  for (const [about, name] of [['TST-1', 'comment'], ['new', '0b1c'], ['TST-2', 'description']] as const) {
    store.write(about, name, about)
    await until('it to be saved', () => store.drafts(about).states[name]?.state === 'saved')
  }
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.write('TST-1', 'title', 'New', 'Old')
  const lines = store.allDrafts()
  expect(lines.map(({ about, name, at }) => [about, name, at !== null])).toEqual([
    ['TST-1', 'title', false],
    ['TST-2', 'description', true],
    ['new', '0b1c', true],
    ['TST-1', 'comment', true],
  ])
  expect(store.allDrafts()).toBe(lines)
})

test('what somebody shows by themselves is left out for the others, as long as they do', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  for (const id of ['TST-1', 'TST-2']) {
    const refused = outcome(store.edit(edit(id, 'title', `The issue ${id}`, 'Mine')))
    held(server).refuse(400, 'No.')
    expect(await refused).toBeInstanceOf(Refused)
  }
  await until('both to be taken back', () => store.rows().every(({ title }) => title !== 'Mine'))
  const names = () => store.unshown().map(({ op }) => /TST-\d/.exec(JSON.stringify(op))?.[0])
  expect(names()).toEqual(['TST-1', 'TST-2'])
  let told = 0
  const end = store.subscribe(() => told++)
  const gone = store.showsItself(({ op }) => JSON.stringify(op).includes('TST-1'))
  expect(names()).toEqual(['TST-2'])
  // Nothing is forgotten by it.
  expect(store.unsaved()).toHaveLength(2)
  expect(store.hasUnsaved()).toBe(true)
  gone()
  expect(names()).toEqual(['TST-1', 'TST-2'])
  expect(told).toBe(2)
  expect(store.unshown()).toBe(store.unshown())
  end()
})

test('whoever sends something can find it among what isn’t saved', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const { key, answer } = store.send({ comment: { id: 'TST-1', body: ' ' } })
  expect(store.unsaved().map((it) => [it.key, it.state])).toEqual([[key, 'saving']])
  held(server).refuse(400, 'A comment needs words.')
  expect(await outcome(answer)).toBeInstanceOf(Refused)
  expect(store.unsaved().map((it) => [it.key, it.says])).toEqual([[key, 'A comment needs words.']])
  // What the server doesn't remember is in no line.
  expect(store.send({ owner: 'back_up_now' }).key).toBeUndefined()
})

test('what somebody wrote and then let the other one win: a text is put away with a way back, and lines are kept as a draft', async () => {
  const [lines] = edit('TST-1', 'done_means', [], [{ id: 1 }, { text: 'It holds' }, { text: 'It is quick' }])
  const clashes: [Edit | undefined, Field, JsonValue][] = [
    [{ what: { project: 7 }, changes: [{ field: 'goal', from: 'Old', to: 'My goal' }] }, 'goal', 'Theirs'],
    [lines, 'done_means', []],
    [edit('TST-2', 'priority', 1, 2)[0], 'priority', 3],
  ]
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const said = putAwayIn(store)
  for (const [op, field, now] of clashes) {
    const refused = outcome(store.edit(op ? [op] : []))
    held(server).refuse(409, 'Another one by now.', { what: 'x', field, now })
    await refused
    store.unsaved()[0]?.answer('theirs')
  }
  expect(store.drafts('project-7').drafts).toEqual({})
  expect(said).toMatchObject([{ what: { project: 7 }, field: 'goal', text: 'My goal' }])
  // No field shows the lines of a list, so those have a draft to be found in.
  expect(store.drafts('TST-1').drafts).toEqual({ done_means: { from: '', text: 'It holds\nIt is quick' } })
  expect(store.drafts('TST-2').drafts).toEqual({})
  // The way back for what has no row and no page to look at: over what the question showed.
  said[0]?.undo()
  await until('the goal to be back', () => store.drafts('project-7').drafts['goal'] !== undefined)
  expect(store.drafts('project-7').drafts).toEqual({ goal: { from: 'Theirs', text: 'My goal' } })
})

test('when the window goes, all that has no answer is sent once more, and nothing waits', async () => {
  const server = one()
  server.byHand.add('set_draft').add('edit')
  const store = await open(server)
  store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')).catch(() => undefined)
  store.write('TST-1', 'comment', 'Half a')
  await until('both to be on their way', () => server.held.length === 2)
  store.write('TST-1', 'comment', 'Half a sentence')
  store.write('TST-2', 'comment', 'Another one')
  store.close()
  const [first, , ...last] = server.held.map(({ call }) => call)
  expect(last.map(({ op }) => JSON.stringify(op))).toEqual([
    expect.stringContaining('Mine'),
    // Not what was there before once more. The newer text goes twice: over that one, and over
    // nothing, in case that one never got there. Only one of the two fits.
    expect.stringContaining('"there":"Half a","value":{"from":"","text":"Half a sentence"}'),
    expect.stringContaining('"there":null,"value":{"from":"","text":"Half a sentence"}'),
    expect.stringContaining('Another one'),
  ])
  // The same request, so it isn't done twice.
  expect(last[0]?.request_id).toBe(first?.request_id)
})

test('when the window goes, it is no reason to wait that the connection has just ended', async () => {
  const saved = async (server: Listed, how: { later: number }) => {
    const store = await open(server)
    server.goAway()
    await until('the window to notice', () => store.standing().is === 'away')
    store.write('TST-1', 'comment', 'Half a sentence')
    vi.setSystemTime(Date.now() + how.later)
    server.isGone = false
    const before = server.names().length
    store.close()
    return server.names().slice(before)
  }
  expect(await saved(one(), { later: 0 })).toEqual(['set_draft'])
  // After a longer time it may be another server, with other data.
  expect(await saved(one(), { later: 60_000 })).toEqual([])
})

test('when the window goes, nothing is sent to a server that may have other data', async () => {
  for (const isKnown of [false, true]) {
    const server = one()
    const store = await open(server)
    server.goAway()
    store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')).catch(() => undefined)
    server.byHand.add('has_event').add('basics')
    server.comeBack('two', { rows: [row('TST-1')], at: 40 })
    await until('the window to look', () => server.held.length > 0)
    if (isKnown) {
      held(server).answer()
      await until('all to be loaded anew', () => server.held.some(({ name }) => name === 'basics'))
    }
    store.write('TST-1', 'comment', 'Half a sentence')
    const before = server.names().length
    store.close()
    expect(server.names().slice(before)).toEqual([])
  }
})

test('what was typed after the text that was asked about stays, and the text that lost comes back below it, never in its place', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' }), row('TST-2', { title: 'As it was' })])
  const store = await open(server)
  const said = putAwayIn(store)
  server.byHand.add('edit')
  // Somebody saves a title, and goes on writing in the same field.
  store.edit(edit('TST-1', 'title', 'As it was', 'Mine, first')).catch(() => undefined)
  store.write('TST-1', 'title', 'What I wrote after that', 'As it was')
  await until('the draft to be saved', () => store.drafts('TST-1').states['title']?.state === 'saved')
  // Somebody else was first.
  server.change('TST-1', { title: 'Theirs' })
  held(server).answer()
  await until('both values', () => store.unsaved().some(({ state }) => state === 'changed'))
  await until('their title', () => store.row('TST-1')?.title === 'Theirs')
  store.unsaved()[0]?.answer('theirs')
  // Nobody asked about the newer text. It stays, as written over what the question showed.
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs', text: 'What I wrote after that' })
  expect(said).toMatchObject([{ field: 'title', text: 'Mine, first' }])
  // Whoever wants the other one back gets it below that.
  said[0]?.undo()
  await until('both in the draft', () => store.drafts('TST-1').drafts['title']?.text === 'What I wrote after that Mine, first')
  expect(store.drafts('TST-1').drafts['title']?.from).toBe('Theirs')
  await until('both to be saved as the draft', () =>
    same(server.drafts.get('draft.TST-1.title')?.value, { from: 'Theirs', text: 'What I wrote after that Mine, first' }),
  )

  // A longer text goes below, with a line between. And what is there already isn't there twice:
  // then nothing was put away.
  for (const [after, back, kept] of [
    ['And more', true, 'And more\n\nMine, first'],
    ['Mine, first\nwith a second line', false, 'Mine, first\nwith a second line'],
  ] as const) {
    said.length = 0
    store.write('TST-2', 'description', null)
    store.edit(edit('TST-2', 'description', '', 'Mine, first')).catch(() => undefined)
    store.write('TST-2', 'description', after)
    held(server).refuse(409, 'Another one by now.', { what: 'TST-2', field: 'description', now: 'Theirs' })
    await until('both values', () => store.unsaved().some(({ state }) => state === 'changed'))
    store.unsaved().find(({ state }) => state === 'changed')?.answer('theirs')
    expect(store.drafts('TST-2').drafts['description']).toEqual({ from: 'Theirs', text: after })
    expect(said).toHaveLength(back ? 1 : 0)
    said[0]?.undo()
    await until('the draft as it is kept', () => store.drafts('TST-2').drafts['description']?.text === kept)
  }
})

test('a newer text of a draft takes out an older one that is held back, so nobody can save the older one over it', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'The older text')
  await until('it to be on its way', () => server.held.length === 1)
  // Nobody knows whether the server got it.
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'The newer text')
  store.saveDrafts()
  server.byHand.clear()
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  await until('the other data', () => store.standing().is === 'here')
  const left = store.unsaved()
  expect(left.map(({ op }) => JSON.stringify(op))).toEqual([expect.stringContaining('The newer text')])
  for (const one of left) one.again()
  await until('it to be saved', () => store.unsaved().length === 0)
  expect(server.drafts.get('draft.TST-1.comment')?.value).toEqual({ from: '', text: 'The newer text' })
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('The newer text')
})

test('a change that gets no answer is said after its first try, though everything else works', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  // Each try is given up after 30 ms.
  const store = await open(server, { answer: 30 })
  server.byHand.add('edit')
  const saved = outcome(store.edit(edit('TST-1', 'title', 'As it was', 'Mine')))
  expect(store.unsaved()[0]).toMatchObject({ state: 'saving', says: words.saving })
  await until('the first try to be given up', () => store.unsaved()[0]?.state === 'only_here')
  const [left] = store.unsaved()
  expect(store.standing().is).toBe('here')
  expect(left).toMatchObject({ says: words.notTakenYet, needsYou: false })
  // It may have been done after all, so nobody can throw it away.
  left?.drop()
  expect(store.unsaved()).toHaveLength(1)
  await until('the next try', () => server.held.length > 0)
  held(server).answer()
  expect(await saved).toBe('kept')
  await until('it to be here', () => store.unsaved().length === 0)
})

test('a change that is on its way for long is said too, and so is what waits behind it', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' }), row('TST-2')])
  const store = await open(server, { slow: 20 })
  server.byHand.add('edit')
  store.edit(edit('TST-1', 'title', 'As it was', 'Mine')).catch(() => undefined)
  store.edit(edit('TST-1', 'priority', 0, 1)).catch(() => undefined)
  store.write('TST-1', 'comment', 'Half a sentence')
  expect(store.unsaved().map(({ state }) => state)).toEqual(['saving', 'saving'])
  // Nobody has to do anything for it to be said.
  await new Promise<void>((resolve) => {
    const end = store.subscribe(() => {
      if (store.unsaved().some(({ state }) => state === 'saving')) return
      end()
      resolve()
    })
  })
  expect(store.unsaved().map(({ state, says, needsYou }) => ({ state, says, needsYou }))).toEqual([
    { state: 'only_here', says: words.notTakenYet, needsYou: false },
    { state: 'only_here', says: words.notTakenYet, needsYou: false },
  ])
  // Something else is as quick as ever, and isn't spoken of.
  await until('the draft to be saved', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  held(server).answer()
  await until('the second one to be on its way', () => server.held.length === 1)
  held(server).answer()
  await until('both to be here', () => store.unsaved().length === 0)
  expect(server.rows.get('TST-1')).toMatchObject({ title: 'Mine', priority: 1 })
})

test('a change that can’t be sent yet is said after a while, also while the window still counts Nonlinear as here', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' }), row('TST-2')])
  const store = await open(server, { slow: 20 })
  server.byHand.add('rows')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  const first = held(server)
  // The stream ends. The next one begins, but the rows still don't come.
  server.cut()
  await until('the rows to be asked for again', () => server.streams === 1 && server.held.length === 1 && server.held[0] !== first)
  const saved = outcome(store.edit(edit('TST-1', 'title', 'As it was', 'Mine')))
  expect(store.unsaved()).toMatchObject([{ state: 'saving', says: words.saving }])
  // Nobody has to do anything for it to be said.
  await new Promise<void>((resolve) => {
    const end = store.subscribe(() => {
      if (store.unsaved()[0]?.state === 'saving') return
      end()
      resolve()
    })
  })
  expect(store.standing().is).toBe('here')
  expect(server.names()).not.toContain('edit')
  expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.notTakenYet, needsYou: false }])
  // Closing the window now asks first.
  expect(store.leave('ask')).not.toBe('done')
  server.byHand.clear()
  held(server).answer()
  expect(await saved).toBe('kept')
  await until('nothing to be left', () => store.unsaved().length === 0)
})

test('that is said also if the clock only gets there while the page is drawn', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server, { slow: 20 })
  server.byHand.add('edit')
  vi.useFakeTimers()
  store.edit(edit('TST-1', 'title', 'As it was', 'Mine')).catch(() => undefined)
  // A timer can be early by a part of a millisecond, and by the clock that is a whole one.
  vi.setSystemTime(Date.now() - 1)
  const seen: string[] = []
  store.subscribe(() => {
    seen.push(...store.unsaved().map(({ state }) => state))
    if (seen.length === 1) vi.setSystemTime(Date.now() + 1)
  })
  await vi.advanceTimersByTimeAsync(25)
  expect(seen.at(-1)).toBe('only_here')
})

const heldEdits = (server: Listed): Held[] => server.held.filter(({ name }) => name === 'edit')

test('whoever closes the window is asked first: the line goes on in its order, and only a window with nothing unsaved is done', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server, { typing: 60_000 })
  expect(store.leave()).toBe('done')
  server.byHand.add('edit')
  store.edit(edit('TST-1', 'title', 'As it was', 'First')).catch(() => undefined)
  store.edit(edit('TST-1', 'title', 'First', 'Second')).catch(() => undefined)
  store.write('TST-1', 'comment', 'Half a sentence')
  expect(store.leave()).toBe('saving')
  // The last letters go at once. Of the two edits the second still waits for the first one's
  // answer, so they can't arrive the wrong way round.
  await until('the draft to be saved', () => server.drafts.has('draft.TST-1.comment'))
  expect(heldEdits(server).map(({ call }) => JSON.stringify(call.op))).toEqual([expect.stringContaining('"to":"First"')])
  held(server).answer()
  await until('the second to be on its way', () => heldEdits(server).some(({ call }) => JSON.stringify(call.op).includes('Second')))
  expect(store.leave('ask')).toBe('saving')
  held(server).answer()
  await until('all of it to be saved', () => store.leave('ask') === 'done')
  expect(server.rows.get('TST-1')?.title).toBe('Second')
})

test('a file save outlives the Code tab and a late refusal keeps the window and the draft open', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('code_draft')
  server.byHand.add('code_save')
  const book = Drafts.forIssue(store, 'TST-1')
  const draft = {
    key: 'one', revision: 'first', folder: 'work', path: 'file', place: 0, interrupted: false,
    edit: { stamp: 'branch', from: 'before', to: 'mine' },
  }
  const opened = book.open(draft.key, null)
  book.write(opened, draft)
  book.flushAll()
  await until('the draft', () => server.held.length > 0)
  held(server).answer(null)
  await until('only the file remains to be saved', () => !store.hasUnsaved())

  const notice = vi.spyOn(notifications, 'toast').mockReturnValue(() => undefined)
  try {
    let here = true
    const reply = book.save(opened, draft.folder, draft.path, draft.edit, () => here)
    here = false
    expect(store.leave()).toBe('saving')
    expect(book.list()).toEqual([draft])
    await until('the file', () => server.held.length > 0)
    held(server).refuse(400, 'The disk is full.')
    await expect(reply).rejects.toThrow('The disk is full.')
    expect(store.leave('ask')).toBe('needs_you')
    expect(book.list()).toEqual([draft])
    expect(notice.mock.calls[0]?.[0]).toMatchObject({
      note: 'The disk is full.', stays: true, action: { name: 'Copy draft' },
    })
    expect(store.leave()).toBe('done')
  } finally {
    notice.mockRestore()
  }
})

test('what waits beside the line counts like the rest: the window stays for it, and hears of a no', async () => {
  const store = await open(new Listed([row('TST-1')]))
  const waits = { op: { edit: edit('TST-1', 'priority', 0, 2) }, state: 'saving', says: '', needsYou: false, canDrop: false, mayBeDone: false, again: () => undefined, drop: () => () => undefined } as const
  const beside = store.keepsBeside()
  beside.is(waits)
  expect(store.hasUnsaved()).toBe(true)
  expect(store.leave()).toBe('saving')
  expect(store.unsaved()).toMatchObject([{ first: beside.key, state: 'saving' }])
  beside.is(undefined)
  expect(store.leave('ask')).toBe('done')
  const other = store.keepsBeside()
  expect(other.key).not.toBe(beside.key)
  other.is({ ...waits, state: 'refused', says: 'No.', needsYou: true, canDrop: true })
  expect(store.unshown()).toMatchObject([{ first: other.key, says: 'No.', canAgain: true }])
  // Also once it is let go: whoever wanted to close hasn't read it yet.
  other.is(undefined)
  expect(store.leave('ask')).toBe('needs_you')
  expect(store.leave()).toBe('done')
  // The next no counts anew, and holds the window no longer than the first one did.
  other.is({ ...waits, state: 'refused', says: 'No again.', needsYou: true, canDrop: true })
  other.is(undefined)
  expect(store.leave('ask')).toBe('needs_you')
  expect(store.leave()).toBe('done')
})

test('a no while the window is about to close is heard, also for something short that is said once and gone', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.byHand.add('edit')
  store.edit(edit('TST-1', 'priority', 0, 9)).catch(() => undefined)
  expect(store.leave()).toBe('saving')
  held(server).refuse(400, 'There is no such priority.')
  await until('the no', () => store.leave('ask') === 'needs_you')
  // The net of the window says something short once, and lets it go. The window stays this time
  // all the same: nobody has read it yet.
  for (const one of store.unsaved()) one.drop()
  expect(store.hasUnsaved()).toBe(false)
  expect(store.leave('ask')).toBe('needs_you')
  // Whoever closes it once more has seen it.
  expect(store.leave()).toBe('done')

  // Somebody else was first: the question needs an answer.
  store.edit(edit('TST-1', 'title', 'As it was', 'Mine')).catch(() => undefined)
  expect(store.leave()).toBe('saving')
  held(server).refuse(409, 'Another one by now.', { what: 'TST-1', field: 'title', now: 'Theirs' })
  await until('the question', () => store.leave('ask') === 'needs_you')
  expect(store.leave()).toBe('needs_you')
  store.unsaved()[0]?.answer('theirs')
  await until('the answer to be taken', () => store.leave() === 'done')

  // Nonlinear doesn't answer: nothing can be saved now, and the window says so.
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  expect(store.leave()).toBe('done')
  store.edit(edit('TST-1', 'title', 'Theirs', 'Mine again')).catch(() => undefined)
  expect(store.leave()).toBe('needs_you')
})

test('a window that stays because a change had no answer in time says so in its bar', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.byHand.add('edit')
  store.edit(edit('TST-1', 'title', 'As it was', 'Mine')).catch(() => undefined)
  expect(store.leave()).toBe('saving')
  expect(store.unsaved()).toMatchObject([{ state: 'saving' }])
  expect(store.leave('stayed')).toBe('saving')
  expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.notTakenYet, needsYou: false }])
})

test('who leaves all the same has every text that isn’t saved put into its draft first', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' }), row('TST-2')])
  const store = await open(server, { typing: 60_000 })
  server.byHand.add('edit').add('comment')
  store.edit(edit('TST-1', 'title', 'As it was', 'My title')).catch(() => undefined)
  store.call({ comment: { id: 'TST-1', body: 'My comment' } }).catch(() => undefined)
  store.edit(edit('TST-2', 'priority', 0, 3)).catch(() => undefined)
  store.write('TST-2', 'description', 'What I was writing')
  held(server).refuse(400, 'A title can’t be that.')
  await until('the no', () => store.unsaved().some(({ state }) => state === 'refused'))
  expect(store.leave('last')).toBe('saving')
  await until('the drafts to be saved', () => store.leave('last') === 'done')
  expect(Object.fromEntries([...server.drafts].map(([key, { value }]) => [key, value]))).toEqual({
    'draft.TST-1.title': { from: 'As it was', text: 'My title' },
    'draft.TST-1.comment': { from: '', text: 'My comment' },
    'draft.TST-2.description': { from: '', text: 'What I was writing' },
  })
  // Asked once more, nothing is there twice.
  expect(store.leave('last')).toBe('done')
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('My comment')

  // If Nonlinear doesn't take them any more, nothing holds anybody up.
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.call({ comment: { id: 'TST-2', body: 'Too late' } }).catch(() => undefined)
  expect(store.leave('last')).toBe('done')
})

test('who leaves all the same gets no second draft of what a form for something new keeps already', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  server.byHand.add('add_crew')
  store.write('welcome', 'agent', 'agent-b ')
  // The same words in a comment are somebody else's.
  store.write('TST-2', 'comment', 'Only written here')
  store.call({ owner: { add_crew: { name: 'agent-b', family: 'Claude', portrait: null, strengths: 'Only written here', account_label: 'Claude', teams: [] } } }).catch(() => undefined)
  held(server).refuse(400, 'Not that name.')
  await until('the no', () => store.unsaved().some(({ state }) => state === 'refused'))
  await until('the drafts to be saved', () => store.leave('last') === 'done')
  expect([...server.drafts.values()].map(({ value }) => (value as { text: string }).text).sort()).toEqual(['Only written here', 'Only written here', 'agent-b '])
})

test('when the window is thrown away, of edits that were never sent one request goes: what the first expected, and what the last one wants', async () => {
  for (const order of ['as sent', 'the other way round'] as const) {
    const server = new Listed([row('TST-1', { title: 'As it was' })])
    const store = await open(server)
    server.byHand.add('edit')
    store.edit(edit('TST-1', 'priority', 0, 1)).catch(() => undefined)
    // These wait for the answer to the first, so none of them was ever sent.
    store.edit(edit('TST-1', 'title', 'As it was', 'First')).catch(() => undefined)
    store.edit(edit('TST-1', 'title', 'First', 'Second')).catch(() => undefined)
    store.edit(edit('TST-1', 'title', 'Second', 'Third')).catch(() => undefined)
    await until('the first to be on its way', () => server.held.length === 1)
    const [before] = server.held
    store.close()
    const last = server.held.slice(1)
    expect(last.map(({ call }) => JSON.stringify(call.op))).toEqual([
      expect.stringContaining('priority'),
      expect.stringContaining('"from":"As it was","to":"Third"'),
    ])
    expect(last[0]?.call.request_id).toBe(before?.call.request_id)
    // WebKit cancels what was on its way.
    before?.lose({ done: false })
    for (const one of order === 'as sent' ? last : [...last].reverse()) one.answer()
    expect(server.rows.get('TST-1'), `arriving ${order}`).toMatchObject({ title: 'Third', priority: 1 })
  }
})

test('a window that goes before anything is loaded opens no stream after that', async () => {
  const server = one()
  server.byHand.add('basics')
  const store = new Store(server, { first: 2, longest: 5 })
  stores.push(store)
  store.start()
  await until('the first look', () => server.held.length === 1)
  store.close()
  held(server).answer()
  await until('the rest of the first load', () => server.names().includes('drafts'))
  // Whatever it does next, it has done by then.
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 1))
  expect(server.streams).toBe(0)
  expect(server.names().filter((name) => name === 'basics')).toHaveLength(1)
})

test('a comment that was sent leaves only the words written after it', async () => {
  const store = await open(one())
  store.write('TST-2', 'comment', 'First.\n\nSecond.')
  store.putAway('TST-2', 'comment', 'First.')
  expect(store.drafts('TST-2').drafts['comment']?.text).toBe('Second.')
})

test('a line of the shared brain keeps its project across windows and saves as the text field', async () => {
  const server = one()
  const first = await open(server)
  first.write('fact-4', 'text.1', 'New words', 'Old words')
  first.saveDrafts()
  await until('the words to be saved', () => draftOn(server, 'draft.fact-4.text.1') === 'New words')
  const next = await open(server)
  expect(next.allDrafts()).toMatchObject([{ about: 'fact-4', name: 'text.1', from: 'Old words', text: 'New words' }])
  server.byHand.add('edit')
  const saved = next.saveField({ fact: 4 }, 'text', 'shown', 'text.1')
  expect(saved).toBeDefined()
  await until('the edit', () => server.held.length > 0)
  expect(server.sent.at(-1)?.op).toEqual({ edit: [{ what: { fact: 4 }, changes: [{ field: 'text', from: 'Old words', to: 'New words' }] }] })
  held(server).answer([1])
  await saved
  expect(next.allDrafts()).toEqual([])
})

test('a line that counts in two projects saves the words of the project where somebody saves', async () => {
  const server = one()
  const store = await open(server)
  store.write('fact-4', 'text.1', 'From the first', 'Old words')
  store.write('fact-4', 'text.2', 'From the second', 'Old words')
  server.byHand.add('edit')
  const saved = store.saveField({ fact: 4 }, 'text', 'shown', 'text.2')
  await until('the edit', () => server.held.length > 0)
  expect(server.sent.at(-1)?.op).toEqual({ edit: [{ what: { fact: 4 }, changes: [{ field: 'text', from: 'Old words', to: 'From the second' }] }] })
  // Somebody writes on before the answer comes. Only those words stand on what was saved.
  store.write('fact-4', 'text.2', 'From the second, and more', 'Old words')
  held(server).answer([1])
  await saved
  expect(store.drafts('fact-4').drafts).toEqual({
    'text.1': { from: 'Old words', text: 'From the first' },
    'text.2': { from: 'From the second', text: 'From the second, and more' },
  })
})

test('a rule keeps its recipients and their original value across a reload, and later edits survive a save', async () => {
  const server = one()
  const writing = (store: Store): Drafting => ({
    ...store.drafts('rule-1'),
    write: (name, text, from, kind) => { store.write('rule-1', name, text, from, kind) },
    throwAway: (name) => { store.write('rule-1', name, null) },
    putAway: (name, text) => { store.putAway('rule-1', name, text) },
  })
  const store = await open(server)
  const first = [{ team: 1 }]
  ruleScope(writing(store), first, false).onWhom(['crew-2', 'crew-3'])
  writeRuleWords(writing(store), 'New', 'First', false)
  store.saveDrafts()
  await until('both drafts', () => store.allDrafts().length === 2 && store.allDrafts().every(({ at }) => at !== null))
  const again = await open(server)
  const drafts = keptThings(again.allDrafts())
  expect(drafts).toHaveLength(1)
  const begins = { team: 'TST', project: null, priority: 0, parent: null } as const
  expect(drafts.map((draft) => saidOf(draft, fewBasics, begins).words)).toEqual([expect.stringMatching(/^New\nFor: (?!\[)/)])
  const form = writing(again)
  expect(form.drafts[WHOM]?.chosen).toBeTypeOf('number')
  const sent = ruleScope(form, [{ team: 4 }], false)
  expect(sent.from).toEqual(first)
  expect(sent.whom).toEqual(['crew-2', 'crew-3'])
  writeRuleWords(form, 'First', 'First', true)
  ruleScope(form, first, true).onWhom(['team-1'])
  form.putAway(WORDS, 'New')
  sent.saved()
  expect(writing(again).drafts[WORDS]).toEqual({ from: 'New', text: 'First' })
  expect(ruleScope(writing(again), [{ crew: 3 }, { crew: 2 }], false)).toMatchObject({
    whom: ['team-1'], from: [{ crew: 3 }, { crew: 2 }],
  })
})

test('a draft is put away by the text that was sent, so what somebody wrote since stays', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.write('TST-2', 'comment', 'The first comment')
  // It waits until Nonlinear is back, and the next one is written into the same field.
  const sent = store.call({ comment: { id: 'TST-2', body: 'The first comment' } }).then(() => {
    store.putAway('TST-2', 'comment', 'The first comment')
  })
  store.write('TST-2', 'comment', 'Half of the second')
  server.comeBack()
  await sent
  expect(store.drafts('TST-2').drafts['comment']?.text).toBe('Half of the second')
  await until('the draft to be saved', () => same(server.drafts.get('draft.TST-2.comment')?.value, { from: '', text: 'Half of the second' }))
  // If it still says what was sent, it goes.
  store.putAway('TST-2', 'comment', 'Half of the second')
  expect(store.drafts('TST-2').drafts['comment']).toBeUndefined()
  await until('no draft', () => !server.drafts.has('draft.TST-2.comment'))
})

for (const [what, about, name, was] of [
  ['a changed rule', 'rules-1', '2', 'Old'],
  ['a new rule', 'rules-1', 'new', ''],
  ['the title of a template', 'template-1-3', 'Title', 'Old'],
] as const) {
  test(`whoever writes on after ${what} was sent goes on from what was saved`, async () => {
    const server = one()
    const store = await open(server)
    store.write(about, name, 'Mine', was)
    store.write(about, name, 'Mine, and more', was)
    store.putAway(about, name, 'Mine')
    expect(store.drafts(about).drafts).toEqual({ [name]: { from: 'Mine', text: 'Mine, and more' } })
    // The next letter doesn't bring the old one back, and the server and another window know it too.
    store.write(about, name, 'Mine, and more of it', was)
    expect(store.drafts(about).drafts[name]).toEqual({ from: 'Mine', text: 'Mine, and more of it' })
    await until('the draft to be saved', () => same(server.drafts.get(`draft.${about}.${name}`)?.value, { from: 'Mine', text: 'Mine, and more of it' }))
    expect((await open(server)).drafts(about).drafts[name]).toEqual({ from: 'Mine', text: 'Mine, and more of it' })
    // A yes to just these words takes them away, and one to words that aren't there does nothing.
    store.putAway(about, name, 'Mine, and more of it')
    expect(store.drafts(about).drafts).toEqual({})
    store.putAway(about, name, 'Mine')
    expect(store.drafts(about).drafts).toEqual({})
  })
}

test('what was written on is saved at once after a yes, and leaving its field still sends it', async () => {
  const server = new Listed([row('TST-1', { title: 'Mine' })])
  // A pause that never comes: a yes doesn't wait for it.
  const store = await open(server, { typing: 60_000 })
  store.write('TST-1', 'title', 'Mine, and more', 'As it was')
  store.putAway('TST-1', 'title', 'Mine')
  await until('the draft to be saved', () => same(server.drafts.get('draft.TST-1.title')?.value, { from: 'Mine', text: 'Mine, and more' }))
  store.saveField({ issue: 'TST-1' }, 'title', 'typed')?.catch(() => undefined)
  await until('the rest to be saved', () => server.rows.get('TST-1')?.title === 'Mine, and more')
})

test('a page that puts its text away after both were kept leaves the draft on top of both', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  const asked = await asksAboutTheTitle(server, store)
  store.write('TST-1', 'title', 'What I wrote after that', 'As it was')
  asked.answer('both', 'Theirs')
  await until('both to be saved', () => server.rows.get('TST-1')?.title === 'Theirs Mine' && store.unsaved().length === 0)
  // As the page of the issue does it once its edit is saved.
  store.putAway('TST-1', 'title', 'Mine')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs Mine', text: 'What I wrote after that' })
})

test('the store keeps what a field showed at the first letter, and the edit goes by that', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  store.write('TST-1', 'title', 'M', 'As it was')
  // Somebody else changes it meanwhile. A screen gives what it shows with every letter, and
  // only the first time counts.
  server.change('TST-1', { title: 'Theirs' })
  await until('their title', () => store.row('TST-1')?.title === 'Theirs')
  store.write('TST-1', 'title', 'Mine', 'Theirs')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'As it was', text: 'Mine' })
  const saved = store.saveField({ issue: 'TST-1' }, 'title', 'typed')
  expect(await outcome(saved ?? Promise.resolve())).toBeInstanceOf(Refused)
  // Nothing was written over, and both values are there to choose from.
  expect(server.rows.get('TST-1')?.title).toBe('Theirs')
  expect(store.unsaved()).toMatchObject([{ state: 'changed', both: { field: 'title', now: 'Theirs', mine: 'Mine' } }])
  store.unsaved()[0]?.answer('mine')
  await until('mine to be saved', () => server.rows.get('TST-1')?.title === 'Mine')
  // Whoever sent it: once the server has the text, the draft of it has done its work.
  await until('no draft', () => store.drafts('TST-1').drafts['title'] === undefined && !server.drafts.has('draft.TST-1.title'))
})

test('a field is saved once, and whoever goes on writing meanwhile writes on top of what was saved', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.byHand.add('edit')
  // Nothing was written, or nothing else than what was there: nothing is sent.
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
  store.write('TST-1', 'title', 'As it was', 'As it was')
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(store.drafts('TST-1').drafts['title']).toBeUndefined()

  store.write('TST-1', 'title', 'Mine', 'As it was')
  // Enter, and then the field loses the focus. And Enter once more.
  store.saveField({ issue: 'TST-1' }, 'title', 'shown')?.catch(() => undefined)
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
  expect(server.held.map(({ call }) => JSON.stringify(call.op))).toEqual([expect.stringContaining('"from":"As it was","to":"Mine"')])
  store.write('TST-1', 'title', 'Mine, and more', 'As it was')
  held(server).answer()
  await until('the first to be saved', () => store.unsaved().length === 0)
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Mine', text: 'Mine, and more' })
  // That was typed after the field was sent, so leaving the field sends it.
  store.saveField({ issue: 'TST-1' }, 'title', 'typed')?.catch(() => undefined)
  await until('the second to be on its way', () => server.held.length === 1)
  expect(JSON.stringify(held(server).call.op)).toContain('"from":"Mine","to":"Mine, and more"')
  held(server).answer()
  await until('no draft', () => store.drafts('TST-1').drafts['title'] === undefined)
  expect(server.rows.get('TST-1')?.title).toBe('Mine, and more')
  // Whoever throws it away has what is there again.
  store.write('TST-1', 'title', 'Not this', 'Mine, and more')
  store.write('TST-1', 'title', null)
  expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
})

test('saving a list of lines again asks first which lines are there, and goes by those', async () => {
  const server = one()
  server.answers['view'] = () => ({ id: 'TST-1', done_means: [{ id: 7, text: 'It holds', met_at: 1, proof: 'Checked' }, { id: 8, text: 'It runs', met_at: null, proof: null }], touches: ['a.rs'] })
  const store = await open(server)
  server.byHand.add('edit')
  const again = async (field: Field, to: JsonValue) => {
    // The row has only two numbers of the lines, and nothing of the files.
    store.edit(edit('TST-1', field, [], to)).catch(() => undefined)
    held(server).refuse(400, 'Not like this.')
    await until('the no', () => store.unsaved().some(({ state }) => state === 'refused'))
    store.unsaved()[0]?.again()
    await until('it to be sent again', () => server.held.length === 1)
    const sent = held(server).call.op
    // The carrier for tests knows nothing of lines: it only says yes.
    held(server).answer([1])
    await until('it to be saved', () => store.unsaved().length === 0)
    return sent
  }
  const lines: JsonValue = [{ id: 7, text: 'It holds' }, { text: 'It is quick' }]
  expect(await again('done_means', lines)).toEqual({ edit: edit('TST-1', 'done_means', [{ id: 7, text: 'It holds', met: { proof: 'Checked' } }, { id: 8, text: 'It runs', met: null }], lines) })
  expect(await again('touches', ['b.rs'])).toEqual({ edit: edit('TST-1', 'touches', ['a.rs'], ['b.rs']) })
  // What a row has as an edit names it needs no look.
  const looks = server.names().filter((name) => name === 'view').length
  expect(await again('priority', 3)).toEqual({ edit: edit('TST-1', 'priority', 0, 3) })
  expect(server.names().filter((name) => name === 'view')).toHaveLength(looks)
})

test('saving edit_issue again uses each list it just read and keeps the other changes', async () => {
  const server = one()
  const id = 'TST-1'
  server.answers['view'] = () => ({ id, touches: ['a.rs'], done_means: [{ id: 7, text: 'It holds', met_at: 1, proof: 'Checked' }] })
  server.byHand.add('edit_issue')
  const store = await open(server)
  const issue = { id, blocked_by: ['TST-2'], not_blocked_by: [] }
  const files = ['b.rs']
  const lines = [{ text: 'It runs' }]
  const saved = outcome(store.call({ edit_issue: { ...issue, changes: [
    { field: 'touches', from: [], to: files },
    { field: 'priority', from: 2, to: 1 },
    { field: 'done_means', from: [], to: lines },
  ] } }))
  held(server).refuse(400, 'Not like this.')
  await saved
  store.unsaved()[0]?.again()
  await until('the retry', () => server.held.length === 1)
  expect(held(server).call.op).toEqual({ edit_issue: { ...issue, changes: [
    { field: 'touches', from: ['a.rs'], to: files },
    { field: 'priority', from: 0, to: 1 },
    { field: 'done_means', from: [{ id: 7, text: 'It holds', met: { proof: 'Checked' } }], to: lines },
  ] } })
})

/** A comment is sent as a form sends it: once the server has it, its draft is put away. */
async function sendsAComment(server: Listed, store: Store) {
  store.write('TST-1', 'comment', 'Only once')
  await until('the draft to be saved', () => server.drafts.has('draft.TST-1.comment'))
  server.byHand.add('comment')
  const kept: (JsonValue | undefined)[] = []
  const { answer } = store.send({ comment: { id: 'TST-1', body: 'Only once' } }, (said) => {
    kept.push(said)
    store.putAway('TST-1', 'comment', 'Only once')
  })
  return { kept, said: outcome(answer) }
}

test('a repeat after a week puts the comment away and says only when it was saved', async () => {
  const server = one()
  const store = await open(server)
  const { kept, said } = await sendsAComment(server, store)
  const message = 'That was done on Monday. The answer is no longer kept. Look at what is there now.'
  held(server).refuse(400, message, { done: true })
  expect(await said).toBeInstanceOf(Refused)
  expect(kept).toEqual([undefined])
  expect(store.drafts('TST-1').drafts['comment']).toBeUndefined()
  expect(store.unshown().some(({ op }) => typeof op === 'object' && 'comment' in op)).toBe(false)
  await until('the saved comment to load', () => !store.unsaved().some(({ op }) => typeof op === 'object' && 'comment' in op))
  expect(store.takeDone()).toEqual([message])
  expect(store.takeDone()).toEqual([])
  await until('the draft to be put away', () => !server.drafts.has('draft.TST-1.comment'))
})

for (const status of [400, 500]) {
  test(`what was to happen once a change is kept happens also after “Save it again”, when whoever sent it is long gone (refused with ${String(status)})`, async () => {
    const server = one()
    const store = await open(server)
    const { kept, said } = await sendsAComment(server, store)
    held(server).refuse(status, 'Not this time.')
    // Whoever sent it hears the no, and goes. Nothing has happened yet.
    expect(await said).toBeInstanceOf(Refused)
    expect(kept).toEqual([])
    expect(server.drafts.has('draft.TST-1.comment')).toBe(true)
    // From the list of what isn't saved.
    store.unsaved()[0]?.again()
    await until('it to be sent again', () => server.held.length === 1)
    held(server).answer(7)
    await until('the draft to be put away', () => !server.drafts.has('draft.TST-1.comment'))
    expect(kept).toEqual([7])
    expect(store.drafts('TST-1').drafts['comment']).toBeUndefined()
    await until('all to be saved', () => !store.hasUnsaved())
    expect(kept).toEqual([7])
  })
}

test('what was to happen once a change is kept never happens after “Let it go”, unless that is taken back and it is saved after all', async () => {
  const server = one()
  const store = await open(server)
  const { kept, said } = await sendsAComment(server, store)
  held(server).refuse(400, 'Not this time.')
  await said
  const back = store.unsaved()[0]?.drop()
  expect(store.unsaved()).toEqual([])
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(kept).toEqual([])
  expect(server.drafts.has('draft.TST-1.comment')).toBe(true)
  // Undo, and then it is saved after all.
  back?.()
  store.unsaved()[0]?.again()
  await until('it to be sent again', () => server.held.length === 1)
  held(server).answer(7)
  await until('the draft to be put away', () => !server.drafts.has('draft.TST-1.comment'))
  expect(kept).toEqual([7])
})

test('what was to happen once a change is kept happens once the owner’s own value won a conflict, and never if the other one stays', async () => {
  for (const which of ['mine', 'theirs'] as const) {
    const server = new Listed([row('TST-1', { title: 'As it was' })])
    const store = await open(server)
    server.change('TST-1', { title: 'Theirs' })
    const kept: (JsonValue | undefined)[] = []
    const { answer } = store.send({ edit: edit('TST-1', 'title', 'As it was', 'Mine') }, (said) => kept.push(said))
    expect(await outcome(answer)).toBeInstanceOf(Refused)
    store.unsaved()[0]?.answer(which, 'Theirs')
    await until('nothing to be left', () => !store.hasUnsaved())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(server.rows.get('TST-1')?.title).toBe(which === 'mine' ? 'Mine' : 'Theirs')
    expect(kept).toHaveLength(which === 'mine' ? 1 : 0)
  }
})

test('of a choice only the last one is sent, and what was to happen once an older one is kept happens when the last one is', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const kept: string[] = []
  const choice = (value: number): Op => ({ window: { set_pref: { key: 'list.height', value } } })
  for (const [value, name] of [[1, 'the first'], [2, 'the last']] as const) {
    store.send(choice(value), () => kept.push(name)).answer.catch(() => undefined)
  }
  server.comeBack()
  await until('both to have happened', () => kept.length === 2 && !store.hasUnsaved())
  expect(server.names().filter((name) => name === 'set_pref')).toHaveLength(1)
  expect(server.basics.prefs['list.height']).toBe(2)
})

test('what was to happen once the server has answered happens also for a call that changes nothing', async () => {
  const server = one()
  const store = await open(server)
  server.answers['whoami'] = () => 'the owner'
  const kept: (JsonValue | undefined)[] = []
  const { key, answer } = store.send('whoami', (said) => kept.push(said))
  expect(key).toBeUndefined()
  expect(await answer).toBe('the owner')
  expect(kept).toEqual(['the owner'])
})

test('after a fault of the server nobody knows whether it was done: trying again is the same request, never a new one', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const sent = outcome(store.call({ comment: { id: 'TST-1', body: 'Only once' } }))
  const first = held(server).call.request_id
  held(server).refuse(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
  expect(await sent).toBeInstanceOf(Refused)
  const [left] = store.unsaved()
  expect(left).toMatchObject({ state: 'refused', needsYou: true, says: expect.stringContaining('Check whether the request went through') as string })
  left?.again()
  await until('it to be sent again', () => server.held.length === 1)
  expect(held(server).call.request_id).toBe(first)
  held(server).answer(5)
  await until('it to be saved', () => store.unsaved().length === 0)
})

test('a field that was refused isn’t sent again as it is, and a newer text takes the place of the refused one', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.byHand.add('edit')
  store.write('TST-1', 'title', 'Too long', 'As it was')
  store.saveField({ issue: 'TST-1' }, 'title', 'typed')?.catch(() => undefined)
  held(server).refuse(400, 'A title can’t be that.')
  await until('the no', () => store.unsaved().some(({ state }) => state === 'refused'))
  // The field loses the focus, and nothing has changed in it. Or somebody presses Enter.
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
  expect(store.unsaved()).toHaveLength(1)
  expect(server.held).toHaveLength(0)
  // Somebody mends the text. The one that was refused is of no use any more.
  store.write('TST-1', 'title', 'Shorter', 'As it was')
  store.saveField({ issue: 'TST-1' }, 'title', 'typed')?.catch(() => undefined)
  expect(store.unsaved().map(({ op }) => JSON.stringify(op))).toEqual([expect.stringContaining('"from":"As it was","to":"Shorter"')])
  held(server).answer()
  await until('it to be saved', () => store.unsaved().length === 0 && store.drafts('TST-1').drafts['title'] === undefined)
  expect(server.rows.get('TST-1')?.title).toBe('Shorter')
})

for (const field of ['title', 'area'] as const) {
  for (const emptied of [false, true]) {
    test(`whoever keeps what is there has their own text put away, and no window saves it over that again: ${field}${emptied ? ', also if the field was emptied before the answer' : ''}`, async () => {
      const server = new Listed([row('TST-1', { [field]: 'As it was' })])
      const store = await open(server)
      const said = putAwayIn(store)
      const what = { issue: 'TST-1' }
      const asked = await asksAboutTheTitle(server, store, field)
      await until('the draft to be saved', () => server.drafts.has(`draft.TST-1.${field}`))
      // Esc: `reset` of `useField`.
      if (emptied) store.write('TST-1', field, null)
      asked.answer('theirs', 'Theirs')
      // The field shows what is there, and the window says what became of the owner's text.
      expect(store.drafts('TST-1').drafts[field]).toBeUndefined()
      expect(said).toMatchObject([{ what, field, text: 'Mine' }])
      await until('all to be saved', () => !store.hasUnsaved())
      expect(server.drafts.has(`draft.TST-1.${field}`)).toBe(false)
      expect(store.unsaved()).toEqual([])
      // The field is left, or somebody presses Enter in it: nothing is sent, and nothing asked.
      const edits = () => server.names().filter((name) => name === 'edit').length
      const before = edits()
      const windows = [store, await open(server)]
      // And the same window after a new start of its page.
      store.close()
      windows.push(await open(server))
      for (const one of windows) {
        expect(one.drafts('TST-1').drafts[field]).toBeUndefined()
        expect(one.saveField(what, field, 'typed')).toBeUndefined()
        expect(one.saveField(what, field, 'shown')).toBeUndefined()
        expect(one.unsaved()).toEqual([])
      }
      expect(edits()).toBe(before)
      expect(server.rows.get('TST-1')?.[field]).toBe('Theirs')
    })
  }
}

test('Undo remembers the area the question showed, even if it was cleared since', async () => {
  const server = new Listed([row('TST-1', { area: null })])
  const store = await open(server)
  const said = putAwayIn(store)
  const what = { issue: 'TST-1' }
  // The field of an issue without an area shows nothing.
  store.write('TST-1', 'area', 'Mine', '')
  server.change('TST-1', { area: 'Theirs' })
  await until('their area', () => store.row('TST-1')?.area === 'Theirs')
  store.saveField(what, 'area', 'shown')?.catch(() => undefined)
  await until('the question', () => store.unsaved().some(({ state }) => state === 'changed'))
  const [asked] = store.unsaved()
  // Two short texts are never put into one.
  asked?.answer('both', 'Theirs')
  expect(store.unsaved()).toMatchObject([{ state: 'changed' }])
  asked?.answer('theirs', 'Theirs')
  expect(store.drafts('TST-1').drafts['area']).toBeUndefined()
  expect(said).toMatchObject([{ what, field: 'area', text: 'Mine' }])
  // Somebody takes the area away again before the owner takes their text back.
  server.change('TST-1', { area: null })
  await until('no area', () => store.row('TST-1')?.area === null)
  said[0]?.undo()
  await until('the area draft', () => store.drafts('TST-1').states['area']?.state === 'saved')
  expect(store.drafts('TST-1').drafts['area']).toEqual({ from: 'Theirs', text: 'Mine' })
  expect(store.saveField(what, 'area', 'typed')).toBeUndefined()
  await store.saveField(what, 'area', 'shown')?.catch(() => undefined)
  expect(server.rows.get('TST-1')?.area).toBeNull()
  expect(store.unsaved()).toMatchObject([{ state: 'changed', both: { now: null, mine: 'Mine' } }])
})

test('the name of something without a row is put away as well when what is there is kept', async () => {
  const server = one()
  server.byHand.add('edit')
  const store = await open(server)
  const said = putAwayIn(store)
  const what = { project: 7 }
  store.write('project-7', 'name', 'Mine', 'As it was')
  const refused = outcome(store.saveField(what, 'name', 'shown') ?? Promise.resolve([]))
  await until('it to be sent', () => server.held.length === 1)
  held(server).refuse(409, 'Another one by now.', { what: 'the project "Theirs"', field: 'name', now: 'Theirs', changed: what })
  await refused
  store.unsaved()[0]?.answer('theirs')
  expect(store.drafts('project-7').drafts).toEqual({})
  expect(said).toMatchObject([{ what, field: 'name', text: 'Mine' }])
  expect(store.unsaved()).toEqual([])
  // Enter in the field: there is nothing in it to send.
  expect(store.saveField(what, 'name', 'shown')).toBeUndefined()
  expect(server.held).toHaveLength(0)
  said[0]?.undo()
  await until('the name to be back', () => store.drafts('project-7').drafts['name'] !== undefined)
  expect(store.drafts('project-7').drafts).toEqual({ name: { from: 'Theirs', text: 'Mine' } })
})

test.each(['Enter', 'leaving'])('Undo keeps the title the question showed and asks about a newer one on %s', async (how) => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  const said = putAwayIn(store)
  const what = { issue: 'TST-1' }
  ;(await asksAboutTheTitle(server, store)).answer('theirs', 'Theirs')
  // Somebody changes it once more before the owner takes their text back.
  server.change('TST-1', { title: 'Theirs, and newer' })
  await until('the newer title', () => store.row('TST-1')?.title === 'Theirs, and newer')
  said[0]?.undo()
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs', text: 'Mine' })
  await until('the restored draft', () => store.drafts('TST-1').states['title']?.state === 'saved')
  const mine = how === 'Enter' ? 'Mine' : 'Mine and more'
  if (how === 'leaving') store.write('TST-1', 'title', mine, 'Theirs, and newer')
  await store.saveField(what, 'title', how === 'Enter' ? 'shown' : 'typed')?.catch(() => undefined)
  expect(server.rows.get('TST-1')?.title).toBe('Theirs, and newer')
  expect(store.unsaved()).toMatchObject([{ state: 'changed', both: { now: 'Theirs, and newer', mine } }])
})

test('Undo of a description needs no look at the issue, even while Nonlinear is away', async () => {
  const server = one()
  const store = await open(server)
  const said = putAwayIn(store)
  server.byHand.add('edit')
  const saved = outcome(store.edit(edit('TST-1', 'description', 'As it was', 'Mine')))
  held(server).refuse(409, 'Another one by now.', { what: 'TST-1', field: 'description', now: 'Theirs' })
  await saved
  store.unsaved()[0]?.answer('theirs', 'Theirs')
  server.goAway()
  said[0]?.undo()
  expect(store.drafts('TST-1').drafts['description']).toEqual({ from: 'Theirs', text: 'Mine' })
  expect(server.names()).not.toContain('view')
})

test('keeping their title also puts away the two drafts the windows just joined', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  const other = await open(server)
  const said = putAwayIn(store)
  const asked = await asksAboutTheTitle(server, store)
  other.write('TST-1', 'title', 'Theirs', 'As it was')
  other.saveDrafts()
  store.saveDrafts()
  await until('the drafts to meet', () => draftOn(server, 'draft.TST-1.title') === 'Theirs Mine')
  asked.answer('theirs')
  expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
  expect(said).toMatchObject([{ text: 'Mine' }])
  await until('the draft to go', () => !server.drafts.has('draft.TST-1.title'))
})

test('what was typed after the text that was asked about stays, and leaving the field doesn’t send it over what somebody just chose to keep', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  const said = putAwayIn(store)
  const what = { issue: 'TST-1' }
  const asked = await asksAboutTheTitle(server, store)
  store.write('TST-1', 'title', 'Mine, and more', 'Theirs')
  asked.answer('theirs', 'Theirs')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs', text: 'Mine, and more' })
  // The text that was asked about is still in the field, as a part of the newer one.
  expect(said).toEqual([])
  // It was typed before the answer. So the field can be left, and theirs stays.
  expect(store.saveField(what, 'title', 'typed')).toBeUndefined()
  expect(store.unsaved()).toEqual([])
  expect(server.rows.get('TST-1')?.title).toBe('Theirs')
  // Enter sends what is there, over what the question showed.
  await store.saveField(what, 'title', 'shown')
  expect(server.rows.get('TST-1')?.title).toBe('Mine, and more')
  expect(store.unsaved()).toEqual([])
})

test('leaving a field sends only what was typed in this window, and Enter sends what is there', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' }), row('TST-2', { title: 'As it was' })])
  // Drafts of another day, or of another window.
  for (const id of ['TST-1', 'TST-2']) {
    const key = `draft.${id}.title`
    server.drafts.set(key, { key, value: { from: 'As it was', text: 'From yesterday' }, at: 5 })
  }
  const store = await open(server)
  expect(store.drafts('TST-1').drafts['title']?.text).toBe('From yesterday')
  // Somebody clicks through the field.
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(server.names()).not.toContain('edit')
  expect(store.drafts('TST-1').drafts['title']?.text).toBe('From yesterday')
  // A letter in this window, and leaving the field sends it.
  store.write('TST-1', 'title', 'From yesterday, and today', 'As it was')
  await store.saveField({ issue: 'TST-1' }, 'title', 'typed')
  expect(server.rows.get('TST-1')?.title).toBe('From yesterday, and today')
  // Enter sends a draft as it is.
  await store.saveField({ issue: 'TST-2' }, 'title', 'shown')
  expect(server.rows.get('TST-2')?.title).toBe('From yesterday')
})

test('what was typed for an issue is still sent when the field is left after the window learned its new ID', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  store.write('TST-1', 'title', 'Mine', 'The issue TST-1')
  await learnsTheNewId(server, store)
  expect(store.drafts('OTH-1').drafts['title']?.text).toBe('Mine')
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeDefined()
})

test('two windows begin the same draft while Nonlinear is away: both texts are in it afterwards', async () => {
  const server = one()
  const [wayA, wayB] = [wayOf(server), wayOf(server)]
  const [a, b] = [await open(wayA.carrier), await open(wayB.carrier)]
  wayA.away()
  wayB.away()
  await until('both to be away', () => a.standing().is === 'away' && b.standing().is === 'away')
  a.write('TST-1', 'comment', 'Begun in the first window')
  b.write('TST-1', 'comment', 'Begun in the second window')
  a.saveDrafts()
  b.saveDrafts()
  // The first one's text gets there first.
  wayA.back()
  a.tryNow()
  await until('the first draft', () => draftOn(server, 'draft.TST-1.comment') === 'Begun in the first window')
  wayB.back()
  b.tryNow()
  const both = 'Begun in the first window\n\nBegun in the second window'
  await until('both in one draft', () => draftOn(server, 'draft.TST-1.comment') === both)
  await until('both windows to show it', () => [a, b].every((store) => store.drafts('TST-1').drafts['comment']?.text === both && !store.hasUnsaved()))
  // Nobody was asked anything, and nothing is left to decide: either window may close.
  expect([a.unsaved(), b.unsaved()]).toEqual([[], []])
  expect([a.leave(), b.leave()]).toEqual(['done', 'done'])
  // And it goes on as one draft: whoever writes on next is not refused again.
  const before = server.names().length
  b.write('TST-1', 'comment', `${both}, and more`)
  await until('the longer text', () => draftOn(server, 'draft.TST-1.comment') === `${both}, and more`)
  expect(server.names().slice(before).filter((name) => name === 'set_draft')).toHaveLength(1)
})

test('two windows adding code to one message keep both quotes and the one they started with', async () => {
  const server = one()
  const a = await open(server)
  const b = await open(server, { typing: 60_000 })
  const quote = (key: string) => ({ key, path: 'file', from: 1, to: 1, code: key })
  const [first, second, third] = ['first', 'second', 'third'].map(quote)
  a.write('chat-1', CODE_QUOTES_DRAFT, JSON.stringify([first]))
  await until('the shared quote', () => readQuotesDraft(b.drafts('chat-1')).length === 1)
  b.write('chat-1', CODE_QUOTES_DRAFT, JSON.stringify([first, third]))
  a.write('chat-1', CODE_QUOTES_DRAFT, JSON.stringify([first, second]))
  await until('the first window to save', () => !a.hasUnsaved())
  b.saveDrafts()
  await until('both windows to save', () => !b.hasUnsaved())
  const reopened = await open(server)
  expect(readQuotesDraft(reopened.drafts('chat-1'))).toEqual([first, second, third])
})

test('of two choices for one thing the newer one stays, whichever window comes first, and they are never joined', async () => {
  for (const isFirstNewer of [true, false]) {
    vi.useFakeTimers({ toFake: ['Date'] })
    const server = one()
    const ways = [wayOf(server), wayOf(server)] as const
    const [a, b] = [await open(ways[0].carrier), await open(ways[1].carrier)]
    for (const way of ways) way.away()
    await until('both to be away', () => a.standing().is === 'away' && b.standing().is === 'away')
    // The newer one can be the shorter one, and stand whole in the other.
    vi.setSystemTime(Date.now() + (isFirstNewer ? 2_000 : 1_000))
    a.write('crew', 'agent 3 account', 'Codex', 'Gemini', 'choice')
    vi.setSystemTime(Date.now() + (isFirstNewer ? -1_000 : 1_000))
    b.write('crew', 'agent 3 account', 'Codex, account 2', 'Claude', 'choice')
    vi.useRealTimers()
    const newer = isFirstNewer ? { from: 'Gemini', text: 'Codex' } : { from: 'Claude', text: 'Codex, account 2' }
    ways[0].back()
    a.tryNow()
    await until('the first one', () => draftOn(server, 'draft.crew.agent 3 account') === 'Codex')
    ways[1].back()
    b.tryNow()
    for (const store of [a, b]) {
      await until('the newer one', () => store.unsaved().length === 0 && store.drafts('crew').drafts['agent 3 account']?.text === newer.text)
      // With what stood there when that one was chosen.
      expect(store.drafts('crew').drafts['agent 3 account']).toMatchObject(newer)
    }
    expect(draftOn(server, 'draft.crew.agent 3 account')).toBe(newer.text)
  }
})

test('a choice that comes along to another ID gives way to a newer one there, and takes the place of an older one', async () => {
  for (const isLateNewer of [true, false]) {
    vi.useFakeTimers({ toFake: ['Date'] })
    const server = one()
    const store = await open(server, { typing: 60_000 })
    const other = await open(server)
    vi.setSystemTime(Date.now() + (isLateNewer ? 2_000 : 1_000))
    store.write('TST-1', 'pick', 'Late', '', 'choice')
    store.saveDrafts()
    await until('the late one', () => server.drafts.has('draft.TST-1.pick'))
    vi.setSystemTime(Date.now() + (isLateNewer ? -1_000 : 1_000))
    other.write('OTH-1', 'pick', 'There', '', 'choice')
    vi.useRealTimers()
    await until('the other one', () => store.drafts('OTH-1').drafts['pick'] !== undefined)
    await learnsTheNewId(server, store)
    await until('the old one to be gone', () => !server.drafts.has('draft.TST-1.pick'))
    expect(draftOn(server, 'draft.OTH-1.pick')).toBe(isLateNewer ? 'Late' : 'There')
  }
})

test('what was written on after sending goes on from what was saved, also in the line and in the list of all drafts', async () => {
  const server = one()
  const store = await open(server)
  store.write('crew', 'agent 3 strengths', 'Mine', 'Before')
  store.write('crew', 'agent 3 strengths', ' Mine and more')
  // The server keeps it without the space at its end.
  store.putAway('crew', 'agent 3 strengths', 'Mine ', 'Mine')
  expect(store.drafts('crew').drafts['agent 3 strengths']).toEqual({ from: 'Mine', text: ' Mine and more' })
  await until('the server to have it', () => same(server.drafts.get('draft.crew.agent 3 strengths')?.value, { from: 'Mine', text: ' Mine and more' }))
  store.putAway('crew', 'agent 3 strengths', ' Mine and more', 'Mine and more')
  await until('it to be gone', () => !server.drafts.has('draft.crew.agent 3 strengths'))
})

test('a draft that one window puts away after its send stays if another window has written on in it', async () => {
  const server = one()
  const [wayA, wayB] = [wayOf(server), wayOf(server)]
  const [a, b] = [await open(wayA.carrier), await open(wayB.carrier)]
  a.write('TST-1', 'comment', 'The first comment')
  await until('both to have the draft', () => b.drafts('TST-1').drafts['comment']?.text === 'The first comment' && a.drafts('TST-1').states['comment']?.state === 'saved')
  // The first window sends it. The news of what happens next is still on its way to it.
  wayA.deaf()
  const longer = 'The first comment, and the next one that I began here'
  b.write('TST-1', 'comment', longer)
  await until('the server to have it', () => draftOn(server, 'draft.TST-1.comment') === longer)
  await a.call({ comment: { id: 'TST-1', body: 'The first comment' } })
  a.putAway('TST-1', 'comment', 'The first comment')
  await until('the first window to be told what is there', () => a.drafts('TST-1').drafts['comment']?.text === longer && !a.hasUnsaved())
  wayA.hears()
  await until('nothing on its way', () => !a.hasUnsaved() && !b.hasUnsaved())
  expect(draftOn(server, 'draft.TST-1.comment')).toBe(longer)
  expect(b.drafts('TST-1').drafts['comment']?.text).toBe(longer)
  expect(a.unsaved()).toEqual([])
  // Once it knows of that text, the same window can put it away.
  a.putAway('TST-1', 'comment', longer)
  await until('no draft', () => !server.drafts.has('draft.TST-1.comment'))
})

test('a window that shows its own typing on top of another window’s newer text doesn’t save over that text', async () => {
  const server = one()
  const [a, b] = [await open(server, { typing: 60_000 }), await open(server)]
  a.write('TST-1', 'comment', 'One')
  a.saveDrafts()
  await until('both to have the draft', () => b.drafts('TST-1').drafts['comment']?.text === 'One' && a.drafts('TST-1').states['comment']?.state === 'saved')
  // The owner types on in the first window, and before its pause ends, in the second one too.
  a.write('TST-1', 'comment', 'One, and what I add here')
  b.write('TST-1', 'comment', 'One, and what I add over there')
  await until('the second window’s text', () => draftOn(server, 'draft.TST-1.comment') === 'One, and what I add over there')
  // The first window has heard of it, and still shows what is typed in it.
  await until('the news of it', () => server.names().filter((name) => name === 'drafts_named').length >= 3)
  expect(a.drafts('TST-1').drafts['comment']?.text).toBe('One, and what I add here')
  a.saveDrafts()
  const both = 'One, and what I add over there\n\nOne, and what I add here'
  await until('both in one draft', () => draftOn(server, 'draft.TST-1.comment') === both)
  await until('both windows to show it', () => [a, b].every((store) => store.drafts('TST-1').drafts['comment']?.text === both))
})

test('what somebody types on while their draft is refused comes into the draft with the other window’s text', async () => {
  const server = one()
  const [a, b] = [await open(server, { typing: 60_000 }), await open(server)]
  server.byHand.add('set_draft')
  a.write('TST-1', 'comment', 'Mine')
  a.saveDrafts()
  await until('it to be on its way', () => server.held.length === 1)
  const [mine] = server.held
  // Another window's text gets there first, and the owner types on in this one meanwhile.
  b.write('TST-1', 'comment', 'Theirs')
  await until('the other one to be on its way', () => server.held.length === 2)
  server.held[1]?.answer()
  a.write('TST-1', 'comment', 'Mine, and more')
  server.byHand.clear()
  mine?.answer()
  await until('both in one draft', () => draftOn(server, 'draft.TST-1.comment') === 'Theirs\n\nMine, and more')
  expect(a.drafts('TST-1').drafts['comment']?.text).toBe('Theirs\n\nMine, and more')
  // The older text of this window was never asked about and never listed: the newer one has it.
  await until('nothing on its way', () => !a.hasUnsaved())
  expect(a.unsaved()).toEqual([])
  expect(a.leave()).toBe('done')
})

test('what the other window wrote is not there twice, and a draft that says the same is left alone', async () => {
  const server = one()
  const [a, b] = [await open(server, { typing: 60_000 }), await open(server, { typing: 60_000 })]
  const meet = async (first: string, second: string) => {
    a.write('TST-1', 'comment', first)
    b.write('TST-1', 'comment', second)
    a.saveDrafts()
    await until('the first one', () => draftOn(server, 'draft.TST-1.comment') === first)
    b.saveDrafts()
    await until('nothing on its way', () => !a.hasUnsaved() && !b.hasUnsaved())
    const kept = draftOn(server, 'draft.TST-1.comment')
    await until('both windows to show what is kept', () => [a, b].every((store) => store.drafts('TST-1').drafts['comment']?.text === kept))
    // Both begin anew.
    a.putAway('TST-1', 'comment', kept ?? '')
    await until('no draft', () => !server.drafts.has('draft.TST-1.comment') && [a, b].every((store) => store.drafts('TST-1').drafts['comment'] === undefined && !store.hasUnsaved()))
    return kept
  }
  // Theirs has mine in it: nothing is added. Mine has theirs in it: mine is kept.
  expect(await meet('A sentence, and more', 'A sentence')).toBe('A sentence, and more')
  expect(await meet('A sentence', 'A sentence, and more')).toBe('A sentence, and more')
  expect(await meet('The same', 'The same')).toBe('The same')
  // A piece of a word isn't there.
  expect(await meet('concatenate', 'cat')).toBe('concatenate\n\ncat')
  expect(await meet('cat', 'concatenate')).toBe('cat\n\nconcatenate')
  // A title stays one line.
  a.write('TST-1', 'title', 'One', 'As it was')
  b.write('TST-1', 'title', 'Two', 'As it was')
  a.saveDrafts()
  await until('the first one', () => draftOn(server, 'draft.TST-1.title') === 'One')
  b.saveDrafts()
  await until('both in the title', () => draftOn(server, 'draft.TST-1.title') === 'One Two')
  expect(server.drafts.get('draft.TST-1.title')?.value).toEqual({ from: 'As it was', text: 'One Two' })
})

test('a draft that goes again after a lost answer is the same request, and says the same as before', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Half a')
  await until('it to be on its way', () => server.held.length === 1)
  // The server keeps it, and its answer gets lost.
  held(server).lose({ done: true })
  server.byHand.clear()
  await until('it to be saved', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  const sent = server.sent.filter(({ op }) => JSON.stringify(op).includes('Half a'))
  expect(sent.length).toBeGreaterThan(1)
  expect(new Set(sent.map((call) => JSON.stringify(call))).size).toBe(1)
  // And what is written next goes over that text.
  store.write('TST-1', 'comment', 'Half a sentence')
  await until('the longer one', () => draftOn(server, 'draft.TST-1.comment') === 'Half a sentence')
  expect(JSON.stringify(server.sent.at(-1)?.op ?? server.sent)).toBeDefined()
  expect(server.sent.findLast(({ op }) => JSON.stringify(op).includes('Half a sentence'))?.op).toEqual({
    window: { set_draft: { key: 'draft.TST-1.comment', there: 'Half a', value: { from: '', text: 'Half a sentence' } } },
  })
})

test('a window that is about to close while its draft meets another window’s text may go once both are saved', async () => {
  const server = one()
  const [a, b] = [await open(server, { typing: 60_000 }), await open(server)]
  server.byHand.add('set_draft')
  a.write('TST-1', 'comment', 'Mine')
  // Somebody closes the window. It saves its last letters first.
  expect(a.leave()).toBe('saving')
  await until('it to be on its way', () => server.held.length === 1)
  const [mine] = server.held
  b.write('TST-1', 'comment', 'Theirs')
  await until('the other one to be on its way', () => server.held.length === 2)
  server.held[1]?.answer()
  server.byHand.clear()
  mine?.answer()
  await until('an answer for the app', () => a.leave('ask') !== 'saving')
  // That was no no to anybody: nothing is left to read or to decide.
  expect(a.leave('ask')).toBe('done')
  expect(draftOn(server, 'draft.TST-1.comment')).toBe('Theirs\n\nMine')
})

test('whoever types on while their draft is saved writes over that text, also once the window has loaded it', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  store.write('TST-1', 'comment', 'Half a')
  // The window asks for the draft anew after it is saved. That answer takes its time.
  server.byHand.add('drafts_named')
  store.saveDrafts()
  await until('the server to have it, and the window to ask', () => server.held.length === 1)
  store.write('TST-1', 'comment', 'Half a sentence')
  server.byHand.clear()
  held(server).answer()
  await until('the first text to be loaded', () => store.unsaved().length === 0 && server.names().filter((name) => name === 'drafts_named').length >= 1 && server.held.length === 0)
  await new Promise((resolve) => setTimeout(resolve, 5))
  store.saveDrafts()
  await until('the longer one', () => draftOn(server, 'draft.TST-1.comment') === 'Half a sentence')
  // It said at once what was there, and wasn't refused for a text of its own.
  const sent = server.sent.filter(({ op }) => JSON.stringify(op).includes('Half a sentence')).map(({ op }) => op)
  expect(sent).toEqual([{ window: { set_draft: { key: 'draft.TST-1.comment', there: 'Half a', value: { from: '', text: 'Half a sentence' } } } }])
})

for (const arrived of [false, true]) {
  test(`the last letters of a draft get there when the page is thrown away, ${arrived ? 'also if' : 'also if not even'} the save before them arrived`, async () => {
    const server = one()
    const store = await open(server, { typing: 60_000 })
    server.byHand.add('set_draft')
    store.write('TST-1', 'comment', 'Half a')
    store.saveDrafts()
    await until('it to be on its way', () => server.held.length === 1)
    const [before] = server.held
    store.write('TST-1', 'comment', 'Half a sentence')
    // The page goes. Nobody hears an answer any more, and the browser cuts off what was on its way.
    store.close()
    if (arrived) before?.answer()
    else before?.lose()
    for (const last of [...server.held]) last.answer()
    expect(draftOn(server, 'draft.TST-1.comment')).toBe('Half a sentence')
  })
}

test('a draft that went out when its page was about to go says the same if the window stays after all', async () => {
  // A page to stand in, as far as the store listens to one: these tests have none.
  const page = new EventTarget()
  vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: new EventTarget(), visibilityState: 'visible' }))
  vi.stubGlobal('window', page)
  const server = one()
  const store = await open(server, { typing: 60_000 })
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Half a')
  store.saveDrafts()
  await until('it to be on its way', () => server.held.length === 1)
  store.write('TST-1', 'comment', 'Half a sentence')
  // The page is told that it goes: the last letters go at once, over the text that is on its way.
  page.dispatchEvent(new Event('pagehide'))
  await until('the last letters to go too', () => server.held.length === 3)
  const [first, ...last] = server.held
  // It stays after all. The first text is refused, and the last one never got there.
  server.byHand.clear()
  for (const one of last) one.lose()
  first?.refuse(400, 'Not now.')
  await until('the last letters to be saved', () => draftOn(server, 'draft.TST-1.comment') === 'Half a sentence')
  // Under one request ID the same thing was said each time. Else the server refuses it.
  const byId = new Map<string, Set<string>>()
  for (const { request_id, op } of server.sent) byId.set(request_id, (byId.get(request_id) ?? new Set()).add(JSON.stringify(op)))
  expect([...byId.values()].filter((said) => said.size > 1)).toEqual([])
  expect([...byId.values()].some((said) => [...said].some((op) => op.includes('"there":"Half a"')))).toBe(true)
})

test('a change without an answer is said after a while, also if the Mac’s clock was set back meanwhile', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server, { slow: 60 })
  server.byHand.add('edit')
  const real = Date.now
  try {
    store.edit(edit('TST-1', 'title', 'As it was', 'Mine')).catch(() => undefined)
    await until('it to be on its way', () => server.held.length === 1)
    expect(store.unsaved()).toMatchObject([{ state: 'saving' }])
    // The clock is set back by an hour. By it, the change was sent in an hour from now.
    Date.now = () => real() - 3_600_000
    const began = real()
    while (store.unsaved()[0]?.state !== 'only_here' && real() - began < 2_000) await new Promise((resolve) => setTimeout(resolve, 5))
    expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.notTakenYet }])
  } finally {
    Date.now = real
  }
})

test('a window with a file on its way doesn’t say that it may go', async () => {
  const server = one()
  const arrive: ((how: 'kept' | 'lost') => void)[] = []
  const send: Carrier['file']['send'] = (file) =>
    new Promise((kept, lost) => {
      arrive.push((how) => {
        if (how === 'kept') kept({ sha: '0'.repeat(64), size: file.size })
        else lost(new Lost('gone'))
      })
    })
  const store = await open({ call: server.call, changes: server.changes, file: { fetch: server.file.fetch, send } })
  const sent = store.sendFile(new Blob(['a picture']))
  // Whoever attaches it does that once it is there. Without the window, that never happens.
  expect(store.hasUnsaved()).toBe(true)
  expect(store.leave()).toBe('saving')
  arrive[0]?.('kept')
  await sent
  expect(store.leave()).toBe('done')
  // One that doesn't get there holds nothing up afterwards.
  const second = outcome(store.sendFile(new Blob(['another one'])))
  expect(store.leave()).toBe('saving')
  arrive[1]?.('lost')
  expect(await second).toBeInstanceOf(Lost)
  expect(store.leave()).toBe('done')
})

test('what a screen asked for before the window had loaded is asked again, so it misses no change from that time', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  server.answers['view'] = () => ({ id: 'TST-1', title: server.rows.get('TST-1')?.title ?? '' })
  server.byHand.add('basics').add('rows')
  const store = new Store(server, { first: 2, longest: 5 })
  stores.push(store)
  store.start()
  store.watch({ view: { id: 'TST-1' } }, { issues: ['TST-1'] })
  await until('the first answer', () => store.answered({ view: { id: 'TST-1' } }).answer !== undefined)
  // Something changes before the first rows are here. The window follows the changes from after
  // that, so nobody tells it.
  server.change('TST-1', { title: 'Changed meanwhile' })
  for (const one of [...server.held]) one.answer()
  await until('the window to be there', () => store.standing().is === 'here')
  await until('the newer answer', () => (store.answered({ view: { id: 'TST-1' } }).answer as { title?: string } | undefined)?.title === 'Changed meanwhile')
})

test('a window that began again many times has as little to clear away at its end as one that did so once', async () => {
  /** Breaks so many times, and says how many timers the window stops when it is closed. */
  const stoppedAtTheEnd = async (breaks: number) => {
    const server = one()
    const store = await open(server, { first: 1, longest: 1 })
    let broke = 0
    store.subscribe(() => {
      if (store.standing().is !== 'away') return
      broke += 1
      throw new Error('A screen broke.')
    })
    server.goAway()
    await until('so many breaks', () => broke >= breaks)
    const stopped = vi.spyOn(globalThis, 'clearTimeout')
    store.close()
    const calls = stopped.mock.calls.length
    stopped.mockRestore()
    return calls
  }
  const [many, few] = [await stoppedAtTheEnd(40), await stoppedAtTheEnd(2)]
  expect(many).toBe(few)
  // The try that was still to come is stopped.
  expect(few).toBeGreaterThan(0)
})

test('if drawing breaks while the changes are followed, the window stays, with what isn’t saved, and goes on by itself', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')).catch(() => undefined)
  // Something that draws breaks, such as a screen with a row that it can't show.
  let isBroken = true
  store.subscribe(() => {
    if (isBroken && store.standing().is === 'away') throw new Error('A screen broke.')
  })
  server.goAway()
  await until('the break', () => store.standing().is === 'away')
  // Not as if nothing had ever been loaded: then everything on the screen would be taken down.
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 5))
  expect(store.standing().is).toBe('away')
  expect(store.unsaved()).toHaveLength(1)
  isBroken = false
  server.byHand.clear()
  server.comeBack()
  await until('the window to be back', () => store.standing().is === 'here')
  await until('what was typed to be saved', () => server.rows.get('TST-1')?.title === 'Mine')
})

test('a kept choice of another kind than is asked for is not used', () => {
  expect(asKept('wide', 'usual')).toBe('wide')
  // After a change of what a choice holds, an old value is of another kind.
  expect(asKept({ columns: 3 }, 'usual')).toBe('usual')
  expect(asKept(undefined, 'usual')).toBe('usual')
  expect(asKept(null, 'usual')).toBe('usual')
  expect(asKept('3', 3)).toBe(3)
  expect(asKept(['a'], { a: true })).toEqual({ a: true })
  expect(asKept({ b: false }, { a: true })).toEqual({ b: false })
  expect(asKept([1, 2], [] as number[])).toEqual([1, 2])
  // Whoever knows more says so.
  const isSize = (value: unknown): value is 'usual' | 'wide' => value === 'usual' || value === 'wide'
  expect(asKept('huge', 'usual', isSize)).toBe('usual')
  expect(asKept('wide', 'usual', isSize)).toBe('wide')
})

test('an answer has to go by something, or it would never be asked again', () => {
  const store = new Store(one())
  // @ts-expect-error -- nothing that it goes by
  store.watch('ask_list', {})
  store.watch('ask_list', { parts: ['asks'] })
  store.watch('ask_list', { anyIssue: true })
  store.watch('ask_list', { issues: ['TST-1'], parts: ['asks'] })
})

test('a draft that is held back for other data stays held when the field is saved from elsewhere', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.write('TST-1', 'title', 'Written for the data of before', 'As it was')
  store.saveDrafts()
  server.comeBack('two', { rows: [row('TST-1', { title: 'As it was' })], at: 40 })
  await until('the other data', () => store.standing().is === 'here')
  expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.otherData }])
  // The same field is changed in another way, and that is saved.
  await store.edit(edit('TST-1', 'title', 'As it was', 'Another title'))
  await until('it to be here', () => store.row('TST-1')?.title === 'Another title' && store.unsaved().length === 1)
  // Nothing of the draft went there by itself.
  expect(server.drafts.size).toBe(0)
  expect(server.names().filter((name) => name === 'set_draft')).toEqual([])
  expect(store.unsaved()).toMatchObject([{ state: 'only_here', says: words.otherData }])
  // And it is as it was written, with what the field showed then.
  expect(prefOf(opsOf(store)[0] ?? 'whoami')?.value).toEqual({ from: 'As it was', text: 'Written for the data of before' })
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 2))
  expect(server.names().filter((name) => name === 'set_draft')).toEqual([])
})

for (const last of ['A', 'B C']) {
  test(`two saves before the first answer end at ${last}`, async () => {
    const server = new Listed([row('TST-1', { title: 'A' })])
    const store = await open(server)
    server.byHand.add('edit')
    const save = (text: string) => {
      store.write('TST-1', 'title', text, 'A')
      return store.saveField({ issue: 'TST-1' }, 'title', 'shown')?.catch(() => undefined)
    }
    const first = save('B')
    const second = save(last)
    expect(second).toBeDefined()
    held(server).answer()
    await first
    expect(held(server).call.op).toEqual({ edit: edit('TST-1', 'title', 'B', last) })
    held(server).answer()
    await second
    expect(server.rows.get('TST-1')?.title).toBe(last)
    expect(store.unsaved()).toEqual([])
  })
}

test('the second save keeps the first starting value after a refusal', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  for (const text of ['First', 'Last']) {
    store.write('TST-1', 'title', text, 'The issue TST-1')
    store.saveField({ issue: 'TST-1' }, 'title', 'shown')?.catch(() => undefined)
  }
  held(server).refuse(400, 'Try again.')
  await until('the second save', () => server.held.length === 1)
  expect(held(server).call.op).toEqual({ edit: edit('TST-1', 'title', 'The issue TST-1', 'Last') })
  held(server).answer()
  await until('saved', () => store.unsaved().length === 0)
})

test('leaving a field never submits a replacement from another window', async () => {
  const server = one()
  const store = await open(server)
  const other = await open(server)
  store.write('TST-1', 'title', 'One', 'The issue TST-1')
  await until('the first draft', () => other.drafts('TST-1').drafts['title']?.text === 'One')
  other.write('TST-1', 'title', 'One more')
  await until('the replacement', () => store.drafts('TST-1').drafts['title']?.text === 'One more')
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(server.names()).not.toContain('edit')
})

test('the same words over a different starting title are another window’s draft', async () => {
  const server = one()
  const store = await open(server)
  const other = await open(server)
  const key = 'draft.TST-1.title'
  store.write('TST-1', 'title', 'One', 'The issue TST-1')
  await until('the first draft', () => other.drafts('TST-1').drafts['title']?.text === 'One')
  server.change('TST-1', { title: 'Another' })
  await other.call({ window: { set_draft: { key, there: 'One', value: { from: 'Another', text: 'One' } } } })
  await until('the replacement', () => store.drafts('TST-1').drafts['title']?.from === 'Another')
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeUndefined()
  expect(server.names()).not.toContain('edit')
})

test('a refusal cannot bring an older draft back over its correction', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  for (const text of ['Too long', 'Short']) {
    store.write('TST-1', 'comment', text)
    store.saveDrafts()
  }
  server.byHand.clear()
  held(server).refuse(400, 'Shorten this.')
  await until('saved', () => draftOn(server, 'draft.TST-1.comment') === 'Short')
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Short')
  expect(store.unsaved()).toEqual([])
})

test('a draft with a dot in its name goes with the issue', async () => {
  const server = one()
  const store = await open(server)
  store.write('TST-1', 'handoff.tried', 'The last words')
  server.answers['move_to_team'] = () => movedAway
  await store.call({ owner: { move_to_team: { ids: ['TST-1'], team: 'OTH', had: {} } } })
  expect(store.allDrafts()).toMatchObject([{ about: 'OTH-1', name: 'handoff.tried', text: 'The last words' }])
})

test('new letters have no saved time', async () => {
  const store = await open(one())
  store.write('TST-1', 'comment', 'One')
  await until('saved', () => typeof store.allDrafts()[0]?.at === 'number')
  store.write('TST-1', 'comment', 'One more')
  expect(store.allDrafts()[0]?.at).toBeNull()
})

test('undo of letting go leaves a newer priority alone', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const pick = (to: number) => store.edit(edit('TST-1', 'priority', 0, to)).catch(() => undefined)
  const first = pick(1)
  const undo = store.unsaved()[0]?.drop()
  const latest = pick(3)
  expect(undo?.()).toBe(words.newerChoice)
  await first
  expect(store.unsaved()).toHaveLength(1)
  server.comeBack()
  await latest
  expect(server.rows.get('TST-1')?.priority).toBe(3)
})

test('undo of letting go leaves a newer draft alone after it has been saved and loaded', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'First')
  store.saveDrafts()
  const undo = store.unsaved()[0]?.drop()
  store.write('TST-1', 'comment', 'Second')
  store.saveDrafts()
  server.comeBack()
  await until('the replacement to be loaded', () => typeof store.allDrafts()[0]?.at === 'number' && !store.hasUnsaved())
  const why = undo?.()
  await until('nothing left to save', () => !store.hasUnsaved())
  expect(draftOn(server, 'draft.TST-1.comment')).toBe('Second')
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Second')
  expect(why).toBe(words.newerChoice)
})

test('watch refuses writes and Mac actions', async () => {
  const store = await open(one())
  // @ts-expect-error A comment changes the issue.
  expect(() => store.watch({ comment: { id: 'TST-1', body: 'Only once' } }, { issues: ['TST-1'] })).toThrow()
  // @ts-expect-error This would open a dialog.
  expect(() => store.watch({ window: { pick_folder: { why: 'Where' } } }, { parts: ['teams'] })).toThrow()
})

test('a view without an event stays on the page without another request', async () => {
  const server = one()
  const store = await open(server, { silence: 300_000 })
  const call = server.call
  server.call = (request, until) => call(request, until).then((reply) => ({ ...reply, newest: null }))
  const op = { view: { id: 'TST-1' } }
  server.answers['view'] = () => pageOf('TST-1')
  vi.useFakeTimers()
  store.watch(op, { issues: ['TST-1'] })
  await vi.advanceTimersByTimeAsync(120_000)
  expect(store.answered(op).answer).toEqual(pageOf('TST-1'))
  expect(store.said(op).at).toBeUndefined()
  expect(server.names().filter((name) => name === 'view')).toHaveLength(1)
})

test('a broken page waits up to a minute and starts short after an answer', async () => {
  const server = one()
  const store = await open(server, { first: 1000, longest: 2000, silence: 300_000 })
  server.byHand.add('ask_list')
  vi.useFakeTimers()
  store.watch('ask_list', { parts: ['asks'] })
  const fails = async (pause: number) => {
    held(server).refuse(500, 'Try again.')
    await vi.advanceTimersByTimeAsync(pause - 1)
    expect(server.held).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(held(server).name).toBe('ask_list')
  }
  for (const pause of [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]) await fails(pause)
  held(server).answer([])
  await vi.advanceTimersByTimeAsync(0)
  server.changePart('asks', {})
  await vi.advanceTimersByTimeAsync(0)
  await fails(1000)
})

test('the faults of the old data make nobody wait longer for the data of a backup', async () => {
  const server = one()
  const store = await open(server, { first: 1000, longest: 2000, silence: 300_000 })
  const before = store.whichData()
  server.byHand.add('ask_list')
  vi.useFakeTimers()
  store.watch('ask_list', { parts: ['asks'] })
  for (const pause of [1000, 2000, 4000]) {
    held(server).refuse(500, 'Try again.')
    await vi.advanceTimersByTimeAsync(pause)
  }
  held(server).refuse(500, 'Try again.')
  await vi.advanceTimersByTimeAsync(0)
  server.goAway()
  await vi.advanceTimersByTimeAsync(0)
  server.comeBack('backup', { rows: [row('TST-1')], at: 1 })
  await vi.advanceTimersByTimeAsync(4000)
  expect(store.whichData()).not.toBe(before)
  held(server).refuse(500, 'Try again.')
  await vi.advanceTimersByTimeAsync(999)
  expect(server.held).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(1)
  expect(held(server).name).toBe('ask_list')
})

test('a fault after going back to a backup leaves no answer from before, even during the first read', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: { history: { issue: null, by: 'everyone', before: null, limit: 101 } } } as const
  store.watch(op, { anyIssue: true })
  await until('the history', () => store.answered(op).answer !== undefined)
  expect(store.answered(op).answer).toMatchObject([{ event: 1 }])
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.byHand.add('history')
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  await until('the history of the other data', () => server.held.length > 0)
  const loading = store.answered(op)
  held(server).refuse(500, 'Try again.')
  await until('the fault', () => store.answered(op).problem !== undefined)
  expect(store.answered(op)).toEqual({ answer: undefined, problem: 'Try again.', isGone: false })
  expect(store.said(op)).toEqual(store.answered(op))
  expect(loading).toEqual({ answer: undefined, problem: undefined, isGone: false })
  await until('asked again', () => server.held.length > 0)
  held(server).answer()
  await until('the new history', () => store.answered(op).at === 40)
  expect(store.answered(op).answer).toMatchObject([{ event: 40 }])
})

test('an old answer arriving just as the data changes is forgotten too', async () => {
  const server = one()
  const store = await open(server)
  const data = store.whichData()
  server.byHand.add('trash')
  const op = { window: 'trash' } as const
  store.watch(op, { parts: ['trash'] })
  const old = held(server)
  server.held = []
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  const end = store.subscribe(() => {
    if (store.whichData() === data) return
    end()
    old.answer({ items: [{ id: 'TST-1' }] })
  })
  server.comeBack('two', { rows: [], at: 40 })
  await until('the trash of the other data', () => server.held.length > 0)
  held(server).refuse(500, 'Try again.')
  await until('the fault', () => store.answered(op).problem !== undefined)
  expect(store.answered(op).answer).toBeUndefined()
})

test('a fault leaves the last answer in place and tries again', async () => {
  const server = one()
  const store = await open(server)
  let value = 1
  server.answers['ask_list'] = () => value
  store.watch('ask_list', { parts: ['asks'] })
  await until('the answer', () => store.answered('ask_list').answer === 1)
  server.byHand.add('ask_list')
  server.changePart('asks', {})
  await until('asked', () => server.held.length > 0)
  held(server).refuse(500, 'Try again.')
  await until('the fault', () => store.answered('ask_list').problem !== undefined)
  expect(store.answered('ask_list').answer).toBe(1)
  value = 2
  await until('asked again', () => server.held.length > 0)
  held(server).answer()
  await until('the next answer', () => store.answered('ask_list').answer === 2)
})

test('what changes without a word is asked again when somebody wants that', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'hooks' } as const
  let value = 1
  server.answers['hooks'] = () => value
  // Nobody shows it: there is nothing to ask again.
  await store.askAgain(op)
  expect(server.names()).not.toContain('hooks')
  store.watch(op, { parts: ['crew'] })
  await until('the answer', () => store.answered(op).answer === 1)
  value = 2
  server.byHand.add('hooks')
  const asked = store.askAgain(op)
  expect(store.answered(op).answer).toBe(1)
  held(server).answer()
  await asked
  expect(store.answered(op).answer).toBe(2)
  // It is over too if there is no answer, and it is asked again once Nonlinear is back.
  const lost = store.askAgain(op)
  held(server).lose()
  await lost
  expect(store.answered(op).answer).toBe(2)
  value = 3
  server.byHand.delete('hooks')
  await until('it is asked again', () => store.answered(op).answer === 3)
})

for (const [chats, mayAsk] of [
  [{ mac_change: { model: 1, change: { name: 'model-b' } } }, false],
  [{ mac_change: { model: 1, change: { away: true } } }, false],
  [{ mac_change: { model: 1, change: { quicker_by: 2 } } }, false],
  [{ mac_change: { model: 1, change: { quicker_by: null } } }, false],
  [{ mac_change: { model: 1, change: { start: {} } } }, false],
  [{ mac_change: { model: 1, change: { start: { internet: true } } } }, true],
  [{ mac_add: { picked: 1 } }, true],
] as const) {
  test(`a missing answer to ${JSON.stringify(chats)} is asked for again while the stream stands`, async () => {
    const server = one()
    const store = await open(server, { slow: 10, answer: 20, others: 50 })
    server.byHand.add('chats')
    vi.useFakeTimers()
    const saved = outcome(store.call({ window: { chats } }))
    const first = held(server)
    await vi.advanceTimersByTimeAsync(15)
    expect(store.unshown()).toMatchObject([{ state: mayAsk ? 'saving' : 'only_here' }])
    await vi.advanceTimersByTimeAsync(10)
    if (mayAsk) {
      expect(held(server)).toBe(first)
      await vi.advanceTimersByTimeAsync(30)
    }
    expect(held(server)).not.toBe(first)
    expect(held(server).call).toEqual(first.call)
    expect(store.standing().is).toBe('here')
    held(server).answer(null)
    expect(await saved).toBe('kept')
  })
}

for (const chats of [
  { mac_pick: { engine: 1, what: 'folder' } },
  { mac_add: { picked: 1 } },
  { mac_change: { model: 1, change: { start: { internet: true } } } },
] as const) {
  test(`${Object.keys(chats).join()} waits for the owner to finish the dialog`, async () => {
    const server = one()
    const store = await open(server, { answer: 20 })
    server.byHand.add('chats')
    vi.useFakeTimers()
    const done = outcome(store.call({ window: { chats } }))
    await vi.advanceTimersByTimeAsync(6000)
    if (!('mac_pick' in chats)) expect(store.unshown()).toMatchObject([{ state: 'saving' }])
    expect(server.names().filter((name) => name === 'chats')).toHaveLength(1)
    held(server).answer(null)
    expect(await done).toBe('kept')
  })
}

test('a change kept here while the stream was broken stops saying so when the Mac asks', async () => {
  const server = one()
  const way = wayOf(server)
  const store = await open(way.carrier)
  server.byHand.add('chats')
  way.deaf()
  server.cut()
  await until('the new stream', () => server.streams === 1)
  vi.useFakeTimers()
  const saved = outcome(store.call({ window: { chats: { mac_add: { picked: 1 } } } }))
  await vi.advanceTimersByTimeAsync(6000)
  expect(server.held).toHaveLength(0)
  expect(store.unshown()).toMatchObject([{ state: 'only_here', says: words.notTakenYet }])
  way.hears()
  await vi.advanceTimersByTimeAsync(0)
  expect(held(server).name).toBe('chats')
  expect(store.unshown()).toMatchObject([{ state: 'saving' }])
  held(server).answer(1)
  expect(await saved).toBe('kept')
})

test('a change waiting for the Mac is spoken of if Nonlinear goes away', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('chats')
  const saved = outcome(store.call({ window: { chats: { mac_add: { picked: 1 } } } }))
  await until('the dialog', () => server.held.length === 1)
  const first = held(server).call
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  expect(store.unshown()).toMatchObject([{ state: 'only_here', mayBeDone: true }])
  server.comeBack()
  await until('the retry', () => server.held.length === 1)
  expect(held(server).call).toEqual(first)
  held(server).answer(1)
  expect(await saved).toBe('kept')
})

for (const chats of ['mac_models', 'mac_engines', { mac_before: { model: 1 } }] as const) {
  test(`a slow answer to ${typeof chats === 'string' ? chats : 'mac_before'} leaves the window up and says what is missing`, async () => {
    const server = one()
    const store = await open(server, { others: 20 })
    const op = { window: { chats } }
    server.byHand.add('chats')
    store.watch(op, { parts: ['chats'] })
    await until('the question', () => server.held.length === 1)
    server.change('TST-1', { title: 'Another' })
    await until('the new title', () => store.row('TST-1')?.title === 'Another')
    await until('the reason', () => store.answered(op).problem === words.noAnswerToThis)
    expect(store.standing().is).toBe('here')
  })
}

test('what has to ask other programs holds nothing else up, and its last answer counts', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  store.watch(op, { parts: ['crew'] })
  held(server).answer(1)
  await until('the first answer', () => store.answered(op).answer === 1)
  server.changePart('crew', { owner_name: 'A new name' })
  await until('it is asked again', () => server.held.length === 1)
  server.change('TST-1', { title: 'Another' })
  await until('the row is there all the same', () => store.row('TST-1')?.title === 'Another')
  expect(store.basics()?.owner_name).toBe('A new name')
  server.changePart('crew', { owner_name: 'Another name' })
  await until('the second change', () => store.basics()?.owner_name === 'Another name')
  expect(server.held).toHaveLength(1)
  held(server).answer(2)
  await until('the next answer', () => store.answered(op).answer === 2)
  await until('it is asked once more', () => server.held.length === 1)
  held(server).answer(3)
  await until('the newer answer', () => store.answered(op).answer === 3)
})

test('when two checks of the hooks overlap, an older answer never replaces the newer one', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'hooks' } as const
  server.byHand.add('hooks')
  store.watch(op, { parts: ['crew'] })
  const older = held(server)
  const again = store.askAgain(op)
  expect(server.held).toHaveLength(2)
  server.held[1]?.answer(3)
  await again
  expect(store.answered(op).answer).toBe(3)
  older.answer(2)
  await settled()
  expect(store.answered(op).answer).toBe(3)
})

/** The streams that a window has opened since. */
function countsStreams(server: Listed) {
  const { changes } = server
  let count = 0
  server.changes = (...all) => {
    count += 1
    return changes(...all)
  }
  return () => count
}

test('a slow question that never gets an answer ends no connection, holds up nothing typed, and says so itself', async () => {
  const server = one()
  const store = await open(server, { others: 20 })
  const opened = countsStreams(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  store.watch(op, { parts: ['crew'] })
  await until('it to say so', () => store.answered(op).problem === words.noAnswerToThis)
  await until('it to be asked again', () => server.held.length === 1)
  // Also if it is asked with everything else.
  server.changePart('crew', { owner_name: 'A new name' })
  const asked = server.names().filter((name) => name === 'accounts').length
  await until('it to be given up and asked once more', () => server.names().filter((name) => name === 'accounts').length > asked + 1)
  expect(await outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))).toBe('kept')
  expect(store.standing().is).toBe('here')
  expect(opened()).toBe(0)
  server.byHand.clear()
  server.answers['accounts'] = () => 7
  for (const one of server.held) one.lose()
  await until('the answer', () => store.answered(op).answer === 7)
  expect(store.answered(op).problem).toBeUndefined()
})

test('a slow question goes on in the next connection, and what it asks for counts', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  let value = 1
  server.answers['accounts'] = () => value
  store.watch(op, { parts: ['crew'] })
  await until('the first answer', () => store.answered(op).answer === 1)
  server.byHand.add('accounts')
  server.changePart('crew', {})
  await until('it to be asked again', () => server.held.length === 1)
  value = 2
  server.byHand.clear()
  server.cut()
  await until('the next answer', () => store.answered(op).answer === 2)
  expect(store.answered(op).problem).toBeUndefined()
})

test('while Nonlinear is away, a slow question isn’t asked again and again', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  store.watch(op, { parts: ['crew'] })
  await until('it to be asked', () => server.held.length === 1)
  // Whatever asks without end would never come to its next turn, and this test with it.
  const { call } = server
  let count = 0
  server.call = (...all) => {
    count += 1
    if (count > 50) return new Promise(() => undefined)
    return call(...all)
  }
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  store.lookAgain([])
  await settled()
  expect(count).toBeLessThan(5)
  server.byHand.clear()
  server.answers['accounts'] = () => 3
  server.isGone = false
  await until('the answer', () => store.answered(op).answer === 3)
})

test('a slow question is asked one time after the other, however much changes meanwhile', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  store.watch(op, { parts: ['crew'] })
  const names = ['A', 'B', 'C']
  for (const owner_name of names) {
    server.changePart('crew', { owner_name })
    await until('the name', () => store.basics()?.owner_name === owner_name)
  }
  // The browser has only a few connections to one place. Whatever is typed needs one of them.
  expect(server.held).toHaveLength(1)
  held(server).answer(1)
  // Each answer shows, also if it is old already: or nobody would see any while agents work.
  await until('the first answer', () => store.answered(op).answer === 1)
  await until('it to be asked once more', () => server.held.length === 1)
  held(server).answer(2)
  await until('the second answer', () => store.answered(op).answer === 2)
  await settled()
  expect(server.names().filter((name) => name === 'accounts')).toHaveLength(2)
})

test('a new folder for the second backup counts as saved here only once the slow answer shows it', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'backups' } as const
  store.watch(op, { parts: ['backups'] })
  await until('the first answer', () => store.answered(op).answer !== undefined)
  server.byHand.add('backups')
  await store.call({ owner: { set_second_backup_folder: { folder: '/a', from: null } } })
  await until('it to be asked again', () => server.held.length === 1)
  server.change('TST-1', { title: 'Another' })
  await until('the row', () => store.row('TST-1')?.title === 'Another')
  expect(opsOf(store)).toHaveLength(1)
  held(server).answer(2)
  await until('nothing to be left', () => opsOf(store).length === 0)
  expect(store.answered(op).answer).toBe(2)
})

test('a view follows its new ID, its links and the names in it', async () => {
  const server = one()
  const store = await open(server)
  const op = { view: { id: 'TST-1' } }
  let count = 0
  server.answers['view'] = () => ({ id: 'OTH-1', links: [{ issue: 'TST-2' }], named_in: [{ id: 'TST-3' }], count: ++count })
  store.watch(op, { issues: ['TST-1'] })
  await until('the page', () => store.answered(op).answer !== undefined)
  for (const part of ['OTH-1', 'TST-2', 'TST-3', 'teams', 'labels', 'names'] as const) {
    const before = store.answered(op).answer
    if (part === 'OTH-1' || part === 'TST-2' || part === 'TST-3') server.change(part, {})
    else server.changePart(part, {})
    await until('the next draw', () => store.answered(op).answer !== before || (part === 'OTH-1' && store.row(part) !== undefined))
    expect(store.answered(op).answer).not.toBe(before)
  }
})

test('a waiting edit shows in basics at once', async () => {
  const server = new Listed([], {
    projects: [{
      id: 1, team: 'TST', name: 'Work', goal: 'Old', color: null, state: 'planned', priority: 2, labels: [],
      lead: null, starts_on: null, due_on: null, health: null, agreement: '', orchestrator: null, shown_name: null,
    }],
    labels: [{ id: 1, team: 'TST', name: 'Old', color: null, group: null, pick_one: false }],
    crew: [{ id: 1, name: 'agent-a', family: 'one', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }],
  })
  const store = await open(server)
  server.byHand.add('edit')
  const before = store.basics()
  const saved = outcome(store.edit([
    { what: { team: 'TST' }, changes: [{ field: 'name', from: 'Test', to: 'New' }] },
    { what: { project: 1 }, changes: [{ field: 'priority', from: 2, to: 1 }, { field: 'goal', from: 'Old', to: 'New' }] },
    { what: { status: 2 }, changes: [{ field: 'position', from: 1, to: 0 }] },
    { what: { label: 1 }, changes: [{ field: 'name', from: 'Old', to: 'New' }] },
    { what: { crew: 1 }, changes: [{ field: 'strengths', from: '', to: 'Testing' }] },
  ]))
  expect(store.basics()?.teams[0]?.name).toBe('New')
  expect(store.basics()?.teams[0]?.statuses[0]?.id).toBe(2)
  expect(store.basics()?.projects[0]).toMatchObject({ priority: 1, goal: 'New' })
  expect(store.basics()?.labels[0]?.name).toBe('New')
  expect(store.basics()?.crew[0]?.strengths).toBe('Testing')
  expect(before?.teams[0]?.name).toBe('Test')
  held(server).refuse(400, 'Choose another name.')
  await saved
  await until('the refusal to take the edits back', () => store.basics()?.teams[0]?.name === 'Test')
  expect(store.basics()).toEqual(before)
})

test('a letter after a full reload never serializes unchanged rows', async () => {
  const server = one()
  const store = await open(server)
  const before = store.rows()
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.comeBack('two', { rows: before.map((item) => ({ ...item })), at: server.at })
  await until('back', () => store.standing().is === 'here')
  const stringify = vi.spyOn(JSON, 'stringify')
  store.write('TST-1', 'comment', 'A')
  const compared = stringify.mock.calls.some(([value]) => before.includes(value as typeof before[number]))
  stringify.mockRestore()
  expect(compared).toBe(false)
})

test('a group goes to the top with one scan of the column', async () => {
  let reads = 0
  const server = new Listed([...Array.from({ length: 20 }, (_, i) => row(`TST-${String(i + 1)}`)), {
    ...row('TST-21'), get status() { reads++; return 2 },
  }])
  const store = await open(server)
  server.byHand.add('edit')
  reads = 0
  const saved = outcome(store.edit(store.rows().slice(0, 20).flatMap(({ id }) => edit(id, 'status', 1, 2))))
  expect(reads).toBeLessThan(3)
  expect(store.row('TST-20')?.order).toBe(-20)
  held(server).answer()
  await saved
})

test('a link changes while the first view is on its way', async () => {
  const server = one()
  const store = await open(server)
  const op = { view: { id: 'TST-1' } }
  server.byHand.add('view')
  store.watch(op, { issues: ['TST-1'] })
  const first = held(server)
  server.byHand.clear()
  const view = (title: string) => ({ id: 'TST-1', links: [{ issue: 'TST-2', title }] })
  server.answers['view'] = () => view('New')
  server.change('TST-2', { title: 'New' })
  await until('the linked row', () => store.row('TST-2')?.title === 'New')
  first.answer(view('Old'))
  await until('the answer', () => store.answered(op).answer !== undefined)
  expect(store.answered(op).answer).toEqual(view('New'))
})

for (const first of ['description', 'comment'] as const) {
  test(`leaving fields after a move saves the title alongside a begun ${first}`, async () => {
    const server = one()
    const store = await open(server, { typing: 60_000 })
    server.answers['edit'] = () => [1]
    store.write('TST-1', first, 'More words')
    store.write('TST-1', 'title', 'New title', 'Old title')
    await learnsTheNewId(server, store)
    const what = { issue: 'OTH-1' }
    const title = store.saveField(what, 'title', 'typed')
    const other = first === 'description' && store.saveField(what, first, 'typed')
    expect(await title).toEqual([1])
    if (first === 'description') expect(await other).toEqual([1])
    else expect(store.drafts('OTH-1').drafts['comment']?.text).toBe('More words')
    const sent = server.sent.flatMap(({ op }) => (typeof op === 'object' && 'edit' in op ? op.edit : []))
    const expected = edit('OTH-1', 'title', 'Old title', 'New title')
    if (first === 'description') expected.push(...edit('OTH-1', first, '', 'More words'))
    expect(sent).toEqual(expected)
  })
}

test('a move keeps the second copy of a repeated line', async () => {
  const server = one()
  for (const [key, text] of [['draft.TST-1.comment', 'One\nOne'], ['draft.OTH-1.comment', 'One']] as const) {
    server.drafts.set(key, { key, value: { from: '', text }, at: 1 })
  }
  const store = await open(server)
  await learnsTheNewId(server, store)
  await until('only the new key', () => !server.drafts.has('draft.TST-1.comment'))
  expect(draftOn(server, 'draft.OTH-1.comment')).toContain('One\nOne')
})

test('each late draft stays under the old ID until its own copy is saved', async () => {
  const server = one()
  for (const name of ['comment', 'title']) {
    const key = `draft.TST-1.${name}`
    server.drafts.set(key, { key, value: { from: '', text: name }, at: 1 })
  }
  const store = await open(server)
  server.byHand.add('set_draft')
  await learnsTheNewId(server, store)
  for (const request of [...server.held]) {
    if (prefOf(request.call.op)?.key === 'draft.OTH-1.title') request.refuse(400, 'Shorten the title.')
    else request.answer()
  }
  await until('the refusal', () => store.unsaved().some(({ state }) => state === 'refused'))
  expect(draftOn(server, 'draft.TST-1.title')).toBe('title')
  expect(draftOn(server, 'draft.OTH-1.comment')).toBe('comment')
  server.byHand.clear()
  for (const request of [...server.held]) request.answer()
  await until('the old comment to go', () => !server.drafts.has('draft.TST-1.comment'))
  store.close()
  expect(draftOn(server, 'draft.TST-1.title')).toBe('title')
})

test.each(['Sent and more', 'Sent and more!'])('a file draft stays until both versions have confirmed the last letters (%s)', async (latest) => {
  const server = one()
  const store = await open(server)
  const old = 'file 1 version 1'
  const next = 'file 1 version 2'
  const key = `draft.TST-1.${old}`
  const to = `draft.TST-1.${next}`
  server.byHand.add('set_draft')
  store.write('TST-1', old, 'Sent', 'Original')
  await until('the first letters', () => server.held.length === 1)
  store.write('TST-1', old, 'Sent and more', 'Original')
  expect(store.continueDraft('TST-1', old, next, 'Sent')).toBe(true)
  await until('the copy', () => server.held.some(({ call }) => prefOf(call.op)?.key === to))
  held(server).answer()
  await until('the later letters', () => server.held.some(({ call }) => prefOf(call.op)?.key === key))
  const later = server.held.find(({ call }) => prefOf(call.op)?.key === key)
  if (!later) throw new Error('Missing the later letters.')
  expect(prefOf(later.call.op)?.value).toEqual({ from: 'Original', text: 'Sent and more' })
  later.answer()
  await until('the original to be saved', () => store.drafts('TST-1').states[old]?.state === 'saved')
  expect(server.held).toHaveLength(1)
  if (latest !== 'Sent and more') store.write('TST-1', next, latest)
  held(server).answer()
  if (latest !== 'Sent and more') {
    await until('the next letter', () => server.held.some(({ call }) => prefOf(call.op)?.key === to))
    held(server).answer()
  }
  await until('the checked removal', () => server.held.length === 1)
  expect(draftOn(server, to)).toBe(latest)
  expect(draftOn(server, key)).toBe('Sent and more')
  held(server).answer()
  await until('the old draft to go', () => !server.drafts.has(key))
  expect(store.drafts('TST-1').drafts[next]).toEqual({ from: 'Sent', text: latest })
})

test('a missing first read of a copied file draft is retried on the next reload', async () => {
  const server = one()
  const store = await open(server)
  const key = 'draft.TST-1.file 1 version 1'
  const to = 'draft.TST-1.file 1 version 2'
  store.write('TST-1', 'file 1 version 1', 'Sent and more', 'Original')
  await until('the first draft', () => store.drafts('TST-1').states['file 1 version 1']?.state === 'saved')
  server.byHand.add('drafts_named')
  expect(store.continueDraft('TST-1', 'file 1 version 1', 'file 1 version 2', 'Sent')).toBe(true)
  await until('the copy to be read back', () => server.held.length === 1)
  server.drafts.delete(to)
  server.byHand.delete('drafts_named')
  held(server).answer()
  await until('the copy to leave the queue', () => store.unsaved().length === 0 && !store.drafts('TST-1').drafts['file 1 version 2'])
  expect(draftOn(server, key)).toBe('Sent and more')
  server.byHand.add('set_draft')
  server.changeDraft(to, 'Sent and more')
  await until('the destination to reload', () => store.drafts('TST-1').drafts['file 1 version 2']?.text === 'Sent and more')
  expect(server.held).toHaveLength(1)
  held(server).answer()
  await until('the confirmed copy to take over', () => !server.drafts.has(key))
  expect(draftOn(server, to)).toBe('Sent and more')
})

test('a late cleanup cannot remove the only copy after the issue moved back', async () => {
  const server = one()
  const key = 'draft.TST-1.comment'
  const to = 'draft.OTH-1.comment'
  server.drafts.set(key, { key, value: { from: '', text: 'Mine' }, at: 1 })
  const store = await open(server)
  server.byHand.add('set_draft')
  await learnsTheNewId(server, store)
  held(server).answer()
  await until('putting the old one away', () => server.held.length === 1)
  expect(draftOn(server, to)).toBe('Mine')
  // The server puts the draft back while the cleanup is on its way.
  server.drafts.delete(to)
  server.answers['view'] = () => pageOf('TST-1')
  server.change('TST-1', {})
  held(server).answer()
  expect(draftOn(server, key)).toBe('Mine')
  await until('the window to catch up', () => !store.hasUnsaved() && store.allDrafts().length === 1)
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Mine')
})

test('two new windows finish an interrupted move without adding a saved title twice', async () => {
  const server = new Listed([row('OTH-1')])
  server.answers['view'] = () => pageOf('OTH-1')
  for (const [key, text] of [['draft.TST-1.title', 'Mine'], ['draft.OTH-1.title', 'Theirs Mine'], ['draft.TST-1.comment', 'Late'], ['draft.OTH-1.comment', 'There']] as const) {
    server.drafts.set(key, { key, value: { from: '', text }, at: 1 })
  }
  server.byHand.add('set_draft')
  const windows = await Promise.all([open(server), open(server)])
  await until('both windows to copy the comment', () => server.held.filter(({ call }) => prefOf(call.op)?.key === 'draft.OTH-1.comment').length === 2)
  expect(server.held.some(({ call }) => prefOf(call.op)?.key === 'draft.TST-1.comment')).toBe(false)
  server.byHand.clear()
  for (const request of [...server.held].reverse()) request.answer()
  await until('both old keys to go', () => server.drafts.size === 2 && windows.every((store) => !store.hasUnsaved()))
  expect(draftOn(server, 'draft.OTH-1.title')).toBe('Theirs Mine')
  expect(draftOn(server, 'draft.OTH-1.comment')).toBe('There\n\nLate')
})

test('moving a late draft respects the destination in the same load', async () => {
  const server = one()
  const store = await open(server)
  await learnsTheNewId(server, store)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  for (const [id, text] of [['TST-1', 'Late'], ['OTH-1', 'Already here']] as const) {
    const key = `draft.${id}.comment`
    server.drafts.set(key, { key, value: { from: '', text }, at: 2 })
  }
  server.comeBack('two')
  await until('the move', () => store.standing().is === 'here' && !server.drafts.has('draft.TST-1.comment'))
  expect(draftOn(server, 'draft.OTH-1.comment')).toBe('Already here\n\nLate')
})

test('a full load rechecks a move that was undone while this window was away', async () => {
  const server = one()
  const store = await open(server)
  const stop = await learnsTheNewId(server, store)
  stop()
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.answers['view'] = () => pageOf('TST-1')
  const key = 'draft.TST-1.comment'
  server.drafts.set(key, { key, value: { from: '', text: 'Back here' }, at: 2 })
  server.comeBack('two')
  await until('back', () => store.standing().is === 'here')
  expect(store.allDrafts()).toMatchObject([{ about: 'TST-1', text: 'Back here' }])
  expect(server.names()).not.toContain('set_draft')
})

test('a move never adds a draft held for other data to the one that came along', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.write('OTH-1', 'comment', 'Other data')
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  const key = 'draft.TST-1.comment'
  server.drafts.set(key, { key, value: { from: '', text: 'Back here' }, at: 2 })
  await until('back', () => store.standing().is === 'here')
  await learnsTheNewId(server, store)
  await until('the backup draft to move', () => draftOn(server, 'draft.OTH-1.comment') === 'Back here')
  expect(JSON.stringify(server.sent)).not.toContain('Other data')
  expect(JSON.stringify(opsOf(store))).toContain('Other data')
})

const replyTo = (answer: string, ask = 7) => ({ owner: { answer: { ask, answer } } })
const rejectReport = { owner: { reject_report: { ask: 7 } } }
const verdict = (pass: boolean, text = pass ? 'It works' : 'Try again') => ({ check: { id: 'TST-1', pass, text } })

const choices: [string, Op, Op][] = [
  ['answer', replyTo('Old'), replyTo('New')],
  ['reject_report', rejectReport, replyTo('New')],
  ['answer', replyTo('Old'), rejectReport],
  ['check', verdict(false), verdict(true)],
  ['end_claim', { owner: { end_claim: { id: 'TST-1', move_to: 1, had: null } } }, { owner: { end_claim: { id: 'TST-1', move_to: 2, had: null } } }],
  ['stuck', { stuck: { id: 'TST-1', why: 'Waiting' } }, { stuck: { id: 'TST-1', why: null } }],
  ['prove', { prove: { id: 'TST-1', line: 1, text: 'Old', attachment: null } }, { prove: { id: 'TST-1', line: 1, text: 'New', attachment: null } }],
  ['relate', { relate: { from: 'TST-1', kind: 'related', to: 'TST-2' } }, { unrelate: { from: 'TST-2', kind: 'related', to: 'TST-1' } }],
  ['rename_crew', { owner: { rename_crew: { id: 1, name: 'agent-a' } } }, { owner: { rename_crew: { id: 1, name: 'agent-b' } } }],
  ['call_owner', { owner: { call_owner: { name: 'A' } } }, { owner: { call_owner: { name: null } } }],
  ['set_waits_for_me', { owner: { set_waits_for_me: { limit: 6 } } }, { owner: { set_waits_for_me: { limit: null } } }],
  ['set_second_backup_folder', { owner: { set_second_backup_folder: { folder: 'one', from: null } } }, { owner: { set_second_backup_folder: { folder: null, from: 'one' } } }],
  ['change_hooks', { window: { change_hooks: { place: 'one', does: 'add', seen: 'a' } } }, { window: { change_hooks: { place: 'one', does: 'take_away', seen: 'b' } } }],
]

test.each(choices)('a refused %s cannot go over a later choice (%#)', async (name, old, next) => {
  const server = one()
  const store = await open(server)
  server.byHand.add(name)
  const refused = outcome(store.call(old))
  held(server).refuse(400, 'Try again.')
  await refused
  const [before] = store.unsaved()
  expect(before?.needsYou).toBe(true)
  store.call(next).catch(() => undefined)
  before?.again()
  expect(store.unsaved().map(({ op }) => op)).toEqual([next])
  expect(store.unshown().map(({ op }) => op)).toEqual([next])
})

test('a lost reply holds the next answer back, and only the last waiting answer goes', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('answer')
  server.answers['answer'] = () => null
  const first = store.call(replyTo('First'))
  const id = held(server).call.request_id
  let called = false
  const middle = outcome(store.send(replyTo('Middle'), () => { called = true }).answer)
  const last = store.call(replyTo('Last'))
  expect(server.held).toHaveLength(1)
  expect(await middle).toBeInstanceOf(Lost)
  expect(store.unsaved().map(({ op }) => op)).toEqual([replyTo('Last')])
  held(server).lose({ done: true })
  await until('the same request', () => server.held.length > 0)
  expect(held(server).call.request_id).toBe(id)
  expect(server.held).toHaveLength(1)
  held(server).answer()
  await first
  expect(held(server).call.op).toEqual(replyTo('Last'))
  held(server).answer()
  await last
  expect(called).toBe(false)
})

test('a late no to a replaced check is never shown, even while closing', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('check')
  const first = outcome(store.call(verdict(false)))
  const last = store.call(verdict(true))
  expect(store.leave()).toBe('saving')
  expect(server.held).toHaveLength(1)
  held(server).refuse(409, 'The claim changed.', { field: 'status', what: 'TST-1', now: 2 })
  await first
  expect(store.unshown().map(({ op }) => op)).toEqual([verdict(true)])
  held(server).answer('done')
  await last
  expect(store.leave('ask')).toBe('done')
})

test('Undo cannot bring a refused answer back over a saved one', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('answer')
  const first = outcome(store.call(replyTo('Old')))
  held(server).refuse(400, 'Try again.')
  await first
  const undo = store.unsaved()[0]?.drop()
  const last = store.call(replyTo('New'))
  held(server).answer(null)
  await last
  await until('the new answer to leave the list', () => store.unsaved().length === 0)
  expect(undo?.()).toBe(words.newerChoice)
  expect(store.unsaved()).toEqual([])
})

test('other questions, comments and proof without a line are independent', async () => {
  const server = one()
  const store = await open(server)
  for (const name of ['answer', 'comment', 'prove']) server.byHand.add(name)
  for (const text of ['A', 'B']) {
    store.call(replyTo(text, text === 'A' ? 7 : 8)).catch(() => undefined)
    store.call({ comment: { id: 'TST-1', body: text } }).catch(() => undefined)
    store.call({ prove: { id: 'TST-1', line: null, text, attachment: null } }).catch(() => undefined)
  }
  expect(server.held).toHaveLength(6)
  expect(store.unsaved()).toHaveLength(6)
})

test.each([replyTo('Yes'), rejectReport])('the answer stays until the questions come back, even across an earlier load (%#)', async (op) => {
  const server = one()
  const store = await open(server)
  server.answers = { answer: () => null, reject_report: () => null, ask_list: () => 'before' }
  store.watch('ask_list', { parts: ['asks'] })
  await until('the questions', () => store.answered('ask_list').answer === 'before')
  server.byHand.add('ask_list')
  server.changePart('asks', {})
  await until('the earlier load', () => server.held.length > 0)
  await store.call(op)
  expect(store.unsaved()).toMatchObject([{ op, state: 'said', needsYou: false, canDrop: false }])
  expect(store.unshown()).toEqual([])
  expect(store.leave()).toBe('done')
  store.unsaved()[0]?.again()
  held(server).answer('still before')
  await until('the next load', () => server.held.length > 0)
  expect(store.unsaved()).toMatchObject([{ op, state: 'said' }])
  held(server).answer('after')
  await until('what was saved', () => store.answered('ask_list').answer === 'after')
  expect(store.unsaved()).toEqual([])
})

test.each([verdict(false), { comment: { id: 'TST-1', body: 'Words' } }])('a saved check or comment waits for the issue, even after a lost load (%#)', async (op) => {
  const server = one()
  const store = await open(server)
  const view = { view: { id: 'TST-1' } }
  server.answers = { view: () => ({ id: 'TST-1', title: 'Before' }), check: () => 'sent_back', comment: () => 1 }
  store.watch(view, { issues: ['TST-1'] })
  await until('the issue', () => !!store.answered(view).answer)
  server.byHand.add('view')
  await store.call(op)
  expect(store.unsaved()).toMatchObject([{ op, state: 'said', needsYou: false }])
  expect(store.hasUnsaved()).toBe(false)
  expect(store.leave('last')).toBe('done')
  expect(store.allDrafts()).toEqual([])
  held(server).lose()
  await until('another load', () => server.held.length > 0)
  held(server).answer({ id: 'TST-1', title: 'After' })
  await until('the saved change', () => store.unsaved().length === 0)
  expect(store.answered(view).answer).toMatchObject({ title: 'After' })
})

test('keeping theirs puts away my answer even when the store joined both drafts', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server, { typing: 60_000 })
  const asked = await asksAboutTheTitle(server, store)
  const said = putAwayIn(store)
  server.byHand.add('set_draft')
  store.saveDrafts()
  held(server).refuse(409, 'Another draft.', { draft: 'draft.TST-1.title', now: { from: 'As it was', text: 'Theirs' } })
  await until('both texts', () => store.drafts('TST-1').drafts['title']?.text === 'Theirs Mine')
  asked.answer('theirs', 'Theirs')
  expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'shown')).toBeUndefined()
  expect(said).toMatchObject([{ text: 'Mine' }])
})

test('a saved comment leaves the list when the window can never load again', async () => {
  const server = one()
  const store = await open(server)
  server.answers['comment'] = () => 1
  server.byHand.add('rows')
  await store.call({ comment: { id: 'TST-1', body: 'Words' } })
  expect(store.unsaved()[0]?.state).toBe('said')
  server.isOver = true
  server.goAway()
  server.isGone = false
  await until('the window to notice', () => store.standing().is === 'over')
  expect(store.unsaved()).toEqual([])
})

test('a title the owner typed by hand stays even if it has both answers in it', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  const asked = await asksAboutTheTitle(server, store)
  store.write('TST-1', 'title', 'Theirs Mine', 'Theirs')
  asked.answer('theirs', 'Theirs')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs', text: 'Theirs Mine' })
})

test('a late refusal of a preference never comes back over the next setting', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_pref')
  store.setPref('list.height', 'first')
  store.setPref('list.height', 'last')
  held(server).refuse(400, 'Try again.')
  await until('the last choice', () => server.names().filter((name) => name === 'set_pref').length === 2)
  held(server).answer()
  await until('the last setting', () => store.pref('list.height') === 'last')
  expect(store.unsaved().some(({ needsYou }) => needsYou)).toBe(false)
})

test.each([
  ['backups', { owner: { set_second_backup_folder: { folder: null, from: 'one' } } }],
  ['crew', { window: { change_hooks: { place: 'one', does: 'add', seen: 'a' } } }],
  ['brain', { learn: { kind: 'rule', text: 'Once', source: null, project: null } }],
  ['usage', { window: { count_tokens: { on: true } } }],
] as const)('a saved choice or rule stays while a screen reloads %s', async (part, op) => {
  const server = one()
  const store = await open(server)
  server.answers = { search: () => [], set_second_backup_folder: () => null, change_hooks: () => null, learn: () => 1, count_tokens: () => null }
  const search = { search: { words: 'one', limit: 1 } }
  store.watch(search, { parts: [part] })
  await until('the first list', () => !!store.answered(search).answer)
  server.byHand.add('search')
  await store.call(op)
  expect(store.unsaved()).toMatchObject([{ op, state: 'said' }])
  held(server).answer([])
  await until('the new list', () => store.unsaved().length === 0)
})

test('new words for a line of the shared brain have it asked for again at once, and not first when the change is told', async () => {
  const server = one()
  const store = await open(server)
  server.answers = { brain: () => ({ lines: [], more: false }), edit: () => [1] }
  const brain = { window: { brain: { project: 1, before: null, limit: 10 } } }
  store.watch(brain, { parts: ['brain'] })
  await until('the lines', () => !!store.answered(brain).answer)
  await store.edit([{ what: { fact: 7 }, changes: [{ field: 'text', from: 'Old.', to: 'New.' }] }])
  await until('the lines once more', () => server.names().filter((name) => name === 'brain').length === 2)
})

test('Undo cannot bring a refused setting back after the last choice loaded', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_pref')
  store.setPref('list.height', 'first')
  held(server).refuse(400, 'Try again.')
  await until('the refusal', () => store.unsaved()[0]?.needsYou === true)
  const undo = store.unsaved()[0]?.drop()
  server.byHand.clear()
  store.setPref('list.height', 'last')
  await until('the last setting', () => !store.hasUnsaved() && store.pref('list.height') === 'last')
  expect(undo?.()).toBe(words.newerChoice)
  expect(store.pref('list.height')).toBe('last')
})

test('a saved answer waits for the issue that shows the question, even without an open question list', async () => {
  const server = one()
  const store = await open(server)
  const view = { view: { id: 'TST-1' } }
  server.answers = { answer: () => null, view: () => ({ id: 'TST-1', asks: [{ id: 7, answer: null }] }) }
  store.watch(view, { issues: ['TST-1'] })
  await until('the issue', () => !!store.answered(view).answer)
  server.byHand.add('view')
  await store.call(replyTo('Yes'))
  expect(server.held.map(({ name }) => name)).toEqual(['view'])
  expect(store.unsaved()).toMatchObject([{ op: replyTo('Yes'), state: 'said' }])
  held(server).answer({ id: 'TST-1', asks: [{ id: 7, answer: 'Yes' }] })
  await until('the answer to load', () => store.unsaved().length === 0)
  expect(store.answered(view).answer).toMatchObject({ asks: [{ id: 7, answer: 'Yes' }] })
})

test('keeping theirs leaves later words even when two different pairs of titles join to the same text', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  const asked = await asksAboutTheTitle(server, store)
  store.write('TST-1', 'title', 'after Mine', 'Theirs')
  server.byHand.add('set_draft')
  store.saveDrafts()
  held(server).refuse(409, 'Another draft.', { draft: 'draft.TST-1.title', now: { from: 'As it was', text: 'Theirs' } })
  await until('the joined title', () => store.drafts('TST-1').drafts['title']?.text === 'Theirs after Mine')
  // The issue changed again while the question was open. Only "Mine" was in question.
  asked.answer('theirs', 'Theirs after')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs after', text: 'Theirs after Mine' })
})

test.each(['typed', 'typed with priority', 'edit'])('saving a title after a refusal leaves the blockers and other fields to retry (%s)', async (how) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit_issue')
  const ties = { id: 'TST-1', blocked_by: ['TST-2'], not_blocked_by: [] }
  const rest = how === 'typed with priority' ? [{ field: 'priority' as const, from: 0, to: 2 }] : []
  const first = outcome(store.call({ edit_issue: { ...ties, changes: [{ field: 'title', from: 'The issue TST-1', to: 'First' }, ...rest] } }))
  held(server).refuse(400, 'Try again.')
  await first
  const refused = store.unsaved()[0]
  if (how === 'edit') await store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Second'))
  else {
    store.write('TST-1', 'title', 'Second', 'The issue TST-1')
    await store.saveField({ issue: 'TST-1' }, 'title', 'typed')
  }
  expect(server.rows.get('TST-1')?.title).toBe('Second')
  expect(store.unsaved()[0]?.op).toEqual({ edit_issue: { ...ties, changes: rest } })
  refused?.again()
  expect(held(server).call.op).toEqual({ edit_issue: { ...ties, changes: rest } })
})

test('saving only the blockers cannot put away the draft of a refused combined title', async () => {
  const server = one()
  const store = await open(server)
  const key = 'draft.TST-1.title'
  store.write('TST-1', 'title', 'Mine', 'Before')
  await until('the draft', () => draftOn(server, key) === 'Mine')
  server.byHand.add('edit_issue')
  const ties = { id: 'TST-1', blocked_by: ['TST-2'], not_blocked_by: [] }
  const first = outcome(store.call({ edit_issue: { ...ties, changes: [{ field: 'title', from: 'Before', to: 'Mine' }] } }))
  held(server).refuse(409, 'The title changed.', { field: 'title', now: 'The issue TST-1', what: 'TST-1' })
  await first
  store.unsaved()[0]?.answer('both')
  const later = store.edit(edit('TST-1', 'title', 'The issue TST-1 Mine', 'Second'))
  held(server).refuse(400, 'Shorten the title.')
  await later
  store.unsaved()[0]?.again()
  expect(held(server).call.op).toEqual({ edit_issue: { ...ties, changes: [] } })
  held(server).answer([])
  await until('the retry to finish', () => !store.hasUnsaved())
  expect(draftOn(server, key)).toBe('Mine')
})

test('Undo cannot bring a refused title and its blockers back over a later saved title', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit_issue')
  const first = outcome(store.call({ edit_issue: {
    id: 'TST-1', blocked_by: ['TST-2'], not_blocked_by: [], changes: [{ field: 'title', from: 'The issue TST-1', to: 'First' }],
  } }))
  held(server).refuse(400, 'Try again.')
  await first
  const undo = store.unsaved()[0]?.drop()
  await store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Second'))
  await until('the saved title', () => store.valueNow({ issue: 'TST-1' }, 'title') === 'Second')
  expect(undo?.()).toBe(words.newerChoice)
  expect(store.unsaved()).toEqual([])
})

const opsOf = (store: Store) => store.unsaved().map(({ op }) => op)
const change = (field: Field, from: JsonValue, to: JsonValue, id = 'TST-1'): Op => ({ edit: edit(id, field, from, to) })
const lists: [string, Field, JsonValue, JsonValue, JsonValue][] = [
  ['labels', 'labels', null, { add: [1], remove: [] }, { add: [2], remove: [] }],
  ['owners', 'owners', null, { add: ['agent-a'], remove: [] }, { add: ['agent-b'], remove: [] }],
  ['done_means', 'done_means', [], [{ text: 'A line that took me ten minutes to write' }], [{ text: 'Another line' }]],
]
test.each(lists)('a refused change to %s survives another change to the list', async (_, field, from, first, second) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const refused = outcome(store.call(change(field, from, first)))
  held(server).refuse(400, 'Try again.')
  await refused
  expect(opsOf(store)).toEqual([change(field, from, first)])
  const saved = store.call(change(field, from, second))
  held(server).answer([1])
  await saved
  await until('all to load', () => !store.hasUnsaved() || store.unsaved().some(({ needsYou }) => needsYou))
  if (field === 'done_means') expect(store.drafts('TST-1').drafts[field]?.text).toBe('A line that took me ten minutes to write')
  else expect(opsOf(store)).toContainEqual(change(field, from, first))
})

test('Undo gives back a refused label after another label was saved', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const refused = outcome(store.call(change('labels', null, { add: [1], remove: [] })))
  held(server).refuse(400, 'Try again.')
  await refused
  const undo = store.unsaved()[0]?.drop()
  const saved = store.call(change('labels', null, { add: [2], remove: [] }))
  held(server).answer([1])
  await saved
  await until('all to load', () => !store.hasUnsaved())
  expect(undo?.()).toBeUndefined()
})

test('when the page is thrown away, only the last answer goes out at closing', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('answer')
  store.call(replyTo('First')).catch(() => undefined)
  store.call(replyTo('Last')).catch(() => undefined)
  store.close()
  const sent = server.sent.map(({ op }) => op).filter((op) => typeof op === 'object' && 'owner' in op)
  expect(sent).toEqual([replyTo('First'), replyTo('Last')])
})

async function hidden(op: [Op, Op], name: string) {
  const server = one()
  const store = await open(server)
  server.byHand.add(name)
  const first = outcome(store.call(op[0]))
  store.call(op[1]).catch(() => undefined)
  server.goAway()
  await until('it to be away', () => store.standing().is === 'away')
  return { server, store, first }
}

test('dropping the waiting answer while away reveals the earlier one', async () => {
  const { store } = await hidden([replyTo('First'), replyTo('Last')], 'answer')
  for (const one of store.unsaved()) one.drop()
  expect(opsOf(store)).toEqual([replyTo('First')])
  store.unsaved()[0]?.drop()
  expect(store.leave()).toBe('done')
})

test('an older check that is refused after the newer one was let go is said', async () => {
  const { server, store, first } = await hidden([verdict(false, 'A long reason that I typed'), verdict(true)], 'check')
  for (const one of store.unsaved()) if (same(one.op, verdict(true))) one.drop()
  server.comeBack()
  await until('it to go again', () => server.held.length > 0)
  held(server).refuse(400, 'TST-1 isn’t waiting for a check.')
  await first
  expect(opsOf(store)).toEqual([verdict(false, 'A long reason that I typed')])
})

test('other data: an older answer whose newer one was let go is still in the list', async () => {
  const { server, store } = await hidden([replyTo('First'), replyTo('Last')], 'answer')
  for (const one of store.unsaved()) if (same(one.op, replyTo('Last'))) one.drop()
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  await until('it to be back', () => store.standing().is === 'here')
  expect(opsOf(store)).toEqual([replyTo('First')])
})

test('the older one was let go of with the newer one: Undo brings the newer one back', async () => {
  const { server, store } = await hidden([replyTo('First'), replyTo('Last')], 'answer')
  const undo = store.unsaved().find(({ op }) => same(op, replyTo('Last')))?.drop()
  expect(undo?.()).toBeUndefined()
  server.comeBack()
  await until('the first', () => server.held.length > 0)
  held(server).answer(null)
  await until('the last', () => server.held.some(({ call }) => same(call.op, replyTo('Last'))))
})

test('Undo of an older answer when the newer one was let go too', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('answer')
  const drops: (() => string | undefined)[] = []
  for (const text of ['A long answer', 'Short']) {
    const no = outcome(store.call(replyTo(text)))
    held(server).refuse(400, 'Try again.')
    await no
    for (const one of store.unsaved()) drops.push(one.drop())
  }
  expect(drops[0]?.()).toBeUndefined()
  expect(opsOf(store)).toEqual([replyTo('A long answer')])
})

test('Undo of an older title when the newer one was let go too', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const drops: (() => string | undefined)[] = []
  for (const text of ['A long title', 'Short']) {
    const no = outcome(store.call(change('title', 'The issue TST-1', text)))
    held(server).refuse(400, 'Try again.')
    await no
    for (const one of store.unsaved()) drops.push(one.drop())
  }
  expect(drops[0]?.()).toBeUndefined()
})

test('Undo of an edit of two fields stops the whole edit if one changed since', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const both: Op = { edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: 'The issue TST-1', to: 'Mine' }, { field: 'description', from: '', to: 'Twenty lines' }] }] }
  const no = outcome(store.call(both))
  held(server).refuse(400, 'Try again.')
  await no
  const undo = store.unsaved()[0]?.drop()
  server.byHand.clear()
  await store.call(change('title', 'The issue TST-1', 'Newer'))
  await until('all to load', () => !store.hasUnsaved())
  expect(undo?.()).toBe(words.newerChoice)
  expect(opsOf(store)).toEqual([])
})

test('over: an answer that waited behind one that was sent says that the first may be saved', async () => {
  const { server, store } = await hidden([replyTo('First'), replyTo('Last')], 'answer')
  server.isOver = true
  server.comeBack()
  await until('it to be over', () => store.standing().is === 'over')
  expect(store.unsaved().map(({ says }) => says)).toEqual([words.overOlder])
})

test('a fault of the question list doesn’t retire a saved answer', async () => {
  const server = one()
  const store = await open(server, { first: 40, longest: 60 })
  server.answers = { answer: () => null, ask_list: () => 'open' }
  store.watch('ask_list', { parts: ['asks'] })
  await until('the questions', () => store.answered('ask_list').answer === 'open')
  server.byHand.add('ask_list')
  await store.call(replyTo('Yes'))
  await until('the load', () => server.held.length > 0)
  held(server).refuse(500, 'A fault.')
  await until('the fault', () => store.answered('ask_list').problem !== undefined)
  expect(store.answered('ask_list').answer).toBe('open')
  expect(store.unsaved()).toMatchObject([{ state: 'said' }])
  server.change('TST-2', { priority: 2 })
  await until('an unrelated load', () => store.row('TST-2')?.priority === 2)
  expect(store.unsaved()).toMatchObject([{ state: 'said' }])
  await until('the retry', () => server.held.length > 0)
  held(server).answer('answered')
  await until('the answer to load', () => store.answered('ask_list').answer === 'answered')
  expect(store.unsaved()).toEqual([])
})

test('a failed question list holds the answer until unwatched, without holding an unrelated comment', async () => {
  const server = one()
  const store = await open(server, { first: 60_000, longest: 60_000 })
  server.answers = { answer: () => null, ask_list: () => [], comment: () => 1 }
  const stop = store.watch('ask_list', { parts: ['asks'] })
  await until('the questions', () => !!store.answered('ask_list').answer)
  server.byHand.add('ask_list')
  await store.call(replyTo('Yes'))
  await until('the load', () => server.held.length > 0)
  held(server).refuse(500, 'A fault.')
  await until('the fault', () => store.answered('ask_list').problem !== undefined)
  await store.call({ comment: { id: 'TST-1', body: 'Words' } })
  await until('the comment to load', () => store.unsaved().length === 1)
  expect(opsOf(store)).toEqual([replyTo('Yes')])
  stop()
  await until('the saved answer to leave', () => store.unsaved().length === 0)
})

test('a saved answer stays through an outage and leaves after the list loads', async () => {
  const server = one()
  const store = await open(server)
  server.answers = { answer: () => null, ask_list: () => 'open' }
  store.watch('ask_list', { parts: ['asks'] })
  await until('the questions', () => store.answered('ask_list').answer === 'open')
  server.byHand.add('ask_list')
  await store.call(replyTo('Yes'))
  server.goAway()
  await until('it to be away', () => store.standing().is === 'away')
  const away = store.unsaved().map(({ state, says }) => [state, says])
  server.answers['ask_list'] = () => 'answered'
  server.byHand.clear()
  server.comeBack()
  await until('it to be back', () => store.standing().is === 'here')
  expect([away, store.unsaved(), store.answered('ask_list').answer, store.leave()]).toEqual([[['said', 'Saved']], [], 'answered', 'done'])
})

test('a proof typed for line 2 survives a proof for what is line 2 by now', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('prove')
  const proof = (text: string): Op => ({ prove: { id: 'TST-1', line: 2, text, attachment: null } })
  const no = outcome(store.call(proof('Ten lines about the first line 2')))
  held(server).refuse(400, 'TST-1 has 1 line.')
  await no
  server.change('TST-1', {})
  store.call(proof('About another line')).catch(() => undefined)
  expect(store.drafts('TST-1').drafts['prove']?.text).toBe('Ten lines about the first line 2')
})

test('blockers put on and taken off go one after the other', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit_issue')
  const ties = (blocked_by: string[], not_blocked_by: string[]): Op => ({ edit_issue: { id: 'TST-1', changes: [], blocked_by, not_blocked_by } })
  store.call(ties(['TST-2'], [])).catch(() => undefined)
  store.call(ties([], ['TST-2'])).catch(() => undefined)
  expect(server.held).toHaveLength(1)
})

test('a check without a text and one with it', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('check')
  const first = outcome(store.call(verdict(false, 'A long reason')))
  held(server).refuse(400, 'Try again.')
  await first
  const second = outcome(store.call(verdict(true, '')))
  held(server).refuse(400, 'Say what you found.')
  await second
  expect(store.drafts('TST-1').drafts['check']?.text).toBe('A long reason')
})

test.each([1, 2])('taking an earlier title along leaves the displaced words in a notice after %i tries', async (tries) => {
  const server = one()
  const store = await open(server)
  const notices = putAwayIn(store)
  server.byHand.add('edit')
  store.call(change('title', 'The issue TST-1', 'Older')).catch(() => undefined)
  server.goAway()
  await until('it to be away', () => store.standing().is === 'away')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  await until('it to be back', () => store.standing().is === 'here')
  const no = outcome(store.call(change('title', 'The issue TST-1', 'Newer, and long')))
  held(server).refuse(400, 'Try again.')
  await no
  expect(opsOf(store)).toHaveLength(2)
  const older = () => store.unsaved().find(({ op }) => JSON.stringify(op).includes('Older'))
  older()?.again()
  if (tries === 2) {
    held(server).refuse(400, 'Try again.')
    await until('the second refusal', () => older()?.state === 'refused')
    older()?.again()
  }
  held(server).answer([1])
  await until('the older edit to save', () => !JSON.stringify(opsOf(store)).includes('Older'))
  expect(store.unsaved()).toEqual([])
  expect(notices).toMatchObject([{ text: 'Newer, and long' }])
  notices[0]?.undo()
  await until('the refused words to come back', () => store.drafts('TST-1').drafts['title']?.text === 'Newer, and long')
})

test('a question about a label stays open when another label is saved', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const no = outcome(store.call(change('labels', null, { add: [1], remove: [] })))
  held(server).refuse(409, 'Another one by now.', { what: 'TST-1', field: 'labels', now: [3], changed: { issue: 'TST-1' } })
  await no
  expect(store.unsaved()).toMatchObject([{ state: 'changed' }])
  store.call(change('labels', null, { add: [2], remove: [] })).catch(() => undefined)
  expect(store.unsaved().some(({ state }) => state === 'changed')).toBe(true)
})

test('saving an older list of lines again never wipes a line that was saved since, and its words are kept', async () => {
  const server = one()
  const store = await open(server)
  let lines: JsonValue[] = []
  server.answers = { view: () => ({ id: 'TST-1', title: 'x', done_means: lines }), whoami: () => 'owner' }
  server.byHand.add('edit')
  const no = outcome(store.call(change('done_means', [], [{ text: 'First line' }])))
  held(server).refuse(400, 'Try again.')
  await no
  const old = store.unsaved()[0]
  const saved = store.call(change('done_means', [], [{ text: 'Second line' }]))
  lines = [{ id: 1, text: 'Second line', met_at: null, proof: null, by: null, attachment: null, gone_file: null }]
  held(server).answer([1])
  await saved
  old?.again()
  await store.call('whoami')
  const last = server.sent.map(({ op }) => op).filter((op) => typeof op === 'object' && 'edit' in op).at(-1)
  expect(JSON.stringify((last as { edit: Edit[] }).edit[0]?.changes[0]?.to)).toContain('Second line')
  expect(JSON.stringify([opsOf(store), store.allDrafts()])).toContain('First line')
})

test.each(['title', 'description', 'body', 'done_means'] as const)('an open question about %s stays when another edit is saved', async (field) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const what: Edit['what'] = field === 'body' ? { comment: 1 } : { issue: 'TST-1' }
  const value = (text: string) => field === 'done_means' ? [{ text }] : text
  const send = (from: string, to: string) => store.edit([{ what, changes: [{ field, from: value(from), to: value(to) }] }])
  const no = outcome(send('Before', 'Mine'))
  held(server).refuse(409, 'Changed.', { field, now: value('Theirs'), changed: what })
  await no
  const second = send('Theirs', 'Newer')
  expect(store.unsaved()[0]?.both?.mine).toEqual(value('Mine'))
  held(server).answer([1])
  await second
  expect(store.unsaved()[0]?.both?.mine).toEqual(value('Mine'))
})

test.each(['before', 'after', 'after a fault'])('a title replaced %s can be recovered from its notice', async (when) => {
  const server = one()
  const store = await open(server)
  const said = putAwayIn(store)
  server.byHand.add('edit')
  const first = outcome(store.call(change('title', 'Before', 'Long title')))
  if (when === 'before') store.call(change('title', 'Long title', 'Short')).catch(() => undefined)
  held(server).refuse(when === 'after a fault' ? 500 : 400, 'Try again.')
  await first
  if (when !== 'before') store.call(change('title', 'Before', 'Short')).catch(() => undefined)
  expect(said).toMatchObject([{ text: 'Long title' }])
  said[0]?.undo()
  await until('the title to come back', () => store.drafts('TST-1').drafts['title']?.text === 'Long title')
})

test('the remaining edit no longer says that a replaced priority changed', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const first = outcome(store.edit([{ what: { issue: 'TST-1' }, changes: [
    { field: 'priority', from: 1, to: 2 }, { field: 'description', from: '', to: 'Details' },
  ] }]))
  held(server).refuse(409, 'Another priority.', { field: 'priority', what: 'TST-1', now: 0 })
  await first
  store.call(change('priority', 0, 3)).catch(() => undefined)
  expect(store.unsaved()[0]?.state).toBe('refused')
  expect(store.unsaved()[0]?.says).not.toBe('Another priority.')
})

test.each(['move', 'other window'])('keeping a third title leaves only the other draft (%s)', async (how) => {
  const server = one()
  const key = 'draft.OTH-1.title'
  if (how === 'move') server.drafts.set(key, { key, value: { from: '', text: 'Another draft' }, at: 1 })
  const store = await open(server, { typing: 60_000 })
  const said = putAwayIn(store)
  const asked = await asksAboutTheTitle(server, store)
  if (how === 'move') await learnsTheNewId(server, store)
  else {
    server.byHand.add('set_draft')
    store.saveDrafts()
    held(server).refuse(409, 'A draft.', { draft: 'draft.TST-1.title', now: { from: '', text: 'Another draft' } })
  }
  await until('the join', () => store.drafts('TST-1').drafts['title']?.text === 'Another draft Mine')
  asked.answer('theirs', 'Theirs')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs', text: 'Another draft' })
  expect(said).toMatchObject([{ text: 'Mine' }])
})

test('an expired answer that gave way has no notice and a saved answer cannot be sent again', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('answer')
  const first = outcome(store.call(replyTo('First')))
  const latest = store.call(replyTo('Last'))
  held(server).refuse(409, 'Saved last week.', { done: true })
  await first
  expect(store.takeDone()).toEqual([])
  server.answers['ask_list'] = () => []
  store.watch('ask_list', { parts: ['asks'] })
  await until('the list', () => !!store.answered('ask_list').answer)
  server.byHand.add('ask_list')
  held(server).answer(null)
  await latest
  expect(store.unsaved()[0]?.state).toBe('said')
  store.unsaved()[0]?.again()
  expect(server.names().filter((name) => name === 'answer')).toHaveLength(2)
})

test('a backup holds only the last answer, even when it is let go', async () => {
  const { server, store } = await hidden([replyTo('First'), replyTo('Last')], 'answer')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  await until('the backup', () => store.standing().is === 'here')
  expect(opsOf(store)).toEqual([replyTo('Last')])
  store.unsaved()[0]?.drop()
  expect(store.leave()).toBe('done')
})

test('a retry cannot put a field back while waiting for the list of files', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const first = outcome(store.edit([{ what: { issue: 'TST-1' }, changes: [
    { field: 'priority', from: 0, to: 2 }, { field: 'touches', from: [], to: ['a.rs'] },
  ] }]))
  held(server).refuse(400, 'Try again.')
  await first
  server.byHand.add('view')
  store.unsaved()[0]?.again()
  const read = held(server)
  const next = store.call(change('priority', 0, 3))
  read.answer({ id: 'TST-1', touches: [] })
  held(server).answer([2])
  await next
  await until('the newer priority', () => !store.unsaved().some(({ needsYou }) => !needsYou))
  expect(server.names().filter((name) => name === 'edit')).toHaveLength(2)
  expect(opsOf(store)).toEqual([change('touches', [], ['a.rs'])])
})

test('a lost question list still retires the answer if the last watcher left', async () => {
  const server = one()
  const store = await open(server)
  server.answers = { answer: () => null, ask_list: () => [] }
  const stop = store.watch('ask_list', { parts: ['asks'] })
  await until('the questions', () => !!store.answered('ask_list').answer)
  server.byHand.add('ask_list')
  await store.call(replyTo('Yes'))
  await until('the load', () => server.held.length > 0)
  stop()
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.comeBack()
  await until('back', () => store.standing().is === 'here')
  expect(store.unsaved()).toEqual([])
})

test('identical words in other data were never joined here', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  const asked = await asksAboutTheTitle(server, store)
  const key = 'draft.TST-1.title'
  const other = await open(server)
  other.write('TST-1', 'title', 'Theirs')
  other.saveDrafts()
  store.saveDrafts()
  await until('the joined draft', () => draftOn(server, key) === 'Theirs Mine' && store.allDrafts()[0]?.at !== null)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  server.drafts.set(key, { key, value: { from: '', text: 'Theirs Mine' }, at: 1 })
  await until('back', () => store.standing().is === 'here')
  asked.answer('theirs', 'Theirs')
  expect(store.drafts('TST-1').drafts['title']?.text).toBe('Theirs Mine')
})

test('a late yes after the key expires never asks for the moved issue again', async () => {
  const server = one()
  const store = await open(server)
  await learnsTheNewId(server, store)
  server.byHand.add('check')
  const check = outcome(store.call(verdict(true)))
  const sent = held(server)
  server.isOver = true
  server.cut()
  await until('the key to expire', () => store.standing().is === 'over')
  await check
  const before = server.names().length
  sent.answer('done')
  await outcome(store.call('whoami'))
  expect(server.names()).toHaveLength(before)
})

test.each(['Other', 'Theirs'])('a draft arriving under the old ID joins after mine and stays only if different from the title (%s)', async (late) => {
  const server = one()
  const store = await open(server)
  const notices = putAwayIn(store)
  const asked = await asksAboutTheTitle(server, store)
  store.saveDrafts()
  await until('my draft', () => draftOn(server, 'draft.TST-1.title') === 'Mine')
  await learnsTheNewId(server, store)
  await until('my draft to move', () => draftOn(server, 'draft.OTH-1.title') === 'Mine' && !server.drafts.has('draft.TST-1.title'))
  await store.call({ window: { set_draft: { key: 'draft.TST-1.title', there: null, value: { from: '', text: late } } } })
  await until('the late draft to move', () => draftOn(server, 'draft.OTH-1.title') === `Mine ${late}` && !server.drafts.has('draft.TST-1.title'))
  asked.answer('theirs', 'Theirs')
  expect(store.drafts('OTH-1').drafts['title']?.text).toBe(late === 'Theirs' ? undefined : late)
  expect(notices).toMatchObject([{ text: 'Mine' }])
})

const withWords: [string, Op, Op][] = [
  ['check', verdict(false, 'My reason'), verdict(true, '')],
  ['prove', { prove: { id: 'TST-1', line: 1, text: 'My reason', attachment: null } },
    { prove: { id: 'TST-1', line: 1, text: 'Later proof', attachment: null } }],
]

for (const [name, old, last] of withWords) {
  test.each(['backup', 'new key', 'Undo', 'Undo after backup'])('the words of a replaced ' + name + ' stay as a draft (%s)', async (how) => {
    const { store, server, first } = await hidden([old, last], name)
    const undo = how.startsWith('Undo') ? store.unsaved().find(({ op }) => same(op, last))?.drop() : undefined
    if (how === 'Undo') {
      server.comeBack()
      await until('the first to go again', () => server.held.length > 0)
      held(server).refuse(400, 'Try again.')
      await first
    } else if (how === 'new key') {
      server.isOver = true
      server.comeBack()
      await until('the key to expire', () => store.standing().is === 'over')
    } else {
      server.comeBack('two', { rows: [row('TST-1')], at: 1 })
      await until('the backup', () => store.standing().is === 'here')
    }
    expect(undo?.()).toBeUndefined()
    store.saveDrafts()
    if (how === 'backup' || how === 'Undo after backup') {
      expect(store.drafts('TST-1').drafts[name]).toBeUndefined()
      expect(opsOf(store).map(prefOf)).toContainEqual({ key: `draft.TST-1.${name}`, value: { from: '', text: 'My reason' }, there: null })
      expect(server.names()).not.toContain('set_draft')
      return
    }
    expect(store.drafts('TST-1').drafts[name]?.text).toBe('My reason')
    if (how !== 'Undo') {
      expect(server.names()).not.toContain('set_draft')
      expect(store.drafts('TST-1').states[name]?.state).toBe('only_here')
    }
  })
}

test.each(['backup', 'new key'])('Undo after a restart holds the restored answer (%s)', async (how) => {
  const { store, server } = await hidden([replyTo('First'), replyTo('Last')], 'answer')
  const undo = store.unsaved()[0]?.drop()
  if (how === 'new key') {
    server.isOver = true
    server.comeBack()
    await until('the key to expire', () => store.standing().is === 'over')
  } else {
    server.comeBack('two', { rows: [row('TST-1')], at: 1 })
    await until('the backup', () => store.standing().is === 'here')
  }
  expect(undo?.()).toBeUndefined()
  expect(server.names().filter((name) => name === 'answer')).toHaveLength(1)
  expect(store.unsaved()).toMatchObject([{ op: replyTo('Last'), needsYou: true, says: how === 'new key' ? words.overOlder : words.otherData }])
})

test('a refusal about the title no longer describes the remaining description', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const first = outcome(store.edit([{ what: { issue: 'TST-1' }, changes: [
    { field: 'title', from: 'Before', to: 'Too long' }, { field: 'description', from: '', to: 'Details' },
  ] }]))
  held(server).refuse(400, 'A title has 1 to 200 characters.')
  await first
  store.call(change('title', 'Before', 'Short')).catch(() => undefined)
  expect(store.unsaved()[0]).toMatchObject({ op: change('description', '', 'Details'), says: words.restLeft })
})

test('extending a refused title puts no words away', async () => {
  const server = one()
  const store = await open(server)
  const notices = putAwayIn(store)
  server.byHand.add('edit')
  const first = outcome(store.call(change('title', 'Before', 'My title')))
  held(server).refuse(400, 'Try again.')
  await first
  store.call(change('title', 'Before', 'My title continued')).catch(() => undefined)
  expect(notices).toEqual([])
})

test('a second Undo cannot put a saved comment back into the line', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  store.call({ comment: { id: 'TST-1', body: 'Words' } }).catch(() => undefined)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const undo = store.unsaved()[0]?.drop()
  expect(undo?.()).toBeUndefined()
  server.comeBack()
  await until('the comment to go', () => server.held.length > 0)
  held(server).answer(1)
  await until('the comment to load', () => store.unsaved().length === 0)
  undo?.()
  expect(store.unsaved()).toEqual([])
})

test.each(withWords)('throwing the page away sends a draft of the earlier %s text', async (name, old, last) => {
  const server = one()
  const store = await open(server)
  server.byHand.add(name)
  store.call(old).catch(() => undefined)
  store.call(last).catch(() => undefined)
  store.close()
  expect(server.sent.some(({ op }) => prefOf(op)?.key === `draft.TST-1.${name}` && JSON.stringify(op).includes('My reason'))).toBe(true)
})

test('a different reason for a check keeps the refused words in a draft', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('check')
  const first = outcome(store.call(verdict(false, 'My reason')))
  held(server).refuse(400, 'Try again.')
  await first
  store.call(verdict(true, 'Changed since')).catch(() => undefined)
  expect(store.drafts('TST-1').drafts['check']?.text).toBe('My reason')
})

test('leaving all the same cannot send a held proof or its recovered draft to a backup', async () => {
  const prove = (text: string) => ({ prove: { id: 'TST-1', line: 1, text, attachment: null } })
  const { store, server } = await hidden([prove('Earlier words'), prove('Later words')], 'prove')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  await until('the backup', () => store.standing().is === 'here')
  store.leave('last')
  store.close()
  expect(server.names()).not.toContain('set_draft')
})

test.each(withWords)('leaving all the same saves the earlier %s words before the window goes', async (name, old, last) => {
  const server = one()
  const store = await open(server)
  server.byHand.add(name)
  store.call(old).catch(() => undefined)
  store.call(last).catch(() => undefined)
  store.leave('last')
  await until('the last drafts to save', () => store.leave('last') === 'done')
  expect(draftOn(server, `draft.TST-1.${name}`)).toContain('My reason')
})

async function loadBackup(server: Listed, store: Store) {
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.comeBack('backup', { rows: [row('TST-1')], at: 1 })
  await until('the backup', () => store.standing().is === 'here')
}

test.each([400, 409, 500])('closing after a backup holds an earlier refusal (%i) until the owner sends it', async (status) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const old = outcome(store.call(change('title', 'Before', 'Earlier title')))
  if (status === 409) held(server).refuse(status, 'Changed.', { field: 'title', now: 'Theirs', changed: { issue: 'TST-1' } })
  else held(server).refuse(status, 'Try again.')
  await old
  await loadBackup(server, store)
  const before = server.sent.length
  store.leave('last')
  expect(JSON.stringify(server.sent.slice(before))).not.toContain('Earlier title')
  const [left] = store.unsaved()
  expect(left).toMatchObject({ needsYou: true, says: words.otherData })
  expect(left?.both).toBeUndefined()
  expect(JSON.stringify(left?.op)).toContain('Earlier title')
  left?.again()
  expect(held(server).call.op).toMatchObject({ edit: [{ changes: [{ to: 'Earlier title' }] }] })
})

test.each(withWords)('a refused %s replaced after a backup leaves its words held', async (name, old, last) => {
  const server = one()
  const store = await open(server)
  server.byHand.add(name)
  const refused = outcome(store.call(old))
  held(server).refuse(400, 'Try again.')
  await refused
  await loadBackup(server, store)
  const before = server.sent.length
  store.call(last).catch(() => undefined)
  store.leave('last')
  store.close()
  expect(JSON.stringify(server.sent.slice(before))).not.toContain('My reason')
  expect(store.unsaved().find(({ op }) => JSON.stringify(op).includes('My reason'))).toMatchObject({ needsYou: true, says: words.otherData })
})

test('Undo after a backup keeps the refused reason out of the backup', async () => {
  const { store, server, first } = await hidden([verdict(false, 'Old reason'), verdict(true, '')], 'check')
  const undo = store.unsaved()[0]?.drop()
  server.comeBack()
  await until('the first request to go again', () => server.held.length > 0)
  held(server).refuse(400, 'Try again.')
  await first
  await loadBackup(server, store)
  const before = server.sent.length
  expect(undo?.()).toBeUndefined()
  expect(JSON.stringify(server.sent.slice(before))).not.toContain('Old reason')
  expect(store.unsaved().find(({ op }) => JSON.stringify(op).includes('Old reason'))?.says).toBe(words.otherData)
})

test('a refused line from before a backup never goes into its new list', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const old = outcome(store.call(change('done_means', [], [{ text: 'Earlier line' }])))
  held(server).refuse(400, 'Try again.')
  await old
  await loadBackup(server, store)
  const before = server.sent.length
  store.call(change('done_means', [], [{ text: 'New line' }])).catch(() => undefined)
  store.leave('last')
  expect(JSON.stringify(server.sent.slice(before))).not.toContain('Earlier line')
  expect(store.unsaved().find(({ op }) => JSON.stringify(op).includes('Earlier line'))?.says).toBe(words.otherData)
})

test.each(['check', 'prove', 'comment', 'typing'])('a new %s draft saves beside a held draft after a backup', async (how) => {
  const server = one()
  const store = await open(server)
  const name = how === 'typing' ? 'comment' : how
  const key = `draft.TST-1.${name}`
  server.byHand.add('set_draft')
  store.write('TST-1', name, 'Earlier words', 'Earlier start')
  store.saveDrafts()
  await loadBackup(server, store)
  server.byHand.clear()
  const before = server.sent.length
  if (how === 'typing') {
    store.write('TST-1', name, 'New words', 'New start')
    store.saveDrafts()
  } else if (how === 'comment') {
    server.byHand.add('comment')
    store.call({ comment: { id: 'TST-1', body: 'New words' } }).catch(() => undefined)
    store.leave('last')
  } else {
    server.byHand.add(name)
    const send = (text: string) => how === 'check' ? verdict(!text, text) : { prove: { id: 'TST-1', line: 1, text, attachment: null } }
    const first = outcome(store.call(send('New words')))
    store.call(send(how === 'check' ? '' : 'Other proof')).catch(() => undefined)
    held(server).refuse(400, 'Try again.')
    await first
  }
  expect(JSON.stringify(server.sent.slice(before))).not.toContain('Earlier')
  expect(draftOn(server, key)).toBe('New words')
  await until('the new draft to load', () => store.drafts('TST-1').states[name]?.state === 'saved')
  expect(store.drafts('TST-1').drafts[name]?.text).toBe('New words')
  const earlier = store.unsaved().find(({ op }) => JSON.stringify(op).includes('Earlier words'))
  expect(earlier).toMatchObject({ needsYou: true, says: words.otherData })
  earlier?.drop()
  expect(store.drafts('TST-1').drafts[name]?.text).toBe('New words')
})

test('an old reason recovered after a backup leaves the new draft alone', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  server.byHand.add('check')
  const first = outcome(store.call(verdict(false, 'Earlier reason')))
  held(server).refuse(400, 'Try again.')
  await first
  await loadBackup(server, store)
  store.write('TST-1', 'check', 'New words')
  store.call(verdict(true, '')).catch(() => undefined)
  store.saveDrafts()
  expect(draftOn(server, 'draft.TST-1.check')).toBe('New words')
  expect(store.unsaved().find(({ op }) => JSON.stringify(op).includes('Earlier reason'))?.says).toBe(words.otherData)
})

test('two Undos after a new key keep the warning about the first answer', async () => {
  const { store, server } = await hidden([replyTo('First'), replyTo('Second')], 'answer')
  const second = store.unsaved()[0]?.drop()
  store.call(replyTo('Third')).catch(() => undefined)
  const third = store.unsaved()[0]?.drop()
  server.isOver = true
  server.comeBack()
  await until('the key to expire', () => store.standing().is === 'over')
  expect(second?.()).toBeUndefined()
  expect(third?.()).toBeUndefined()
  expect(store.unsaved()).toMatchObject([{ op: replyTo('Third'), needsYou: true, says: words.overOlder }])
})

test('a used Undo cannot restore a comment after its retry saved', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const first = outcome(store.call({ comment: { id: 'TST-1', body: 'Words' } }))
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const undo = store.unsaved()[0]?.drop()
  await first
  expect(undo?.()).toBeUndefined()
  server.comeBack()
  await until('the comment to go again', () => server.held.length > 0)
  held(server).refuse(400, 'Try again.')
  await until('the refusal', () => store.unsaved()[0]?.state === 'refused')
  store.unsaved()[0]?.again()
  held(server).answer(1)
  await until('the retry to load', () => store.unsaved().length === 0)
  undo?.()
  expect(store.unsaved()).toEqual([])
})

test('keeping the backup title cannot send the held description or later title draft', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const editBoth = outcome(store.edit([{ what: { issue: 'TST-1' }, changes: [
    { field: 'title', from: 'Before', to: 'Mine' }, { field: 'description', from: '', to: 'Earlier description' },
  ] }]))
  held(server).refuse(409, 'Changed.', { field: 'title', now: 'Theirs', changed: { issue: 'TST-1' } })
  await editBoth
  const question = store.unsaved().find(({ both }) => both)
  server.byHand.add('set_draft')
  store.write('TST-1', 'title', 'Earlier draft', 'Before')
  store.saveDrafts()
  await loadBackup(server, store)
  const before = server.sent.length
  question?.answer('theirs', 'Backup title')
  store.leave('last')
  expect(JSON.stringify(server.sent.slice(before))).not.toContain('Earlier')
  expect(store.unsaved().filter(({ says }) => says === words.otherData)).toHaveLength(2)
})

test('keeping the backup list leaves the displaced lines held', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const first = outcome(store.call(change('done_means', [], [{ text: 'Earlier line' }])))
  held(server).refuse(409, 'Changed.', { field: 'done_means', now: [], changed: { issue: 'TST-1' } })
  await first
  const question = store.unsaved()[0]
  await loadBackup(server, store)
  question?.answer('theirs', [])
  store.leave('last')
  expect(server.names()).not.toContain('set_draft')
  expect(store.unsaved()).toMatchObject([{ says: words.otherData }])
})

test('a held draft cannot be removed by saving the same title on the backup', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'title', 'Same title', 'Before')
  store.saveDrafts()
  await loadBackup(server, store)
  const before = server.sent.length
  await store.call(change('title', 'The issue TST-1', 'Same title'))
  expect(server.sent.slice(before).some(({ op }) => prefOf(op))).toBe(false)
  expect(store.unsaved()).toMatchObject([{ says: words.otherData }])
})

test.each(['waiting', 'saved'])('sending a held draft by hand keeps newer words that are %s', async (when) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Earlier')
  store.saveDrafts()
  await loadBackup(server, store)
  const [earlier] = store.unsaved()
  if (when === 'saved') server.byHand.clear()
  store.write('TST-1', 'comment', 'Earlier and later')
  store.saveDrafts()
  if (when === 'saved') await until('the new draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  earlier?.again()
  if (when === 'waiting') {
    server.byHand.clear()
    held(server).answer()
  }
  await until('the retry', () => store.unsaved().length === 0)
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Earlier and later')
})

test.each(['Fresh', null])('separate queue shows the backup draft before writing %s', async (text) => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'Earlier')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  const key = 'draft.TST-1.comment'
  server.drafts.set(key, { key, value: { from: '', text: 'Backup draft' }, at: 1 })
  await until('back', () => store.standing().is === 'here')
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Backup draft')
  expect(store.allDrafts().map(({ text }) => text)).toEqual(['Backup draft'])
  store.write('TST-1', 'comment', text)
  store.saveDrafts()
  expect(draftOn(server, key)).toBe(text ?? undefined)
  expect(JSON.stringify(opsOf(store))).toContain('Earlier')
})

test.each(['yes', 'no', 'lost'])('separate queue ignores a late %s after taking a failed request along', async (how) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const op = { comment: { id: 'TST-1', body: 'Words' } }
  const first = outcome(store.call(op))
  held(server).refuse(500, 'Look again.')
  await first
  store.unsaved()[0]?.again()
  const late = held(server)
  server.held.splice(0)
  await loadBackup(server, store)
  store.unsaved()[0]?.again()
  const current = held(server)
  if (how === 'yes') late.answer(1)
  else if (how === 'no') late.refuse(400, 'Try again.')
  else late.lose()
  server.change('TST-1', { priority: 3 })
  await until('the later answer', () => store.row('TST-1')?.priority === 3)
  expect(store.unsaved()).toMatchObject([{ op, state: 'saving', needsYou: false }])
  expect(current.call.request_id).toBe(late.call.request_id)
  current.refuse(400, 'Only this answer counts.')
  await until('the new refusal', () => store.unsaved()[0]?.says === 'Only this answer counts.')
})

test('separate queue takes a draft refused with a fault along beside newer typing', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Earlier')
  store.saveDrafts()
  held(server).refuse(500, 'Look again.')
  await until('the refusal', () => store.unsaved()[0]?.mayBeDone === true)
  await loadBackup(server, store)
  server.byHand.clear()
  store.write('TST-1', 'comment', 'Newer')
  store.unsaved()[0]?.again()
  store.saveDrafts()
  await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  expect(draftOn(server, 'draft.TST-1.comment')).toBe('Newer\n\nEarlier')
})

test('separate queue keeps the earlier reason while the new check draft is being cleared', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  server.byHand.add('check')
  const first = outcome(store.call(verdict(false, 'Earlier reason')))
  held(server).refuse(400, 'Try again.')
  await first
  await loadBackup(server, store)
  store.write('TST-1', 'check', null)
  store.call(verdict(true, '')).catch(() => undefined)
  store.saveDrafts()
  expect(JSON.stringify(opsOf(store))).toContain('Earlier reason')
  expect(server.names()).toContain('set_draft')
})

test('separate queue leaves the new title draft alone when an old question is answered', async () => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  const asked = await asksAboutTheTitle(server, store)
  await loadBackup(server, store)
  store.write('TST-1', 'title', 'Mine', 'The issue TST-1')
  asked.answer('theirs')
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'The issue TST-1', text: 'Mine' })
  expect(store.saveField({ issue: 'TST-1' }, 'title', 'typed')).toBeDefined()
})

test('separate queue restores an earlier draft with Undo beside a saved one', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('set_draft')
  store.write('TST-1', 'comment', 'Earlier')
  store.saveDrafts()
  await loadBackup(server, store)
  server.byHand.clear()
  store.write('TST-1', 'comment', 'Newer')
  store.saveDrafts()
  await until('the new draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  const undo = store.unsaved()[0]?.drop()
  expect(store.unsaved()).toEqual([])
  expect(undo?.()).toBeUndefined()
  expect(JSON.stringify(opsOf(store))).toContain('Earlier')
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Newer')
})

test('a conflicting proof settles the warning and keeps the words through Undo and a backup', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const line = { id: 7, text: 'It works' }
  const op = change('done_means', [{ ...line, met: null }], [{ ...line, met: { proof: 'Mine' } }])
  server.answers['view'] = () => ({ id: 'TST-1', done_means: [{ ...line, met_at: 12, proof: 'Theirs' }] })
  const first = outcome(store.call(op))
  held(server).refuse(500, 'Check first.')
  await first
  expect(store.unsaved()[0]?.mayBeDone).toBe(true)
  store.unsaved()[0]?.again()
  await until('the retry', () => server.held.length === 1)
  held(server).refuse(409, 'The proof changed.', { field: 'done_means', what: 'TST-1', now: [{ ...line, met: { proof: 'Theirs' } }] })
  await until('the conflict', () => store.unsaved()[0]?.says === 'The proof changed.')
  expect(store.unshown()).toMatchObject([{ op, state: 'refused', mayBeDone: false }])
  const undo = store.unsaved()[0]?.drop()
  await loadBackup(server, store)
  expect(undo?.()).toBeUndefined()
  expect(store.unshown()).toMatchObject([{ op, says: words.otherData, mayBeDone: false }])
  expect(server.held).toHaveLength(0)
  store.unsaved()[0]?.again()
  expect(held(server).call.op).toEqual(op)
})

test('after a fault a clash can be answered for what was shown', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const first = outcome(store.call(change('title', 'Before', 'Mine')))
  held(server).refuse(500, 'Look again.')
  await first
  store.unsaved()[0]?.again()
  held(server).refuse(409, 'Changed.', { field: 'title', now: 'Theirs', changed: { issue: 'TST-1' } })
  await until('the question', () => store.unsaved()[0]?.state === 'changed')
  store.unsaved()[0]?.answer('mine', 'Shown')
  expect(held(server).call.op).toMatchObject({ edit: [{ changes: [{ from: 'Shown' }] }] })
})

test('separate queue lists each text once even when its old form still shows refusals', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const start = Date.now()
  store.write('TST-1', 'title', 'My words', 'Before')
  store.saveField({ issue: 'TST-1' }, 'title', 'typed')?.catch(() => undefined)
  store.showsItself(() => true)
  await loadBackup(server, store)
  expect(store.unshown()).toHaveLength(1)
  expect(store.unshown()[0]?.before).toBeGreaterThanOrEqual(start)
  expect(JSON.stringify(opsOf(store)).split('My words')).toHaveLength(2)
  expect(store.leave()).toBe('needs_you')
  store.unsaved()[0]?.again()
  await until('the question', () => store.unsaved()[0]?.state === 'changed')
  expect(store.unsaved()[0]?.both?.mine).toBe('My words')
})

test('separate queue keeps each restart apart even for the same choice', async () => {
  const server = one()
  const store = await open(server)
  for (const [life, text] of [['two', 'First'], ['three', 'Second']] as const) {
    server.goAway()
    await until('away', () => store.standing().is === 'away')
    store.call(replyTo(text)).catch(() => undefined)
    server.comeBack(life, { rows: [row('TST-1')], at: 1 })
    await until('back', () => store.standing().is === 'here')
  }
  expect(opsOf(store)).toEqual([replyTo('First'), replyTo('Second')])
  const [first, second] = store.unsaved()
  expect(first?.key).not.toBe(second?.key)
  first?.drop()
  expect(opsOf(store)).toEqual([replyTo('Second')])
})

test('separate queue lists a displaced check reason just once beside the last check', async () => {
  const { server, store } = await hidden([verdict(false, 'Reason'), verdict(true, '')], 'check')
  store.write('TST-1', 'check', 'Reason')
  await loadBackup(server, store)
  expect(opsOf(store)).toContainEqual(verdict(true, ''))
  expect(JSON.stringify(opsOf(store)).split('Reason')).toHaveLength(2)
})

test('separate queue restores a dropped draft even if a later board has the same words', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'Same words')
  store.saveDrafts()
  const undo = store.unsaved()[0]?.drop()
  await loadBackup(server, store)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.call({ comment: { id: 'TST-1', body: 'Same words' } }).catch(() => undefined)
  server.comeBack('three', { rows: [row('TST-1')], at: 1 })
  await until('back', () => store.standing().is === 'here')
  expect(undo?.()).toBeUndefined()
  expect(opsOf(store)).toHaveLength(2)
})

test.each([
  ['priority', change('priority', 1, 3)],
  ['check', verdict(true, '')],
  ['answer', replyTo('Yes')],
] as const)('closing waits for an earlier %s until the owner lets it go', async (_, op) => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.call(op).catch(() => undefined)
  await loadBackup(server, store)
  expect(store.unsaved()).toMatchObject([{ says: words.otherData }])
  expect(store.hasUnsaved()).toBe(true)
  expect(store.leave()).toBe('needs_you')
  store.unsaved()[0]?.drop()
  expect(store.leave()).toBe('done')
})

test.each(['older last', 'newer last'])('Undo keeps only the newer check and a draft of the other reason (%s)', async (order) => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.call(verdict(false, 'My reason')).catch(() => undefined)
  const older = store.unsaved()[0]?.drop()
  const next = verdict(true, '')
  store.call(next).catch(() => undefined)
  await loadBackup(server, store)
  const newer = store.unsaved()[0]?.drop()
  if (order === 'older last') {
    expect(newer?.()).toBeUndefined()
    expect(older?.()).toBe(words.newerChoice)
  } else {
    expect(older?.()).toBeUndefined()
    expect(newer?.()).toBeUndefined()
  }
  expect(opsOf(store).filter((op) => !prefOf(op))).toEqual([next])
  expect(opsOf(store).map(prefOf)).toContainEqual({ key: 'draft.TST-1.check', value: { from: '', text: 'My reason' }, there: null })
  expect(store.drafts('TST-1').drafts['check']).toBeUndefined()
})

test.each(['older last', 'newer last'])('Undo after a backup keeps the earlier answer as words only (%s)', async (order) => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.call(replyTo('My own words')).catch(() => undefined)
  const undo = store.unsaved()[0]?.drop()
  store.call(replyTo('Yes')).catch(() => undefined)
  await loadBackup(server, store)
  const restore = order === 'newer last' ? store.unsaved()[0]?.drop() : undefined
  expect(undo?.()).toBe(restore ? undefined : words.newerChoice)
  restore?.()
  expect(opsOf(store).filter((op) => !prefOf(op))).toEqual([replyTo('Yes')])
  expect(opsOf(store).map((op) => textOf(prefOf(op)?.value))).toContain('My own words')
})

test.each(['first', 'last'])('Undo keeps restored words through three answers when the oldest comes back %s', async (order) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('answer')
  const first = outcome(store.call(replyTo('My own words')))
  held(server).refuse(400, 'Try again.')
  await first
  const older = store.unsaved()[0]?.drop()
  store.call(replyTo('My own words, updated')).catch(() => undefined)
  store.call(replyTo('Yes')).catch(() => undefined)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const newer = store.unsaved()[0]?.drop()
  await loadBackup(server, store)
  if (order === 'first') {
    expect(older?.()).toBe(words.newerChoice)
    expect(store.unsaved()).toHaveLength(1)
    newer?.()
  } else {
    newer?.()
    expect(older?.()).toBe(words.newerChoice)
  }
  expect(opsOf(store).filter((op) => !prefOf(op))).toEqual([replyTo('Yes')])
  expect(opsOf(store).map((op) => textOf(prefOf(op)?.value))).toContainEqual(expect.stringContaining('My own words'))
})

const priority = { field: 'priority', from: 0, to: 3 } as const
const covering: [string, Op][] = [
  ['priority', change('priority', 0, 3)],
  ['two fields', { edit: [{ what: { issue: 'TST-1' }, changes: [priority, { field: 'estimate', from: null, to: 2 }] }] }],
  ['blockers', { edit_issue: { id: 'TST-1', changes: [priority], blocked_by: ['TST-2'], not_blocked_by: [] } }],
]
for (const [name, last] of covering) {
  test.each(['older last', 'newer last'])(`Undo across a backup keeps the newer edit with ${name} (%s)`, async (order) => {
    const server = one()
    const store = await open(server)
    server.goAway()
    await until('away', () => store.standing().is === 'away')
    store.call(change('priority', 0, 2)).catch(() => undefined)
    const older = store.unsaved()[0]?.drop()
    store.call(last).catch(() => undefined)
    await loadBackup(server, store)
    const newer = order === 'newer last' ? store.unsaved()[0]?.drop() : undefined
    expect(older?.()).toBe(newer ? undefined : words.newerChoice)
    newer?.()
    expect(opsOf(store)).toEqual([last])
  })
}

test('a newer priority leaves the earlier title, labels, owners and other custom fields intact', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const old: Op = { edit: [{ what: { issue: 'TST-1' }, changes: [priority, { field: 'title', from: 'Before', to: 'My title' }] }] }
  const edits = [old, change('labels', null, [1]), change('owners', null, ['agent-a']), change('own', { 1: null }, { 1: 'first' })]
  const undo = edits.map((op) => {
    store.call(op).catch(() => undefined)
    return store.unsaved()[0]?.drop()
  })
  const next: Op = { edit: [{ what: { issue: 'TST-1' }, changes: [
    { ...priority, to: 2 }, { field: 'labels', from: null, to: [2] }, { field: 'owners', from: null, to: ['agent-b'] },
    { field: 'own', from: { 2: null }, to: { 2: 'second' } },
  ] }] }
  store.call(next).catch(() => undefined)
  await loadBackup(server, store)
  for (const restore of undo) expect(restore?.()).toBeUndefined()
  expect(opsOf(store)).toEqual([next, ...edits])
})

test('Undo of a hook choice after a backup makes no draft of the place or action', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const hooks = (does: 'add' | 'take_away'): Op => ({ window: { change_hooks: { place: 'one', does, seen: 'a' } } })
  store.call(hooks('add')).catch(() => undefined)
  const undo = store.unsaved()[0]?.drop()
  store.call(hooks('take_away')).catch(() => undefined)
  await loadBackup(server, store)
  expect(undo?.()).toBe(words.newerChoice)
  expect(opsOf(store)).toEqual([hooks('take_away')])
  expect(writtenIn(hooks('add'))).toEqual([])
})

test('a comment with a lost reply keeps its number through two backups and an expired reply', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const op = { comment: { id: 'TST-1', body: 'Only once' } }
  store.call(op).catch(() => undefined)
  const original = held(server).call
  for (const life of ['two', 'three']) {
    server.goAway()
    await until('away', () => store.standing().is === 'away')
    server.comeBack(life, { rows: [row('TST-1')], at: 1 })
    await until('back', () => store.standing().is === 'here')
    expect(store.unsaved()).toMatchObject([{ op, mayBeDone: true }])
    store.unsaved()[0]?.again()
    expect(held(server).call).toMatchObject({ op, request_id: original.request_id })
  }
  held(server).refuse(409, 'Saved last week.', { done: true })
  await until('no more to save', () => !store.hasUnsaved())
  expect(store.takeDone()).toEqual(['Saved last week.'])
})

test('only a question from the server keeps its mark beside the refusal, even after a retry', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('empty_trash')
  const op = { owner: { empty_trash: [{ kind: 'issue', id: 'TST-1', event: 10 }] } } as const satisfies Op
  const result = outcome(store.call(op))
  held(server).refuse(500, 'Try again.', { shown: 'not a question' })
  await result
  expect(store.unsaved()[0]?.shown).toBeUndefined()
  store.unsaved()[0]?.again()
  held(server).refuse(409, 'Remove these too?', { shown: 'first' })
  await until('the question', () => store.unsaved()[0]?.needsYou === true)
  expect(store.unsaved()[0]).toMatchObject({ op, says: 'Remove these too?', shown: 'first' })
})

test('a question can stay through a restart with the same data but not a return to a backup', async () => {
  const server = one()
  const store = await open(server)
  const data = store.whichData()
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.comeBack('again')
  await until('back', () => store.standing().is === 'here')
  expect(store.whichData()).toBe(data)
  await loadBackup(server, store)
  expect(store.whichData()).not.toBe(data)
})

test.each(['first', 'second'])('an unanswered %s question about drafts stays with the data it was for', async (shown) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('empty_trash')
  const these = [{ kind: 'issue' as const, id: 'TST-1', event: 10 }]
  const empty_trash = shown === 'first' ? these : { these, anyway: 'first' }
  const answer = outcome(store.call({ owner: { empty_trash } }))
  held(server).refuse(409, 'Remove these too?', { shown })
  await answer
  expect(store.unsaved()[0]?.shown).toBe(shown)
  await loadBackup(server, store)
  expect(store.unsaved()).toEqual([])
  expect(store.unshown()).toEqual([])
})

test.each(['sending', 'waiting', 'undo', 400, 409, 500])('a backup keeps a confirmed emptying without the earlier yes (%s)', async (how) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('empty_trash')
  const these = [{ kind: 'issue' as const, id: 'TST-1', event: 10 }]
  if (how === 'waiting' || how === 'undo') {
    server.goAway()
    await until('away', () => store.standing().is === 'away')
  }
  const answer = outcome(store.call({ owner: { empty_trash: { these, anyway: 'first' } } }))
  if (typeof how === 'number') {
    held(server).refuse(how, 'Try again.')
    await answer
  }
  const undo = how === 'undo' ? store.unsaved()[0]?.drop() : undefined
  await loadBackup(server, store)
  await answer
  undo?.()
  const op = { owner: { empty_trash: these } }
  expect(store.unshown()).toMatchObject([{ op, says: words.otherData, mayBeDone: how === 'sending' || how === 500 }])
  store.unshown()[0]?.again()
  const retry = held(server)
  expect(retry.call.op).toEqual(op)
  retry.refuse(409, 'Remove these too?', { shown: 'new' })
  await until('a new question', () => store.unsaved()[0]?.shown === 'new')
})

const milestone = { id: 1, project: 2, name: 'First', note: '', due_on: null, due_by: 'day' as const }
const initiative = { id: 1, name: 'First', goal: '', parent: null, projects: [2] }
const automation = { id: 1, team: 'TST', name: 'First', when: 'filed' as const, only_if: [], then: [], on: true, minute: null, hour: null, next_at: null, why: null, stopped_at: null }
const rule = { id: 1, words: 'First', is_for: [{ team: 1 }], on: true }

test('a draft update and its publication go in order and see the new plan before putting words away', async () => {
  const server = one()
  const store = await open(server)
  const plan = { project_plan: { project: '2' } }
  server.byHand.add('project_plan')
  server.byHand.add('draft_update')
  server.byHand.add('publish_update')
  store.watch(plan, { parts: ['projects'] })
  held(server).answer({ draft: 'Before' })
  await until('the plan', () => store.answered(plan).answer !== undefined)
  const update = { text: 'New words', health: 'on_track' as const }
  const seen: unknown[] = []
  const saving = store.send({ draft_update: { ...update, project: '2', over: null } }, () => { seen.push(store.answered(plan).answer) })
  const saved = saving.answer.then(() => { seen.push(store.answered(plan).answer) })
  const publishing = store.call({ owner: { publish_update: { ...update, project: 2, draft: 7 } } })
  expect(server.held.map(({ name }) => name)).toEqual(['draft_update'])
  held(server).answer(7)
  await until('the next send and the read', () => server.held.length === 2)
  expect(seen).toEqual([])
  server.held.find(({ name }) => name === 'project_plan')?.answer({ draft: update.text })
  await saved
  expect(seen).toEqual([{ draft: update.text }, { draft: update.text }])
  held(server).answer(8)
  await until('the published update', () => server.held.length === 1)
  held(server).answer({ draft: null })
  await publishing
})

test('a saved rule still gets its answer if history fails or the window expires', async () => {
  const server = one()
  const store = await open(server, { first: 1000 })
  server.byHand.add('house_rules')
  server.byHand.add('house_rule_versions')
  server.byHand.add('save_house_rule')
  const op = { owner: { save_house_rule: { from: rule, to: { ...rule, words: 'Second' }, not_a_key: false } } }
  const rules = { window: 'house_rules' } as const
  store.watch(rules, { parts: ['rules'] })
  held(server).answer({ rules: [rule] })
  store.watch({ window: { house_rule_versions: { id: 1 } } }, { parts: ['rules'] })
  held(server).answer([])
  await until('the rule', () => store.answered(rules).answer !== undefined)
  const saved = outcome(store.call(op))
  held(server).answer({ events: [1] })
  await until('both reads', () => server.held.length === 2)
  server.held.find(({ name }) => name === 'house_rule_versions')?.refuse(503, 'Later.')
  held(server).answer({ rules: [op.owner.save_house_rule.to] })
  expect(await saved).toBe('kept')
  const next = outcome(store.call(op))
  held(server).answer({ events: [2] })
  await until('another read', () => server.held.length > 0)
  held(server).refuse(401, 'Nonlinear was started again.')
  expect(await next).toBe('kept')
})

test('a confirmed save waiting for a read cannot put away a draft in a restored copy', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('roadmap')
  server.byHand.add('save_initiative')
  const stop = store.watch('roadmap', { parts: ['projects'] })
  held(server).answer({ initiatives: [initiative] })
  await until('the roadmap', () => store.answered('roadmap').answer !== undefined)
  const putAway = vi.fn()
  const saved = outcome(store.send({ owner: { save_initiative: { from: initiative, to: { ...initiative, goal: 'More' } } } }, putAway).answer)
  held(server).answer([1])
  await until('another roadmap', () => server.held.length > 0)
  stop()
  await loadBackup(server, store)
  expect(await saved).toEqual(new Lost(words.otherData))
  expect(putAway).not.toHaveBeenCalled()
  expect(store.unsaved()).toEqual([])
})

test('a creation with a lost reply keeps its request number on a backup', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('save_milestone')
  const op = { owner: { save_milestone: { from: null, to: { ...milestone, id: 0 }, before: null } } }
  const sent = outcome(store.call(op))
  const original = held(server).call
  await loadBackup(server, store)
  await sent
  store.unsaved()[0]?.again()
  expect(held(server).call.request_id).toBe(original.request_id)
})

const mergeRules = { who: 'owner', how: 'merge', no_checks: false, wait_hours: 24, on_pull: { draft: 'leave', open: 'review', merged: 'needs_check' } } as const
const repoSettings = { public_title: false, trust_push: false, remove_branch: false, quiet_hours: null, disposable: [], lock_files: [] }
const withExpectations: [string, Op][] = [
  ['merge_rules', { owner: { merge_rules: { team: 'TST', from: mergeRules, rules: { ...mergeRules, wait_hours: 12 } } } }],
  ['triage_rule', { owner: { triage_rule: { team: 'TST', from: { needs: [], agents_wait: false, sorted_by: null }, to: { needs: [], agents_wait: false, sorted_by: 1 } } } }],
  ['work_repo', { owner: { work_repo: { repo: 'a/b', was: { ...repoSettings, name: 'a/b', folders: [], trusted: [], suggestions: [] }, ...repoSettings, quiet_hours: 12 } } }],
  ['work_folder', { owner: { work_folder: { repo: 'a/b', folder: '/test', add: true } } }],
  ['may_merge', { owner: { may_merge: { target: 'test', pull: 1, commit: 'a'.repeat(40), default_branch: 'main', yes: true } } }],
  ['trust_author', { owner: { trust_author: { repo: 'a/b', author_id: '1', pull: 1 } } }],
  ['goes_first', { owner: { goes_first: { first: 'TST-1', then: 'TST-2', pull: 1 } } }],
  ['link_pull', { owner: { link_pull: { issue: 'TST-1', repo: 'a/b', number: 1, kind: 'part' } } }],
  ['save_milestone', { owner: { save_milestone: { from: milestone, to: { ...milestone, name: 'Second' }, before: null } } }],
  ['save_initiative', { owner: { save_initiative: { from: initiative, to: { ...initiative, goal: 'Next' } } } }],
  ['save_automation', { owner: { save_automation: { from: automation, to: { ...automation, on: false }, before: null } } }],
  ['save_house_rule', { owner: { save_house_rule: { from: rule, to: { ...rule, words: 'Second' }, not_a_key: false } } }],
  ['skip_automation', { owner: { skip_automation: { rule: 1, at: 10 } } }],
  ['undo_automation', { owner: { undo_automation: { rule: 1, events: [2], anyway: null } } }],
  ['cycle_dates', { owner: { cycle_dates: { cycle: 1, starts_on: '2026-12-14', ends_on: '2026-12-22', from: ['2026-12-14', '2026-12-21'] } } }],
  ['draft_update', { draft_update: { project: '2', over: null, health: 'on_track', text: 'First' } }],
  ['publish_update', { owner: { publish_update: { project: 2, draft: 1, health: 'on_track', text: 'Second' } } }],
  ['check', verdict(true, '')],
  ['edit', change('priority', 1, 3)],
  ['move_to_team', moveAway],
  ['join_labels', { owner: { join_labels: { from: 1, into: 2, seen: 'shown' } } }],
  ['done', { done: { id: 'TST-1', had: taken, text: 'Done' } }],
  ['mark_done', { owner: { mark_done: { id: 'TST-1', had: taken, text: 'Done' } } }],
  ['undo', { owner: { undo: { event: 1, anyway: 'shown' } } }],
  ['trash', { owner: { trash: [{ kind: 'issue', id: 'TST-1', held_by: taken }] } }],
  ['put_back', { owner: { put_back: [{ kind: 'issue', id: 'TST-1' }] } }],
  ['empty_trash', { owner: { empty_trash: [{ kind: 'issue', id: 'TST-1', event: 10 }] } }],
]
test.each(withExpectations)('saving an uncertain %s on a backup makes a new request with the original expectations', async (name, op) => {
  const server = one()
  const store = await open(server)
  server.byHand.add(name)
  store.call(op).catch(() => undefined)
  const original = held(server).call
  await loadBackup(server, store)
  store.unsaved()[0]?.again()
  expect(held(server).call.op).toEqual(op)
  expect(held(server).call.request_id).not.toBe(original.request_id)
})

test.each(['clear', 'put away', 'move', 'while loading'])('an earlier removal leaves the backup draft alone (%s)', async (how) => {
  const server = one()
  const store = await open(server)
  const key = 'draft.TST-1.comment'
  store.write('TST-1', 'comment', 'Earlier')
  store.saveDrafts()
  await until('saved', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const sent = { comment: { id: 'TST-1', body: 'Earlier' } }
  store.call(sent).catch(() => undefined)
  if (how === 'move') {
    store.call({ window: { set_draft: { key, value: null, there: 'Earlier', copied_to: ['draft.OTH-1.comment', 'Earlier'] } } }).catch(() => undefined)
  } else if (how === 'put away') store.putAway('TST-1', 'comment', 'Earlier')
  else if (how === 'clear') store.write('TST-1', 'comment', null)
  server.byHand.add('rows')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  server.drafts.set(key, { key, at: 1, value: { from: '', text: 'Backup draft' } })
  await until('loading', () => server.held.length > 0)
  if (how === 'while loading') store.write('TST-1', 'comment', null)
  server.byHand.clear()
  held(server).answer()
  await until('back', () => store.standing().is === 'here')
  const removal = store.unsaved().find(({ op }) => prefOf(op)?.key === key)
  removal?.again()
  expect(draftOn(server, key)).toBe('Backup draft')
  expect(removal).toBeUndefined()
  expect(opsOf(store)).toEqual([sent])
})

test.each(['key', 'failed load', 'close', 'last', 'page gone'])('typing on an unfinished board stays in Not saved (%s)', async (how) => {
  const server = one()
  const store = await open(server, { typing: 60_000 })
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.byHand.add('rows')
  server.comeBack('two', { rows: [row('TST-1')], at: 1 })
  await until('loading', () => server.held.length > 0)
  store.write('TST-1', 'comment', 'While loading')
  if (how === 'key') {
    held(server).refuse(401, 'Open a new window.')
    await until('over', () => store.standing().is === 'over')
  } else if (how === 'failed load') {
    held(server).refuse(500, 'Try again.')
    await until('the failure', () => server.streams === 0)
  } else if (how === 'close') expect(store.leave()).toBe('needs_you')
  else if (how === 'last') store.leave('last')
  else store.close()
  expect(store.unshown()).toMatchObject([{ needsYou: true, says: how === 'key' ? words.over : words.otherData }])
  expect(store.unshown().map(({ op }) => textOf(prefOf(op)?.value))).toEqual(['While loading'])
  expect(store.drafts('TST-1').states['comment']).toBeUndefined()
  expect(server.names()).not.toContain('set_draft')
  if (how === 'key') {
    store.write('TST-1', 'comment', 'Afterwards')
    expect(store.drafts('TST-1').states['comment']).toMatchObject({ says: words.over })
    store.saveDrafts()
    expect(store.unshown().map(({ says }) => says)).toEqual([words.over, words.over])
  }
})

test('taking an earlier priority along replaces a refusal on the new board', async () => {
  const server = one()
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  const earlier = change('priority', 0, 3)
  store.call(earlier).catch(() => undefined)
  await loadBackup(server, store)
  const take = store.unsaved()[0]
  server.byHand.add('edit')
  const current = outcome(store.call(change('priority', 0, 2)))
  held(server).refuse(400, 'Try again.')
  await current
  const refused = store.unsaved().find(({ state }) => state === 'refused')
  take?.again()
  expect(opsOf(store)).toEqual([earlier])
  held(server).refuse(400, 'Try later.')
  await until('the new refusal', () => store.unsaved()[0]?.says === 'Try later.')
  refused?.again()
  expect(server.held).toHaveLength(0)
  expect(opsOf(store)).toEqual([earlier])
})

test.each([401, 409, 500])('after an uncertain edit only a core conflict settles the warning (%i)', async (status) => {
  const server = one()
  const store = await open(server)
  server.byHand.add('edit')
  const first = outcome(store.call(change('priority', 0, 2)))
  const id = held(server).call.request_id
  held(server).refuse(500, 'Check first.')
  await first
  store.unsaved()[0]?.again()
  held(server).refuse(status, 'Try later.')
  if (status === 401) {
    await until('the key to expire', () => store.standing().is === 'over')
    expect(store.unsaved()).toMatchObject([{ mayBeDone: true, says: words.overUnsure }])
    return
  }
  await until('the refusal', () => store.unsaved()[0]?.says === 'Try later.')
  expect(store.unsaved()[0]?.mayBeDone).toBe(status !== 409)
  store.unsaved()[0]?.again()
  expect(held(server).call.request_id === id).toBe(status !== 409)
})

test('an unconfirmed folder save stays in doubt even on the first refusal', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('write_docs_text')
  const save = outcome(store.call({ window: { write_docs_text: { id: 1, revision: 0, edit: { restore: { change: 1 } } } } }))
  held(server).refuse(400, 'Check the file.', { uncertain: true })
  await save
  expect(store.unsaved()[0]?.mayBeDone).toBe(true)
})

test('after a lost reply an early refusal still leaves the request in doubt', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('comment')
  const first = outcome(store.call({ comment: { id: 'TST-1', body: 'Only once' } }))
  const id = held(server).call.request_id
  held(server).lose({ done: true })
  await until('retry', () => server.held.length > 0)
  held(server).refuse(400, 'Not all of it arrived.')
  await first
  expect(store.unsaved()[0]?.mayBeDone).toBe(true)
  store.unsaved()[0]?.again()
  expect(held(server).call.request_id).toBe(id)
})

test('after an uncertain change a conflict on the hook file gives no proof about the first try', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('change_hooks')
  const first = outcome(store.call({ window: { change_hooks: { place: 'one', does: 'add', seen: 'a' } } }))
  held(server).refuse(500, 'Check first.')
  await first
  store.unsaved()[0]?.again()
  held(server).refuse(409, 'The file changed.')
  await until('the conflict', () => store.unsaved()[0]?.says === 'The file changed.')
  expect(store.unsaved()[0]?.mayBeDone).toBe(true)
})

test('after going back, a new edit starts with the draft that is there in the backup', async () => {
  const server = one()
  const key = 'draft.TST-1.comment'
  server.drafts.set(key, { key, value: { from: '', text: 'Later' }, at: 5 })
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'Only here')
  store.saveDrafts()
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  server.drafts.set(key, { key, value: { from: '', text: 'Earlier' }, at: 2 })
  await until('back', () => store.standing().is === 'here')
  expect(server.names()).not.toContain('set_draft')
  const held = store.unsaved().find(({ says }) => says === words.otherData)
  expect(held?.canDrop).toBe(true)
  held?.drop()
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Earlier')
  store.write('TST-1', 'comment', 'Earlier and more')
  store.saveDrafts()
  await until('the new edit', () => server.names().includes('set_draft'))
  expect(server.sent.find(({ op }) => JSON.stringify(op).includes('set_draft'))?.op).toEqual({
    window: { set_draft: { key, there: 'Earlier', value: { from: '', text: 'Earlier and more' } } },
  })
})

test('after going back a field shows the draft of the backup, and the words from before stay in the list', async () => {
  const server = one()
  const key = 'draft.TST-1.comment'
  server.drafts.set(key, { key, value: { from: '', text: 'Later' }, at: 5 })
  const store = await open(server)
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  store.write('TST-1', 'comment', 'Only here')
  server.comeBack('two', { rows: [row('TST-1')], at: 40 })
  server.drafts.set(key, { key, value: { from: '', text: 'Earlier' }, at: 2 })
  await until('back', () => store.standing().is === 'here')
  // Whoever goes on writing sees what the backup had, so nothing is written over unseen.
  expect(store.drafts('TST-1').drafts['comment']?.text).toBe('Earlier')
  store.write('TST-1', 'comment', 'Earlier and more')
  store.saveDrafts()
  await until('the draft there', () => draftOn(server, key) === 'Earlier and more')
  expect(server.sent.filter(({ op }) => JSON.stringify(op).includes('set_draft'))).toMatchObject([
    { op: { window: { set_draft: { key, there: 'Earlier' } } } },
  ])
  expect(store.unsaved()).toMatchObject([
    { op: { window: { set_draft: { key, value: { text: 'Only here' } } } }, state: 'only_here', says: words.otherData },
  ])
})

for (const when of ['before the press', 'while the draft was being saved'] as const) {
  test(`Undo of a text that was put away never writes it into a backup that came ${when}`, async () => {
    const server = new Listed([row('TST-1', { title: 'As it was' })])
    const store = await open(server)
    const said = putAwayIn(store)
    ;(await asksAboutTheTitle(server, store)).answer('theirs', 'Theirs')
    expect(said).toMatchObject([{ text: 'Mine' }])
    await until('all of it to be saved', () => !store.hasUnsaved() && !server.drafts.has('draft.TST-1.title'))
    server.change('TST-1', null)
    await until('the row to go', () => store.row('TST-1') === undefined)
    if (when !== 'before the press') {
      server.byHand.add('set_draft')
      said[0]?.undo()
      store.saveDrafts()
      expect(held(server).name).toBe('set_draft')
    }
    server.goAway()
    await until('the window to notice', () => store.standing().is === 'away')
    server.byHand.clear()
    server.comeBack('two', { rows: [row('TST-1', { title: 'Another issue' })], at: 40 })
    await until('the other data', () => store.standing().is === 'here' && store.row('TST-1')?.title === 'Another issue')
    const before = server.sent.length
    if (when === 'before the press') said[0]?.undo()
    // The words are still there, and wait for a decision.
    await until('the words', () => store.unsaved().some(({ op }) => textOf(prefOf(op)?.value) === 'Mine'))
    expect(store.unsaved()).toMatchObject([{ says: words.otherData, needsYou: true }])
    store.saveDrafts()
    await settled()
    expect(JSON.stringify(server.sent.slice(before))).not.toContain('Mine')
    expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
    // If somebody takes them along, they still say what they were written over. So the window
    // asks before they go over the other issue's title.
    store.unsaved()[0]?.again()
    expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'Theirs', text: 'Mine' })
  })
}

test('what the owner kept is alone in the field, also if another window had joined both texts', async () => {
  for (const text of ['Mine Theirs', 'Theirs Mine']) {
    const server = one()
    const store = await open(server)
    const asked = await asksAboutTheTitle(server, store)
    const key = 'draft.TST-1.title'
    await until('the draft to be saved', () => server.drafts.has(key))
    // Another window found a late draft with the other text, and put one behind the other.
    server.drafts.set(key, { key, value: { from: 'As it was', text }, at: 9 })
    server.changePart('drafts', {})
    await until('the joined text', () => store.drafts('TST-1').drafts['title']?.text === text)
    const said = putAwayIn(store)
    asked.answer('theirs', 'Theirs')
    expect(store.drafts('TST-1').drafts['title']).toBeUndefined()
    expect(said).toMatchObject([{ text: 'Mine' }])
    await until('it to be gone everywhere', () => !server.drafts.has(key))
  }
})

test('whoever goes on typing is told too that nothing is saved: the time counts from the first save that waits', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('rows')
  server.change('TST-2', { priority: 1 })
  await until('the rows to be asked for', () => server.held.length === 1)
  const first = held(server)
  server.cut()
  await until('the rows to be asked for again', () => server.streams === 1 && server.held.length === 1 && server.held[0] !== first)
  vi.useFakeTimers({ toFake: ['Date'] })
  const states: (string | undefined)[] = []
  let text = ''
  // Each second a pause: it saves the draft, and the new one takes the place of the one that waits.
  for (let second = 0; second <= 6; second++) {
    text += 'a'
    store.write('TST-1', 'comment', text)
    store.saveDrafts()
    states.push(store.drafts('TST-1').states['comment']?.state)
    vi.setSystemTime(Date.now() + 1_000)
  }
  expect(states).toEqual(['saving', 'saving', 'saving', 'saving', 'saving', 'only_here', 'only_here'])
  expect(store.standing().is).toBe('here')
  expect(server.names()).not.toContain('set_draft')
  expect(store.unshown()).toMatchObject([{ state: 'only_here', says: words.notTakenYet }])
})

async function undoDescription() {
  const server = one()
  const store = await open(server)
  const said = putAwayIn(store)
  store.write('TST-1', 'description', 'My long text', 'As it was')
  server.byHand.add('edit')
  store.saveField({ issue: 'TST-1' }, 'description', 'shown')?.catch(() => undefined)
  held(server).refuse(409, 'It is something else now.', { what: 'TST-1', field: 'description', now: 'Theirs', changed: { issue: 'TST-1' } })
  await until('the question', () => store.unsaved()[0]?.state === 'changed')
  store.unsaved()[0]?.answer('theirs', 'Theirs')
  await until('all of it to be saved', () => !store.hasUnsaved() && !server.drafts.has('draft.TST-1.description'))
  server.byHand.clear()
  said[0]?.undo()
  return { server, store }
}

test('what Undo brings back is a draft at once, and goes out with the last letters if the window closes', async () => {
  const { server, store } = await undoDescription()
  expect(store.drafts('TST-1').drafts['description']).toEqual({ from: 'Theirs', text: 'My long text' })
  expect(store.leave('begin')).toBe('saving')
  await until('the words on the server', () => draftOn(server, 'draft.TST-1.description') === 'My long text')
  expect(server.names()).not.toContain('view')
  expect(server.drafts.get('draft.TST-1.description')?.value).toEqual({ from: 'Theirs', text: 'My long text' })
})

test('leaving the description sends what was typed after Undo once, over what the question showed', async () => {
  const { server, store } = await undoDescription()
  server.byHand.add('edit')
  store.write('TST-1', 'description', 'My long text and more', 'Changed again')
  const what = { issue: 'TST-1' }
  const saved = store.saveField(what, 'description', 'typed')
  expect(server.held.map(({ call }) => call.op)).toEqual([change('description', 'Theirs', 'My long text and more')])
  held(server).answer([2])
  await saved
  expect(store.saveField(what, 'description', 'typed')).toBeUndefined()
})

test.each(['Fresh idea', 'My long text'])('Escape after Undo starts a new draft over what the field shows: %s', async (text) => {
  const { server, store } = await undoDescription()
  const now = { ...row('TST-1'), description: 'Newer still' }
  server.rows.set(now.id, now)
  store.write(now.id, 'description', null)
  store.write(now.id, 'description', text, 'Changed again')
  expect(store.drafts(now.id).drafts['description']).toEqual({ from: 'Changed again', text })
  await store.saveField({ issue: now.id }, 'description', 'typed')?.catch(() => undefined)
  expect(server.rows.get(now.id)).toMatchObject({ description: now.description })
  expect(store.unsaved()).toMatchObject([{ state: 'changed', both: { now: now.description, mine: text } }])
})

test('after Undo, a newer draft from another window stays in the field when it is left', async () => {
  const { server, store } = await undoDescription()
  const key = 'draft.TST-1.description'
  await until('the restored draft', () => store.drafts('TST-1').states['description']?.state === 'saved')
  const other = { from: 'Theirs', text: 'Other draft' }
  server.drafts.set(key, { key, value: other, at: 9 })
  server.changePart('drafts', {})
  await until('the other draft', () => store.drafts('TST-1').drafts['description']?.text === other.text)
  expect(store.saveField({ issue: 'TST-1' }, 'description', 'typed')).toBeUndefined()
  expect(store.drafts('TST-1').drafts['description']).toEqual(other)
})

test('Undo after a backup puts the words into the list at once, and asks nothing', async () => {
  const server = new Listed([row('TST-1', { title: 'As it was' })])
  const store = await open(server)
  const said = putAwayIn(store)
  ;(await asksAboutTheTitle(server, store)).answer('theirs', 'Theirs')
  await until('all of it to be saved', () => !store.hasUnsaved())
  server.goAway()
  await until('the window to notice', () => store.standing().is === 'away')
  server.comeBack('two', { rows: [row('TST-9')], at: 40 })
  await until('the other data', () => store.standing().is === 'here' && store.row('TST-9') !== undefined)
  said[0]?.undo()
  expect(store.unsaved()).toMatchObject([{ says: words.otherData, needsYou: true }])
  expect(store.leave('begin')).toBe('needs_you')
  expect(server.names()).not.toContain('view')
})

test('a newer name for the owner shows, also while the accounts are asked for again and again', async () => {
  const server = one()
  const store = await open(server)
  server.answers['call_owner'] = () => {
    server.changePart('crew', { owner_name: 'Mine' })
    return [1]
  }
  server.byHand.add('accounts')
  store.watch({ window: 'accounts' }, { parts: ['crew'] })
  await store.call({ owner: { call_owner: { name: 'Mine' } } })
  await until('my name', () => store.basics()?.owner_name === 'Mine')
  server.changePart('crew', { owner_name: 'Newer' })
  await until('the newer one', () => store.basics()?.owner_name === 'Newer')
  expect(server.held).toHaveLength(1)
})

test('a page with a slow question that is left and opened again never has two of them on their way', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  for (const owner_name of ['A', 'B', 'C', 'D', 'E', 'F']) {
    const leave = store.watch(op, { parts: ['crew'] })
    await until('it to be asked', () => server.held.length > 0)
    leave()
    // Nobody waits for it any more, and the connection is free.
    expect(server.held).toHaveLength(0)
    server.changePart('crew', { owner_name })
    await until('the name', () => store.basics()?.owner_name === owner_name)
    expect(server.held).toHaveLength(0)
  }
  store.watch(op, { parts: ['crew'] })
  // Left and opened again in one breath.
  store.watch(op, { parts: ['crew'] })()
  await until('it to be asked', () => server.held.length === 1)
  held(server).answer(7)
  await until('the answer', () => store.answered(op).answer === 7)
})

test('a page that is left and opened again in one breath gets its answer', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  store.watch(op, { parts: ['crew'] })()
  store.watch(op, { parts: ['crew'] })
  await until('it to be asked', () => server.held.length === 1)
  held(server).answer(7)
  await until('the answer', () => store.answered(op).answer === 7)
})

test('a page opened again while its question is ending keeps the last answer until the next one', async () => {
  const server = one()
  const store = await open(server)
  const op = { window: 'accounts' } as const
  server.byHand.add('accounts')
  const leave = store.watch(op, { parts: ['crew'] })
  held(server).answer(1)
  await until('the first answer', () => store.answered(op).answer === 1)
  const again = store.askAgain(op)
  expect(held(server).name).toBe('accounts')
  leave()
  // A change comes in while the old question is ending.
  server.byHand.add('rows')
  server.change('TST-1', { priority: 1 })
  await until('the rows', () => server.held[0]?.name === 'rows')
  store.watch(op, { parts: ['crew'] })
  expect(store.answered(op).answer).toBe(1)
  held(server).answer()
  await again
  held(server).answer(2)
  await until('the next answer', () => store.answered(op).answer === 2)
})

test('many slow questions at once leave a connection for what somebody types, and each gets its turn', async () => {
  const server = one()
  const store = await open(server)
  const folders = ['/a', '/b', '/c', '/d', '/e']
  const op = (folder: string) => ({ window: { look_at_folder: { folder } } }) as const
  server.byHand.add('look_at_folder').add('github')
  for (const folder of folders) store.watch(op(folder), { parts: ['backups'] })
  const called = Array.from({ length: 5 }, () => outcome(store.call({ window: 'github' })))
  // A window has six connections, and one of them is for its news.
  await until('the first ones', () => server.held.length === 3)
  await settled()
  expect(server.held.map(({ name }) => name).sort()).toEqual(['github', 'github', 'look_at_folder'])
  expect(await outcome(store.edit(edit('TST-1', 'title', 'The issue TST-1', 'Mine')))).toBe('kept')
  for (let i = 0; i < 10; i++) {
    await until('the next one', () => server.held.length > 0)
    held(server).answer(1)
  }
  expect(await Promise.all(called)).toEqual(Array.from({ length: 5 }, () => 'kept'))
  await until('all of them', () => folders.every((folder) => store.answered(op(folder)).answer === 1))
})

test('each watched question gets its full turn even when the one before it hangs', async () => {
  const server = one()
  const store = await open(server, { others: 100 })
  const backups = { window: 'backups' } as const
  const accounts = { window: 'accounts' } as const
  server.byHand.add('backups').add('accounts')
  vi.useFakeTimers()
  store.watch(backups, { parts: ['backups'] })
  store.watch(accounts, { parts: ['crew'] })
  await vi.advanceTimersByTimeAsync(100)
  expect(store.answered(backups).problem).toBe(words.noAnswerToThis)
  expect(held(server).name).toBe('accounts')
  // The first one wants to try again. The second still has time to answer.
  await vi.advanceTimersByTimeAsync(99)
  expect(store.answered(accounts).problem).toBeUndefined()
  expect(held(server).name).toBe('accounts')
  held(server).answer(7)
  await vi.advanceTimersByTimeAsync(0)
  expect(store.answered(accounts).answer).toBe(7)
  expect(held(server).name).toBe('backups')
})

test('whoever asks something slow once hears after the usual time, and not after the long one', async () => {
  const server = one()
  const store = await open(server, { answer: 15, others: 60_000 })
  server.byHand.add('github')
  expect(await outcome(store.call({ window: 'github' }))).toEqual(new Lost(words.away))
  expect(server.names().filter((name) => name === 'github')).toHaveLength(2)
})

test('a one-time slow call can run out of time waiting for a turn, also on its second try', async () => {
  const server = one()
  const store = await open(server, { answer: 100 })
  server.byHand.add('github')
  vi.useFakeTimers()
  const called = Array.from({ length: 3 }, () => outcome(store.call({ window: 'github' })))
  // Let all three clocks run out before the first two hear that their calls ended.
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(server.held).toHaveLength(2)
    vi.advanceTimersByTime(100)
    await vi.advanceTimersByTimeAsync(0)
  }
  expect(server.held).toHaveLength(0)
  expect(server.names().filter((name) => name === 'github')).toHaveLength(4)
  expect(await Promise.all(called)).toEqual([new Lost(words.away), new Lost(words.away), new Lost(words.away)])
})

test('nothing else waits while the window asks another program or disk', async () => {
  for (const other of ['github', 'repos_to_choose', 'mac_shows', 'backups', 'kept_in_copies', { before_going_back: { backup: '/b' } }, { fit: { folder: '/c' } }] as const) {
    expect(asksOthers({ window: other }), JSON.stringify(other)).toBe(true)
  }
  for (const op of ['accounts', { look_at_folder: { folder: '/a' } }] as const) {
    const server = one()
    const store = await open(server)
    server.byHand.add(typeof op === 'string' ? op : Object.keys(op).join())
    store.watch({ window: op }, { parts: ['crew'] })
    await until('it to be asked', () => server.held.length === 1)
    // Now it is asked with everything else.
    held(server).answer(1)
    server.changePart('crew', { owner_name: 'A new name' })
    await until('it to be asked again', () => server.held.length === 1)
    await until('the name', () => store.basics()?.owner_name === 'A new name')
  }
})

test('a slow question that ends only after the next connection has begun is asked there', async () => {
  const server = one()
  const { call } = server
  const breaks: (() => void)[] = []
  // The browser may say late that a request was ended.
  server.call = (one, until) => (JSON.stringify(one.op).includes('accounts') && breaks.length === 0
    ? new Promise((_, broken) => { breaks.push(() => { broken(new Lost('ended')) }) })
    : call(one, until))
  server.answers['accounts'] = () => 3
  const store = await open(server)
  const op = { window: 'accounts' } as const
  store.watch(op, { parts: ['crew'] })
  await until('it to be asked', () => breaks.length === 1)
  const opened = countsStreams(server)
  server.cut()
  await until('the next connection', () => opened() === 1 && server.streams === 1)
  server.change('TST-1', { title: 'Another' })
  await until('its news', () => store.row('TST-1')?.title === 'Another')
  for (const end of breaks) end()
  await until('the answer', () => store.answered(op).answer === 3)
  expect(store.answered(op).problem).toBeUndefined()
})

async function twoTitlesOnTheirWay() {
  const server = new Listed([row('TST-1', { title: 'Old' })])
  const store = await open(server)
  const what = { issue: 'TST-1' }
  server.byHand.add('edit')
  store.write('TST-1', 'title', 'A', 'Old')
  store.saveField(what, 'title', 'shown')?.catch(() => undefined)
  store.write('TST-1', 'title', 'B', 'Old')
  store.saveField(what, 'title', 'shown')?.catch(() => undefined)
  return { server, store, what }
}

test('whoever goes back to an earlier text while a later one waits to be saved keeps it in the field', async () => {
  const { server, store, what } = await twoTitlesOnTheirWay()
  // They change their mind, and haven't left the field yet.
  store.write('TST-1', 'title', 'A', 'Old')
  held(server).answer()
  await until('the second one to be on its way', () => server.held.length === 1)
  expect(store.drafts('TST-1').drafts['title']?.text).toBe('A')
  held(server).answer()
  await until('both to be saved', () => server.rows.get('TST-1')?.title === 'B' && store.unsaved().length === 0)
  expect(store.drafts('TST-1').drafts['title']).toEqual({ from: 'B', text: 'A' })
  server.byHand.clear()
  // And leaving the field saves it.
  await store.saveField(what, 'title', 'typed')
  expect(server.rows.get('TST-1')?.title).toBe('A')
  await until('the draft to go', () => store.drafts('TST-1').drafts['title'] === undefined)
})

test('after a reset and a refusal, leaving the field never sends the first title twice', async () => {
  const { server, store, what } = await twoTitlesOnTheirWay()
  // Escape puts the draft away. The field shows the second title, and they type the first again.
  store.write('TST-1', 'title', null)
  expect(store.row('TST-1')?.title).toBe('B')
  store.write('TST-1', 'title', 'A', 'B')
  held(server).answer()
  await until('the second title', () => server.held.length === 1)
  held(server).refuse(400, 'That title is too long.')
  await until('the refusal', () => store.unsaved().some(({ state }) => state === 'refused'))
  expect(store.saveField(what, 'title', 'typed')).toBeUndefined()
  expect(server.names().filter((name) => name === 'edit')).toHaveLength(2)
})

test.each(['drafts_named', 'drafts'])('an older answer to %s never brings back what stood in a draft before another window wrote there', async (asks) => {
  const server = one()
  const store = await open(server)
  const key = 'draft.TST-1.comment'
  store.write('TST-1', 'comment', 'Old')
  await until('the draft', () => store.drafts('TST-1').states['comment']?.state === 'saved')
  const old = [{ key, value: { from: '', text: 'Old' }, at: 5 }]
  // The server reads the drafts, and the answer takes its time.
  server.byHand.add('drafts_named').add('drafts')
  if (asks === 'drafts') server.changePart('drafts', {})
  else server.changeDraft(key, 'Old')
  await until('the drafts to be asked for', () => server.held.length === 1)
  const load = held(server)
  expect(load.name).toBe(asks)
  // Meanwhile another window writes there, and this one wants to put away what it knew.
  server.drafts.set(key, { key, value: { from: '', text: 'Theirs' }, at: 9 })
  store.putAway('TST-1', 'comment', 'Old')
  await until('the other text', () => store.drafts('TST-1').drafts['comment']?.text === 'Theirs')
  const seen: (string | undefined)[] = []
  store.subscribe(() => { seen.push(store.drafts('TST-1').drafts['comment']?.text) })
  load.answer(old)
  await until('it to be asked for once more', () => server.held.length === 1 && held(server) !== load)
  // One more letter goes behind their text, and never over it.
  store.write('TST-1', 'comment', `${store.drafts('TST-1').drafts['comment']?.text ?? ''}!`)
  held(server).answer()
  await until('it to be saved', () => draftOn(server, key)?.endsWith('!') === true)
  expect(draftOn(server, key)).toBe('Theirs!')
  expect(seen).not.toContain('Old')
})

test('words about a check that already stand in its own draft aren’t kept a second time, and nor is what nobody wrote', async () => {
  const server = one()
  const store = await open(server)
  server.byHand.add('check')
  const refused = async (pass: boolean, text: string) => {
    const said = outcome(store.call(verdict(pass, text)))
    held(server).refuse(400, 'Try again.')
    await said
  }
  // What "Accept" says without words of the owner's.
  await refused(true, 'Accepted.')
  store.write('TST-1', 'send back 12', 'The card still shows it ')
  await refused(false, 'The card still shows it')
  await refused(true, 'Accepted.')
  expect(Object.keys(store.drafts('TST-1').drafts)).toEqual(['send back 12'])
  // Words that stand nowhere else are kept.
  await refused(false, 'Something else')
  await refused(true, 'Accepted.')
  expect(store.drafts('TST-1').drafts).toMatchObject({ 'send back 12': { text: 'The card still shows it ' }, check: { text: 'Something else' } })
})

test('issueValue ignores names inherited from Object.prototype', async () => {
  const store = await open(one())
  const view = { id: 'TST-1', team: 'TST', title: 'The issue TST-1' } as IssueView
  expect(store.issueValue('toString' as Field, view)).toBeUndefined()
  expect(store.issueValue('constructor' as Field, view)).toBeUndefined()
})

test('valueNow ignores names inherited from Object.prototype', async () => {
  // Give the issue row an own property keyed by `String(Object.prototype.toString)` so
  // reverting `Object.hasOwn(plain, field)` to `field in plain` leaks `'leaked'` instead of `undefined`.
  const toStringKey = String(Object.getOwnPropertyDescriptor(Object.prototype, 'toString')?.value as () => string)
  const leaked = { [toStringKey]: 'leaked' } as Partial<IssueRow>
  const store = await open(new Listed([row('TST-1', leaked), row('TST-2')]))
  for (const what of [{ team: 'TST' }, { issue: 'TST-1' }] as const) {
    expect(store.valueNow(what, 'toString' as Field)).toBeUndefined()
    expect(store.valueNow(what, 'constructor' as Field)).toBeUndefined()
    expect(store.valueNow(what, 'valueOf' as Field)).toBeUndefined()
    expect(store.valueNow(what, '__proto__' as Field)).toBeUndefined()
  }
  expect(store.valueNow({ issue: 'TST-1' }, 'cycle')).toBeNull()
  expect(store.valueNow({ team: 'TST' }, 'name')).toBe('Test')
  expect(store.valueNow({ issue: 'TST-1' }, 'title')).toBe('The issue TST-1')
})

test('removing a label shows at once even when another team uses the same name', () => {
  const label = { id: 1, team: 'OTH', name: 'Small', color: null, group: 'Size', pick_one: true }
  const known = { ...fewBasics, labels: [label, { ...label, id: 2, team: 'TST' }] }
  const view = { id: 'TST-1', team: 'TST', labels: ['Size › Small'], comments: [] } as unknown as IssueView
  const remove = edit('TST-1', 'labels', { add: [2], remove: [] }, { add: [], remove: [2] })
  expect(viewWith(view, { edit: remove }, known, 0).labels).toEqual([])
})

test('rowWith, basicsWith, and viewWith ignore names inherited from Object.prototype', () => {
  const inherited = [
    { field: 'toString' as Field, from: null, to: 'leaked' },
    { field: 'constructor' as Field, from: null, to: 'leaked' },
    { field: 'valueOf' as Field, from: null, to: 'leaked' },
    { field: '__proto__' as Field, from: null, to: 'leaked' },
  ]
  const beforeRow = row('TST-1')
  const rows = new Map([[beforeRow.id, beforeRow]])
  const nextRow = rowWith(beforeRow, { edit: [{ what: { issue: 'TST-1' }, changes: inherited }] }, rows, fewBasics, 0)
  expect(nextRow).toEqual(beforeRow)
  expect(rowWith(beforeRow, { edit: edit('TST-1', 'title', beforeRow.title, 'Updated') }, rows, fewBasics, 0).title).toBe('Updated')

  const nextBasics = basicsWith(fewBasics, { what: { team: 'TST' }, changes: inherited })
  expect(nextBasics.teams[0]).toEqual(fewBasics.teams[0])
  for (const key of ['toString', 'constructor', 'valueOf', '__proto__']) {
    expect(Object.hasOwn(nextBasics.teams[0] ?? {}, key), key).toBe(false)
  }
  const renamed = basicsWith(fewBasics, { what: { team: 'TST' }, changes: [{ field: 'name', from: 'Test', to: 'Renamed' }] })
  expect(renamed.teams[0]?.name).toBe('Renamed')
  const cycles = { weeks: 1, weekday: 1, ahead: 1, carry: true }
  expect(basicsWith(fewBasics, { what: { team: 'TST' }, changes: [{ field: 'cycles', from: null, to: cycles }] }).teams[0]?.cycles).toEqual(cycles)

  const beforeView = { id: 'TST-1', team: 'TST', title: 'The issue TST-1', comments: [] } as unknown as IssueView
  const nextView = viewWith(beforeView, { edit: [{ what: { issue: 'TST-1' }, changes: inherited }] }, fewBasics, 0)
  expect(nextView).toEqual(beforeView)
  expect(viewWith(beforeView, { edit: edit('TST-1', 'title', beforeView.title, 'Updated') }, fewBasics, 0).title).toBe('Updated')
  // A milestone is one of its project, on the page of the issue as in the list.
  const inOne: IssueView = { ...beforeView, project: 1, milestone: { id: 5, name: 'First' } }
  expect(viewWith(inOne, { edit: edit('TST-1', 'project', 1, 2) }, fewBasics, 0)).not.toHaveProperty('milestone')
  const known = { ...fewBasics, projects: [{ id: 1, milestones: [{ id: 5, name: 'First' }, { id: 6, name: 'Second' }] }] as unknown as typeof fewBasics.projects }
  expect(viewWith(inOne, { edit: edit('TST-1', 'milestone', 5, 6) }, known, 0).milestone).toEqual({ id: 6, name: 'Second' })
  expect(viewWith(inOne, { edit: edit('TST-1', 'milestone', 5, null) }, known, 0)).not.toHaveProperty('milestone')
})
