import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { Refused } from '../../store/carrier.ts'
import type { UndoChangedProps } from '../history/undo-changed.tsx'
import { UndoingProvider, type Undoing } from './undoing.tsx'

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
const send = vi.fn()
const store = { send, notNow: () => undefined, unsaved: () => [], whichData: () => 0, calledNow: (id: string) => id }
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useNotNow: () => undefined,
  useBasics: () => ({ crew: [] }),
  useAnswer: () => ({}),
}))
vi.mock('../../parts/toast.tsx', () => ({ toast: () => undefined }))

type Window = ReactElement<{ value: Undoing; children: [unknown, unknown, ReactElement<UndoChangedProps> | undefined] }>

for (const other of ['done', 'refused', 'changed']) {
  test(`a second undo leaves the first question open: ${other}`, () => {
    // Give each answer between two draws, while both requests are on their way.
    const replies = ['first', other, 'again', 'done']
    const answer: (() => void)[] = []
    send.mockImplementation(() => ({
      answer: {
        then(yes: (result: { events: number[]; message: string }) => void, no: (why: Refused) => void) {
          const shown = replies.shift()
          if (shown === undefined) throw new Error('An undo was sent once too often.')
          answer.push(() => {
            if (shown === 'done') yes({ events: [3], message: 'Taken back.' })
            else no(new Refused(409, { message: 'Changed.', detail: shown === 'refused' ? null : { changed: [], shown }, life: null }))
          })
        },
      },
    }))
    const done = vi.fn()
    function Screen() {
      const [step, setStep] = useState(0)
      const { value, children } = (UndoingProvider({ children: null }) as Window).props
      const question = children[2]?.props
      if (step === 0) {
        value.undo(1, 0, done)
        value.undo(2)
        answer.shift()?.()
      } else if (step === 1) {
        expect(question).toMatchObject({ isOpen: true, shown: 'first' })
        answer.shift()?.()
      } else if (step === 2) {
        expect(question).toMatchObject({ isOpen: true, shown: 'first' })
        question?.onPutBack('first')
        answer.shift()?.()
      } else if (step === 3) {
        expect(question).toMatchObject({ isOpen: true, shown: 'again', isGoing: false })
        question?.onPutBack('again')
        answer.shift()?.()
      } else if (step === 4 && other === 'changed') {
        expect(question).toMatchObject({ isOpen: true, shown: 'changed' })
        question?.onKeep()
      } else {
        expect(question?.isOpen).toBeFalsy()
        return null
      }
      setStep(step + 1)
      return null
    }
    renderToStaticMarkup(<Screen />)
    expect(done).toHaveBeenCalledExactlyOnceWith(3)
  })
}
