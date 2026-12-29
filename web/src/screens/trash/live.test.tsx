import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { TrashScreen } from './live.tsx'

let data = 0
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => ({}),
  useNotNow: () => undefined,
  useAnswer: () => ({ answer: { items: [{ id: 'TST-1' }] } }),
  useWhichData: () => data,
  useUnsaved: () => [],
  useSend: () => ({}),
}))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))

test('the question about emptying the trash belongs to the data in which it was opened', () => {
  type Page = ReactElement<{ children: [ReactElement<{ onEmpty: () => void }>, ReactElement<{ isOpen: boolean }>] }>
  function Screen() {
    const [step, setStep] = useState(0)
    const [trash, question] = (TrashScreen() as Page).props.children
    if (step === 0) trash.props.onEmpty()
    else if (step === 1) {
      expect(question.props.isOpen).toBe(true)
      data = 1
    } else {
      expect(question.props.isOpen).toBe(false)
      return null
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Screen />)
})
