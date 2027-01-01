import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { toast } from '../../parts/toast.tsx'
import type { Emptied } from '../../wire/Emptied.ts'
import type { Op } from '../../wire/Op.ts'
import { TrashScreen } from './live.tsx'
import type { TrashEmptyProps, TrashProps } from './trash.tsx'

const send = vi.fn<(op: Op, then: (done: Emptied) => void) => void>()
const askAgain = vi.fn(() => Promise.resolve())
let data = 1
const forget = () => {
  delete removing.refused
  delete removing.shown
}
const removing: { send: typeof send; forget: typeof forget; refused?: string; shown?: string } = { send, forget }
beforeEach(() => {
  data = 1
  send.mockClear()
  askAgain.mockClear()
  vi.mocked(toast).mockClear()
  forget()
})
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => ({ whichData: () => data, askAgain }),
  useWhichData: () => data,
  useNotNow: () => undefined,
  useAnswer: () => ({ answer: { items: [] } }),
  useUnsaved: () => [],
  useSend: () => removing,
}))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))
vi.mock('../../parts/toast.tsx', () => ({ toast: vi.fn() }))

type Screen = ReactElement<{ children: [ReactElement<TrashProps>, ReactElement<TrashEmptyProps>] }>

test('a late answer after a backup announces the removal but closes only its own question', () => {
  const these = [{ kind: 'issue' as const, id: 'TST-1', event: 10 }]
  const done = { removed: 1, finished: true, changed_copies: 0 }
  function Window() {
    const [step, setStep] = useState(0)
    const [trash, box] = (TrashScreen() as Screen).props.children
    if (step === 0) trash.props.onEmpty()
    else if (step === 1) {
      box.props.onRemove(these)
      data++
    } else if (step === 2) {
      expect(box.props.isOpen).toBe(false)
      trash.props.onEmpty()
    } else if (step === 3) {
      expect(box.props.isOpen).toBe(true)
      box.props.onRemove(these)
      send.mock.calls[0]?.[1](done)
    } else if (step === 4) {
      expect(toast).toHaveBeenCalledWith({ text: '1 thing was removed for good.' })
      expect(box.props.isOpen).toBe(true)
      send.mock.calls[1]?.[1](done)
    } else {
      expect(box.props.isOpen).toBe(false)
      return null
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Window />)
})

test('a backup ends the question even if a press is on its way and the earlier refusal goes', () => {
  const these = [{ kind: 'issue' as const, id: 'TST-1', event: 10 }]
  function Window() {
    const [step, setStep] = useState(0)
    const [trash, box] = (TrashScreen() as Screen).props.children
    const { drafts, onRemove, isOpen } = box.props
    if (step === 0) trash.props.onEmpty()
    else if (step === 1) {
      onRemove(these)
      removing.refused = 'One draft.'
      removing.shown = 'first'
    } else if (step === 2) {
      onRemove(these, drafts)
      removing.refused = 'Two drafts.'
      removing.shown = 'second'
    } else if (step === 3) {
      expect(drafts?.shown).toBe('second')
      data++
      onRemove(these, drafts)
      forget()
    } else {
      expect(isOpen).toBe(step === 5)
      expect(drafts).toBeUndefined()
      if (step === 5) return null
      trash.props.onEmpty()
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Window />)
  expect(send).toHaveBeenCalledTimes(2)
})

test('each yes sends the mark beside the words on the screen, even if the words sound the same', () => {
  const these = [{ kind: 'issue' as const, id: 'TST-1', event: 10 }]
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
  expect(askAgain).toHaveBeenCalledExactlyOnceWith({ window: 'trash' })
  expect(send.mock.calls.map(([op]) => op)).toEqual([
    { owner: { empty_trash: these } },
    { owner: { empty_trash: { these, anyway: 'first' } } },
    { owner: { empty_trash: { these, anyway: 'second' } } },
  ])
})
