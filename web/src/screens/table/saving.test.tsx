import { useState, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { fields, ownRows, type OwnRow } from '../../gallery/table-samples.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ShownIssues } from '../issues/another.ts'
import { allColumns, type ShownColumn } from './columns.ts'
import { useSaving } from './saving.tsx'

const state = vi.hoisted(() => ({
  effects: [] as EffectCallback[],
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
  useAsked: () => () => undefined,
}))

vi.mock('../../parts/popup.tsx', () => ({
  Ask: ({ title, answers }: { title: string; answers: ReactNode }) => {
    state.askAnswers = answers
    return <div data-ask={title}>{answers}</div>
  },
}))

vi.mock('../../parts/both-values.tsx', () => ({
  BothValues: ({ title, sub, answers }: { title: string; sub?: string; answers?: { press: string; onPress: () => void }[] }) => {
    state.bothShown.push({ title, ...(sub !== undefined && { sub }), ...(answers !== undefined && { answers }) })
    return <div data-both={title}>{sub}</div>
  },
}))

afterEach(() => {
  state.effects.length = 0
  state.toasts.length = 0
  state.askAnswers = undefined
  state.bothShown.length = 0
})

const columns: ShownColumn[] = allColumns(fields).map((one) => ({ ...one, chosen: undefined }))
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
      whereIs: (id) => `${id} isn’t here any more.`,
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
  expect(texts).toContain('None of these issues is here any more. Nothing was changed.')
  expect(texts).toContain('TST-34 isn’t here any more. Nothing was changed.')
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
      whereIs: (id) => `${id} isn’t here any more.`,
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
  expect(html).toContain('data-both="“Hours saved” has another value by now"')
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
      whereIs: (id) => `${id} isn’t here any more.`,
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
  expect(html).toContain('data-both="“Hours saved” has another value by now"')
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
      whereIs: (id) => `${id} isn’t here any more.`,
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
    text: 'What you wrote in Hours saved of TST-15 wasn’t saved.',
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
      whereIs: (id) => `${id} isn’t here any more.`,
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
  expect(html).toContain('data-both="“Hours saved” has another value by now"')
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
      whereIs: (id) => `${id} isn’t here any more.`,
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
