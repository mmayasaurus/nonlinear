import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { checkOfDraft } from '../../parts/verdict.tsx'
import { useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AnswerTo } from '../../store/calls.ts'
import type { Beside, Store, Unsaved } from '../../store/store.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { Op } from '../../wire/Op.ts'
import { noteWords, takeOutSaved } from './after-load.ts'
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
  /** Does the same once more, if the store has let go of it. */
  readonly again?: (() => void) | undefined
  readonly stage: Stage
  /** What the store counts as not saved while it doesn't have the change itself. */
  readonly beside?: ReturnType<Store['keepsBeside']> | undefined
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

/** Takes away what is noted, here and in the store. */
function letGo(one: Sent) {
  one.beside?.is(undefined)
  set(all.filter((other) => other !== one))
}

/** What the store says of a change that it doesn't have: that it waits, or why it isn't done. */
function besideOf(store: Store, one: Sent, op: Op): Beside | undefined {
  const { stage } = one
  if (stage.is === 'before') return { op, state: 'saving', says: '', needsYou: false, canDrop: false, mayBeDone: false, again: nothing, drop: () => nothing }
  if (stage.is !== 'refused') return undefined
  return {
    op, state: 'refused', says: stage.says, needsYou: true, canDrop: true, mayBeDone: false,
    again: () => { one.again?.() },
    drop: () => {
      letGo(one)
      return () => {
        // Something else can stand at its place by now.
        if (!all.some(isAt(store, one.issue, one.place))) set([...all, one])
        one.beside?.is(besideOf(store, one, op))
        return undefined
      }
    },
  }
}
const nothing = () => undefined

/** Notes a change of a place, instead of the one before it. Gives back what says how far it is.
    `op`: for a change that waits before it is sent, what it is about, in the words of a call. Then
    the store counts it from the first moment on, and says what became of it once the page is left. */
export function noteSent(store: Store, { op, ...one }: Omit<Sent, 'stage' | 'beside'> & { op?: Op }): (stage: Stage | null) => void {
  let now: Sent = { ...one, stage: { is: 'before' }, beside: op && store.keepsBeside() }
  const before = all.filter(isAt(store, one.issue, one.place))
  set([...all.filter((other) => !before.includes(other)), now])
  for (const other of before) {
    // What still waits goes on, and the store says what becomes of it.
    if (other.stage.is !== 'before') other.beside?.is(undefined)
    // Other words were sent instead of those that were refused. A change that comes after others is
    // no other word for them: one that may be done stays in the store until that is known.
    if (one.words !== null && other.words !== null) {
      const its = inStore(store.unsaved(), other)
      if (its?.state === 'refused' && !(op && its.mayBeDone)) its.drop()
    }
  }
  if (op) now.beside?.is(besideOf(store, now, op))
  return (stage) => {
    if (!stage) {
      letGo(now)
      return
    }
    const isThere = all.includes(now)
    const was = now
    now = { ...now, stage }
    // Something else was sent from there meanwhile: then only the store says what becomes of it.
    if (isThere) set(all.map((other) => (other === was ? now : other)))
    if (op) now.beside?.is(besideOf(store, now, op))
    if (stage.is !== 'saved') return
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
  if (now.state === 'refused') return { state: 'refused', says: now.says, sent, ...(now.linkInTrash && { linkInTrash: now.linkInTrash }) }
  return now.state === 'only_here' ? { state: 'only_here', says: now.says, sent } : { state: 'saving', sent }
}

/** "Try again" of a place. As long as the store has the change, that is for the store: maybe
    nobody knows whether it was done, and only the store asks for it under the same number. */
export function sendAgain(store: Store, issue: string, place: Place): boolean {
  const one = all.find(isAt(store, issue, place))
  const its = one && inStore(store.unsaved(), one)
  if (its) {
    its.again()
    return true
  }
  if (one?.stage.is === 'refused' && one.again) {
    one.again()
    return true
  }
  return false
}

export interface SendsFrom {
  saving: Readonly<Partial<Record<Place, Saving>>>
  /** Sends something from a place. `then` comes once the server has it, also after a later "Try
      again", and also if the page is gone by then. A no shows at the place, and
      fails the `answer`. Nobody has to look at that one. */
  send: <O extends Op>(place: Place, words: string | null, op: O, then?: (answer: AnswerTo<O> | undefined) => void) => { answer: Promise<AnswerTo<O>> }
  onAgain: (place: Place) => boolean
  onLeave: (place: Place) => void
}

/** Says that something isn't done, once, where nothing on the screen would say it. `op` has no
    words, so there is nothing to keep. */
export function saysOnce(store: Store, op: Op, says: string) {
  const beside = store.keepsBeside()
  const drop = () => {
    beside.is(undefined)
    return nothing
  }
  beside.is({ op, state: 'refused', says, needsYou: true, canDrop: true, mayBeDone: false, again: nothing, drop })
}

/** The issues that have their page on the screen, each with its store. */
const pages = new Set<{ store: Store; issue: string }>()
export const isOnScreen = (store: Store, issue: string) => [...pages].some((page) => page.store === store && store.calledNow(page.issue) === store.calledNow(issue))

/** What a page of an issue sends, and how far each of its places is. What it shows by itself
    doesn't stand in "Not saved" a second time, as long as the page is there. */
export function useSendsFrom(issue: string, comments: readonly CommentView[]): SendsFrom {
  const store = useStore()
  const sent = useSyncExternalStore(subscribe, list)
  const unsaved = useUnsaved()
  // Before anything is on the screen, or it would be said twice for a moment.
  useLayoutEffect(
    () => store.showsItself((one) => one.state !== 'changed' && all.filter(isOf(store, issue)).some((other) => (other.stage.is === 'sent' ? other.stage.key : other.beside?.key) === one.first)),
    [store, issue],
  )
  useLayoutEffect(() => {
    const page = { store, issue }
    pages.add(page)
    return () => {
      pages.delete(page)
    }
  }, [store, issue])
  useEffect(() => {
    takeOutSaved(store)
  }, [store])
  const saving = useMemo(
    () => Object.fromEntries(sent.filter(isOf(store, issue)).flatMap((one) => {
      const its = savingOf(one, unsaved)
      return its ? [[one.place, its]] : []
    })),
    [store, sent, issue, unsaved],
  )
  const send = useCallback<SendsFrom['send']>((place, words, op, then) => {
    const note = noteSent(store, { issue, place, words })
    const had = place === 'comment' || checkOfDraft(place)
      ? comments.filter(({ body }) => body.trim() === words?.trim()).map(({ id }) => id)
      : undefined
    // The comment goes out trimmed. After a reload, take out the same prefix as the
    // field would on a normal reply, including the spaces around it.
    const written = place === 'comment' ? store.drafts(issue).drafts.comment?.text : undefined
    const isOver = noteWords(issue, place, written !== undefined && written.trim() === words ? written : words, had)
    const { key, answer } = store.send(op, (said) => {
      isOver()
      note({ is: 'saved' })
      then?.(said)
    })
    note({ is: 'sent', key })
    answer.catch(() => {
      // A fault can come after the comment was saved. A later try can still give a definite no.
      const look = () => {
        const one = store.unsaved().find(({ first }) => first === key)
        if (one?.mayBeDone && one.before === undefined) return
        end()
        if (one?.state === 'refused' || one?.state === 'changed') isOver()
      }
      const end = store.subscribe(look)
      look()
    })
    return { answer }
  }, [store, issue, comments])
  const at = (place: Place) => all.find(isAt(store, issue, place))
  return {
    saving,
    send,
    onAgain: (place) => sendAgain(store, issue, place),
    onLeave: (place) => {
      const one = at(place)
      if (!one) return
      inStore(store.unsaved(), one)?.drop()
      letGo(one)
    },
  }
}
