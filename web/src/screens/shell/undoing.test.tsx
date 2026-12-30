import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { Lost, Refused } from '../../store/carrier.ts'
import type { UndoChangedProps } from '../history/undo-changed.tsx'
import { UndoingProvider, type LastOne, type Undoing } from './undoing.tsx'

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
const send = vi.fn()
const notNow = vi.fn<() => string | undefined>()
/** Which data the window works with. */
let data = 0
/** The history, for a test that draws ⌘Z. */
let past: object = {}
const store = { send, notNow, unsaved: () => [], whichData: () => data, calledNow: (id: string) => id }
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useNotNow: () => undefined,
  useWhichData: () => data,
  useUnsaved: () => [],
  useBasics: () => ({ crew: [{ name: 'agent-a', portrait: 'sheep-white' }], retired: [{ name: 'agent-b', portrait: 'sheep-brown' }] }),
}))
vi.mock('../find/look.ts', () => ({ useLook: () => past }))
interface Message { text: string; note?: string; action?: { name: string; onPress: () => void } }
const said: Message[] = []
vi.mock('../../parts/toast.tsx', () => ({ toast: (one: Message) => {
  said.push(one)
  return () => undefined
} }))
afterEach(() => {
  said.length = 0
  send.mockReset()
  notNow.mockReset()
  data = 0
  past = {}
})

type Window = ReactElement<{ value: Undoing; children: [ReactElement<{ value: LastOne }>, unknown, ReactElement<UndoChangedProps> | undefined] }>

for (const other of ['done', 'refused', 'changed']) {
  test(`a second undo leaves the first question open: ${other}`, () => {
    // Give each answer between two draws, while both requests are on their way.
    const replies = ['first', other, 'again', 'done']
    const answer: (() => void)[] = []
    send.mockImplementation(() => ({
      answer: {
        then(yes: (result: { events: number[]; message: string; needs_account: [] }) => void, no: (why: Refused) => void) {
          const shown = replies.shift()
          if (shown === undefined) throw new Error('An undo was sent once too often.')
          answer.push(() => {
            if (shown === 'done') yes({ events: [3], message: 'Taken back.', needs_account: [] })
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

/** The answers to what was sent, each given by hand between two draws. */
function answers() {
  const waiting: { yes: (result: object) => void; no: (why: Error) => void }[] = []
  send.mockImplementation(() => ({
    answer: { then(yes: (result: object) => void, no: (why: Error) => void) { waiting.push({ yes, no }) } },
  }))
  return () => {
    const one = waiting.shift()
    if (!one) throw new Error('Nothing was sent.')
    return one
  }
}
const isChanged = () => new Refused(409, { message: 'Changed.', detail: { changed: [], shown: 'first' }, life: null })

test('a question whose yes can’t be answered any more goes, and doesn’t stand there for good', () => {
  const next = answers()
  function Screen() {
    const [step, setStep] = useState(0)
    const { value, children } = (UndoingProvider({ children: null }) as Window).props
    const question = children[2]?.props
    if (step === 0) {
      value.undo(1)
      next().no(isChanged())
    } else if (step === 1) {
      question?.onPutBack('first')
    } else if (step === 2) {
      expect(question).toMatchObject({ isOpen: true, isGoing: true })
      // Nonlinear was started again, or has other data now.
      next().no(new Lost('This is only in this window.'))
    } else {
      expect(question).toMatchObject({ isOpen: false, isGoing: false })
      return null
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Screen />)
})

test('“Do it again” says why it can’t be done now, and sends nothing in secret', () => {
  const next = answers()
  function Screen() {
    const { value } = (UndoingProvider({ children: null }) as Window).props
    value.undo(1)
    next().yes({ events: [2], message: 'It is as before.', needs_account: [] })
    return null
  }
  renderToStaticMarkup(<Screen />)
  const again = said[0]?.action
  expect(again?.name).toBe('Do it again')
  notNow.mockReturnValue('Not while Nonlinear doesn’t answer')
  again?.onPress()
  expect(send).toHaveBeenCalledTimes(1)
  expect(said[1]).toMatchObject({ text: 'It wasn’t taken back.', note: 'Not while Nonlinear doesn’t answer' })
  notNow.mockReturnValue(undefined)
  again?.onPress()
  expect(send).toHaveBeenCalledTimes(2)
})

test('an undo that brings somebody back without an AI account says so', () => {
  const next = answers()
  function Screen() {
    const { value } = (UndoingProvider({ children: null }) as Window).props
    for (const needs of [[{ id: 2, name: 'agent-b' }], []]) {
      value.undo(1)
      next().yes({ events: [2], message: 'agent-b is back in the crew.', needs_account: needs })
    }
    return null
  }
  renderToStaticMarkup(<Screen />)
  expect(said.map(({ note }) => note)).toEqual(['agent-b has no AI account. Choose one under Crew and accounts.', undefined])
})

test('whoever is retired has their face in the question too', () => {
  const next = answers()
  function Screen() {
    const [isAsked, setIsAsked] = useState(false)
    const { value, children } = (UndoingProvider({ children: null }) as Window).props
    if (isAsked) {
      expect(['agent-a', 'agent-b', 'agent-c'].map((name) => children[2]?.props.faceOf(name))).toEqual(['sheep-white', 'sheep-brown', null])
      return null
    }
    value.undo(1)
    next().no(isChanged())
    setIsAsked(true)
    return null
  }
  renderToStaticMarkup(<Screen />)
  expect(send).toHaveBeenCalledTimes(1)
})

test('an open question goes when the owner has gone back to a backup, and so does one that waits behind it', () => {
  const next = answers()
  function Screen() {
    const [step, setStep] = useState(0)
    const { value, children } = (UndoingProvider({ children: null }) as Window).props
    const all = children[1] as ReactElement<{ isOpen: boolean }> | undefined
    if (step === 0) {
      value.undo(1)
      value.undo(2)
      next().no(isChanged())
      next().no(isChanged())
      value.undo(3, 4)
    } else if (step === 1) {
      expect([children[2]?.props.isOpen, all?.props.isOpen]).toEqual([true, true])
      data = 1
    } else if (step > 2) {
      // They close while that is drawn, so this is seen with the next picture.
      expect([children[2]?.props.isOpen, all?.props.isOpen]).toEqual([false, false])
      return null
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Screen />)
  expect(send).toHaveBeenCalledTimes(2)
})

test('“Undo” and “Do it again” of before take nothing back in other data, and say why', () => {
  const next = answers()
  function Screen() {
    const { value } = (UndoingProvider({ children: null }) as Window).props
    value.changed('It was changed.', [1], [])
    value.undo(2)
    next().yes({ events: [3], message: 'It is as before.', needs_account: [] })
    return null
  }
  renderToStaticMarkup(<Screen />)
  data = 1
  const actions = said.splice(0).map(({ action }) => action)
  expect(actions.map((one) => one?.name)).toEqual(['Undo', 'Do it again'])
  for (const one of actions) one?.onPress()
  expect(send).toHaveBeenCalledTimes(1)
  const note = 'Nonlinear works with other data now, such as from a backup. Look in the history whether that change is there.'
  expect(said).toMatchObject([1, 2].map(() => ({ text: 'It wasn’t taken back.', note })))
})

test('“Do it again” that is asked about first is the last change of this window too, once it is done', () => {
  /** Whoever waits for an undo hears its answer: the message, and ⌘Z. */
  const waiting: { yes: (result: object) => void; no: (why: Error) => void }[] = []
  send.mockImplementation(() => ({
    answer: { then(yes: (result: object) => void, no: (why: Error) => void) { waiting.push({ yes, no }) } },
  }))
  const done = (event: number, message: string) => {
    for (const { yes } of waiting.splice(0)) yes({ events: [event], message, needs_account: [] })
  }
  // Nothing of an undo is in it yet.
  past = { data: 0, answer: { lines: [72, 71].map((event) => ({ event, by: 'owner', issue: 'TST-1', what: 'issue.priority', can_undo: true, together: 0, step: null })), looked_to: null } }
  let last: LastOne | undefined
  function Screen() {
    const [step, setStep] = useState(0)
    const { value, children } = (UndoingProvider({ children: null }) as Window).props
    if (step === 0) {
      value.noted([71], ['TST-1'])
      value.noted([72], ['TST-1'])
      value.undo(72)
      done(73, 'It is as before.')
      said.at(-1)?.action?.onPress()
      // An agent has changed the same thing meanwhile.
      for (const { no } of waiting.splice(0)) no(isChanged())
    } else if (step === 1) {
      expect(children[2]?.props.isOpen).toBe(true)
      children[2]?.props.onPutBack('first')
      done(74, 'It is done again.')
    } else if (step === 3) {
      last = children[0].props.value
      return null
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Screen />)
  expect(said.at(-1)?.text).toBe('It is done again.')
  expect(last?.last?.event).toBe(74)
})
