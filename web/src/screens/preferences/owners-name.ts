import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useBasics, useDrafts, useStore, useUnsaved } from '../../store/hooks.tsx'
import { ownerName } from '../../store/ops.ts'
import { same } from '../../store/shown.ts'
import type { Draft, Store, Unsaved } from '../../store/store.ts'
import { useUndoing, type Undoing } from '../shell/undoing.tsx'
import type { Writing } from './general.tsx'

// What the agents call the owner is no field of a thing that is edited: a call of its own sets
// it. So `useField` of the store can't serve it, and this gives the same.

export const [ABOUT, NAME] = ['owner', 'name']

export const isIt = ({ op, before }: Unsaved) => before === undefined && ownerName(op) !== undefined
/** The server said no, and has said why. */
const wasRefused = (one: Unsaved) => isIt(one) && one.state === 'refused'
/** It goes by itself: now, or once Nonlinear answers. The next name goes after it. */
const isOnItsWay = (one: Unsaved) => isIt(one) && !one.needsYou && one.state !== 'said'

/** Lets go of a name that the server didn't take: somebody writes another one. */
function forget(store: Store) {
  for (const one of store.unsaved()) if (isIt(one) && one.needsYou) one.drop()
}

/** `then` comes once the server has the name, also if the screen is gone by then. */
type Then = (() => void) | undefined

/** Sends a name. `from` is the one that it was written over: if that isn't there any more, the
    server says so, and `NameChanged` asks. If a name is on its way, this one goes after it. */
function send(store: Store, undoing: Undoing, name: string, from: string | null, then: Then, mine: RefObject<Draft | undefined>) {
  forget(store)
  const typed = store.drafts(ABOUT).drafts[NAME]?.text
  // A no is said by the field, or by the window. The name is still a draft.
  undoing.sent(store.send({ owner: { call_owner: { name, from } } }, (events) => {
    undoing.noted(events ?? [], [], 'Your name was changed.')
    const left = store.drafts(ABOUT).drafts[NAME]
    // Another name comes after this one. So whoever has gone back to this one wrote it anew.
    const isPassed = store.unsaved().some((one) => isOnItsWay(one) && ownerName(one.op) !== name)
    if (left && left.text === typed && !isPassed) store.putAway(ABOUT, NAME, left.text)
    else if (left) {
      // Somebody has written on. That goes on from the name that is there now.
      store.write(ABOUT, NAME, null)
      store.write(ABOUT, NAME, left.text, name)
      if (same(mine.current, left)) mine.current = { from: name, text: left.text }
    }
    then?.()
  }).answer)
}

export interface OwnersName {
  writing: Writing
  /** The last name that the server didn't take, and why. */
  refused: { name: string; why: string } | null
  /** It is being saved right now. */
  isSaving: boolean
  /** It was sent, and has no answer. That can be for long, if Nonlinear doesn't answer. */
  isWaiting: boolean
  /** Sends what the field shows. `then` comes once the server has it, also if nothing had to be
      changed for that. While nothing can be changed it stays a draft, and nothing is sent later. */
  save: (then?: () => void) => void
  /** For when the page is left with the field: the same as `saveTyped`. It stays the same one. */
  leave: () => void
}

/** `isShown`: the field is on this page, with the no below it. Where it isn't, the window says it. */
export function useOwnersName(isShown: boolean): OwnersName {
  const store = useStore()
  const undoing = useUndoing()
  const shown = useBasics().owner_name ?? ''
  const { drafts, states } = useDrafts(ABOUT)
  const [draft, state] = [drafts[NAME], states[NAME]]
  const unsaved = useUnsaved()
  const waiting = unsaved.filter(isOnItsWay)
  const isWaiting = waiting.length > 0
  const isSaving = isWaiting && waiting.every(({ state }) => state === 'saving')
  const no = unsaved.find(wasRefused)
  const named = no && (ownerName(no.op) ?? '')
  // The field says it as long as this name stands in it. Else the window does.
  const isSaidHere = isShown && named !== undefined && draft?.text.trim() === named
  useLayoutEffect(() => (isSaidHere ? store.showsItself(wasRefused) : undefined), [store, isSaidHere])

  /** A draft from another window or another day waits for Enter. */
  const mine = useRef<Draft | undefined>(undefined)

  const save = useMemo(
    () => (then?: () => void) => {
      if (store.notNow() !== undefined) return
      const now = store.basics()?.owner_name ?? ''
      const written = store.drafts(ABOUT).drafts[NAME]
      const name = (written?.text ?? now).trim()
      if (name === '') return
      mine.current = undefined
      const before = store.unsaved().findLast(isOnItsWay)
      // Enter twice is one thing.
      if (before && ownerName(before.op) === name) return
      if (!before && name === now) {
        forget(store)
        if (written) store.putAway(ABOUT, NAME, written.text)
        then?.()
      } else send(store, undoing, name, before ? (ownerName(before.op) ?? null) : (written?.from ?? now) || null, then, mine)
    },
    [store, undoing],
  )
  const leave = useMemo(
    () => () => {
      // It is still what was typed here, for when the field is left the next time.
      if (store.notNow() !== undefined) return
      const typed = mine.current
      mine.current = undefined
      if (typed && same(typed, store.drafts(ABOUT).drafts[NAME])) save()
    },
    [save, store],
  )

  const writing = useMemo<Writing>(
    () => ({
      value: draft?.text ?? shown,
      isWritten: draft !== undefined,
      state,
      onChange: (text) => {
        forget(store)
        store.write(ABOUT, NAME, text, shown)
        mine.current = store.drafts(ABOUT).drafts[NAME]
      },
      saveTyped: leave,
      saveShown: () => {
        save()
      },
      reset: () => {
        mine.current = undefined
        forget(store)
        store.write(ABOUT, NAME, null)
      },
    }),
    [store, shown, draft, state, save, leave],
  )

  return { writing, refused: no && named !== undefined ? { name: named, why: no.says } : null, isSaving, isWaiting, save, leave }
}
