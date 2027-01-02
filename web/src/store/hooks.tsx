import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { DraftKind } from '../parts/drafts.ts'
import type { Field } from '../wire/Field.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Op } from '../wire/Op.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import type { AnswerTo, Look } from './calls.ts'
import { asKept, draftAbout } from './ops.ts'
import { same } from './shown.ts'
import { words } from './words.ts'
import type { Answered, DraftLine, Drafts, DraftState, GoesBy, SavedEdits, SharedBasics, Standing, Store, Unsaved } from './store.ts'

// How a component gets at the store. AGENTS.md has an example of each.

const Here = createContext<Store | undefined>(undefined)

/** Around the whole window. Until the first rows are there it shows `starting`, so what is
    inside never has to ask whether they are. */
export function StoreProvider({
  store,
  starting,
  children,
}: {
  store: Store
  starting: (problem: string | undefined) => ReactNode
  children: ReactNode
}) {
  const hasAll = useSyncExternalStore(store.subscribe, () => store.basics() !== undefined && store.standing().is !== 'starting')
  const standing = useSyncExternalStore(store.subscribe, store.standing)
  if (!hasAll) return starting(standing.is === 'starting' ? standing.problem : standing.is === 'over' ? standing.says : undefined)
  return <Here value={store}>{children}</Here>
}

/** The functions: `edit`, `place`, `call`, `fetchFile`, `sendFile`, `tryNow`. */
export function useStore(): Store {
  const store = use(Here)
  if (!store) throw new Error('This needs a <StoreProvider> around it.')
  return store
}

function useSeen<T>(see: (store: Store) => T): T {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, () => see(store))
}

export function useRows({ team }: { team?: string } = {}): readonly IssueRow[] {
  return useSeen((store) => store.rows(team))
}

export function useRow(id: string): IssueRow | undefined {
  return useSeen((store) => store.row(id))
}

export function useBasics(): SharedBasics {
  const basics = useSeen((store) => store.basics())
  if (!basics) throw new Error('The basics are there before anything is drawn.')
  return basics
}

/** An absent call leaves the watch closed until the screen needs it. */
export function useAnswer<O extends Look>(op: O | undefined, goesBy: GoesBy): Answered<AnswerTo<O>> {
  const store = useStore()
  // By what they say: whoever draws makes them anew each time.
  const asked = op && JSON.stringify([op, goesBy])
  useEffect(() => {
    if (!asked) return
    const [what, by] = JSON.parse(asked) as [Look, GoesBy]
    return store.watch(what, by)
  }, [store, asked])
  const seen = useSyncExternalStore(store.subscribe, () => op && store.answered(op))
  return (seen ?? { answer: undefined, problem: undefined, isGone: false }) as Answered<AnswerTo<O>>
}

/** Remember the last value while there is none. A different key starts with its own value. */
export function useLast<T>(now: T, key?: string): T {
  const [last, setLast] = useState({ key, now })
  if (last.key !== key || (now !== undefined && now !== last.now)) setLast({ key, now })
  return last.key === key ? now ?? last.now : now
}

export function useIssue(id: string): { issue: IssueView | undefined; isGone: boolean; problem: string | undefined; goneIssue: string | undefined } {
  const { answer, problem, isGone, goneIssue } = useAnswer({ view: { id } }, { issues: [id] })
  return { issue: answer, isGone, problem, goneIssue }
}

/** The ID that an issue has now, by one that it had. */
export function useCalledNow(id: string): string {
  return useSeen((store) => store.calledNow(id))
}

/** A name for an issue that it keeps when it goes to another team and gets another ID. Another
    issue has another name. What shows an issue takes it as its `key`: so it goes on with the same
    one, with the field that somebody types in, and never carries anything over to another. */
export function useSameIssue(id: string): string {
  const store = useStore()
  const [was, setWas] = useState({ id, count: 1 })
  if (was.id === id) return `issue ${String(was.count)}`
  const now = { id, count: store.calledNow(was.id) === store.calledNow(id) ? was.count : was.count + 1 }
  setWas(now)
  return `issue ${String(now.count)}`
}

/** The exact saved value for changes which compare it again in the transaction. */
export function usePreferences() {
  return useSeen((store) => store.preferences())
}

export function usePrefValue(key: string) {
  return useSeen(({ pref }) => pref(key))
}

/** A choice of the owner's. If what is kept is of another kind than `fallback`, the fallback
    counts: say with `isIt` what it has to be if that isn't enough. */
export function usePref<T extends JsonValue>(key: string, fallback: T, isIt?: (value: JsonValue) => value is T): [T, (value: T) => void] {
  const store = useStore()
  const kept = usePrefValue(key)
  const set = useCallback(
    (to: T) => {
      store.setPref(key, to)
    },
    [store, key],
  )
  return [asKept(kept, fallback, isIt), set]
}

export interface Drafting extends Drafts {
  /** Keeps what somebody writes. Give it each letter. For what is there already, `from` is what
      the field shows of it. For what is picked, `kind` is `'choice'`: see `Store.write`. */
  write: (name: string, text: string, from?: string, kind?: DraftKind) => void
  /** Puts a draft away once the text that it had was sent and saved. It stays if somebody has
      written on since. `saved`: for something that is there already, how it stands there now. */
  putAway: (name: string, sent: string, saved?: string) => void
  /** Throws a draft away, whatever it says: for "Cancel". */
  throwAway: (name: string) => void
}

/** What somebody writes and hasn't sent, for things that aren't there yet: a comment, a new
    issue. For a field of something that is there, take `useField`. */
export function useDrafts(about: string): Drafting {
  const store = useStore()
  const drafts = useSeen((from) => from.drafts(about))
  return useMemo(
    () => ({
      ...drafts,
      write: (name, text, from, kind) => {
        store.write(about, name, text, from, kind)
      },
      putAway: (name, sent, saved) => {
        store.putAway(about, name, sent, saved)
      },
      throwAway: (name) => {
        store.write(about, name, null)
      },
    }),
    [store, about, drafts],
  )
}

export interface Writing {
  /** What the field shows: what somebody is writing, or else what is there. */
  value: string
  /** Give it each letter. */
  onChange: (text: string) => void
  /** For a field that is left, such as `onBlur`: sends what was typed in this window since the
      field was last sent, or a question about it answered. A draft from another day stays one. */
  saveTyped: () => void
  /** For Enter, ⌘ Enter or a button: sends what the field shows, whenever it was written. */
  saveShown: () => void
  /** Throws away what was written, and shows what is there: for Esc. */
  reset: () => void
  /** Somebody has written something here that the server doesn't have as the field's value. */
  isWritten: boolean
  /** Whether the server has what is being written, as a draft. */
  state: DraftState | undefined
}

/** `sent`: as soon as an edit is on its way, with its first answer. `saved`: once the server has
    it, whenever that is. */
export interface TellsOfEdits {
  sent: (answer: Promise<unknown>) => void
  saved: SavedEdits
}

/** A field of something that is there, to write in: a title, a description. `shown` is what the
    field shows from the server, at every draw. The store notes it at the first letter, and the
    edit expects to find that. So what somebody else changes while the owner types comes up as a
    question, and is never written over. What is written is a draft until the server has it.
    `tells` hears of each edit that is sent from here, and has to stay the same. */
export function useField(what: What, field: Field, shown: string, draftName: string = field, tells?: TellsOfEdits): Writing {
  const store = useStore()
  const about = draftAbout(what)
  const { drafts, states } = useSeen((from) => from.drafts(about))
  const named = JSON.stringify(what)
  // Keep an older draft at its original place until it is sent.
  const name = drafts[field] ? field : draftName
  const [draft, state] = [drafts[name], states[name]]
  return useMemo(() => {
    const save = (which: 'typed' | 'shown') => () => {
      const its = JSON.parse(named) as What
      const answer = store.saveField(its, field, which, name, tells?.saved)
      if (!answer) return
      tells?.sent(answer)
      answer.catch(() => {
        // The window says that it isn't saved, and why. The text is still in the field.
      })
    }
    return {
      value: draft?.text ?? shown,
      isWritten: draft !== undefined,
      state,
      onChange: (text) => {
        store.write(about, name, text, shown)
      },
      saveTyped: save('typed'),
      saveShown: save('shown'),
      reset: () => {
        store.write(about, name, null)
      },
    }
  }, [store, about, named, field, name, shown, draft, state, tells])
}

/** Every draft there is, for a list of them. The one that was saved last comes first. */
export function useAllDrafts(): readonly DraftLine[] {
  return useSeen((store) => store.allDrafts())
}

/** Only this data. The same ID can belong to something else in the earlier data. */
export function useUnsaved(about?: What): readonly Unsaved[] {
  const all = useSeen((store) => store.unsaved())
  const named = about && JSON.stringify(about)
  return useMemo(() => all.filter(({ before, op }) => before === undefined && (named === undefined || isAbout(op, named))), [all, named])
}

/** The same of one thing, for a screen that shows all of it by itself: what it is, why, and what
    can be done. As long as it is there, `<NotSaved />` leaves those out. */
export function useUnsavedHere(about: What): readonly Unsaved[] {
  const store = useStore()
  const named = JSON.stringify(about)
  // Before anything is on the screen, or it would be said twice for a moment.
  useLayoutEffect(() => store.showsItself(({ op }) => isAbout(op, named)), [store, named])
  return useUnsaved(about)
}

/** What isn't saved, and no screen shows by itself. */
export function useUnshown(): readonly Unsaved[] {
  return useSeen((store) => store.unshown())
}

export interface Sending {
  /** Sends it, returning whether a request was started (`false` if one is already on its way,
      the reply expired, or a warning asks the owner to confirm first). `then` comes once the
      server has it, also if the form is gone by then. `as`: the number of the request, for a
      form that has to know it when it is gone itself. With `isRepeat` it went out under this
      number before, and takes the place of the one that waits in the list of what isn't saved. */
  send: <O extends Op>(op: O, then?: (answer: AnswerTo<O> | undefined, saved?: Op, undoEvent?: number) => void, as?: { request: string; isRepeat: boolean }) => boolean
  isSaving: boolean
  /** Why the server said no, in its own words. */
  refused: string | undefined
  /** If the no asks a question, its answer must carry this mark. */
  shown?: string
  /** Lets go of what was refused, when somebody closes the form without it. */
  forget: () => void
  /** Something else stands in the form now, so a no goes. What may have been done all the same
      stays: only so the next `send` is the same request, or asks first. */
  changed: () => void
}

/** For a form that sends one thing: what its parts ask for. If the form goes before the answer
    is there, `<NotSaved />` shows what was refused. `onSent` gets the answer of each call that is
    sent from here. */
export function useSend(onSent?: (answer: Promise<unknown>, op: Op) => void): Sending {
  const store = useStore()
  const [sent, setSent] = useState<{ key: number | undefined; refused?: string; retry?: boolean; warned?: Op }>()
  /** Not the state: a second press can come before anything is drawn again. */
  const isOnItsWay = useRef(false)
  const key = sent?.key
  // This form still owns its message when the change moves to Not saved.
  const one = useSeen((store) => store.unsaved().find((change) => change.key === key))
  // Only a no. What waits for Nonlinear is said by the window, and two values are asked about there.
  useLayoutEffect(
    () => (key === undefined ? undefined : store.showsItself((other) => other.key === key && other.needsYou && other.state !== 'changed')),
    [store, key],
  )
  // The first promise already ended. A retry stays with the same change in the line.
  const retrying = sent?.retry === true && one !== undefined && !one.needsYou
  useLayoutEffect(() => {
    if (sent?.retry && !retrying) isOnItsWay.current = false
  }, [sent, retrying])
  // An expired reply counts as saved. The window already says when it was saved.
  const refused = sent?.retry || one?.before !== undefined
    ? (one?.needsYou ? one.says : undefined)
    : one?.needsYou || sent?.key === undefined ? sent?.refused : undefined
  const forget = () => {
    if (one?.needsYou && one.before === undefined) one.drop()
    setSent(undefined)
  }
  return {
    changed: () => {
      if (refused !== undefined && !(one?.mayBeDone && one.before === undefined)) forget()
    },
    isSaving: sent?.retry ? retrying : sent !== undefined && sent.refused === undefined,
    refused,
    ...(refused !== undefined && one?.shown !== undefined && { shown: one.shown }),
    forget,
    send: (op, then, as) => {
      if (isOnItsWay.current) return false
      // Only the owner in Not saved can take an earlier change along or let it go.
      if (one?.before !== undefined && same(one.op, op)) return false
      if (one?.before === undefined && one?.mayBeDone && one.needsYou) {
        if (same(one.op, op)) {
          isOnItsWay.current = true
          setSent({ key: one.key, retry: true })
          one.again()
          return true
        }
        if (!same(sent?.warned, op)) {
          setSent({ key: one.key, refused: words.mayAlready, warned: op })
          return false
        }
      }
      isOnItsWay.current = true
      forget()
      // `then` goes with the change and not with its first answer: after a no somebody can
      // still save it again from the list, when this form is long gone.
      if (as?.isRepeat) for (const other of store.unsaved()) if (other.before === undefined && other.needsYou && same(other.op, op)) other.drop()
      const { key: number, answer } = store.send(op, then, as)
      onSent?.(answer, op)
      const mine = { key: number }
      setSent(mine)
      // The form may have let go of it by then, or have sent another.
      answer.then(
        () => {
          isOnItsWay.current = false
          setSent((now) => (now === mine ? undefined : now))
        },
        (why: unknown) => {
          isOnItsWay.current = false
          const says = why instanceof Error ? why.message : String(why)
          setSent((now) => (now === mine ? { ...mine, refused: says } : now))
        },
      )
      return true
    },
  }
}

function isAbout(op: Op, about: string): boolean {
  if (typeof op === 'string') return false
  if ('edit' in op) return op.edit.some(({ what }) => JSON.stringify(what) === about)
  // Others name an issue in one of these two ways.
  const inside = Object.values('owner' in op && typeof op.owner === 'object' ? op.owner : op)[0] as unknown
  const { id, issue } = (typeof inside === 'object' && inside !== null ? inside : {}) as { id?: unknown; issue?: unknown }
  return [id, issue].some((one) => typeof one === 'string' && JSON.stringify({ issue: one }) === about)
}

export function useStanding(): Standing {
  return useSeen((store) => store.standing())
}

/** Another number once the owner has gone back to a backup. The number of an event is only good for
    the data that it came from. */
export function useWhichData(): number {
  return useSeen((store) => store.whichData())
}

export function useNotNow(): string | undefined {
  return useSeen((store) => store.notNow())
}
