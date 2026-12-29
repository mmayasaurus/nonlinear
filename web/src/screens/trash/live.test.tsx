import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { Op } from '../../wire/Op.ts'
import { TrashScreen } from './live.tsx'
import type { TrashEmptyProps, TrashProps } from './trash.tsx'

const send = vi.fn<(op: Op) => void>()
const removing: { send: typeof send; refused?: string; shown?: string } = { send }
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => ({}),
  useNotNow: () => undefined,
  useAnswer: () => ({ answer: { items: [] } }),
  useUnsaved: () => [],
  useSend: () => removing,
}))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))

type Screen = ReactElement<{ children: [ReactElement<TrashProps>, ReactElement<TrashEmptyProps>] }>

test('each yes sends the mark beside the words on the screen, even if the words sound the same', () => {
  const these = [{ kind: 'issue' as const, id: 'TST-1', at: 10 }]
  const message = 'You had begun to write a comment on TST-1.'
  function Window() {
    const [step, setStep] = useState(0)
    const [trash, box] = (TrashScreen() as Screen).props.children
    const { drafts, onRemove } = box.props
    if (step === 0) trash.props.onEmpty()
    else if (step === 1) {
      onRemove(these)
      removing.refused = message
      removing.shown = 'first'
    } else if (step <= 3) {
      const shown = step === 2 ? 'first' : 'second'
      expect(drafts).toEqual({ these, message, shown, changed: step === 3 })
      onRemove(these, drafts)
      removing.shown = 'second'
    } else return null
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Window />)
  expect(send.mock.calls.map(([op]) => op)).toEqual([
    { owner: { empty_trash: these } },
    { owner: { empty_trash: { these, anyway: 'first' } } },
    { owner: { empty_trash: { these, anyway: 'second' } } },
  ])
})
