import { few } from '../../parts/listed.ts'
import { toast, type ToastWords } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import type { Store, Unsaved } from '../../store/store.ts'
import type { Attached } from '../../wire/Attached.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { Op } from '../../wire/Op.ts'
import { fileLine, idOfNew } from '../new/kept.ts'
import type { Undoing } from '../shell/undoing.tsx'
import type { Going } from '../usage-and-files.ts'
import { againName, staysWithNext } from './files.tsx'
import { fileKey, MOST, plainName, tooBig } from './kinds.ts'
import { holdPage, isGone, readNotes, thisPage, writeNotes, type Noted } from './noted.ts'

// The files on their way to Nonlinear, for the whole window. They go one after the other, also
// when the page that they were dropped on is left. Each waits for the server's yes to the one
// before: of two versions of a file, the one that comes last is the newest. Files are no text that
// a draft could keep, so they are only here, and a window that has some doesn't close without a
// word. If its page is loaded again, nobody asks before: then it says afterwards which ones didn't
// get there.

/** What becomes of a file once the server has its bytes: it goes on an issue, or into the draft of
    a new one. Kept with the file, so it has to work without the page that gave it. `place`: what
    that is called by then, because an issue can go to another team meanwhile. */
export type Takes = (file: { name: string; sha: string; place: string }) => Op | undefined | Promise<Op | undefined>

/** Where files go. */
export interface Goes {
  /** The ID that the issue has now, or a name for a draft. */
  place: string
  /** The page that shows them, for whoever is somewhere else when one of them fails. */
  address: string
  /** The number of the file whose next version they become. */
  file?: number | undefined
  takes: Takes
  /** Hears of it once the file is there, also if the page that gave it has gone. */
  lands?: ((attached: Attached, key: string) => void) | undefined
}

interface One extends Goes {
  key: string
  bytes: File
  state: Going['state']
  /** How much of it is there, from 0 to 1. */
  part: number
  why: string
  /** The one whose next version it is lies in the trash. */
  inTrash: boolean
  /** That one was removed for good. */
  isGone: boolean
  /** That one was put back for this, and then somebody stopped it. */
  isBack: boolean
  until: AbortController
  /** By this the server names it, once all of it is there. */
  sha?: string | undefined
  /** The call that puts it where it goes, once all of it is there. */
  call?: number | undefined
  /** The keys of those that were on their way when it came, and that go to the same file. It
      becomes the version after theirs. */
  after: readonly string[]
}

interface Waits {
  yes: (attached: Attached) => void
  no: (why: Error) => void
}

const count = (n: number) => (n === 1 ? '1 file' : `${n.toLocaleString('en-US')} files`)
const says = (why: unknown) => (why instanceof Error ? why.message : String(why))
/** In milliseconds. The last call of a page that goes can still be on its way to the server while
    the next page asks what is there. */
const LAST_CALL = 2_000

export class OnTheirWay {
  readonly #store: Store
  #all: readonly One[] = []
  #keys = 0
  readonly #listeners = new Set<() => void>()
  /** The pages that show files now, and which. */
  readonly #shown = new Set<{ place: string; shows: (one: Going) => boolean }>()
  #seen = new Map<string, readonly Going[]>()
  /** Who else wants to know what becomes of a file, by its key. */
  readonly #waits = new Map<string, Waits>()
  /** By these the store counts those that were refused, by their keys. */
  readonly #beside = new Map<string, ReturnType<Store['keepsBeside']>>()
  /** Those that a message at the edge speaks of right now, by their keys. */
  readonly #spoken = new Map<string, number>()
  /** From before the page was loaded again, until somebody has read about them. */
  #before: readonly Noted[] = readNotes()
  /** In a draft here, until the server has it too. The next upload can replace its line by then. */
  #inDraft: Noted[] = []
  #isLooking = false
  /** Who takes back what is done here besides, once the window has said so. */
  #undoing: Pick<Undoing, 'sent' | 'noted'> = { sent: () => undefined, noted: () => undefined }
  /** Whoever closes the window has been told what holds it. */
  #hasSaid = false
  /** Takes away what was said the last time. */
  #unsay: () => void = () => undefined

  constructor(store: Store) {
    this.#store = store
    // A no to one of the calls that attach a file is said at the file. And the file is said once:
    // by the page that shows it, or by a message, and else in the list of what isn't saved.
    store.showsItself(({ first, needsYou }) => needsYou && this.#all.some((one) => one.call === first || (this.#beside.get(one.key)?.key === first && (this.#isShown(one) || this.#spoken.has(one.key)))))
    store.subscribe(() => {
      if (this.#inDraft.length === 0) return
      const left = this.#inDraft.filter(this.#needsNote)
      if (left.length === this.#inDraft.length) return
      this.#inDraft = left
      this.#note()
    })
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
    const held = this.#held()
    const made = this.#all.filter((one) => this.#store.calledNow(one.place) === now).map((one) => asGoing(one, held.has(one.key)))
    this.#seen.set(now, made)
    return made
  }

  /** A page shows files of a place, until what this gives back is called. `shows`: which of them,
      if not all. What fails and shows nowhere is said at the edge. */
  readonly shows = (place: string, shows: (one: Going) => boolean = () => true) => {
    const mine = { place, shows }
    this.#shown.add(mine)
    this.#countRefused()
    return () => {
      this.#shown.delete(mine)
      this.#countRefused()
      // Whoever comes back later sees the files themselves. That all of them got there is no news then.
      const its = this.of(place).filter(shows)
      if (its.every(({ state }) => state === 'attached')) {
        const over = new Set(its.map(({ key }) => key))
        if (over.size > 0) this.#set((all) => all.filter(({ key }) => !over.has(key)))
      }
    }
  }

  /** A file that comes back out of the trash for its next version is a change that ⌘Z takes back. */
  readonly tells = (undoing: Pick<Undoing, 'sent' | 'noted'>) => { this.#undoing = undoing }

  readonly add = (files: readonly File[], goes: Goes, there: readonly FileView[] = []) => {
    holdPage()
    const come: One[] = []
    for (const bytes of files) {
      const to = fileKey(there, bytes.name, goes.file)
      const after = [...this.#all, ...come].filter((one) => (one.state === 'going' || one.state === 'next') && this.#isIn(one, goes.place) && fileKey(there, one.bytes.name, one.file) === to)
      come.push({
        ...goes, key: `file ${String(++this.#keys)}`, bytes, state: bytes.size > MOST ? 'too_big' : 'next', part: 0, why: '', inTrash: false, isGone: false, isBack: false, until: new AbortController(), after: after.map(({ key }) => key),
      })
    }
    this.#set((all) => [...all.filter((one) => !this.#isIn(one, goes.place) || staysWithNext(one)), ...come])
    this.#goOn()
    return come.map(({ key }) => key)
  }

  /** The same for one file, for whoever needs to know which one it is on the issue then. If it was
      refused before, this is "Try again". */
  readonly addOne = (bytes: File, goes: Goes, there: readonly FileView[] = []): Promise<Attached> => {
    if (bytes.size > MOST) return Promise.reject(new Error(tooBig(bytes.size)))
    const before = this.#all.find((one) => one.bytes === bytes && one.state === 'refused' && this.#isIn(one, goes.place))
    const [key = ''] = before ? [before.key] : this.add([bytes], goes, there)
    return new Promise((yes, no) => {
      this.#waits.set(key, { yes, no })
      if (before) this.again(key)
    })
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
    const one = this.#find(key)
    if (one?.state !== 'refused') return
    const call = this.#callOf(one)
    if (call?.mayBeDone) {
      // Nobody knows whether it is there. The very same call finds out, and does nothing twice.
      this.#change(key, { state: 'going', part: 1, why: '' }, 'refused')
      call.again()
      this.#follow(key)
      return
    }
    call?.drop()
    this.#change(key, { state: 'next', part: 0, why: '', call: undefined, until: new AbortController() }, 'refused')
    this.#goOn()
  }

  readonly takeAway = (key: string) => {
    this.#letGo((one) => one.key === key && one.state !== 'next' && one.state !== 'going')
  }

  #letGo(which: (one: One) => boolean) {
    const gone = this.#all.filter(which)
    this.#set((all) => all.filter((one) => !gone.includes(one)))
    for (const one of gone) this.#callOf(one)?.drop()
    this.#goOn()
  }

  /** Whether a page that is open shows it. */
  #isShown(one: One) {
    return [...this.#shown].some(({ place, shows }) => this.#isIn(one, place) && shows(asGoing(one)))
  }

  /** A file that was refused is nowhere else: a pasted picture, for example. So the store counts it
      as not saved until somebody sends it again or lets it go. The window doesn't close over it, and
      says so itself once the page is left. */
  #countRefused() {
    const refused = this.#all.filter(({ state }) => state === 'refused')
    for (const one of refused) {
      const beside = this.#beside.get(one.key) ?? this.#store.keepsBeside()
      // First here: whoever asks looks for it as soon as the store has it.
      this.#beside.set(one.key, beside)
      beside.is({
        op: opOf(one),
        state: 'refused', says: one.why, needsYou: true, canDrop: true, mayBeDone: this.#callOf(one)?.mayBeDone === true,
        again: () => { this.again(one.key) },
        drop: () => {
          this.takeAway(one.key)
          return () => {
            if (!this.#find(one.key)) this.#set((all) => [...all, { ...one, call: undefined }])
            return undefined
          }
        },
      })
    }
    for (const [key, beside] of [...this.#beside]) {
      if (refused.some((one) => one.key === key)) continue
      this.#beside.delete(key)
      beside.is(undefined)
    }
  }

  /** Says something at the edge about these. As long as that stands there, nothing else says it. */
  #say(words: ToastWords, about: readonly One[]): () => void {
    const speaks = (by: number) => {
      for (const { key } of about) {
        const now = (this.#spoken.get(key) ?? 0) + by
        if (now > 0) this.#spoken.set(key, now)
        else this.#spoken.delete(key)
      }
      this.#countRefused()
    }
    speaks(1)
    return toast({ ...words, onGone: () => { speaks(-1) } })
  }

  #find(key: string) {
    return this.#all.find((one) => one.key === key)
  }

  #isIn(one: Goes, place: string) {
    return this.#store.calledNow(one.place) === this.#store.calledNow(place)
  }

  /** One before it wasn't attached, and can still be tried again. If it went first, the older one
      would be the newest version then. */
  #held() {
    const held = new Set(this.#all.filter((one) => one.state === 'refused').map((one) => one.key))
    // In arrival order: a version chosen later may be waiting for one that is itself held.
    for (const one of this.#all) {
      if (one.state === 'next' && one.after.some((key) => held.has(key))) held.add(one.key)
    }
    return held
  }

  /** The call that attaches it, as long as the store has it and it isn't saved. */
  #callOf({ call }: One): Unsaved | undefined {
    return call === undefined ? undefined : this.#store.unsaved().find(({ first }) => first === call)
  }

  #stop(which: (one: One) => boolean) {
    const waits = (one: One) => {
      const call = this.#callOf(one)
      return call?.canDrop && !call.mayBeDone ? call : undefined
    }
    const stopped = this.#all.filter((one) => which(one) && (one.state === 'next' || (one.state === 'going' && (one.part < 1 || waits(one)))))
    const calls = stopped.map(waits)
    this.#set((all) => all.map((one) => (stopped.includes(one) ? { ...one, state: 'stopped' } : one)))
    for (const one of stopped) {
      one.until.abort()
      this.#tell(one.key)?.no(new Error('Upload stopped. The file wasn’t attached.'))
    }
    for (const call of calls) call?.drop()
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
    this.#note()
    this.#countRefused()
    for (const tell of this.#listeners) tell()
  }

  /** What isn't attached and wasn't let go would be lost by a reload, so it is noted. */
  #note() {
    const mine = this.#all.filter(staysWithNext).map(({ bytes: { name, size }, place, file, address, sha }): Noted => ({
      name, size, place, address, page: thisPage, ...(file !== undefined && { file }), ...(sha !== undefined && { sha }),
    }))
    writeNotes([...this.#before, ...this.#inDraft, ...mine])
  }

  // A file taken out of the draft on purpose needs no warning either.
  readonly #needsNote = (one: Noted) => this.#store.drafts(one.place).states['picks']?.state !== 'saved' && this.#hasFile(one)

  #hasFile({ place, sha, name }: Noted) {
    return sha !== undefined && this.#store.drafts(place).drafts['picks']?.text.split('\n').includes(fileLine({ sha, name }))
  }

  /** Whoever else waits for a file, once. */
  #tell(key: string): Waits | undefined {
    const waits = this.#waits.get(key)
    this.#waits.delete(key)
    return waits
  }

  /** Sends the next one, if none is on its way. One after the other until the server has said yes,
      so that two versions of a file get there in their order. */
  #goOn() {
    if (this.#all.some(({ state }) => state === 'going')) return
    const held = this.#held()
    const next = this.#all.find((one) => one.state === 'next' && !held.has(one.key))
    if (!next) return
    this.#change(next.key, { state: 'going' }, 'next')
    this.#send(next).catch(() => undefined)
  }

  async #send({ key, place, address, bytes, file, inTrash, until, takes }: One) {
    try {
      // Not quite 1 before the server has said yes: until then it can be stopped.
      const onProgress = (part: number) => { this.#change(key, { part: Math.min(part, 0.999) }) }
      const { sha } = await this.#store.sendFile(bytes, { onProgress, until: until.signal })
      if (inTrash && file !== undefined && (await this.#putBack({ file, place, bytes }, until.signal))) {
        // It was stopped too late for that. Nobody should wonder where the file comes from.
        this.#change(key, { isBack: true }, 'stopped')
      }
      // Stopped in the last moment: it is on the disk, and nobody attaches it.
      if (!this.#change(key, { part: 1, sha, inTrash: false })) return
      const op = await takes({ name: bytes.name, sha, place: this.#store.calledNow(place) })
      if (!op) {
        const note = { name: bytes.name, size: bytes.size, place, address, sha, page: thisPage }
        const known = this.#inDraft.some((one) => one.place === place && one.sha === sha && one.name === bytes.name)
        if (!known && this.#needsNote(note)) this.#inDraft.push(note)
        this.#isThere(key, undefined)
        return
      }
      const { key: call, answer } = this.#store.send(op, (attached: unknown) => { this.#isThere(key, attached as Attached | undefined) })
      this.#change(key, { call })
      await answer
    } catch (why) {
      await this.#refused(key, says(why), why instanceof Refused)
    } finally {
      this.#goOn()
    }
  }

  #isThere(key: string, attached: Attached | undefined) {
    const lands = this.#find(key)?.lands
    if (!this.#change(key, { state: 'attached', call: undefined })) this.#change(key, { state: 'attached', call: undefined }, 'refused')
    const waits = this.#tell(key)
    if (attached) {
      waits?.yes(attached)
      lands?.(attached, key)
    }
    else waits?.no(new Error('It is attached, but nobody said as what. Try again.'))
    this.#goOn()
  }

  /** What becomes of a call that was sent once more: who sent it has heard a no long ago. */
  #follow(key: string) {
    const look = () => {
      const one = this.#find(key)
      const call = one && this.#callOf(one)
      if (one?.state === 'going' && !call?.needsYou) return
      end()
      if (one?.state === 'going' && call) this.#refused(key, call.says, true).catch(() => undefined).finally(() => { this.#goOn() })
    }
    const end = this.#store.subscribe(look)
    look()
  }

  async #isInTrash(file: number): Promise<boolean> {
    const { items } = await this.#store.call({ window: 'trash' })
    return items.some(({ kind, id }) => kind === 'file' && id === String(file))
  }

  /** Says whether it did. */
  async #putBack({ file, place, bytes }: Pick<One, 'place' | 'bytes'> & { file: number }, until: AbortSignal): Promise<boolean> {
    // Somebody else can have done so, or whoever wanted it has stopped it.
    const isThere = await this.#isInTrash(file)
    if (!isThere || until.aborted) return false
    const { key, answer } = this.#store.send({ owner: { put_back: [{ kind: 'file', id: String(file) }] } }, (back) => {
      this.#undoing.noted(back?.events ?? [], [this.#store.calledNow(place)], `Restored “${plainName(bytes.name)}” from Trash.`)
    })
    this.#undoing.sent(answer)
    try {
      await answer
      return true
    } catch (why) {
      // It is said at the file that was to go there.
      this.#store.unsaved().find(({ first, needsYou }) => first === key && needsYou)?.drop()
      throw why
    }
  }

  /** The files of an issue, or of a page. */
  async #filesOf(place: string): Promise<readonly FileView[]> {
    const page = pageOf(place)
    if (page !== undefined) return (await this.#store.call({ page: { page, version: null, section: null } })).files
    return (await this.#store.call({ view: { id: place } })).attachments
  }

  /** Whether a file isn't on its issue any more, though the issue is there. */
  async #isRemoved({ place, file }: One): Promise<boolean> {
    const attachments = await this.#filesOf(place)
    return attachments.every(({ id }) => id !== file)
  }

  /** `isNo`: the server said so. */
  async #refused(key: string, why: string, isNo: boolean) {
    const one = this.#find(key)
    // Whoever stopped it knows.
    if (one?.state !== 'going') return
    const call = this.#callOf(one)
    // In other data that call can't find out any more whether it is there. The file goes anew then,
    // and its line here is the only one: else each of two could be sent again.
    if (call?.needsYou && (!call.mayBeDone || call.before !== undefined)) call.drop()
    // Nothing if nobody could look. Then nobody says that it is gone either.
    const found = isNo && one.file !== undefined ? await this.#isInTrash(one.file).catch(() => undefined) : undefined
    const inTrash = found === true
    const isGone = found === false && (await this.#isRemoved(one).catch(() => false))
    if (!this.#change(key, { state: 'refused', why, inTrash, isGone })) return
    this.#tell(key)?.no(new Error(why))
    const now = this.#find(key)
    if (!now || this.#isShown(now)) return
    // Nobody is on a page that shows it, so it is said at once.
    this.#say({
      text: `“${plainName(one.bytes.name)}” wasn’t attached.`, note: why, wrong: true, stays: true,
      action: isGone ? { name: 'Dismiss', onPress: () => { this.takeAway(key) } } : { name: againName(inTrash), onPress: () => { this.again(key) } },
    }, [now])
  }

  /** Says which files a reload of the page has lost, once for each page. `goTo` leads to one. */
  readonly saysWhatWasLost = (goTo: (address: string) => void) => {
    if (this.#isLooking) return
    this.#isLooking = true
    const all = new Map<string, Noted[]>()
    for (const one of this.#before) all.set(one.address, [...(all.get(one.address) ?? []), one])
    for (const [address, noted] of all) this.#look(address, noted, goTo).catch(() => undefined)
  }

  async #look(address: string, all: readonly Noted[], goTo: (address: string) => void) {
    // A window that was opened twice has the notes of the other one. That one still sends its
    // files, and speaks for itself.
    const gone = new Map<string, boolean>()
    for (const { page } of all) if (!gone.has(page)) gone.set(page, await isGone(page))
    const noted = all.filter(({ page }) => gone.get(page))
    this.#forget(all.filter((one) => !noted.includes(one)))
    let lost = noted.filter(({ sha }) => sha === undefined)
    const sent = noted.filter(({ sha }) => sha !== undefined)
    if (sent.length > 0) {
      let left = await this.#notThere(sent)
      if (left.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, LAST_CALL))
        left = await this.#notThere(left)
      }
      lost = noted.filter((one) => lost.includes(one) || left.includes(one))
    }
    this.#forget(noted.filter((one) => !lost.includes(one)))
    if (lost.length === 0) return
    const names = lost.map(({ name }) => `“${plainName(name)}”`)
    toast({
      text: `${lost.length > 3 ? count(lost.length) : few(names)} ${lost.length === 1 ? 'wasn’t' : 'weren’t'} attached.`,
      note: `This page was loaded again before ${lost.length === 1 ? 'it was there. Choose it' : 'they were there. Choose them'} again.${lost.length > 3 ? ` ${names.join(', ')}` : ''}`,
      wrong: true,
      stays: true,
      onGone: () => { this.#forget(lost) },
      // Whoever is on that page needs no way to it.
      ...(window.location.pathname !== address && { action: { name: 'Go to its page', onPress: () => { goTo(address) } } }),
    })
  }

  #forget(these: readonly Noted[]) {
    if (these.length === 0) return
    this.#before = this.#before.filter((one) => !these.includes(one))
    this.#note()
  }

  /** Those of one page that aren't on their issue or in their draft. */
  async #notThere(noted: readonly Noted[]): Promise<Noted[]> {
    const [first] = noted
    if (!first) return []
    for (;;) {
      await this.#whenHere()
      // All new issues have the same address, but each file names its own draft.
      if (idOfNew(first.place) !== undefined) return noted.filter((one) => !this.#hasFile(one))
      try {
        const attachments = await this.#filesOf(first.place)
        return noted.filter(({ file, name, sha }) => {
          // On a page each file is one of its own, whatever its name.
          if (pageOf(first.place) !== undefined) return !attachments.some(({ id, versions }) => (file === undefined || id === file) && versions.some((one) => one.sha === sha))
          const to = fileKey(attachments, name, file)
          return !attachments.some(({ id, versions }) => id === to && versions.some((one) => one.sha === sha))
        })
      } catch (why) {
        // The issue is gone too.
        if (why instanceof Refused) return [...noted]
        await new Promise((resolve) => setTimeout(resolve, LAST_CALL))
      }
    }
  }

  /** Waits until Nonlinear answers. */
  #whenHere(): Promise<void> {
    return new Promise((resolve) => {
      const look = () => {
        if (this.#store.notNow() !== undefined) return
        end()
        resolve()
      }
      const end = this.#store.subscribe(look)
      look()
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
    if (asked.how !== 'ask' && asked.how !== 'stayed') this.#hasSaid = false
    const refused = this.#all.filter(({ state }) => state === 'refused')
    const going = this.#all.filter(({ state }) => state === 'going' || state === 'next')
    // Between uploading and attaching, a look in Trash can still be on its way.
    if (asked.state === 'done') {
      if (refused.length > 0) asked.state = 'needs_you'
      else if (going.length > 0) asked.state = 'saving'
    }
    // The new one takes the place of the one before: each try to close would add another.
    const say = (words: ToastWords, about: readonly One[] = []) => {
      this.#unsay()
      this.#unsay = this.#say(words, about)
    }
    if (asked.how === 'stayed' && going.length > 0) {
      say({
        text: `This window stays open because ${count(going.length)} ${going.length === 1 ? 'is' : 'are'} still uploading.`,
        note: 'Close it when the upload finishes.',
        icon: 'clip',
        action: { name: going.length === 1 ? 'Stop it' : 'Stop all', onPress: () => { this.#stop((one) => going.some(({ until }) => until === one.until)) } },
      })
    } else if (asked.state === 'needs_you' && refused.length > 0 && !this.#hasSaid) {
      // Whenever that turns out: while another file was still going, nobody could say it yet.
      this.#hasSaid = true
      const names = refused.slice(0, 3).map(({ bytes }) => plainName(bytes.name)).join(', ')
      const discard = refused.length === 1 ? 'Discard change' : 'Discard changes'
      say({
        text: `This window stays open because ${count(refused.length)} ${refused.length === 1 ? 'wasn’t' : 'weren’t'} attached.`,
        note: `${names}${refused.length > 3 ? ' and more' : ''}. ${refused.every(({ isGone }) => isGone) ? 'Discard before closing this window.' : 'Retry or discard before closing this window.'}`,
        wrong: true,
        action: { name: discard, onPress: () => { this.#letGo((one) => refused.includes(one)) } },
      }, refused)
    }
  }
}

/** The place of the files that go to a page of Docs. */
export const placeOfPage = (page: number) => `page-${String(page)}`
const pageOf = (place: string) => (/^page-\d+$/.test(place) ? Number(place.slice('page-'.length)) : undefined)

/** What the list of unsaved things says that it is. */
function opOf({ place, bytes: { name } }: One): Op {
  const page = pageOf(place)
  return page === undefined ? { attach: { issue: place, name, sha: '' } } : { attach_to_page: { page, name, sha: '' } }
}

function asGoing({ key, bytes: { name, size }, file, state, part, why, inTrash, isGone, isBack }: One, isHeld = false): Going {
  const one = { key, name, size, ...(file !== undefined && { file }) }
  switch (state) {
    case 'going':
      return { ...one, state, sent: Math.round(part * size) }
    case 'next':
      return { ...one, state, version: null, ...(isHeld && { isHeld }) }
    case 'refused':
      return { ...one, state, why, ...(inTrash && { inTrash }), ...(isGone && { isGone }) }
    case 'stopped':
      return { ...one, state, ...(isBack && { isBack }) }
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
