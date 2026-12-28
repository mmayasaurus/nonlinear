import { toast } from '../../parts/toast.tsx'
import type { Store } from '../../store/store.ts'
import type { Op } from '../../wire/Op.ts'
import type { Going } from '../usage-and-files.ts'
import { staysWithNext } from './files.tsx'
import { MOST, plainName } from './kinds.ts'

// The files on their way to Nonlinear, for the whole window. They go one after the other, also
// when the page that they were dropped on is left. Files are no text that a draft could keep, so
// they are only here, and a window that has some doesn't close without a word.

/** What becomes of a file once the server has its bytes: it goes on an issue, or into the draft of
    a new one. Kept with the file, so it has to work without the page that gave it. */
export type Takes = (file: { name: string; sha: string }) => Op | undefined

interface One {
  key: string
  /** Where it goes: the ID that the issue had then, or a name for a draft. */
  place: string
  file: File
  state: 'next' | 'going' | 'attached' | 'too_big' | 'refused' | 'stopped'
  /** How much of it is there, from 0 to 1. */
  part: number
  why: string
  until: AbortController
  takes: Takes
  /** The call that puts it where it goes, once all of it is there. */
  call?: number | undefined
}

const count = (n: number) => (n === 1 ? '1 file' : `${n.toLocaleString('en-US')} files`)

export class OnTheirWay {
  readonly #store: Store
  #all: readonly One[] = []
  #keys = 0
  /** The calls that put a file where it goes. A no to one of them is said at its file. */
  readonly #calls = new Set<number>()
  readonly #listeners = new Set<() => void>()
  /** How many pages show the files of a place. */
  readonly #shown = new Map<string, number>()
  #seen = new Map<string, readonly Going[]>()

  constructor(store: Store) {
    this.#store = store
    store.showsItself(({ key, needsYou }) => needsYou && this.#calls.has(key))
    // After the store, which listens since before: what it says of itself stands there already.
    window.addEventListener('nonlinear:leaving', this.#onLeaving)
  }

  readonly subscribe = (tell: () => void) => {
    this.#listeners.add(tell)
    return () => {
      this.#listeners.delete(tell)
    }
  }

  /** Those of a place, in the order in which they came. The same list as long as nothing changed. */
  readonly of = (place: string): readonly Going[] => {
    const now = this.#store.calledNow(place)
    const known = this.#seen.get(now)
    if (known) return known
    const made = this.#all.filter((one) => this.#store.calledNow(one.place) === now).map(asGoing)
    this.#seen.set(now, made)
    return made
  }

  /** A page shows the files of a place, until what this gives back is called. */
  readonly shows = (place: string) => {
    const now = this.#store.calledNow(place)
    this.#shown.set(now, (this.#shown.get(now) ?? 0) + 1)
    return () => {
      this.#shown.set(now, (this.#shown.get(now) ?? 1) - 1)
      // Whoever comes back later sees the files themselves. That all of them got there is no news then.
      if (this.of(place).every(({ state }) => state === 'attached')) this.#set((all) => all.filter((one) => !this.#isIn(one, place)))
    }
  }

  readonly add = (place: string, files: readonly File[], takes: Takes) => {
    const come = files.map((file): One => ({
      key: `file ${String(++this.#keys)}`, place, file, state: file.size > MOST ? 'too_big' : 'next', part: 0, why: '', until: new AbortController(), takes,
    }))
    this.#set((all) => [...all.filter((one) => !this.#isIn(one, place) || staysWithNext(one)), ...come])
    this.#goOn()
  }

  /** Stops one. Once Nonlinear is asked to attach it, that can only be stopped if it surely
      hasn't heard of it: nothing says "stopped" and is attached all the same. */
  readonly stop = (key: string) => {
    this.#stop((one) => one.key === key)
  }

  readonly stopAll = (place: string) => {
    this.#stop((one) => this.#isIn(one, place))
  }

  readonly again = (key: string) => {
    this.#change(key, { state: 'next', part: 0, why: '', until: new AbortController() }, 'refused')
    this.#goOn()
  }

  readonly takeAway = (key: string) => {
    this.#set((all) => all.filter((one) => one.key !== key || one.state === 'next' || one.state === 'going'))
  }

  #isIn(one: One, place: string) {
    return this.#store.calledNow(one.place) === this.#store.calledNow(place)
  }

  #stop(which: (one: One) => boolean) {
    const asked = this.#store.unsaved()
    const waits = ({ call }: One) => asked.find(({ key, canDrop, mayBeDone }) => key === call && canDrop && !mayBeDone)
    const stopped = this.#all.filter((one) => which(one) && (one.state === 'next' || (one.state === 'going' && (one.part < 1 || waits(one)))))
    this.#set((all) => all.map((one) => (stopped.includes(one) ? { ...one, state: 'stopped' } : one)))
    for (const one of stopped) {
      one.until.abort()
      waits(one)?.drop()
    }
    this.#goOn()
  }

  /** Changes a file, if it is still in this state: it can have been stopped meanwhile. */
  #change(key: string, to: Partial<One>, from: One['state'] = 'going'): boolean {
    const isIt = (one: One) => one.key === key && one.state === from
    if (!this.#all.some(isIt)) return false
    this.#set((all) => all.map((one) => (isIt(one) ? { ...one, ...to } : one)))
    return true
  }

  #set(change: (all: readonly One[]) => readonly One[]) {
    this.#all = change(this.#all)
    this.#seen = new Map()
    for (const tell of this.#listeners) tell()
  }

  /** Sends the next one, if none is being sent. One after the other, so that two versions of a
      file get there in their order. */
  #goOn() {
    if (this.#all.some(({ state, part }) => state === 'going' && part < 1)) return
    const next = this.#all.find(({ state }) => state === 'next')
    if (!next) return
    this.#change(next.key, { state: 'going' }, 'next')
    this.#send(next).catch(() => undefined)
  }

  async #send({ key, file, until, takes }: One) {
    try {
      // Not quite 1 before the server has said yes: until then it can be stopped.
      const onProgress = (part: number) => { this.#change(key, { part: Math.min(part, 0.999) }) }
      const { sha } = await this.#store.sendFile(file, { onProgress, until: until.signal })
      // Stopped in the last moment: it is on the disk, and nobody attaches it.
      if (!this.#change(key, { part: 1 })) return
      const op = takes({ name: file.name, sha })
      if (op) {
        const { key: call, answer } = this.#store.send(op)
        if (call !== undefined) this.#calls.add(call)
        this.#change(key, { call })
        // The next one can go meanwhile.
        this.#goOn()
        try {
          await answer
        } catch (why) {
          // The no is said at the file. Trying again sends the file once more.
          this.#store.unsaved().find((one) => one.key === call && one.needsYou)?.drop()
          throw why
        } finally {
          if (call !== undefined) this.#calls.delete(call)
        }
      }
      this.#change(key, { state: 'attached' })
    } catch (why) {
      this.#refused(key, why instanceof Error ? why.message : String(why))
    } finally {
      this.#goOn()
    }
  }

  #refused(key: string, why: string) {
    const one = this.#all.find((other) => other.key === key)
    // Whoever stopped it knows.
    if (!one || !this.#change(key, { state: 'refused', why })) return
    const place = this.#store.calledNow(one.place)
    if ((this.#shown.get(place) ?? 0) > 0) return
    // Nobody is on that page any more, so nothing else would say it.
    toast({
      text: `“${plainName(one.file.name)}” wasn’t attached.`, note: why, wrong: true, stays: true,
      action: { name: 'Try again', onPress: () => { this.again(key) } },
    })
  }

  /** Before a window closes, the app asks its page. The store keeps the window for a file that is
      being sent. That it does, and what for, is said here. A file that was refused is nowhere else
      either: it was pasted, or dropped from a mail. So a window doesn't close over one. */
  readonly #onLeaving = (event: Event) => {
    const { detail } = event as CustomEvent<unknown>
    if (typeof detail !== 'object' || detail === null) return
    const asked = detail as { how?: unknown; state?: unknown }
    if (asked.how === 'last') return
    const refused = this.#all.filter(({ state }) => state === 'refused')
    const going = this.#all.filter(({ state }) => state === 'going' || state === 'next')
    if (refused.length > 0 && asked.state === 'done') asked.state = 'needs_you'
    if (asked.how === 'stayed' && going.length > 0) {
      toast({
        text: `This window stays, because ${count(going.length)} ${going.length === 1 ? 'is' : 'are'} still on ${going.length === 1 ? 'its' : 'their'} way.`,
        note: 'Close it once they are there.',
        icon: 'clip',
        action: { name: going.length === 1 ? 'Stop it' : 'Stop all of them', onPress: () => { this.#stop(() => true) } },
      })
    } else if (asked.state === 'needs_you' && asked.how === 'begin' && refused.length > 0) {
      const names = refused.slice(0, 3).map(({ file }) => plainName(file.name)).join(', ')
      toast({
        text: `This window stays, because ${count(refused.length)} ${refused.length === 1 ? 'wasn’t' : 'weren’t'} attached.`,
        note: `${names}${refused.length > 3 ? ' and more' : ''}. Try again, or let ${refused.length === 1 ? 'it' : 'them'} go.`,
        wrong: true,
        action: { name: refused.length === 1 ? 'Let it go' : 'Let them go', onPress: () => { this.#set((all) => all.filter(({ state }) => state !== 'refused')) } },
      })
    }
  }
}

function asGoing({ key, file: { name, size }, state, part, why }: One): Going {
  const one = { key, name, size }
  switch (state) {
    case 'going':
      return { ...one, state, sent: Math.round(part * size) }
    case 'next':
      return { ...one, state, version: null }
    case 'refused':
      return { ...one, state, why }
    default:
      return { ...one, state }
  }
}

/** One for each window. */
const everywhere = new WeakMap<Store, OnTheirWay>()
export function onTheirWay(store: Store): OnTheirWay {
  const there = everywhere.get(store) ?? new OnTheirWay(store)
  everywhere.set(store, there)
  return there
}
