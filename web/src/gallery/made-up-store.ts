import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { draftAfter, type Draft, type Drafting } from '../parts/drafts.ts'
import { aboutOf, type DraftLine, type FromStore, type Send, type Unsaved, type Writing } from '../screens/panes/store.ts'
import type { Change } from '../wire/Change.ts'
import type { Edit } from '../wire/Edit.ts'
import type { Field } from '../wire/Field.ts'
import type { Op } from '../wire/Op.ts'
import type { What } from '../wire/What.ts'

// A store that is made up, for the screens in the gallery. It gives what the store of the
// window gives, keeps drafts by the same rule, and has a server behind it that takes a moment,
// can say no, and compares what an edit says stood there with what stands there.

const asked = new URLSearchParams(window.location.search)
/** How long the server takes, in milliseconds: `&slow` is long enough to do something meanwhile. */
const TAKES = asked.has('slow') ? Number(asked.get('slow')) || 1500 : 60
const AWAY = 'Nonlinear isn’t running. Try again in a moment.'
const none: Readonly<Record<string, Draft>> = {}

/** Says what the server does with something: nothing if it takes it, or why it doesn't. */
export type Takes = (op: Op) => string | undefined

interface NotSaved extends Unsaved {
  abouts: readonly string[]
}

/** What a made-up store gives: all that the screens take from the store of the window, and
    what the gallery itself shows and sets. */
export interface MadeUp extends FromStore {
  /** Says what the server does from now on. The screen of the gallery sets it: it knows what is there. */
  serve: (takes: Takes) => void
  /** Whether the server says no to everything from now on. */
  fail: (fails: boolean) => void
  /** Sends something that `Op` has no word for: `said` goes into the list of what was sent,
      and `does` says whether the server takes it. */
  ask: (said: string, does: () => string | undefined) => Promise<void>
  /** Everything that was sent, in its order, as it went out. */
  useSent: () => readonly string[]
  /** What the window would say isn't saved, each in one sentence. */
  useNotSaved: () => readonly Unsaved[]
}

export function madeUp(): MadeUp {
  let takes: Takes = () => undefined
  let fails = asked.has('fails')
  let drafts: Record<string, Readonly<Record<string, Draft>>> = {}
  let sent: readonly string[] = []
  let all: readonly DraftLine[] = []
  let unsaved: readonly NotSaved[] = []
  let last = 0
  const heard = new Set<() => void>()
  /** The fields whose text is on its way. */
  const saving = new Set<string>()
  /** One after the other, as a server takes them. */
  let line: Promise<unknown> = Promise.resolve()

  const listen = (hear: () => void) => {
    heard.add(hear)
    return () => {
      heard.delete(hear)
    }
  }
  const changedNow = () => {
    all = Object.entries(drafts).flatMap(([about, of]) => Object.entries(of).map(([name, draft]) => ({ about, name, ...draft })))
    for (const hear of heard) hear()
  }
  const keep = (about: string, name: string, to: (now: Draft | undefined) => Draft | null) => {
    const { [name]: now, ...others } = drafts[about] ?? {}
    const next = to(now)
    drafts = { ...drafts, [about]: next ? { ...others, [name]: next } : others }
    changedNow()
  }
  const ask = (said: string, does: () => string | undefined): Promise<void> => {
    sent = [...sent, said]
    changedNow()
    const answer = line.then(
      () =>
        new Promise<void>((yes, no) => {
          setTimeout(() => {
            const why = fails ? AWAY : does()
            if (why === undefined) yes()
            else no(new Error(why))
          }, TAKES)
        }),
    )
    line = answer.catch(() => undefined)
    return answer
  }
  const call = (op: Op) => ask(JSON.stringify(op), () => takes(op))
  const edit = (edits: Edit[]): Promise<void> => {
    const key = ++last
    const set = (now: NotSaved | null) => {
      unsaved = [...unsaved.filter((one) => one.key !== key), ...(now ? [now] : [])]
      changedNow()
    }
    const mine = {
      key,
      abouts: edits.map(({ what }) => aboutOf(what)),
      again: () => {
        set(null)
        edit(edits).catch(() => undefined)
      },
    }
    set({ ...mine, state: 'saving', says: 'Saving…' })
    return call({ edit: edits }).then(
      () => {
        set(null)
      },
      (why: unknown) => {
        set({ ...mine, state: 'refused', says: why instanceof Error ? why.message : String(why) })
        throw why
      },
    )
  }

  function useSend(): Send {
    const [state, setState] = useState<{ isSaving: boolean; refused: string | undefined }>({ isSaving: false, refused: undefined })
    const isOnItsWay = useRef(false)
    return {
      ...state,
      send: (op, then) => {
        if (isOnItsWay.current) return
        isOnItsWay.current = true
        setState({ isSaving: true, refused: undefined })
        call(op).then(
          () => {
            isOnItsWay.current = false
            setState({ isSaving: false, refused: undefined })
            then?.()
          },
          (why: unknown) => {
            isOnItsWay.current = false
            setState({ isSaving: false, refused: why instanceof Error ? why.message : String(why) })
          },
        )
      },
    }
  }

  function useDrafts(about: string): Drafting {
    const of = useSyncExternalStore(listen, () => drafts[about] ?? none)
    return useMemo(
      () => ({
        drafts: of,
        write: (name, text) => {
          keep(about, name, (now) => ({ from: now?.from ?? '', text }))
        },
        putAway: (name, was) => {
          keep(about, name, (now) => draftAfter(now, was))
        },
        throwAway: (name) => {
          keep(about, name, () => null)
        },
      }),
      [about, of],
    )
  }

  function useField(what: What, field: Field, shown: string): Writing {
    const about = aboutOf(what)
    const named = JSON.stringify(what)
    const draft = useSyncExternalStore(listen, () => drafts[about]?.[field])
    return useMemo(() => {
      const save = () => {
        const now = drafts[about]?.[field]
        const key = `${about}.${field}`
        if (!now || saving.has(key)) return
        if (now.text === now.from) {
          keep(about, field, () => null)
          return
        }
        saving.add(key)
        const change: Change = { field, from: now.from, to: now.text }
        edit([{ what: JSON.parse(named) as What, changes: [change] }]).then(
          () => {
            saving.delete(key)
            keep(about, field, (later) => draftAfter(later, now.text))
          },
          () => {
            // The window says so. What was written stays a draft.
            saving.delete(key)
          },
        )
      }
      return {
        value: draft?.text ?? shown,
        isWritten: draft !== undefined,
        state: undefined,
        onChange: (text) => {
          keep(about, field, (now) => ({ from: now?.from ?? shown, text }))
        },
        saveTyped: save,
        saveShown: save,
        reset: () => {
          keep(about, field, () => null)
        },
      }
    }, [about, named, field, shown, draft])
  }

  function useUnsaved(about: What): readonly Unsaved[] {
    const now = useSyncExternalStore(listen, () => unsaved)
    const named = aboutOf(about)
    return useMemo(() => now.filter(({ abouts }) => abouts.includes(named)), [now, named])
  }

  return {
    serve: (now) => {
      takes = now
    },
    fail: (now) => {
      fails = now
    },
    ask,
    edit,
    useSend,
    useDrafts,
    useField,
    useUnsaved,
    useAllDrafts: () => useSyncExternalStore(listen, () => all),
    useSent: () => useSyncExternalStore(listen, () => sent),
    useNotSaved: () => useSyncExternalStore(listen, () => unsaved),
    write: (about, name, text) => {
      keep(about, name, (now) => (text === null ? null : { from: now?.from ?? '', text }))
    },
  }
}

/** Makes the changes of an edit to something, as a server does: each one only if what it says
    stood there still stands there. Labels and owners name what is put on and taken off. It
    gives back what the thing is then, or the sentence of a no. */
export function changed<T extends object>(thing: T, changes: readonly Change[], called: string): T | string {
  let next = thing as Record<string, unknown>
  for (const { field, from, to } of changes) {
    const now = next[field]
    if (typeof to === 'object' && to !== null && !Array.isArray(to) && 'add' in to) {
      const { add, remove } = to as { add: unknown[]; remove: unknown[] }
      next = { ...next, [field]: [...(now as unknown[]).filter((one) => !remove.includes(one)), ...add.filter((one) => !(now as unknown[]).includes(one))].sort() }
    } else if (JSON.stringify(now ?? null) !== JSON.stringify(from)) {
      return `Somebody changed the ${field.replaceAll('_', ' ')} of ${called} meanwhile. It says ${JSON.stringify(now ?? null)} now, and nothing was written over.`
    } else {
      next = { ...next, [field]: to }
    }
  }
  return next as T
}
