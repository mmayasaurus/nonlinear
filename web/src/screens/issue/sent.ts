import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AnswerTo } from '../../store/calls.ts'
import type { Store, Unsaved } from '../../store/store.ts'
import type { Op } from '../../wire/Op.ts'
import type { Place, Saving } from './props.ts'

// What the pages of issues have sent, by the place that it was written in, so that each place
// says how far its last change has come. The window remembers it and not the page: whoever looks
// at something else and comes back finds a change that is still on its way, or a no, right where
// it belongs. The store has the change itself.

/** How far one has come, as far as the store doesn't know it. */
type Stage =
  /** It waits for something before it: another change, or its file. */
  | { is: 'before' }
  /** The store has it, under this number. */
  | { is: 'sent'; key: number | undefined }
  /** It can't be done any more, as it was meant. `says`: why. */
  | { is: 'refused'; says: string }
  | { is: 'saved' }

export interface Sent {
  readonly issue: string
  readonly place: Place
  /** What was written, exactly as the page said it. `null`: the change has no words. */
  readonly words: string | null
  /** Does the same once more. Without it the store sends the very same call again. */
  readonly again?: (() => void) | undefined
  readonly stage: Stage
}

/** In milliseconds. Long enough to read one word. */
const SAVED = 2_500

let all: readonly Sent[] = []
const listeners = new Set<() => void>()

function set(next: readonly Sent[]) {
  all = next
  for (const tell of listeners) tell()
}
const subscribe = (tell: () => void) => {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}
const list = () => all

/** An issue can have another ID by now than when something was sent from its page. */
const isOf = (store: Store, issue: string) => {
  const now = store.calledNow(issue)
  return (one: Sent) => store.calledNow(one.issue) === now
}
const isAt = (store: Store, issue: string, place: Place) => {
  const isIts = isOf(store, issue)
  return (one: Sent) => one.place === place && isIts(one)
}

/** Notes a change of a place, instead of the one before it. Gives back what says how far it is. */
export function noteSent(store: Store, one: Omit<Sent, 'stage'>): (stage: Stage | null) => void {
  let now: Sent = { ...one, stage: { is: 'before' } }
  const isBefore = isAt(store, one.issue, one.place)
  set([...all.filter((other) => !isBefore(other)), now])
  return (stage) => {
    // Something else was sent from there meanwhile.
    if (!all.includes(now)) return
    const was = now
    now = { ...now, stage: stage ?? now.stage }
    set(stage ? all.map((other) => (other === was ? now : other)) : all.filter((other) => other !== was))
    if (stage?.is !== 'saved') return
    const saved = now
    setTimeout(() => {
      set(all.filter((other) => other !== saved))
    }, SAVED)
  }
}

const inStore = (unsaved: readonly Unsaved[], { stage }: Sent) => (stage.is === 'sent' ? unsaved.find(({ first }) => first === stage.key) : undefined)

/** What a place says of its last change. Nothing where the window itself asks: somebody else
    changed the same first, and `<NotSaved />` shows both. */
export function savingOf(one: Sent, unsaved: readonly Unsaved[]): Saving | undefined {
  const { stage, words: sent } = one
  if (stage.is === 'before') return { state: 'saving', sent }
  if (stage.is === 'saved') return { state: 'saved' }
  if (stage.is === 'refused') return { state: 'refused', says: stage.says, sent }
  const now = inStore(unsaved, one)
  if (!now || now.state === 'changed' || now.state === 'said') return undefined
  if (now.state === 'refused') return { state: 'refused', says: now.says, sent }
  return now.state === 'only_here' ? { state: 'only_here', says: now.says, sent } : { state: 'saving', sent }
}

export interface SendsFrom {
  saving: Readonly<Partial<Record<Place, Saving>>>
  /** Sends something from a place. `then` comes once the server has it, also after a later "Try
      again", and also if the page is gone by then. A no shows at the place. */
  send: <O extends Op>(place: Place, words: string | null, op: O, then?: (answer: AnswerTo<O> | undefined) => void) => void
  onAgain: (place: Place) => void
  onLeave: (place: Place) => void
}

/** What a page of an issue sends, and how far each of its places is. What it shows by itself
    doesn't stand in "Not saved" a second time, as long as the page is there. */
export function useSendsFrom(issue: string): SendsFrom {
  const store = useStore()
  const sent = useSyncExternalStore(subscribe, list)
  const unsaved = useUnsaved()
  // Before anything is on the screen, or it would be said twice for a moment.
  useLayoutEffect(
    () => store.showsItself((one) => one.state !== 'changed' && all.filter(isOf(store, issue)).some((other) => other.stage.is === 'sent' && other.stage.key === one.first)),
    [store, issue],
  )
  const saving = useMemo(
    () => Object.fromEntries(sent.filter(isOf(store, issue)).flatMap((one) => {
      const its = savingOf(one, unsaved)
      return its ? [[one.place, its]] : []
    })),
    [store, sent, issue, unsaved],
  )
  const send = useCallback<SendsFrom['send']>((place, words, op, then) => {
    const note = noteSent(store, { issue, place, words })
    const { key, answer } = store.send(op, (said) => {
      note({ is: 'saved' })
      then?.(said)
    })
    note({ is: 'sent', key })
    answer.catch(() => undefined)
  }, [store, issue])
  const at = (place: Place) => all.find(isAt(store, issue, place))
  return {
    saving,
    send,
    onAgain: (place) => {
      const one = at(place)
      if (one?.again) one.again()
      else if (one) inStore(store.unsaved(), one)?.again()
    },
    onLeave: (place) => {
      const one = at(place)
      if (!one) return
      inStore(store.unsaved(), one)?.drop()
      set(all.filter((other) => other !== one))
    },
  }
}
