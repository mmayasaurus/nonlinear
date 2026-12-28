import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { bothTexts } from '../../store/ops.ts'
import { same } from '../../store/shown.ts'
import type { DraftLine as Kept, Store } from '../../store/store.ts'
import type { Filed } from '../../wire/Filed.ts'
import type { Op } from '../../wire/Op.ts'
import { isEmpty, toNewIssue, type IssueDraft } from './draft.ts'
import { aboutNew, draftIn, isNothing, isSameText, parts, textsIn, textsOf, type Begins, type Texts } from './kept.ts'

// What the window knows about new issues, beside their drafts, which are the store's: which one
// is open, which are on their way to the server, and what it said to them. New issue can be
// closed and opened again meanwhile, so none of this can belong to its screen.

/** Under these names the window keeps which draft was open last, and where the last issue was filed. */
const prefs = { open: 'new.open', last: 'new.last' } as const

export interface NewIssuesNow {
  /** The draft that is open, or that opens with the next "New issue". */
  open: string
  /** What it has before anybody writes. */
  begins: Begins
  another: boolean
  /** The one before, while the next one is written: only with "Create another". */
  filed?: { id: string; hasOwner: boolean } | undefined
  /** The draft whose fields rest until the server answers. */
  creating?: string | undefined
  /** Of a draft that was sent and has no answer for long: what is known. By its `id`. */
  unsure: Readonly<Record<string, string>>
  /** Why the server didn't file a draft, in its words. By its `id`. */
  refused: Readonly<Record<string, string>>
  /** How many files are on their way for a draft. By its `id`. */
  coming: Readonly<Record<string, number>>
}

interface Sent {
  draft: IssueDraft
  texts: Texts
  op: Op
  another: boolean
  /** By this the store knows it. Nothing for the moment in which it goes out. */
  key?: number | undefined
  /** What to say of a no, if the server's words are meant for somebody else. */
  says?: string
}

/** What somebody hears when an issue is filed and New issue isn't there to show it. */
type Tells = (text: string, events: readonly number[], issues: readonly string[], note?: string) => void

/** Without a way back: for a filing that can't be taken back, or if nobody else says it. */
const tell = (text: string, note?: string) => { toast({ text, ...(note !== undefined && { note }) }) }

const without = <T>(all: Readonly<Record<string, T>>, id: string) => Object.fromEntries(Object.entries(all).filter(([one]) => one !== id))

const LOOKS_FILED = 'It looks like it is filed already. Look at the issues above. If yours is different work, press “Create issue” again.'
/** The server names the likely ones, and says how a program files it all the same. */
const isLikely = (why: unknown) => why instanceof Refused && typeof why.detail === 'object' && why.detail !== null && 'issues' in why.detail

export class NewIssues {
  readonly #store: Store
  readonly #listeners = new Set<() => void>()
  #now: NewIssuesNow
  #sent: Sent[] = []
  /** Refused, but the server may have filed it all the same. Only the same call can find out. If
      the draft says something else by the next press, the older call is let go then: else it could
      be saved again from the list of what isn't saved, as a second issue. */
  readonly #mayBeFiled = new Map<string, Sent>()
  /** Of what was thrown away, until the word about it is gone. */
  readonly #thrown = new Map<string, readonly Kept[]>()
  /** What closes New issue, while it is on the screen. */
  #screen: (() => void) | undefined
  #tells: Tells = (text, _events, _issues, note) => { tell(text, note) }

  constructor(store: Store) {
    this.#store = store
    const kept = store.pref(prefs.open)
    const isKept = typeof kept === 'string' && !isNothing(this.#textsOf(kept))
    this.#now = { open: isKept ? kept : crypto.randomUUID(), begins: this.#last(), another: false, unsure: {}, refused: {}, coming: {} }
    store.subscribe(this.#look)
  }

  readonly now = () => this.#now
  readonly subscribe = (tell: () => void) => {
    this.#listeners.add(tell)
    return () => {
      this.#listeners.delete(tell)
    }
  }

  #set(change: Partial<NewIssuesNow>) {
    const next = { ...this.#now, ...change }
    if (same(next, this.#now)) return
    this.#now = next
    for (const tell of [...this.#listeners]) tell()
  }

  /** New issue is on the screen. `close`: once the one that is open is filed. */
  readonly shows = (close: () => void) => {
    this.#screen = close
    return () => {
      if (this.#screen !== close) return
      this.#screen = undefined
      this.#set({ filed: undefined })
    }
  }

  /** Says what was filed, with the way back, wherever somebody is in the window. */
  readonly onFiled = (tells: Tells) => {
    const before = this.#tells
    this.#tells = tells
    return () => {
      if (this.#tells === tells) this.#tells = before
    }
  }

  // ---- The drafts ----

  #textsOf(id: string): Texts {
    return textsIn(this.#store.drafts(aboutNew(id)).drafts)
  }

  /** A draft as it is at this moment. */
  readonly draft = (id: string): IssueDraft => draftIn(id, this.#textsOf(id), id === this.#now.open ? this.#now.begins : this.#last())

  /** Where the last one was filed, as far as that is still there. Else the first team. */
  #last(): Begins {
    const { teams = [], projects = [] } = this.#store.basics() ?? {}
    const kept = this.#store.pref(prefs.last)
    const { team, project } = (typeof kept === 'object' && kept !== null && !Array.isArray(kept) ? kept : {}) as { team?: unknown; project?: unknown }
    const its = teams.find(({ prefix }) => prefix === team)
    const found = its && projects.find((one) => one.id === project && one.team === its.prefix)
    return { team: (its ?? teams[0])?.prefix ?? '', project: found?.id ?? null, priority: 0 }
  }

  /** Keeps what somebody writes or picks, each part of it by itself: another window can be
      writing in another part of the same draft. */
  readonly change = (draft: IssueDraft) => {
    const { id } = draft
    const [before, next] = [this.#textsOf(id), textsOf(draft)]
    this.#write(id, before, next)
    this.#set({ filed: undefined, refused: without(this.#now.refused, id) })
    if (!isNothing(next) && this.#store.pref(prefs.open) !== id && id === this.#now.open) this.#store.setPref(prefs.open, id)
  }

  #write(id: string, before: Texts, next: Texts) {
    for (const part of parts) {
      if (next[part] !== before[part]) this.#store.write(aboutNew(id), part, next[part] === '' ? null : next[part])
    }
  }

  /** Another draft is open from now on. One in which nothing was written is let go: it only had
      a team, say, and nobody would find it among the drafts. */
  #goTo(id: string, begins: Begins) {
    const { open } = this.#now
    if (open === id) return
    const old = this.#textsOf(open)
    if (!isNothing(old) && isEmpty(this.draft(open)) && !this.#sent.some(({ draft }) => draft.id === open)) {
      for (const part of parts) this.#store.putAway(aboutNew(open), part, old[part])
    }
    this.#set({ open: id, begins })
  }

  /** The next one is open: an empty one, or one with this title. `after`: another of its kind. */
  readonly begin = (title = '', after?: Begins) => {
    const id = crypto.randomUUID()
    this.#goTo(id, after ? { team: after.team, project: after.project, priority: after.priority } : this.#last())
    if (title.trim() !== '') this.change({ ...this.draft(id), title })
  }

  /** "New issue" was asked for. What is on its way isn't what somebody goes on writing. */
  readonly opens = () => {
    if (this.#sent.some(({ draft }) => draft.id === this.#now.open)) this.begin()
  }

  readonly openDraft = (id: string) => {
    this.#goTo(id, this.#last())
    this.#set({ filed: undefined })
    this.#store.setPref(prefs.open, id)
  }

  /** Takes these drafts away, under one name, and keeps them until `forget`. */
  readonly throwAway = (name: string, all: readonly Kept[]) => {
    this.#thrown.set(name, all)
    if (name === this.#now.open) this.begin()
    for (const one of all) this.#store.write(one.about, one.name, null)
    this.#set({ refused: without(this.#now.refused, name) })
  }

  readonly putBack = (name: string) => {
    for (const { about, name: part, from, text } of this.#thrown.get(name) ?? []) {
      // Another window can have written there since. Both stay.
      const there = this.#store.drafts(about).drafts[part]
      const isNewer = there !== undefined && there.text.trim() !== '' && there.text !== text
      this.#store.write(about, part, isNewer ? bothTexts(text, there.text, part) : text, from)
    }
    this.#thrown.delete(name)
  }

  readonly forget = (names: readonly string[]) => {
    for (const name of names) this.#thrown.delete(name)
  }

  readonly setAnother = (another: boolean) => {
    this.#set({ another })
  }

  // ---- Files ----

  /** Sends files, and puts each into this draft once the server has it, also if New issue is
      closed by then. */
  readonly attach = (id: string, files: readonly File[]) => {
    const count = (by: number) => {
      const left = (this.#now.coming[id] ?? 0) + by
      this.#set({ coming: left > 0 ? { ...this.#now.coming, [id]: left } : without(this.#now.coming, id) })
    }
    for (const file of files) {
      count(1)
      this.#store.sendFile(file).then(
        ({ sha }) => {
          const draft = this.draft(id)
          if (!draft.files.some((one) => one.sha === sha)) this.change({ ...draft, files: [...draft.files, { sha, name: file.name }] })
          count(-1)
        },
        (why: unknown) => {
          toast({ text: `${file.name} wasn’t attached.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
          count(-1)
        },
      )
    }
  }

  // ---- Filing ----

  /** Files the open draft as it stands. A second press does nothing until the server has
      answered the first. `anyway`: likely copies of it were on the screen. */
  readonly create = (anyway: boolean) => {
    if (this.#sent.length > 0) return
    const { open, another } = this.#now
    const draft = this.draft(open)
    const op: Op = { owner: { file_issue: { issue: toNewIssue(draft, this.#store.basics()?.labels ?? []), anyway } } }
    const earlier = this.#mayBeFiled.get(open)
    if (earlier) {
      const one = this.#store.unsaved().find(({ key }) => key === earlier.key)
      this.#mayBeFiled.delete(open)
      if (one && same(earlier.op, op)) {
        this.#sent = [{ ...earlier, another }]
        this.#set({ creating: open, refused: without(this.#now.refused, open) })
        one.again()
        return
      }
      one?.drop()
    }
    const sent: Sent = { draft, texts: textsOf(draft), op, another }
    // Before it goes: a second press can come in this very turn.
    this.#sent = [sent]
    this.#set({ creating: open, filed: undefined, refused: without(this.#now.refused, open) })
    // The next one begins at the press, so that nothing typed meanwhile is lost.
    if (another) this.begin('', draft)
    const { key, answer } = this.#store.send(op as { owner: { file_issue: never } }, (filed) => { this.#isFiled(sent, filed) })
    sent.key = key
    answer.catch((why: unknown) => {
      if (isLikely(why)) sent.says = LOOKS_FILED
    })
    this.#look()
  }

  /** What has become of those that were sent, by what the store says of them. */
  readonly #look = () => {
    const unsaved = this.#store.unsaved()
    const unsure: Record<string, string> = {}
    let creating: string | undefined
    for (const sent of this.#sent) {
      if (sent.key === undefined) return
      const one = unsaved.find(({ key }) => key === sent.key)
      // Whoever waits for the answer hears of it a moment later.
      if (!one || one.needsYou) setTimeout(() => { this.#settle(sent) })
      if (one?.state === 'only_here') unsure[sent.draft.id] = one.says
      else creating = sent.draft.id
    }
    this.#set({ creating, unsure })
  }

  /** The server said no, or somebody let go of it in the list of what isn't saved. */
  #settle(sent: Sent) {
    if (!this.#sent.includes(sent)) return
    const one = this.#store.unsaved().find(({ key }) => key === sent.key)
    if (one && !one.needsYou) return
    this.#sent = this.#sent.filter((other) => other !== sent)
    const { id } = sent.draft
    // Other data is loaded, or this window can’t save any more: the window says so of all of it.
    if (one && one.before === undefined && one.state === 'refused') {
      const says = sent.says ?? one.says
      this.#set({ refused: { ...this.#now.refused, [id]: says } })
      // The words are in the draft. So nothing is lost, unless nobody knows whether it was filed.
      if (one.mayBeDone) this.#mayBeFiled.set(id, sent)
      else one.drop()
      if (!this.#screen || this.#now.open !== id) toast({ text: 'It wasn’t filed.', note: says, wrong: true, stays: true })
    }
    this.#look()
  }

  #isFiled(sent: Sent, filed: Filed | undefined) {
    this.#sent = this.#sent.filter((other) => other !== sent)
    const { id, team, project, owners } = sent.draft
    // All of it goes, or all of it stays: half a draft would say something that nobody wrote.
    const isAsSent = isSameText(this.#textsOf(id), sent.texts)
    if (isAsSent) for (const part of parts) this.#store.putAway(aboutNew(id), part, sent.texts[part])
    if (!same(this.#store.pref(prefs.last), { team, project })) this.#store.setPref(prefs.last, { team, project })
    this.#set({ refused: without(this.#now.refused, id) })
    this.#look()
    const wasOpen = this.#now.open === id
    if (wasOpen && isAsSent) {
      const close = this.#screen
      this.begin()
      close?.()
    }
    // Without an answer it was done long ago, and the store says that by itself.
    if (!filed) return
    if (sent.another && this.#screen) this.#set({ filed: { id: filed.id, hasOwner: owners.length > 0 } })
    else {
      const [text, note] = [`${filed.id} is filed.`, isAsSent ? undefined : 'What you wrote since then is still a draft.']
      if (filed.events.length > 0) this.#tells(text, filed.events, [filed.id], note)
      else tell(text, note)
    }
  }

  /** Whether New issue shows by itself what the store says of this change. */
  readonly isShownHere = (key: number) => this.#sent.some((one) => one.key === key && one.draft.id === this.#now.open)
}

const all = new WeakMap<Store, NewIssues>()

/** The one of this window. */
export function newIssuesOf(store: Store): NewIssues {
  let its = all.get(store)
  if (!its) all.set(store, (its = new NewIssues(store)))
  return its
}
