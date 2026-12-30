import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { FileView } from '../../wire/FileView.ts'
import { staysWithNext, type FilesProps } from '../files/files.tsx'
import { MOST } from '../files/kinds.ts'
import type { Going } from '../usage-and-files.ts'

// Files on their way to an issue. The window sends them and not the page: whoever looks at
// something else meanwhile finds them where they are, and all of them arrive. One goes after the
// other, so the first ones are there soon, and two with the same name become two versions in the
// order in which they came.

interface OnItsWay {
  /** The ID that it had when the file was chosen. It can go to another team meanwhile. */
  issue: string
  file: File
  now: Going
  /** Ends what goes over the wire right now. */
  stop?: AbortController
  /** The number of the call that puts it on the issue. */
  call?: number | undefined
  /** By this the store counts one that was refused. */
  beside?: ReturnType<Store['keepsBeside']> | undefined
}

let last = 0
let all: readonly OnItsWay[] = []
const listeners = new Set<() => void>()
/** The issues whose files are being sent right now, by the IDs that they had when that began. */
let busy: readonly { issue: string }[] = []

function set(next: readonly OnItsWay[]) {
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
/** An issue can have another ID by now than when a file was chosen for it. */
const isOf = (store: Pick<Store, 'calledNow'>, issue: string) => {
  const now = store.calledNow(issue)
  return (one: { issue: string }) => store.calledNow(one.issue) === now
}
const byKey = (key: string) => all.find((one) => one.now.key === key)
const put = (key: string, more: Omit<Partial<OnItsWay>, 'now'>, state?: { state: Going['state'] } & Record<string, unknown>) => {
  set(all.map((one) => (one.now.key === key ? { ...one, ...more, now: state ? ({ key, name: one.now.name, size: one.now.size, ...state } as Going) : one.now } : one)))
}

/** Sends a file, puts it on the issue, and says which one it is there. */
export async function attachFile(store: Store, issue: string, file: File, how: { until?: AbortSignal; onProgress?: (part: number) => void; onCall?: (key: number | undefined) => void } = {}) {
  const { until, onProgress, onCall } = how
  const { sha } = await store.sendFile(file, { ...(until && { until }), ...(onProgress && { onProgress }) })
  until?.throwIfAborted()
  const { key, answer } = store.send({ attach: { issue: store.calledNow(issue), name: file.name, sha } })
  onCall?.(key)
  return answer
}

/** A file that was refused is nowhere else: a pasted picture, for example. So the store counts it
    as not saved until somebody sends it again or lets it go. The window doesn't close over it, and
    says so itself once the page is left. */
function countRefused(store: Store, key: string, says: string, mayBeDone: boolean) {
  const one = byKey(key)
  if (!one) return
  const beside = store.keepsBeside()
  const count = () => {
    beside.is({
      op: { attach: { issue: one.issue, name: one.file.name, sha: '' } },
      state: 'refused', says, needsYou: true, canDrop: true, mayBeDone,
      again: () => { again(store, key) },
      drop: () => {
        const its = byKey(key)
        letGo(key)
        return () => {
          if (its) set([...all, its])
          count()
          return undefined
        }
      },
    })
  }
  // First here: the page looks for it as soon as the store has it.
  put(key, { beside })
  count()
}

function letGo(key: string) {
  const one = byKey(key)
  set(all.filter((other) => other !== one))
  one?.beside?.is(undefined)
}

/** `version`: which one it becomes, if the page knows. */
function again(store: Store, key: string, version: number | null = null) {
  const one = byKey(key)
  if (one?.now.state !== 'refused') return
  put(key, { beside: undefined }, { state: 'next', version })
  start(store, one.issue)
  // It is on its way by now, so there is no moment in which the window could close.
  one.beside?.is(undefined)
}

function start(store: Store, issue: string) {
  if (busy.some(isOf(store, issue))) return
  const mine = { issue }
  busy = [...busy, mine]
  const isOver = () => {
    busy = busy.filter((one) => one !== mine)
  }
  // Each file says by itself what became of it.
  goOn(store, issue, isOver).catch(isOver)
}

/** Sends what waits for this issue, one after the other. `isOver` in the moment when nothing waits
    any more: what comes after that begins anew. */
async function goOn(store: Store, issue: string, isOver: () => void) {
  for (;;) {
    const isIts = isOf(store, issue)
    const next = all.find((one) => isIts(one) && one.now.state === 'next')
    if (!next) break
    const { file, now: { key, size } } = next
    const stop = new AbortController()
    put(key, { stop, call: undefined }, { state: 'going', sent: 0 })
    try {
      await attachFile(store, issue, file, {
        until: stop.signal,
        onProgress: (part) => {
          if (!stop.signal.aborted) put(key, {}, { state: 'going', sent: part * size })
        },
        onCall: (call) => {
          put(key, { call })
        },
      })
      put(key, {}, { state: 'attached' })
    } catch (why) {
      // Whoever stopped it knows why it isn't there.
      if (!stop.signal.aborted) {
        const call = byKey(key)?.call
        const its = call === undefined ? undefined : store.unsaved().find(({ first }) => first === call)
        // Its line here has the file itself, so that one counts. The store's own would be a second
        // one for the same file, and each could be sent again.
        if (its?.needsYou) its.drop()
        const says = why instanceof Error ? why.message : String(why)
        put(key, {}, { state: 'refused', why: says })
        countRefused(store, key, says, its?.mayBeDone === true)
      }
    }
  }
  isOver()
}

type Attaching = Pick<FilesProps, 'going' | 'onAttach' | 'onStop' | 'onStopAll' | 'onAgain' | 'onTakeAway'>

const isGoing = ({ now }: OnItsWay) => now.state === 'going' || now.state === 'next'

/** What is on its way to an issue, or was. */
export const goingOf = (store: Pick<Store, 'calledNow'>, issue: string): readonly Going[] => all.filter(isOf(store, issue)).map(({ now }) => now)

/** What can be done about the files of an issue. `files`: those that it has. */
export function attaching(store: Store, issue: string, files: readonly FileView[]): Omit<Attaching, 'going'> {
  /** Asked at the press: it can have moved since the page was drawn. */
  const its = () => all.filter(isOf(store, issue))
  const stop = (which: (one: OnItsWay) => boolean) => {
    for (const { now: { key }, stop: ends, call } of its().filter((one) => isGoing(one) && which(one))) {
      // Once the last call is sent, nothing stops it any more: it is on the issue then.
      if (call !== undefined) continue
      ends?.abort()
      put(key, {}, { state: 'stopped' })
    }
  }
  /** The version that a file of this name becomes, after those that are on their way. */
  const versionOf = (name: string, before: readonly File[] = []) => {
    const waits = its().filter((one) => one.file.name === name && isGoing(one)).length + before.filter((one) => one.name === name).length
    const there = files.find((one) => one.name === name)?.versions[0]?.version ?? 0
    return there + waits > 0 ? there + waits + 1 : null
  }
  return {
    onAttach: (chosen) => {
      const come = chosen.map((file, i): OnItsWay => {
        const one = { key: `file ${String(++last)}`, name: file.name, size: file.size }
        return { issue, file, now: file.size > MOST ? { ...one, state: 'too_big' } : { ...one, state: 'next', version: versionOf(file.name, chosen.slice(0, i)) } }
      })
      const goes = its().filter((one) => !staysWithNext(one.now))
      set([...all.filter((one) => !goes.includes(one)), ...come])
      start(store, issue)
    },
    onStop: (key) => {
      stop(({ now }) => now.key === key)
    },
    onStopAll: () => {
      stop(() => true)
    },
    onAgain: (key) => {
      again(store, key, versionOf(byKey(key)?.now.name ?? ''))
    },
    onTakeAway: letGo,
  }
}

/** The same for the page of an issue, as `Files` asks for it. */
export function useAttaching(issue: string, files: readonly FileView[]): Attaching {
  const store = useStore()
  const here = useSyncExternalStore(subscribe, list)
  const going = useMemo(() => here.filter(isOf(store, issue)).map(({ now }) => now), [store, here, issue])
  // Its own line says what became of it.
  useLayoutEffect(() => store.showsItself(({ first }) => all.filter(isOf(store, issue)).some((one) => (one.call === first || one.beside?.key === first))), [store, issue])
  // Whoever comes back later doesn't have to hear again what is over. The page of an issue goes on
  // when that gets another ID, so it goes by the one that it began with.
  const [first] = useState(issue)
  useEffect(() => () => {
    const isIts = isOf(store, first)
    set(all.filter((one) => !isIts(one) || staysWithNext(one.now)))
  }, [store, first])
  return { going, ...attaching(store, issue, files) }
}
