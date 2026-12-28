import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useBasics, useDrafts, useStore, useUnsaved } from '../../store/hooks.tsx'
import { ownerName } from '../../store/ops.ts'
import type { Store, Unsaved } from '../../store/store.ts'
import type { Writing } from './general.tsx'

// What the agents call the owner is no field of a thing that is edited: a call of its own sets
// it. So `useField` of the store can't serve it, and this gives the same.

const [ABOUT, NAME] = ['owner', 'name']

const isIt = ({ op, before }: Unsaved) => before === undefined && ownerName(op) !== undefined
/** The server said no, and has said why. */
const wasRefused = (one: Unsaved) => isIt(one) && one.state === 'refused'
const isOnItsWay = (one: Unsaved) => isIt(one) && !one.needsYou && one.state !== 'said'

/** Lets go of a name that was refused: somebody writes another one. */
function forget(store: Store) {
  for (const one of store.unsaved().filter(wasRefused)) one.drop()
}

export interface OwnersName {
  writing: Writing
  /** The last name that the server didn't take, and why. */
  refused: { name: string; why: string } | null
  isSaving: boolean
  /** Sends what the field shows. `then` comes once the server has it, also if nothing had to
      be changed for that, and also if the screen is gone by then. */
  save: (then?: () => void) => void
}

/** `isShown`: the field is on this page, with the no below it. Where it isn't, the window says it. */
export function useOwnersName(isShown: boolean): OwnersName {
  const store = useStore()
  const shown = useBasics().owner_name ?? ''
  const { drafts, states, throwAway } = useDrafts(ABOUT)
  const [draft, state] = [drafts[NAME], states[NAME]]
  const unsaved = useUnsaved()
  const isSaving = unsaved.some(isOnItsWay)
  const no = unsaved.find(wasRefused)
  const named = no && (ownerName(no.op) ?? '')
  // The field says it as long as this name stands in it. Else the window does.
  const isSaidHere = isShown && named !== undefined && draft?.text.trim() === named
  useLayoutEffect(() => (isSaidHere ? store.showsItself(wasRefused) : undefined), [store, isSaidHere])

  /** Typed in this window, and not sent since. A draft from another day waits for Enter. */
  const isTyped = useRef(false)
  /** Enter was pressed for newer words while the ones before were on their way. */
  const isNext = useRef(false)

  const save = useMemo(
    () => (then?: () => void) => {
      const text = store.drafts(ABOUT).drafts[NAME]?.text
      const name = (text ?? store.basics()?.owner_name ?? '').trim()
      if (name === '') return
      isTyped.current = false
      const waits = store.unsaved().find(isOnItsWay)
      if (waits) {
        // Enter twice is one thing. Another name goes after this one.
        isNext.current = ownerName(waits.op) !== name
        return
      }
      const done = () => {
        if (text !== undefined) store.putAway(ABOUT, NAME, text)
        then?.()
      }
      if (name === store.basics()?.owner_name) {
        done()
        return
      }
      forget(store)
      store.send({ owner: { call_owner: { name } } }, done).answer.catch(() => {
        // The field says why, or the window does. The name is still a draft.
      })
    },
    [store],
  )
  useEffect(() => {
    if (isSaving || !isNext.current) return
    isNext.current = false
    save()
  }, [isSaving, save])

  const writing = useMemo<Writing>(
    () => ({
      value: draft?.text ?? shown,
      isWritten: draft !== undefined,
      state,
      onChange: (text) => {
        isTyped.current = true
        forget(store)
        store.write(ABOUT, NAME, text, shown)
      },
      saveTyped: () => {
        if (isTyped.current) save()
      },
      saveShown: () => {
        save()
      },
      reset: () => {
        isTyped.current = false
        isNext.current = false
        forget(store)
        throwAway(NAME)
      },
    }),
    [store, shown, draft, state, save, throwAway],
  )
  return { writing, refused: no && named !== undefined ? { name: named, why: no.says } : null, isSaving, save }
}
