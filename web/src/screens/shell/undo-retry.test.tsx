import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed, row, type Held } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { Edit } from '../../wire/Edit.ts'
import { changeMeans } from '../issue/means-changes.ts'
import { NewIssues } from '../new/filing.ts'
import { notesIn } from '../new/notes.ts'
import { lastChange, UndoingProvider, useUndoing, type Undoing } from './undoing.tsx'

// ⌘Z while a change goes out a second time, with the real Undo and the real store.

/** What ends the effects of the picture that was drawn last. */
const ends = vi.hoisted(() => [] as (() => void)[])
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
  // Undo hears of changes in an effect, and none runs without a browser.
  useLayoutEffect: (does: () => (() => void) | undefined) => {
    const end = does()
    if (end) ends.push(end)
  },
}))
vi.mock('../../parts/toast.tsx', async (original) => ({
  ...await original<typeof import('../../parts/toast.tsx')>(), toast: vi.fn(() => () => undefined),
}))
// The files on their way listen to the window.
beforeEach(() => { vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { pathname: '/' } })) })

const stores: Store[] = []
afterEach(() => {
  for (const end of ends.splice(0)) end()
  for (const store of stores.splice(0)) store.close()
  vi.unstubAllGlobals()
})
const history = { window: { can_go_back: { limit: 20 } } } as const

/** A window in which one change was made and saved: `older`. No test may lose that one. */
async function opened(older: number) {
  const server = new Listed(['TST-1', 'TST-2'].map((id) => row(id, { title: `The issue ${id}` })))
  server.answers['can_go_back'] = () => ({ lines: [{ event: older, by: 'owner', issue: 'TST-1', what: 'issue.priority', can_undo: true, together: 0, step: null }], looked_to: null })
  server.answers['undo'] = () => ({ events: [], message: 'Taken back.', needs_account: [] })
  const store = new Store(server, { first: 5, longest: 10 })
  stores.push(store)
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  store.watch(history, { anyIssue: true })
  await vi.waitFor(() => { expect(store.answered(history).answer).toBeDefined() })
  let undoing: Undoing | undefined
  function Screen() {
    undoing = useUndoing()
    return null
  }
  renderToStaticMarkup(<StoreProvider store={store} starting={() => null}><UndoingProvider><Screen /></UndoingProvider></StoreProvider>)
  if (!undoing) throw new Error('The screen did not open.')
  const its = undoing
  its.noted([older], ['TST-1'])
  /** The events that ⌘Z took back so far. */
  const undone = () => server.sent.flatMap(({ op }) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'undo' in op.owner ? [op.owner.undo.event] : [])
  /** Changes a title, as a page does it. */
  const change = (id: string) => {
    const edits: Edit[] = [{ what: { issue: id }, changes: [{ field: 'title', from: `The issue ${id}`, to: 'Mine' }] }]
    its.sent(store.edit(edits, (events) => { its.noted(events, [id]) }))
  }
  const isHeld = async (words: string): Promise<Held> => {
    const find = () => server.held.find(({ call }) => JSON.stringify(call.op).includes(words))
    await vi.waitFor(() => { expect(find()).toBeDefined() })
    const held = find()
    if (!held) throw new Error('Nothing is held.')
    return held
  }
  const unsaved = (words: string) => store.unsaved().find(({ op, needsYou }) => needsYou && JSON.stringify(op).includes(words))
  const needsYou = async (words: string) => {
    await vi.waitFor(() => { expect(unsaved(words)).toBeDefined() })
    const one = unsaved(words)
    if (!one) throw new Error('Nothing waits.')
    return one
  }
  return { server, store, undoing: its, undone, change, isHeld, needsYou }
}
type Opened = Awaited<ReturnType<typeof opened>>
/** Long enough for ⌘Z to do what it would do too early. */
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 40))

/** The ways on which a change of the title of TST-1 goes out once more. */
const retries: Record<string, (its: Opened) => Promise<void>> = {
  'after a no, by “Save it again”': async ({ isHeld, needsYou }) => {
    ;(await isHeld('TST-1')).refuse(400, 'Not this one.')
    ;(await needsYou('TST-1')).again()
  },
  'after a fault, as the same request': async ({ isHeld, needsYou }) => {
    ;(await isHeld('TST-1')).refuse(500, 'Something broke.')
    ;(await needsYou('TST-1')).again()
  },
  'by “Use mine”': async ({ isHeld, needsYou }) => {
    ;(await isHeld('TST-1')).refuse(409, 'It is another one by now.', { field: 'title', now: 'Theirs', what: 'TST-1' })
    ;(await needsYou('TST-1')).answer('mine')
  },
  'let go while Nonlinear was away, and taken back': async ({ server, store, isHeld }) => {
    await isHeld('TST-1')
    server.goAway()
    await vi.waitFor(() => { expect(store.unsaved()[0]?.canDrop).toBe(true) })
    const back = store.unsaved()[0]?.drop()
    await aMoment()
    back?.()
    server.comeBack()
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  },
}
let older = 100
for (const [how, goesAgain] of Object.entries(retries)) {
  test(`⌘Z waits for a change that goes out once more: ${how}`, async () => {
    older += 10
    const its = await opened(older)
    its.server.byHand.add('edit')
    its.change('TST-1')
    const before = lastChange()
    await goesAgain(its)
    const held = await its.isHeld('TST-1')
    // The "Undo" of a message from before this one isn't what ⌘Z is for.
    expect(lastChange()).toBeGreaterThan(before)
    expect(its.undoing.undoLast()).toBe(true)
    await aMoment()
    expect(its.undone()).toEqual([])
    held.answer([older + 1])
    await vi.waitFor(() => { expect(its.undone()).toEqual([older + 1]) })
    its.undoing.undoLast()
    await vi.waitFor(() => { expect(its.undone()).toEqual([older + 1, older]) })
  })
}

test('two changes go out once more at the same time: ⌘Z is about the one that went last, and then about the other', async () => {
  const { server, undoing, undone, change, isHeld, needsYou } = await opened(200)
  server.byHand.add('edit')
  for (const id of ['TST-1', 'TST-2']) {
    change(id)
    ;(await isHeld(id)).refuse(500, 'Something broke.')
    await needsYou(id)
  }
  ;(await needsYou('TST-1')).again()
  ;(await needsYou('TST-2')).again()
  const [one, two] = [await isHeld('TST-1'), await isHeld('TST-2')]
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([])
  two.answer([202])
  // The first one still has no answer, and nobody asked for that one to go back.
  await vi.waitFor(() => { expect(undone()).toEqual([202]) })
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([202])
  one.answer([203])
  await vi.waitFor(() => { expect(undone()).toEqual([202, 203]) })
  undoing.undoLast()
  await vi.waitFor(() => { expect(undone()).toEqual([202, 203, 200]) })
})

test('two changes go out once more, and ⌘Z is pressed twice: each takes back one of them, and none the change before', async () => {
  const { server, undoing, undone, change, isHeld, needsYou } = await opened(250)
  server.byHand.add('edit')
  for (const id of ['TST-1', 'TST-2']) {
    change(id)
    ;(await isHeld(id)).refuse(400, 'Not this one.')
    ;(await needsYou(id)).again()
  }
  const [one, two] = [await isHeld('TST-1'), await isHeld('TST-2')]
  undoing.undoLast()
  undoing.undoLast()
  two.answer([252])
  await vi.waitFor(() => { expect(undone()).toEqual([252]) })
  await aMoment()
  expect(undone()).toEqual([252])
  one.answer([253])
  await vi.waitFor(() => { expect(undone()).toEqual([252, 253]) })
})

test.each([400, 500])('a change that is refused once more (%i) takes nothing back in its place, and the next ⌘Z goes on', async (status) => {
  const { server, undoing, undone, change, isHeld, needsYou } = await opened(300 + status)
  server.byHand.add('edit')
  change('TST-1')
  ;(await isHeld('TST-1')).refuse(500, 'Something broke.')
  ;(await needsYou('TST-1')).again()
  const held = await isHeld('TST-1')
  undoing.undoLast()
  held.refuse(status, 'Not again.')
  await needsYou('TST-1')
  await aMoment()
  expect(undone()).toEqual([])
  undoing.undoLast()
  await vi.waitFor(() => { expect(undone()).toEqual([300 + status]) })
})

test('a change waits because Nonlinear is away: ⌘Z says that nothing can be done now, as with a first try', async () => {
  const { server, store, undoing, undone, change, isHeld, needsYou } = await opened(900)
  server.byHand.add('edit')
  change('TST-1')
  ;(await isHeld('TST-1')).refuse(500, 'Something broke.')
  await needsYou('TST-1')
  server.goAway()
  await vi.waitFor(() => { expect(store.standing().is).toBe('away') })
  ;(await needsYou('TST-1')).again()
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([])
  server.comeBack()
  const held = await isHeld('TST-1')
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([])
  held.answer([901])
  await vi.waitFor(() => { expect(undone()).toEqual([901]) })
})

const kept = () => {
  const all = new Map<string, string>()
  return { getItem: (key: string) => all.get(key) ?? null, setItem: (key: string, value: string) => { all.set(key, value) }, removeItem: (key: string) => { all.delete(key) } }
}
async function filingAgain(from: number) {
  const its = await opened(from)
  const { server, store, undoing, isHeld } = its
  const filing = new NewIssues(store, notesIn(kept()))
  filing.onFiled(undoing)
  const { open: id } = filing.now()
  filing.change({ ...filing.draft(id), title: 'Card the fleece' })
  server.byHand.add('file_issue').add('rows')
  filing.create(false)
  ;(await isHeld('file_issue')).refuse(500, 'Something broke.')
  await vi.waitFor(() => { expect(filing.now().unclear[id]).toBeDefined() })
  filing.create(false)
  return its
}

test('an issue is filed once more after a fault: ⌘Z waits until it is known that it is there', async () => {
  const { server, undoing, undone, isHeld } = await filingAgain(1000)
  const held = await isHeld('file_issue')
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([])
  held.answer({ id: 'TST-2', events: [1001], likely: [] })
  // The issue can be in the trash by now, so New issue asks that first.
  const asks = await isHeld('"these"')
  await aMoment()
  expect(undone()).toEqual([])
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([])
  server.byHand.delete('rows')
  asks.answer({ rows: [], gone: [] })
  await vi.waitFor(() => { expect(undone()).toEqual([1001, 1000]) })
})

test('what was filed at the second try and nobody can say whether it is there: ⌘Z takes nothing back in its place', async () => {
  const { undoing, undone, isHeld } = await filingAgain(1100)
  const held = await isHeld('file_issue')
  undoing.undoLast()
  held.answer({ id: 'TST-2', events: [1101], likely: [] })
  ;(await isHeld('"these"')).refuse(500, 'Something broke.')
  await aMoment()
  expect(undone()).toEqual([])
})

test('a line of “Done means” that is tried again on its page: ⌘Z waits for it', async () => {
  const { server, store, undoing, undone, isHeld, needsYou } = await opened(1200)
  server.byHand.add('edit').add('view')
  changeMeans(
    { store, issue: 'TST-1', shown: [{ id: 1, text: 'It is blue', met_at: null } as never], attach: () => Promise.reject(new Error('No file.')), sent: undoing.sent },
    { do: 'add', text: 'It is dry', place: 'new line' },
    (events) => { undoing.noted(events ?? [], ['TST-1']) },
  )
  ;(await isHeld('It is dry')).refuse(400, 'Not this line.')
  ;(await needsYou('It is dry')).again()
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([])
  ;(await isHeld('"view"')).answer({ done_means: [{ id: 1, text: 'It is blue', met_at: null }] })
  ;(await isHeld('It is dry')).answer([1201])
  await vi.waitFor(() => { expect(undone()).toEqual([1201]) })
})

test('⌘Z takes back that an issue was reserved, and stops at a claim that ended', async () => {
  const { server, store, undoing, undone, isHeld } = await opened(5_000)
  server.byHand.add('end_claim')
  const assign = async (undoEvent?: number) => {
    const answer = store.call({ owner: { end_claim: { id: 'TST-1', move_to: 1, had: null } } })
    ;(await isHeld('end_claim')).answer(null, undoEvent)
    await answer
  }
  await assign(5_001)
  undoing.undoLast()
  await vi.waitFor(() => { expect(undone()).toEqual([5_001]) })
  await assign()
  undoing.undoLast()
  await aMoment()
  expect(undone()).toEqual([5_001])
})
