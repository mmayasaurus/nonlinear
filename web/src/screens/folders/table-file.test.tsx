import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { CellChange } from './made-of.ts'
import { placed, rowAt, unsaved, type Rows } from './rows.ts'
import { TableFile } from './table-file.tsx'

type LostProps = Parameters<typeof YouWereWriting>[0]
const nothing = () => undefined

function findLost(node: unknown): LostProps | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findLost(child)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; gone?: unknown }>
  if (typeof el.props.gone === 'function') return el.props as LostProps
  return findLost(el.props.children)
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
      lost?.write('1', '99')
      setStep(3)
    } else {
      finalChanges = changes
      finalWhere = lost?.gone('1', { from: '', text: '99' })
    }
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(unsaved(initial, finalChanges)).toEqual([{ row: 1, column: 1, to: '55' }])
  expect(placed(initial, finalChanges).lost.map(({ to }) => to)).toEqual(['99'])
  expect(finalWhere).toContain('newer')
})
