import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Op } from '../wire/Op.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import type { AnswerTo } from './calls.ts'
import type { Answered, Draft, DraftLine, Drafts, GoesBy, SharedBasics, Standing, Store, Unsaved } from './store.ts'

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

export function useAnswer<O extends Op>(op: O, goesBy: GoesBy): Answered<AnswerTo<O>> {
  const store = useStore()
  // By what they say: whoever draws makes them anew each time.
  const asked = JSON.stringify([op, goesBy])
  useEffect(() => {
    const [what, by] = JSON.parse(asked) as [Op, GoesBy]
    return store.watch(what, by)
  }, [store, asked])
  return useSyncExternalStore(store.subscribe, () => store.answered(op)) as Answered<AnswerTo<O>>
}

export function useIssue(id: string): { issue: IssueView | undefined; isGone: boolean; problem: string | undefined } {
  const { answer, problem, isGone } = useAnswer({ view: { id } }, { issues: [id] })
  return { issue: answer, isGone, problem }
}

export function usePref<T extends JsonValue>(key: string, fallback: T): [T, (value: T) => void] {
  const store = useStore()
  const value = useSeen(({ pref }) => pref(key))
  const set = useCallback(
    (to: T) => {
      store.setPref(key, to)
    },
    [store, key],
  )
  // Whoever chose it did so here, so it has the type that is asked for.
  return [(value ?? fallback) as T, set]
}

export function useDrafts(about: string): Drafts & { write: (name: string, draft: Draft | null) => void } {
  const store = useStore()
  const drafts = useSeen((from) => from.drafts(about))
  const write = useCallback(
    (name: string, draft: Draft | null) => {
      store.write(about, name, draft)
    },
    [store, about],
  )
  return useMemo(() => ({ ...drafts, write }), [drafts, write])
}

/** Every draft there is, for a list of them. The one that was saved last comes first. */
export function useAllDrafts(): readonly DraftLine[] {
  return useSeen((store) => store.allDrafts())
}

/** Everything that isn't saved, or only what is about one thing. */
export function useUnsaved(about?: What): readonly Unsaved[] {
  const all = useSeen((store) => store.unsaved())
  const named = about && JSON.stringify(about)
  return useMemo(() => (named === undefined ? all : all.filter(({ op }) => isAbout(op, named))), [all, named])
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
  /** Sends it. `then` comes once the server has it, also if the form is gone by then. */
  send: <O extends Op>(op: O, then?: (answer: AnswerTo<O>) => void) => void
  isSaving: boolean
  /** Why the server said no, in its own words. */
  refused: string | undefined
  /** Lets go of what was refused, when somebody closes the form without it. */
  forget: () => void
}

/** For a form that sends one thing: what its parts ask for. If the form goes before the answer
    is there, `<NotSaved />` shows what was refused. */
export function useSend(): Sending {
  const store = useStore()
  const unsaved = useUnsaved()
  const [sent, setSent] = useState<{ key: number | undefined; refused?: string }>()
  const one = unsaved.find(({ key }) => key === sent?.key)
  const key = sent?.key
  // Only a no. What waits for Nonlinear is said by the window, and two values are asked about there.
  useLayoutEffect(
    () => (key === undefined ? undefined : store.showsItself((other) => other.key === key && other.needsYou && other.state !== 'changed')),
    [store, key],
  )
  // Not if somebody has decided about it elsewhere.
  const refused = one || sent?.key === undefined ? sent?.refused : undefined
  const forget = () => {
    if (one?.needsYou === true) one.drop()
    setSent(undefined)
  }
  return {
    isSaving: sent !== undefined && sent.refused === undefined,
    refused,
    forget,
    send: (op, then) => {
      forget()
      const { key: number, answer } = store.send(op)
      const mine = { key: number }
      setSent(mine)
      // The form may have let go of it by then, or have sent another.
      answer.then(
        (said) => {
          setSent((now) => (now === mine ? undefined : now))
          then?.(said)
        },
        (why: unknown) => {
          const says = why instanceof Error ? why.message : String(why)
          setSent((now) => (now === mine ? { ...mine, refused: says } : now))
        },
      )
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

export function useNotNow(): string | undefined {
  return useSeen((store) => store.notNow())
}
