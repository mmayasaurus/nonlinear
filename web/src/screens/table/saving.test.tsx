import { useState, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { fields, moreFields, ownRows, type OwnRow } from '../../gallery/table-samples.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ShownIssues } from '../issues/another.ts'
import type { ChangeAsked } from '../issues/claim-question.tsx'
import { allColumns, type ShownColumn } from './columns.ts'
import { sayPlain, useSaving } from './saving.tsx'

const state = vi.hoisted(() => ({
  effects: [] as EffectCallback[],
  claim: vi.fn<ChangeAsked>(),
  texts: [] as string[],
  toasts: [] as { text: string; note?: string }[],
  askAnswers: undefined as ReactNode,
  bothShown: [] as { title: string; sub?: string; answers?: { press: string; onPress: () => void }[] }[],
}))

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { state.effects.push(start) },
  useEffect: (start: EffectCallback) => { state.effects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

vi.mock('../../parts/toast.tsx', () => ({
  toast: (words: { text: string; note?: string }) => {
    state.toasts.push(words)
    return () => undefined
  },
}))

vi.mock('../../parts/hanging.ts', () => ({
  restKeys: () => undefined,
}))

vi.mock('../issues/claim-question.tsx', () => ({
  useAsked: () => state.claim,
}))

vi.mock('../../parts/popup.tsx', () => ({
  Ask: ({ title, answers }: { title: string; answers: ReactNode }) => {
    state.askAnswers = answers
    return <div data-ask={title}>{answers}</div>
  },
}))

vi.mock('../../parts/both-values.tsx', () => ({
  BothValues: ({ title, sub, answers, texts }: { title: string; texts?: { text: string }[]; sub?: string; answers?: { press: string; onPress: () => void }[] }) => {
    if (texts) state.texts = texts.map(({ text }) => text)
    state.bothShown.push({ title, ...(sub !== undefined && { sub }), ...(answers !== undefined && { answers }) })
    return <div data-both={title}>{sub}</div>
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  state.effects.length = 0
  state.toasts.length = 0
  state.askAnswers = undefined
  state.bothShown.length = 0
  state.claim.mockClear()
  state.texts = []
})

const columns: ShownColumn[] = allColumns([...fields, ...moreFields]).map((one) => ({ ...one, chosen: undefined }))
const hours = columns.find(({ id }) => id === 'own 2')
if (!hours?.change || hours.change.as !== 'number') throw new Error('There is no Hours saved column.')
const hoursChange = hours.change

const row = (id: string): OwnRow => {
  const its = ownRows.find((one) => one.id === id)
  if (!its) throw new Error(`There is no row ${id}.`)
  return its
}

const makeIts = (rows: readonly IssueRow[], chosen: readonly string[], onEdit: (edits: Edit[], then?: () => void) => void): ShownIssues => ({
  label: 'Test',
  rows,
  groups: [],
  chosen: new Set(chosen),
  onChoose: () => undefined,
  onOpen: () => undefined,
  onEdit,
  known,
  today: '2026-12-26',
  show: [],
  returnTo: () => null,
  isNarrow: false,
})

function flush() {
  const run = [...state.effects]
  state.effects.length = 0
  for (const start of run) start()
}

/** Finds `onAnswer` on the rendered `<Several>` inside `asks`. */
function severalAnswer(asks: ReactNode): ((which: 'all' | 'one' | 'none', byItself?: boolean) => void) | undefined {
  if (!asks || typeof asks !== 'object') return undefined
  if (Array.isArray(asks)) {
    for (const one of asks) {
      const found = severalAnswer(one as ReactNode)
      if (found) return found
    }
    return undefined
  }
  const el = asks as { props?: { children?: ReactNode; onAnswer?: (which: 'all' | 'one' | 'none', byItself?: boolean) => void } }
  if (el.props?.onAnswer) return el.props.onAnswer
  return severalAnswer(el.props?.children)
}

test('two questions that close by themselves in the same moment both say their sentence', () => {
  const a = row('TST-14')
  const b = row('TST-15')
  const c = row('TST-34')
  const edits: Edit[][] = []
  function Harness() {
    state.effects.length = 0
    const [step, setStep] = useState(0)
    // Step 0: open Both for TST-34 (isOther) and Several for TST-14 + TST-15.
    // Step 1: all three rows disappear at the same moment.
    const currentRows = step === 0 ? [a, b, c] : []
    const saving = useSaving({
      its: makeIts(currentRows, ['TST-14', 'TST-15'], (e) => { edits.push(e) }),
      rows: currentRows,
      columns,
      find: () => null,
      heading: () => null,
      whereIs: (id) => `${id} is no longer available.`,
      onAsk: () => undefined,
    })
    if (step === 0) {
      saving.save({ id: 'TST-34', column: 'own 2' }, (its) => hoursChange.edits(its, 99), '99', { seen: new Map([['TST-34', '1']]) })
      saving.save({ id: 'TST-14', column: 'own 2' }, (its) => hoursChange.edits(its, 33), '33')
      setStep(1)
    }
    return <>{saving.asks}</>
  }
  renderToStaticMarkup(<Harness />)
  flush()
  const texts = state.toasts.map(({ text }) => text)
  expect(texts).toContain('These issues are no longer available. Nothing was changed.')
  expect(texts).toContain('TST-34 is no longer available. Nothing was changed.')
})

test('answering Only this one checks the value again when an agent changed it while the question was open', () => {
  const a = row('TST-14') // Hours saved = 6
  const b = row('TST-15') // Hours saved = 4
  const sent: Edit[][] = []
  function Harness() {
    state.effects.length = 0
    const [step, setStep] = useState(0)
    // At step 1, an agent changed TST-14 from 6 to 7 while Several is open.
    const currentRows = step === 0 ? [a, b] : [{ ...a, fields: { ...a.fields, 2: 7 } }, b]
    const saving = useSaving({
      its: makeIts(currentRows, ['TST-14', 'TST-15'], (e) => { sent.push(e) }),
      rows: currentRows,
      columns,
      find: () => null,
      heading: () => null,
      whereIs: (id) => `${id} is no longer available.`,
      onAsk: () => undefined,
    })
    if (step === 0) {
      saving.save({ id: 'TST-14', column: 'own 2' }, (its) => hoursChange.edits(its, 33), '33')
      setStep(1)
    } else if (step === 1) {
      flush()
      const answer = severalAnswer(saving.asks)
      expect(answer).toBeDefined()
      answer?.('one')
      setStep(2)
    }
    return <>{saving.asks}</>
  }
  const html = renderToStaticMarkup(<Harness />)
  expect(sent).toEqual([])
  expect(html).toContain('data-both="“Hours saved” changed while you were editing"')
  expect(html).toContain('TST-14')
})

test('answering Change all sends unchanged issues and asks about any that an agent changed meanwhile', () => {
  const a = row('TST-14') // 6
  const b = row('TST-15') // 4
  const c = row('TST-34') // 3
  const sent: Edit[][] = []
  function Harness() {
    state.effects.length = 0
    const [step, setStep] = useState(0)
    // While Several is open, an agent changes TST-15 from 4 to 9, and sets TST-34 to 33 (same as wanted).
    const currentRows = step === 0
      ? [a, b, c]
      : [a, { ...b, fields: { ...b.fields, 2: 9 } }, { ...c, fields: { ...c.fields, 2: 33 } }]
    const saving = useSaving({
      its: makeIts(currentRows, ['TST-14', 'TST-15', 'TST-34'], (e) => { sent.push(e) }),
      rows: currentRows,
      columns,
      find: () => null,
      heading: () => null,
      whereIs: (id) => `${id} is no longer available.`,
      onAsk: () => undefined,
    })
    if (step === 0) {
      saving.save({ id: 'TST-14', column: 'own 2' }, (its) => hoursChange.edits(its, 33), '33')
      setStep(1)
    } else if (step === 1) {
      flush()
      const answer = severalAnswer(saving.asks)
      expect(answer).toBeDefined()
      answer?.('all')
      setStep(2)
    }
    return <>{saving.asks}</>
  }
  const html = renderToStaticMarkup(<Harness />)
  // TST-14 (unchanged) is sent; TST-34 (already 33) needs nothing; TST-15 (changed 4 -> 9) is NOT overwritten and goes to Both.
  expect(sent).toEqual([[{ what: { issue: 'TST-14' }, changes: [{ field: 'own', from: { 2: 6 }, to: { 2: 33 } }] }]])
  expect(html).toContain('data-both="“Hours saved” changed while you were editing"')
  expect(html).toContain('TST-15')
})

test('several changed issues go to Both one after another, and only the edited issue keeps its draft', () => {
  const a = row('TST-14') // 6
  const b = row('TST-15') // 4
  const sent: Edit[][] = []
  const putAway = vi.fn()
  const changedRows = [{ ...a, fields: { ...a.fields, 2: 7 } }, { ...b, fields: { ...b.fields, 2: 9 } }]
  let closeBoth: (() => void) | undefined
  let answerBoth: ((isMine: boolean) => void) | undefined

  function findBoth(asks: ReactNode): { onClose?: () => void; onAnswer?: (isMine: boolean) => void } | undefined {
    if (!asks || typeof asks !== 'object') return undefined
    if (Array.isArray(asks)) {
      for (const one of asks) {
        const found = findBoth(one as ReactNode)
        if (found) return found
      }
      return undefined
    }
    const el = asks as { props?: { children?: ReactNode; onClose?: () => void; onAnswer?: (isMine: boolean) => void; mine?: string } }
    if (el.props?.mine !== undefined) return { ...(el.props.onClose && { onClose: el.props.onClose }), ...(el.props.onAnswer && { onAnswer: el.props.onAnswer }) }
    return findBoth(el.props?.children)
  }

  function Harness() {
    state.effects.length = 0
    const [step, setStep] = useState(0)
    const saving = useSaving({
      its: makeIts(changedRows, ['TST-14', 'TST-15'], (e, then) => {
        sent.push(e)
        then?.()
      }),
      rows: changedRows,
      columns,
      find: () => null,
      heading: () => null,
      whereIs: (id) => `${id} is no longer available.`,
      onAsk: () => undefined,
    })
    if (step === 0) {
      // Both were changed after typing began: seen holds 6 and 4, rows already hold 7 and 9.
      saving.save({ id: 'TST-14', column: 'own 2' }, (its) => hoursChange.edits(its, 33), '33', {
        seen: new Map([['TST-14', '6'], ['TST-15', '4']]),
        typed: '33',
        then: putAway,
      })
      setStep(1)
    } else if (step === 1) {
      flush()
      severalAnswer(saving.asks)?.('all')
      setStep(2)
    } else if (step === 2) {
      // First Both is for TST-14; draft is still kept until answered.
      expect(putAway).not.toHaveBeenCalled()
      answerBoth = findBoth(saving.asks)?.onAnswer
      expect(answerBoth).toBeDefined()
      answerBoth?.(true)
      setStep(3)
    } else if (step === 3) {
      // TST-14 was sent and its draft put away; now Both is for TST-15.
      expect(putAway).toHaveBeenCalledOnce()
      closeBoth = findBoth(saving.asks)?.onClose
      expect(closeBoth).toBeDefined()
      closeBoth?.()
      setStep(4)
    }
    return <>{saving.asks}</>
  }
  renderToStaticMarkup(<Harness />)
  expect(sent).toEqual([[{ what: { issue: 'TST-14' }, changes: [{ field: 'own', from: { 2: 7 }, to: { 2: 33 } }] }]])
  // Closing TST-15's Both says it wasn't saved, without claiming it is kept as a draft.
  expect(state.toasts).toEqual([{
    text: 'Couldn’t save Hours saved for TST-15.',
    note: 'You wrote: “33”',
    stays: true,
    wrong: true,
  }])
})

test('when the edited issue already has the wanted value, its draft is cleared even if another issue conflicts', () => {
  const a = row('TST-14') // 6
  const b = row('TST-15') // 4
  const sent: Edit[][] = []
  const putAway = vi.fn()
  // While Several is open, an agent sets TST-14 to 33 (wanted) and changes TST-15 to 9 (conflict).
  const nextRows = [{ ...a, fields: { ...a.fields, 2: 33 } }, { ...b, fields: { ...b.fields, 2: 9 } }]
  function Harness() {
    state.effects.length = 0
    const [step, setStep] = useState(0)
    const currentRows = step === 0 ? [a, b] : nextRows
    const saving = useSaving({
      its: makeIts(currentRows, ['TST-14', 'TST-15'], (e, then) => {
        sent.push(e)
        then?.()
      }),
      rows: currentRows,
      columns,
      find: () => null,
      heading: () => null,
      whereIs: (id) => `${id} is no longer available.`,
      onAsk: () => undefined,
    })
    if (step === 0) {
      saving.save({ id: 'TST-14', column: 'own 2' }, (its) => hoursChange.edits(its, 33), '33', {
        seen: new Map([['TST-14', '6'], ['TST-15', '4']]),
        typed: '33',
        then: putAway,
      })
      setStep(1)
    } else if (step === 1) {
      flush()
      severalAnswer(saving.asks)?.('all')
      setStep(2)
    }
    return <>{saving.asks}</>
  }
  const html = renderToStaticMarkup(<Harness />)
  expect(sent).toEqual([])
  expect(putAway).toHaveBeenCalledOnce()
  expect(html).toContain('data-both="“Hours saved” changed while you were editing"')
  expect(html).toContain('TST-15')
})

test('when the edited issue already has the wanted value, its draft is cleared without waiting on other issues', () => {
  const a = row('TST-14') // 6
  const b = row('TST-15') // 4
  const sent: Edit[][] = []
  const pendingThens: ((() => void) | undefined)[] = []
  const putAway = vi.fn()
  // While Several is open, an agent sets TST-14 to 33 (wanted); TST-15 stays at 4 (same).
  const nextRows = [{ ...a, fields: { ...a.fields, 2: 33 } }, b]
  function Harness() {
    state.effects.length = 0
    const [step, setStep] = useState(0)
    const currentRows = step === 0 ? [a, b] : nextRows
    const saving = useSaving({
      its: makeIts(currentRows, ['TST-14', 'TST-15'], (e, then) => {
        sent.push(e)
        pendingThens.push(then)
      }),
      rows: currentRows,
      columns,
      find: () => null,
      heading: () => null,
      whereIs: (id) => `${id} is no longer available.`,
      onAsk: () => undefined,
    })
    if (step === 0) {
      saving.save({ id: 'TST-14', column: 'own 2' }, (its) => hoursChange.edits(its, 33), '33', {
        seen: new Map([['TST-14', '6'], ['TST-15', '4']]),
        typed: '33',
        then: putAway,
      })
      setStep(1)
    } else if (step === 1) {
      flush()
      severalAnswer(saving.asks)?.('all')
      setStep(2)
    }
    return <>{saving.asks}</>
  }
  renderToStaticMarkup(<Harness />)
  expect(sent).toEqual([[{ what: { issue: 'TST-15' }, changes: [{ field: 'own', from: { 2: 4 }, to: { 2: 33 } }] }]])
  // Cleared right away even though TST-15's edit hasn't answered yet.
  expect(putAway).toHaveBeenCalledOnce()
  // And completing TST-15's edit later doesn't call it again.
  for (const then of pendingThens) then?.()
  expect(putAway).toHaveBeenCalledOnce()
})

const status = columns.find(({ id }) => id === 'status')?.change
if (status?.as !== 'one') throw new Error('There is no status column.')
const statusChange = status
const done = statusChange.choices([row('TST-14')], known, ownRows).find(({ name }) => name === 'Done')
if (!done) throw new Error('There is no Done status.')
const finish = (rows: readonly IssueRow[]) => statusChange.edits(rows, done, known)

for (const claimed of [false, true]) {
  test(`a claim on a changed row cannot stand in for asking about the other row (claimed: ${String(claimed)})`, () => {
    const a = row('TST-14')
    const b = row('TST-15')
    const rows = [{ ...a, status: 5, status_kind: 'review' }, { ...b, claim: claimed ? b.claim : null }]
    const seen = new Map([a, b].map((one) => [one.id, statusChange.value(one, known)]))
    const onEdit = vi.fn()
    const edited = drawnCell()
    const find = vi.fn(({ row }: { row: string }) => row === a.id ? edited : null)
    const onAsk = vi.fn()
    function Harness() {
      state.effects.length = 0
      const [step, setStep] = useState(0)
      const saving = useSaving({
        its: makeIts(rows, [a.id, b.id], onEdit), rows, columns, find, heading: () => null, whereIs: () => '', onAsk,
      })
      if (step === 0) {
        saving.save({ id: a.id, column: 'status' }, finish, 'Done', { seen })
        setStep(1)
      } else if (step === 1) {
        flush()
        expect(onEdit).not.toHaveBeenCalled()
        expect(state.claim).not.toHaveBeenCalled()
        const answer = severalAnswer(saving.asks)
        expect(answer).toBeDefined()
        answer?.('all')
        setStep(2)
      } else if (claimed) {
        expect(saving.askedOf).toBe(b.id)
      }
      return <>{saving.asks}</>
    }
    const html = renderToStaticMarkup(<Harness />)
    if (claimed) {
      expect(onEdit).not.toHaveBeenCalled()
      expect(state.claim.mock.calls[0]?.[0]).toEqual(finish([b]))
      expect(state.claim.mock.calls[0]?.[1].current).toBeNull()
      expect(find).toHaveBeenCalledWith({ row: b.id, column: 'status' })
      expect(onAsk).toHaveBeenLastCalledWith(b.id)
      expect(state.bothShown).toEqual([])
    } else {
      expect(onEdit).toHaveBeenCalledWith(finish(rows.slice(1)), undefined)
      expect(html).toContain(a.id)
      expect(state.bothShown[0]?.answers?.[0]?.press).toBe('Keep In review')
    }
  })
}

test('a hidden status keeps its name in the question about both values', () => {
  const before = row('TST-14')
  const now = { ...before, status: 1, status_kind: 'triage', claim: null }
  function Harness() {
    const [first, setFirst] = useState(true)
    const saving = useSaving({
      its: makeIts([now], [], vi.fn()), rows: [now], columns, find: () => null, heading: () => null, whereIs: () => '', onAsk: vi.fn(),
    })
    if (first) {
      saving.save({ id: now.id, column: 'status' }, finish, 'Done', { seen: new Map([[now.id, statusChange.value(before, known)]]) })
      setFirst(false)
    }
    return <>{saving.asks}</>
  }
  renderToStaticMarkup(<Harness />)
  expect(state.bothShown[0]?.answers?.[0]?.press).toBe('Keep Triage')
})

for (const [there, mine] of [['', 'None'], ['Another note', '']] as const) {
  test(`an empty note is empty on the ${there ? 'typed' : 'saved'} side of both texts`, () => {
    const now: IssueRow = { ...row('TST-14'), fields: there ? { 4: there } : {} }
    function Harness() {
      const [first, setFirst] = useState(true)
      const saving = useSaving({
        its: makeIts([now], [], vi.fn()), rows: [now], columns, find: () => null, heading: () => null, whereIs: () => '', onAsk: vi.fn(),
      })
      if (first) {
        const notes = columns.find(({ id }) => id === 'own 4')?.change
        if (notes?.as !== 'text') throw new Error('There is no Notes column.')
        const to = mine || null
        saving.save({ id: now.id, column: 'own 4' }, (rows) => notes.edits(rows, to), sayPlain('text', to, ''), {
          seen: new Map([[now.id, 'Before']]), typed: mine,
        })
        setFirst(false)
      }
      return <>{saving.asks}</>
    }
    renderToStaticMarkup(<Harness />)
    expect(state.texts).toEqual([there, mine])
  })
}

test('when the first issue already has the status, only the heading can stand in for a hidden claim', () => {
  const a = { ...row('TST-14'), status: 7, status_kind: 'done', claim: null }
  const b = row('TST-15')
  const rows = [a, b]
  const edited = drawnCell()
  const heading = {} as HTMLElement
  const find = vi.fn(({ row }: { row: string }) => row === a.id ? edited : null)
  function Harness() {
    const [first, setFirst] = useState(true)
    const saving = useSaving({
      its: makeIts(rows, [a.id, b.id], vi.fn()), rows, columns, find, heading: () => heading, whereIs: () => '', onAsk: vi.fn(),
    })
    if (first) {
      saving.save({ id: a.id, column: 'status' }, finish, 'Done')
      setFirst(false)
    }
    return <>{saving.asks}</>
  }
  renderToStaticMarkup(<Harness />)
  expect(state.claim.mock.calls[0]?.[0]).toEqual(finish([b]))
  expect(state.claim.mock.calls[0]?.[1].current).toBe(heading)
  expect(find).toHaveBeenCalledWith({ row: b.id, column: 'status' })
})

function drawnCell(top = 200, left = 300, width = 120, height = 36) {
  const table = {
    getBoundingClientRect: () => ({ top: 100, left: 100 }),
    clientHeight: 500, clientWidth: 800, clientTop: 1, clientLeft: 0,
  }
  vi.stubGlobal('getComputedStyle', () => ({ scrollPaddingTop: '36px', scrollPaddingLeft: '120px' }))
  return {
    closest: () => table,
    getBoundingClientRect: () => ({ top, left, width, height, bottom: top + height, right: left + width }),
  } as unknown as HTMLElement
}

for (const place of ['another claim', 'the edited cell', 'the heading', 'above the table', 'under the headings', 'below the table', 'behind the fixed columns',
  'partly under the headings', 'partly below the table', 'partly behind the fixed columns', 'zero width', 'zero height']) {
  test(`a claim question chooses a visible place once: ${place}`, () => {
    const a = row('TST-14')
    const b = row('TST-15')
    const c = row('TST-33') // Nobody has this one.
    const rows = [a, b, c]
    const drawn = new Map<string, HTMLElement>()
    const heading = {} as HTMLElement
    const edited = drawnCell()
    if (place !== 'the heading') drawn.set(c.id, edited)
    if (place === 'another claim') drawn.set(b.id, drawnCell())
    if (place === 'partly under the headings') drawn.set(b.id, drawnCell(133))
    if (place === 'partly below the table') drawn.set(b.id, drawnCell(573))
    if (place === 'partly behind the fixed columns') drawn.set(b.id, drawnCell(200, 219.5))
    if (place === 'zero width') drawn.set(a.id, drawnCell(200, 300, 0))
    if (place === 'zero height') drawn.set(a.id, drawnCell(200, 300, 120, 0))
    if (place === 'above the table') drawn.set(a.id, drawnCell(20))
    if (place === 'under the headings') drawn.set(a.id, drawnCell(101))
    if (place === 'below the table') drawn.set(a.id, drawnCell(602))
    if (place === 'behind the fixed columns') drawn.set(c.id, drawnCell(200, 100))
    const onAsk = vi.fn()
    const onEdit = vi.fn()
    function Harness() {
      const [first, setFirst] = useState(true)
      const saving = useSaving({
        its: makeIts(rows, rows.map(({ id }) => id), onEdit), rows, columns,
        find: ({ row }) => drawn.get(row) ?? null, heading: () => heading, whereIs: () => '', onAsk,
      })
      if (first) {
        saving.save({ id: c.id, column: 'status' }, finish, 'Done')
        setFirst(false)
      }
      return <>{saving.asks}</>
    }
    renderToStaticMarkup(<Harness />)
    expect(onEdit).not.toHaveBeenCalled()
    expect(state.claim).toHaveBeenCalledOnce()
    const anchor = state.claim.mock.calls[0]?.[1]
    const claim = drawn.get(b.id)
    const expected = claim ?? (place === 'the heading' || place === 'behind the fixed columns' ? heading : edited)
    expect(anchor?.current).toBe(expected)
    if (expected !== heading) expect(onAsk).toHaveBeenCalledWith(expected === claim ? b.id : c.id)
    // A row drawn later must not take the question away from its place.
    drawn.set(a.id, drawnCell())
    expect(anchor?.current).toBe(expected)
  })
}

test('the claim question stays at the heading when its issue comes back', () => {
  const a = row('TST-14')
  const b = row('TST-33')
  const heading = {} as HTMLElement
  const edited = drawnCell()
  let drawn = true
  function Harness() {
    const [step, setStep] = useState(0)
    const rows = step === 1 ? [a] : [a, b]
    const saving = useSaving({
      its: makeIts(rows, [a.id, b.id], vi.fn()), rows, columns,
      find: ({ row }) => drawn && row === b.id ? edited : null, heading: () => heading, whereIs: () => '', onAsk: vi.fn(),
    })
    flush()
    if (step === 0) {
      saving.save({ id: b.id, column: 'status' }, finish, 'Done')
      const anchor = state.claim.mock.calls[0]?.[1]
      expect(anchor?.current).toBe(edited)
      drawn = false
      expect(anchor?.current).toBeNull()
      setStep(1)
    } else if (step === 1) {
      expect(state.claim.mock.calls[0]?.[1].current).toBe(heading)
      drawn = true
      setStep(2)
    }
    return <>{saving.asks}</>
  }
  renderToStaticMarkup(<Harness />)
  expect(state.claim).toHaveBeenCalledOnce()
  expect(state.claim.mock.calls[0]?.[1].current).toBe(heading)
})
