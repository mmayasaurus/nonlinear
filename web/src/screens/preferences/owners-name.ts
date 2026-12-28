import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useDrafts, useStore, useUnsaved } from '../../store/hooks.tsx'
import { ownerName } from '../../store/ops.ts'
import type { Store, Unsaved } from '../../store/store.ts'
import { words } from '../../store/words.ts'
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

/** `then` comes once the server has the name, also if the screen is gone by then. */
type Then = (() => void) | undefined

/** Sends a name. If one is on its way, the store sends this one after it. */
function send(store: Store, name: string, then: Then) {
  forget(store)
  const typed = store.drafts(ABOUT).drafts[NAME]?.text
  store.send({ owner: { call_owner: { name } } }, () => {
    const left = store.drafts(ABOUT).drafts[NAME]
    if (left && left.text === typed) store.putAway(ABOUT, NAME, left.text)
    else if (left) {
      // Somebody has written on. That goes on from the name that is there now.
      store.write(ABOUT, NAME, null)
      store.write(ABOUT, NAME, left.text, name)
    }
    then?.()
  }).answer.catch(() => {
    // The field says why, or the window does. The name is still a draft.
  })
}

/** The question about two names, for `NameChanged`. */
export interface NameChanged {
  isOpen: boolean
  now: string
  mine: string
  /** It was changed once more while the question was open. */
  isAnother: boolean
  onKeep: () => void
  onChange: () => void
  onClose: () => void
}

export interface OwnersName {
  writing: Writing
  /** The last name that the server didn't take, and why. */
  refused: { name: string; why: string } | null
  isSaving: boolean
  /** Give it to `NameChanged`, wherever the field is. */
  changed: NameChanged
  /** Sends what the field shows. If the name was changed elsewhere since the first letter, it
      asks first. `then` comes once the server has it, also if nothing had to be changed for that. */
  save: (then?: () => void) => void
  /** For when the page is left with the field: the same as `saveTyped`. It stays the same one. */
  leave: () => void
}

/** `isShown`: the field is on this page, with the no below it. Where it isn't, the window says it. */
export function useOwnersName(isShown: boolean): OwnersName {
  const store = useStore()
  const shown = useBasics().owner_name ?? ''
  const { drafts, states } = useDrafts(ABOUT)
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
  /** The question is open: what it first showed as being there, and what comes after a yes. */
  const [asking, setAsking] = useState<{ now: string; then: Then }>()

  const save = useMemo(
    () => (then?: () => void) => {
      const now = store.basics()?.owner_name ?? ''
      const written = store.drafts(ABOUT).drafts[NAME]
      const name = (written?.text ?? now).trim()
      if (name === '') return
      isTyped.current = false
      const before = store.unsaved().findLast(isOnItsWay)
      // Enter twice is one thing.
      if (before && ownerName(before.op) === name) return
      if (!before && name === now) {
        forget(store)
        if (written) store.putAway(ABOUT, NAME, written.text)
        then?.()
      } else if (!before && written && written.from !== now) setAsking({ now, then })
      else send(store, name, then)
    },
    [store],
  )
  const leave = useMemo(
    () => () => {
      if (isTyped.current) save()
    },
    [save],
  )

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
      saveTyped: leave,
      saveShown: () => {
        save()
      },
      reset: () => {
        isTyped.current = false
        forget(store)
        store.write(ABOUT, NAME, null)
      },
    }),
    [store, shown, draft, state, save, leave],
  )

  const mine = draft?.text.trim() ?? ''
  // The other window took it back, or wrote the same: there is nothing left to ask.
  const isOver = asking !== undefined && (draft === undefined || mine === shown || draft.from === shown)
  if (isOver) setAsking(undefined)
  const close = () => {
    setAsking(undefined)
  }
  const changed: NameChanged = {
    isOpen: asking !== undefined && !isOver,
    now: shown,
    mine,
    isAnother: asking !== undefined && asking.now !== shown,
    onKeep: () => {
      close()
      const text = draft?.text
      store.write(ABOUT, NAME, null)
      if (text === undefined) return
      toast({
        text: words.putAway,
        note: words.itWas('Your name'),
        stays: true,
        action: {
          name: words.undo,
          icon: 'undo',
          onPress: () => {
            store.write(ABOUT, NAME, text, store.basics()?.owner_name ?? '')
          },
        },
      })
    },
    onChange: () => {
      close()
      send(store, mine, asking?.then)
    },
    onClose: close,
  }
  return { writing, refused: no && named !== undefined ? { name: named, why: no.says } : null, isSaving, changed, save, leave }
}
