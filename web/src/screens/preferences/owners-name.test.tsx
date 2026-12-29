import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Toasts, undoNewest } from '../../parts/toast.tsx'
import { Listed } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { NameChanged } from './name-changed.tsx'
import { ABOUT, NAME, useOwnersName } from './owners-name.ts'

let store: Store
let notNow: string | undefined
beforeEach(() => {
  store = new Store(new Listed([]))
  notNow = undefined
  vi.spyOn(store, 'notNow').mockImplementation(() => notNow)
})
afterEach(() => { store.close() })

vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useBasics: () => ({ owner_name: null }),
  useDrafts: () => store.drafts(ABOUT),
  useNotNow: () => undefined,
  useUnsaved: () => [{
    op: { owner: { call_owner: { name: 'Earlier' } } },
    state: 'changed', both: { now: 'Kept' }, drop: () => undefined,
  }],
}))

const undoing = { sent: vi.fn((answer: Promise<unknown>) => { answer.catch(() => undefined) }), noted: vi.fn() }
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => undoing }))

test('⌘Z waits for a new name, and knows it then', () => {
  const sent = vi.spyOn(store, 'send')
  undoing.sent.mockClear()
  undoing.noted.mockClear()
  function Field() {
    const { writing } = useOwnersName(true)
    writing.onChange('Skipper')
    writing.saveShown()
    return null
  }
  renderToStaticMarkup(<Field />)
  expect(undoing.sent).toHaveBeenCalledExactlyOnceWith(expect.any(Promise))
  expect(undoing.noted).not.toHaveBeenCalled()
  sent.mock.calls[0]?.[1]?.([7], 'whoami')
  expect(undoing.noted).toHaveBeenCalledExactlyOnceWith([7], [], 'Your name was changed.')
})

test('Undo leaves a newer name in the field and shows the one put away', () => {
  store.write(ABOUT, NAME, 'Earlier')
  function Keep() {
    const question = NameChanged() as ReactElement<{ answers: [{ onPress: () => void }] }>
    question.props.answers[0].onPress()
    return null
  }
  renderToStaticMarkup(<Keep />)
  expect(store.drafts(ABOUT).drafts[NAME]).toBeUndefined()
  store.write(ABOUT, NAME, 'Later', 'Kept')
  expect(undoNewest()).toBe(true)
  expect(store.drafts(ABOUT).drafts[NAME]).toEqual({ text: 'Later', from: 'Kept' })
  const notice = renderToStaticMarkup(<Toasts />)
  expect(notice).toContain('A newer name is in the field.')
  expect(notice).toContain('Earlier')
  expect(notice).toContain('data-stays')
})

test('Keep puts away what the question was about, and never what was typed since', () => {
  function Keep({ text }: { text: string }) {
    store.write(ABOUT, NAME, null)
    store.write(ABOUT, NAME, text)
    const question = NameChanged() as ReactElement<{ answers: [{ onPress: () => void }] }>
    question.props.answers[0].onPress()
    return null
  }
  renderToStaticMarkup(<Keep text="Earlier and more" />)
  // It goes on from the name that is there, so the next Enter asks nobody.
  expect(store.drafts(ABOUT).drafts[NAME]).toEqual({ text: 'Earlier and more', from: 'Kept' })
  // Spaces are no other name.
  renderToStaticMarkup(<Keep text=" Earlier " />)
  expect(store.drafts(ABOUT).drafts[NAME]).toBeUndefined()
})

test('leaving still saves what was typed here while the previous name was on its way', () => {
  const sent = vi.spyOn(store, 'send')
  function Field() {
    const { writing, leave } = useOwnersName(true)
    writing.onChange('First')
    writing.saveShown()
    writing.onChange('Second')
    sent.mock.calls[0]?.[1]?.(undefined, 'whoami')
    expect(store.drafts(ABOUT).drafts[NAME]).toEqual({ text: 'Second', from: 'First' })
    leave()
    expect(sent).toHaveBeenLastCalledWith({ owner: { call_owner: { name: 'Second', from: 'First' } } }, expect.any(Function))
    return null
  }
  renderToStaticMarkup(<Field />)
})

test('whoever goes back to an earlier name while a later one is on its way keeps it in the field', () => {
  const sent = vi.spyOn(store, 'send')
  function Field() {
    const { writing, leave } = useOwnersName(true)
    writing.onChange('First')
    writing.saveShown()
    writing.onChange('Second')
    writing.saveShown()
    writing.onChange('First')
    sent.mock.calls[0]?.[1]?.(undefined, 'whoami')
    expect(store.drafts(ABOUT).drafts[NAME]?.text).toBe('First')
    sent.mock.calls[1]?.[1]?.(undefined, 'whoami')
    expect(store.drafts(ABOUT).drafts[NAME]).toEqual({ text: 'First', from: 'Second' })
    // It was typed here, so leaving the field saves it.
    store.unsaved()[0]?.drop()
    leave()
    expect(sent).toHaveBeenLastCalledWith({ owner: { call_owner: { name: 'First', from: 'Second' } } }, expect.any(Function))
    return null
  }
  renderToStaticMarkup(<Field />)
})

for (const [text, from] of [['More', ''], ['Here', 'Changed']] as const) {
  test(`leaving the field or the page skips a replacement draft, but Enter sends it (${text})`, () => {
    const sent = vi.spyOn(store, 'send')
    function Field() {
      const { writing, leave } = useOwnersName(true)
      writing.onChange('Here')
      store.write(ABOUT, NAME, null)
      store.write(ABOUT, NAME, text, from)
      writing.saveTyped()
      leave()
      expect(sent).not.toHaveBeenCalled()
      writing.saveShown()
      expect(sent).toHaveBeenCalledWith({ owner: { call_owner: { name: text, from: from || null } } }, expect.any(Function))
      return null
    }
    renderToStaticMarkup(<Field />)
  })
}

test('while nothing can be changed no name is sent, and it is still what was typed here afterwards', () => {
  const sent = vi.spyOn(store, 'send')
  function Field() {
    const { writing, leave, save } = useOwnersName(true)
    writing.onChange('Here')
    notNow = 'Not while Nonlinear doesn’t answer'
    writing.saveShown()
    writing.saveTyped()
    leave()
    save(() => { throw new Error('It isn’t saved.') })
    expect(sent).not.toHaveBeenCalled()
    expect(store.drafts(ABOUT).drafts[NAME]).toEqual({ text: 'Here', from: '' })
    notNow = undefined
    leave()
    expect(sent).toHaveBeenCalledExactlyOnceWith({ owner: { call_owner: { name: 'Here', from: null } } }, expect.any(Function))
    return null
  }
  renderToStaticMarkup(<Field />)
})
