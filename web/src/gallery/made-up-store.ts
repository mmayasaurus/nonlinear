import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { draftAfter, leftOf, type Draft, type Drafting } from '../parts/drafts.ts'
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

/** What a made-up store gives: all that the screens take from the store of the window, and
    what the gallery itself shows and sets. */
export interface MadeUp extends FromStore {
  drafts: (about: string) => Pick<Drafting, 'drafts'>
  /** Says what the server does from now on. The screen of the gallery sets it: it knows what is there. */
  serve: (takes: Takes) => void
  /** Whether the server says no to everything from now on. */
  fail: (fails: boolean) => void
  /** With `true` the server keeps every answer to itself, and with `false` it gives them. So a
      test can do something in between, however slow the Mac is. */
  hold: (holds: boolean) => void
  /** Sends something that `Op` has no word for: `said` goes into the list of what was sent,
      and `does` says whether the server takes it. */
  ask: (said: string, does: () => string | undefined) => Promise<void>
  /** As `write`, for a field of something that is there: `from` is what it showed at the first letter. */
  writeOver: (about: string, name: string, text: string, from: string) => void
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
  let unsaved: readonly Unsaved[] = []
  /** Those of them that no form shows by itself. */
  let unshown: readonly Unsaved[] = []
  /** What was refused and stands in the form that sent it, for as long as that is there. */
  const shownThere = new Set<number>()
  /** The answers that the server keeps to itself. */
  let held: (() => void)[] | undefined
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
    unshown = unsaved.filter(({ key, needsYou }) => !(needsYou && shownThere.has(key)))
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
          const say = () => {
            const why = fails ? AWAY : does()
            if (why === undefined) yes()
            else no(new Error(why))
          }
          setTimeout(() => {
            if (held) held.push(say)
            else say()
          }, TAKES)
        }),
    )
    line = answer.catch(() => undefined)
    return answer
  }
  const setUnsaved = (key: number, to: Unsaved | null) => {
    unsaved = [...unsaved.filter((one) => one.key !== key), ...(to ? [to] : [])]
    changedNow()
  }
  /** Sends a change. It isn't saved until the server has it, and what the server refused stays
      so until somebody sends it again. `then` goes with the change, whoever sends it again. */
  const send = (op: Op, then?: () => void): { key: number; answer: Promise<void> } => {
    const key = ++last
    const again = () => {
      setUnsaved(key, null)
      send(op, then).answer.catch(() => undefined)
    }
    setUnsaved(key, { key, op, needsYou: false, state: 'saving', says: 'Saving…', again })
    const answer = ask(JSON.stringify(op), () => takes(op)).then(
      () => {
        setUnsaved(key, null)
        // Whoever waits for the answer hears of it first, as in the store of the window.
        if (then) queueMicrotask(then)
      },
      (why: unknown) => {
        setUnsaved(key, { key, op, needsYou: true, state: 'refused', says: why instanceof Error ? why.message : String(why), again })
        throw why
      },
    )
    return { key, answer }
  }
  const edit = (edits: Edit[]) => send({ edit: edits }).answer

  function useSend(): Send {
    const [mine, setMine] = useState<{ key: number; refused?: string }>()
    const isOnItsWay = useRef(false)
    const key = mine?.key
    useLayoutEffect(() => {
      if (key === undefined) return
      shownThere.add(key)
      return () => {
        shownThere.delete(key)
        changedNow()
      }
    }, [key])
    return {
      isSaving: mine !== undefined && mine.refused === undefined,
      refused: mine?.refused,
      forget: () => {
        if (mine?.refused === undefined) return
        setUnsaved(mine.key, null)
        setMine(undefined)
      },
      send: (op, then) => {
        if (isOnItsWay.current) return false
        isOnItsWay.current = true
        // What was refused before is passed by this one.
        if (key !== undefined) setUnsaved(key, null)
        const { key: number, answer } = send(op, then)
        const now = { key: number }
        setMine(now)
        answer.then(
          () => {
            isOnItsWay.current = false
            setMine((one) => (one === now ? undefined : one))
          },
          (why: unknown) => {
            isOnItsWay.current = false
            setMine((one) => (one === now ? { ...now, refused: why instanceof Error ? why.message : String(why) } : one))
          },
        )
        return true
      },
    }
  }

  function useDrafts(about: string): Drafting {
    const of = useSyncExternalStore(listen, () => drafts[about] ?? none)
    return useMemo(
      () => ({
        drafts: of,
        write: (name, text, from = '') => {
          keep(about, name, (now) => ({ from: now?.from ?? from, text }))
        },
        putAway: (name, was) => {
          keep(about, name, (now) => leftOf(name, now, was))
        },
        throwAway: (name) => {
          keep(about, name, () => null)
        },
      }),
      [about, of],
    )
  }

  function useField(what: What, field: Field, shown: string, draftName: string = field): Writing {
    const about = aboutOf(what)
    const named = JSON.stringify(what)
    const of = useSyncExternalStore(listen, () => drafts[about] ?? none)
    const name = of[field] ? field : draftName
    const draft = of[name]
    return useMemo(() => {
      const save = () => {
        const now = drafts[about]?.[name]
        const key = `${about}.${name}`
        if (!now || saving.has(key)) return
        if (now.text === now.from) {
          keep(about, name, () => null)
          return
        }
        saving.add(key)
        const change: Change = { field, from: now.from, to: now.text }
        edit([{ what: JSON.parse(named) as What, changes: [change] }]).then(
          () => {
            saving.delete(key)
            keep(about, name, (later) => draftAfter(later, now.text))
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
          keep(about, name, (now) => ({ from: now?.from ?? shown, text }))
        },
        saveTyped: save,
        saveShown: save,
        reset: () => {
          keep(about, name, () => null)
        },
      }
    }, [about, named, field, name, shown, draft])
  }

  function useUnsaved(about?: What): readonly Unsaved[] {
    const now = useSyncExternalStore(listen, () => unsaved)
    const named = about && aboutOf(about)
    return useMemo(() => (named === undefined ? now : now.filter(({ op }) => editsOf(op).some(({ what }) => aboutOf(what) === named))), [now, named])
  }

  return {
    serve: (now) => {
      takes = now
    },
    fail: (now) => {
      fails = now
    },
    hold: (holds) => {
      const all = held ?? []
      held = holds ? [] : undefined
      for (const say of all) say()
    },
    ask,
    edit,
    useSend,
    useDrafts,
    drafts: (about) => ({ drafts: drafts[about] ?? none }),
    useField,
    useUnsaved,
    useAllDrafts: () => useSyncExternalStore(listen, () => all),
    useSent: () => useSyncExternalStore(listen, () => sent),
    useNotSaved: () => useSyncExternalStore(listen, () => unshown),
    writeOver: (about, name, text, from) => {
      keep(about, name, (now) => ({ from: now?.from ?? from, text }))
    },
    write: (about, name, text, shown = '') => {
      keep(about, name, (now) => (text === null ? null : { from: now?.from ?? shown, text }))
    },
  }
}

const editsOf = (op: Op): readonly Edit[] => (typeof op === 'object' && 'edit' in op ? op.edit : [])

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
