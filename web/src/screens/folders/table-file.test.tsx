import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { FileFrame } from './file-frame.tsx'
import type { CellChange } from './made-of.ts'
import { afterSaving, placed, rowAt, unsaved, type Rows } from './rows.ts'
import { TableFile } from './table-file.tsx'

type LostProps = Parameters<typeof YouWereWriting>[0]
type FrameProps = Parameters<typeof FileFrame>[0]
const nothing = () => undefined

function findLost(node: unknown): Pick<LostProps, 'drafts' | 'write' | 'throwAway' | 'drop'> & Partial<Pick<LostProps, 'gone'>> | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findLost(child)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; gone?: unknown; writing?: unknown }>
  if (typeof el.props.gone === 'function') return el.props as LostProps
  if (el.props.writing && typeof el.props.writing === 'object' && 'throwAway' in el.props.writing) {
    return el.props.writing as Pick<LostProps, 'drafts' | 'write' | 'throwAway' | 'drop'>
  }
  return findLost(el.props.children)
}

function findFrame(node: unknown): FrameProps | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findFrame(child)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; canUndo?: unknown; onUndo?: unknown }>
  if (typeof el.props.canUndo === 'boolean' && typeof el.props.onUndo === 'function') return el.props as FrameProps
  return findFrame(el.props.children)
}

test('Undo that never wins over newer words in the same cell; the old words wait above the table to be copied', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20']]
  const withoutPhone: Rows = [['Internet', '45']]
  const oldDraft: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const newerDraft: CellChange = { id: 2, row: rowAt(initial, 1), column: 1, to: '55' }
  let finalChanges: readonly CellChange[] = []
  let finalWhere: string | null | undefined

  function Host() {
    const [step, setStep] = useState(0)
    const [rows, setRows] = useState<Rows>(withoutPhone)
    const [changes, setChanges] = useState<readonly CellChange[]>([oldDraft])
    const tree = TableFile({
      name: 'costs.csv',
      open: { table: { heading: ['What', 'How much'], rows }, changes, onChanges: setChanges, onSave: nothing, isSaving: false, problem: undefined },
      onOpenIn: nothing,
    })
    const lost = findLost(tree)
    if (step === 0) {
      lost?.throwAway('1')
      setRows(initial)
      setStep(1)
    } else if (step === 1) {
      setChanges([newerDraft])
      setStep(2)
    } else if (step === 2) {
      lost?.write('1', '99', '')
      setStep(3)
    } else {
      finalChanges = changes
      finalWhere = lost?.gone?.('1', { from: '', text: '99' })
    }
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(unsaved(initial, finalChanges)).toEqual([{ row: 1, column: 1, to: '55' }])
  expect(placed(initial, finalChanges).lost.map(({ to }) => to)).toEqual(['99'])
  expect(finalWhere).toContain('newer')
})

test('Undo cannot take back a change whose save is on its way, while a newer change still can be undone', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20']]
  const firstDraft: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const newerDraft: CellChange = { id: 2, row: rowAt(initial, 0), column: 1, to: '50' }
  let sentChanges: readonly CellChange[] = []
  let canUndoBeforeSave: boolean | undefined
  let canUndoWhileSaving: boolean | undefined
  let changesAfterBlockedUndo: readonly CellChange[] = []
  let canUndoNewer: boolean | undefined
  let canUndoAfterNewerUndo: boolean | undefined
  let changesAfterNewerUndo: readonly CellChange[] = []
  let finalChanges: readonly CellChange[] = []

  function Host() {
    const [step, setStep] = useState(0)
    const [rows, setRows] = useState<Rows>(initial)
    const [changes, setChanges] = useState<readonly CellChange[]>([firstDraft])
    const [isSaving, setSaving] = useState(false)
    const tree = TableFile({
      name: 'costs.csv',
      open: {
        table: { heading: ['What', 'How much'], rows },
        changes,
        onChanges: setChanges,
        onSave: (_cells, sent) => {
          sentChanges = sent
          setSaving(true)
        },
        isSaving,
        problem: undefined,
      },
      onOpenIn: nothing,
    })
    const frame = findFrame(tree)
    if (step === 0) {
      canUndoBeforeSave = frame?.canUndo
      frame?.onSave()
      setStep(1)
    } else if (step === 1) {
      canUndoWhileSaving = frame?.canUndo
      frame?.onUndo()
      setStep(2)
    } else if (step === 2) {
      changesAfterBlockedUndo = changes
      setChanges([...changes, newerDraft])
      setStep(3)
    } else if (step === 3) {
      canUndoNewer = frame?.canUndo
      frame?.onUndo()
      setStep(4)
    } else if (step === 4) {
      canUndoAfterNewerUndo = frame?.canUndo
      changesAfterNewerUndo = changes
      setRows([['Internet', '45'], ['Phone', '99']])
      setChanges(afterSaving(changes, sentChanges, initial))
      setSaving(false)
      setStep(5)
    } else {
      finalChanges = changes
    }
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(canUndoBeforeSave).toBe(true)
  expect(canUndoWhileSaving).toBe(false)
  expect(changesAfterBlockedUndo).toEqual([firstDraft])
  expect(canUndoNewer).toBe(true)
  expect(canUndoAfterNewerUndo).toBe(false)
  expect(changesAfterNewerUndo).toEqual([firstDraft])
  expect(finalChanges).toEqual([])
})

test('Undo works again if a save is refused, and stays off when mounted during a pending save', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20']]
  const draft: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  let canUndoWhileSaving: boolean | undefined
  let canUndoAfterRefusal: boolean | undefined
  let changesAfterUndo: readonly CellChange[] = []

  function RefusedHost() {
    const [step, setStep] = useState(0)
    const [changes, setChanges] = useState<readonly CellChange[]>([draft])
    const [isSaving, setSaving] = useState(false)
    const tree = TableFile({
      name: 'costs.csv',
      open: {
        table: { heading: ['What', 'How much'], rows: initial },
        changes,
        onChanges: setChanges,
        onSave: () => { setSaving(true) },
        isSaving,
        problem: step >= 2 ? 'Refused' : undefined,
      },
      onOpenIn: nothing,
    })
    const frame = findFrame(tree)
    if (step === 0) {
      frame?.onSave()
      setStep(1)
    } else if (step === 1) {
      canUndoWhileSaving = frame?.canUndo
      setSaving(false)
      setStep(2)
    } else if (step === 2) {
      canUndoAfterRefusal = frame?.canUndo
      frame?.onUndo()
      setStep(3)
    } else {
      changesAfterUndo = changes
    }
    return null
  }

  renderToStaticMarkup(<RefusedHost />)
  expect(canUndoWhileSaving).toBe(false)
  expect(canUndoAfterRefusal).toBe(true)
  expect(changesAfterUndo).toEqual([])

  let mountedCanUndo: boolean | undefined
  let mountedChanges: readonly CellChange[] = [draft]

  function RemountedHost() {
    const [step, setStep] = useState(0)
    const [changes, setChanges] = useState<readonly CellChange[]>([draft])
    const tree = TableFile({
      name: 'costs.csv',
      open: {
        table: { heading: ['What', 'How much'], rows: initial },
        changes,
        onChanges: setChanges,
        onSave: nothing,
        isSaving: true,
        problem: undefined,
      },
      onOpenIn: nothing,
    })
    const frame = findFrame(tree)
    if (step === 0) {
      mountedCanUndo = frame?.canUndo
      frame?.onUndo()
      setStep(1)
    } else {
      mountedChanges = changes
    }
    return null
  }

  renderToStaticMarkup(<RemountedHost />)
  expect(mountedCanUndo).toBe(false)
  expect(mountedChanges).toEqual([draft])
})

test('throwing away drafts twice while the table disappears keeps both batches for Undo', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Coffee', '14']]
  const first: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const second: CellChange = { id: 1, row: rowAt(initial, 2), column: 1, to: '28' }
  let finalChanges: readonly CellChange[] = []

  function Host() {
    const [step, setStep] = useState(0)
    const [isGone, setGone] = useState(true)
    const [changes, setChanges] = useState<readonly CellChange[]>([first])
    const tree = TableFile({
      name: 'costs.csv',
      open: {
        table: isGone ? null : { heading: ['What', 'How much'], rows: initial },
        changes,
        onChanges: setChanges,
        onSave: nothing,
        isSaving: false,
        problem: undefined,
      },
      onOpenIn: nothing,
    })
    const lost = findLost(tree)
    if (step === 0) {
      lost?.throwAway('cells')
      setGone(false)
      setStep(1)
    } else if (step === 1) {
      setChanges([second])
      setGone(true)
      setStep(2)
    } else if (step === 2) {
      lost?.throwAway('cells')
      setGone(false)
      setStep(3)
    } else if (step === 3) {
      lost?.write('cells', 'Phone, column 2: 99\n\nCoffee, column 2: 28', '')
      setStep(4)
    } else {
      finalChanges = changes
    }
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(unsaved(initial, finalChanges)).toEqual(
    expect.arrayContaining([
      { row: 1, column: 1, to: '99' },
      { row: 2, column: 1, to: '28' },
    ]),
  )
  expect(new Set(finalChanges.map(({ id }) => id)).size).toBe(2)
})

test('Undo while a row is absent keeps older restored words copy-only so newer words win when the row returns', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20']]
  const withoutPhone: Rows = [['Internet', '45']]
  const oldDraft: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const newerDraft: CellChange = { id: 2, row: rowAt(initial, 1), column: 1, to: '55' }
  let finalChanges: readonly CellChange[] = []
  let finalWhere: string | null | undefined

  function Host() {
    const [step, setStep] = useState(0)
    const [rows, setRows] = useState<Rows>(withoutPhone)
    const [changes, setChanges] = useState<readonly CellChange[]>([oldDraft])
    const tree = TableFile({
      name: 'costs.csv',
      open: { table: { heading: ['What', 'How much'], rows }, changes, onChanges: setChanges, onSave: nothing, isSaving: false, problem: undefined },
      onOpenIn: nothing,
    })
    const lost = findLost(tree)
    if (step === 0) {
      lost?.throwAway('1')
      setRows(initial)
      setStep(1)
    } else if (step === 1) {
      setChanges([newerDraft])
      setRows(withoutPhone)
      setStep(2)
    } else if (step === 2) {
      lost?.write('1', '99', '')
      setRows(initial)
      setStep(3)
    } else {
      finalChanges = changes
      finalWhere = lost?.gone?.('1', { from: '', text: '99' })
    }
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(unsaved(initial, finalChanges)).toEqual([{ row: 1, column: 1, to: '55' }])
  expect(placed(initial, finalChanges).lost.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['99', true]])
  expect(finalWhere).toContain('newer')
})

test('when the table is gone, drafts on [] vs [""] and ["a\\0b"] vs ["a","b"] are both kept', () => {
  const changes: CellChange[] = [
    { id: 1, row: rowAt([[]], 0), column: 0, to: 'from-empty' },
    { id: 2, row: rowAt([['']], 0), column: 0, to: 'from-single' },
    { id: 3, row: rowAt([['a\u0000b']], 0), column: 0, to: 'from-null' },
    { id: 4, row: rowAt([['a', 'b']], 0), column: 0, to: 'from-two' },
  ]
  let text: string | undefined

  function Host() {
    const tree = TableFile({
      name: 'costs.csv',
      open: { table: null, changes, onChanges: nothing, onSave: nothing, isSaving: false, problem: undefined },
      onOpenIn: nothing,
    })
    text = findLost(tree)?.drafts['cells']?.text
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(text).toContain('from-empty')
  expect(text).toContain('from-single')
  expect(text).toContain('from-null')
  expect(text).toContain('from-two')
})
