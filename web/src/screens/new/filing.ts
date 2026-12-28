import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { bothTexts, draftPlace, isDraftKey, isKeptIn, prefOf } from '../../store/ops.ts'
import { same } from '../../store/shown.ts'
import type { DraftLine as Kept, Store, Unsaved } from '../../store/store.ts'
import type { Filed } from '../../wire/Filed.ts'
import { emptyDraft, isEmpty, toNewIssue, UNCLEAR, type IssueDraft } from './draft.ts'
import { notesOfThisWindow, type Note, type Notes } from './notes.ts'
import { aboutNew, draftIn, idOfNew, isNothing, isSameText, parts, textsIn, textsOf, type Begins, type Part, type Texts } from './kept.ts'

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
  /** It was sent, and it can be filed or not: the server ran into a fault, or this page was loaded
      anew before the answer. What to do about it, by the `id` of the draft. */
  unclear: Readonly<Record<string, string>>
  /** How many files are on their way for a draft. By its `id`. */
  coming: Readonly<Record<string, number>>
}

interface Sent extends Note {
  id: string
  another: boolean
  /** By this the store knows it. Nothing for the moment in which it goes out, and after the page
      was loaded anew. */
  key?: number | undefined
  /** From before the page was loaded anew. */
  isFromBefore?: boolean
  /** The server said that it looks like these. */
  likely?: readonly { id: string; title?: string }[]
}

/** What somebody hears when an issue is filed and New issue isn't there to show it. */
type Tells = (text: string, events: readonly number[], issues: readonly string[], note?: string) => void

const without = <T>(all: Readonly<Record<string, T>>, id: string) => Object.fromEntries(Object.entries(all).filter(([one]) => one !== id))

const LOOKS_FILED = 'It looks like it is filed already. Look at the issues above. If yours is different work, press “Create issue” again.'
/** The same request never files anything twice, so pressing once more is always right. */
const AGAIN = 'Press “Create issue” again to find out. It is never filed twice.'
const LOADED_ANEW = 'It was on its way when this page was loaded anew.'
/** The server names the likely ones, and says how a program files it all the same. */
const likelyIn = (why: unknown) => (why instanceof Refused && typeof why.detail === 'object' && why.detail !== null && 'issues' in why.detail ? (why.detail as unknown as { issues: Sent['likely'] }).issues : undefined)

export class NewIssues {
  readonly #store: Store
  readonly #listeners = new Set<() => void>()
  #now: NewIssuesNow
  #sent: Sent[] = []
  /** Nobody knows whether the server filed these. Only the same request finds out. If the draft
      says something else by the next press, the older request is let go then: else it could be
      sent again from the list of what isn't saved, as a second issue. */
  readonly #mayBeFiled = new Map<string, Sent>()
  /** Those that got a plain no, until somebody writes on. */
  readonly #no = new Map<string, Sent>()
  readonly #notes: Notes
  readonly #say: typeof toast
  /** Of what was thrown away, until the word about it is gone. */
  readonly #thrown = new Map<string, readonly Kept[]>()
  /** What closes New issue, while it is on the screen. */
  #screen: (() => void) | undefined
  #tells: Tells = (text, _events, _issues, note) => { this.#tell(text, note) }

  constructor(store: Store, notes = notesOfThisWindow(), say = toast) {
    this.#store = store
    this.#notes = notes
    this.#say = say
    for (const [id, note] of Object.entries(notes.all())) this.#mayBeFiled.set(id, { ...note, id, another: false, isFromBefore: true })
    const kept = store.pref(prefs.open)
    const isKept = typeof kept === 'string' && !isNothing(this.#textsOf(kept))
    this.#now = { open: isKept ? kept : crypto.randomUUID(), begins: this.#last(), another: false, unsure: {}, refused: {}, coming: {}, unclear: {} }
    store.subscribe(this.#look)
    this.#look()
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

  /** Without a way back: for a filing that can't be taken back, or if nobody else says it. */
  #tell(text: string, note?: string) {
    this.#say({ text, ...(note !== undefined && { note }) })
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
    return { team: (its ?? teams[0])?.prefix ?? '', project: found?.id ?? null, priority: 0, parent: null }
  }

  /** Keeps what somebody writes or picks, each part of it by itself: another window can be
      writing in another part of the same draft. */
  readonly change = (draft: IssueDraft) => {
    const { id } = draft
    const [before, next] = [this.#textsOf(id), textsOf(draft)]
    this.#write(id, before, next)
    this.#set({ filed: undefined, refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
    if (!isNothing(next) && this.#store.pref(prefs.open) !== id && id === this.#now.open) this.#store.setPref(prefs.open, id)
  }

  #write(id: string, before: Texts, next: Texts) {
    for (const part of parts) {
      if (next[part] !== before[part]) this.#store.write(aboutNew(id), part, next[part] === '' ? null : next[part])
    }
  }

  /** Another draft is open from now on. One in which nothing was written is let go: it only had
      a team, say, and nobody would find it among the drafts. Not if a file is about to come. */
  #goTo(id: string, begins: Begins) {
    const { open } = this.#now
    if (open === id) return
    const old = this.#textsOf(open)
    if (!isNothing(old) && isEmpty(this.draft(open)) && this.#now.coming[open] === undefined && !this.#sent.some(({ id: one }) => one === open)) {
      for (const part of parts) this.#store.putAway(aboutNew(open), part, old[part])
    }
    this.#set({ open: id, begins })
  }

  /** The next one is open: an empty one, or one with this title. `after`: another of its kind. */
  readonly begin = (title = '', after?: Begins) => {
    const id = crypto.randomUUID()
    this.#goTo(id, after ? { team: after.team, project: after.project, priority: after.priority, parent: after.parent } : this.#last())
    if (title.trim() !== '') this.change({ ...this.draft(id), title })
  }

  /** "New issue" was asked for, or a sub-issue of `parent`. What is on its way isn't what somebody
      goes on writing, and neither is a draft that belongs somewhere else. A sub-issue in which
      somebody has written or picked something stays: they go on with it. */
  readonly opens = (parent: string | null = null) => {
    const { parent: its } = this.draft(this.#now.open)
    if (parent !== null && its !== parent) this.begin('', this.#partOf(parent))
    else if (this.#sent.some(({ id }) => id === this.#now.open) || (parent === null && its !== null && this.#isAsBegun(its))) this.begin()
  }

  /** What a sub-issue has before anybody writes. */
  #partOf(parent: string): Begins {
    const row = this.#store.row(parent)
    return { ...this.#last(), ...(row && { team: row.team, project: row.project }), parent }
  }

  /** Whether the open sub-issue has only what it began with. After the page was loaded anew nobody
      knows that any more, but for what its issue gives it. */
  #isAsBegun(parent: string): boolean {
    const { open, begins, coming } = this.#now
    const draft = this.draft(open)
    const picks = [begins, this.#partOf(parent)].map((one) => textsOf(emptyDraft(open, one)).picks)
    return isEmpty(draft) && coming[open] === undefined && picks.includes(textsOf(draft).picks)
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
    this.#set({ refused: without(this.#now.refused, name), unclear: without(this.#now.unclear, name) })
  }

  readonly putBack = (name: string) => {
    for (const { about, name: part, from, text } of this.#thrown.get(name) ?? []) {
      // Another window can have written there since. Both stay.
      const there = this.#store.drafts(about).drafts[part]
      const now = there?.text ?? ''
      if (isKeptIn(now, text, part)) continue
      this.#store.write(about, part, isKeptIn(text, now, part) ? text : bothTexts(text, now, part), from)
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
      const began = Date.now()
      // What stood there last. The draft can go before the file is here.
      let known = this.#textsOf(id)
      const end = this.#store.subscribe(() => {
        const now = this.#textsOf(id)
        if (!isNothing(now)) known = now
      })
      const wasnt = (note: string) => { this.#say({ text: `${file.name} wasn’t attached.`, note, wrong: true, stays: true }) }
      this.#store.sendFile(file).then(
        ({ sha }) => {
          const draft = this.draft(id)
          // Whoever wrote there threw it away since, or another window has filed it. With the file
          // alone it would be a draft that nobody wrote.
          if (!isNothing(known) && isNothing(this.#textsOf(id))) {
            const its = this.#filedAs(known, began)
            wasnt(its === undefined ? 'The draft that it was for isn’t there any more.' : `${its} was filed meanwhile. Attach it there.`)
          } else if (!draft.files.some((one) => one.sha === sha)) this.change({ ...draft, files: [...draft.files, { sha, name: file.name }] })
        },
        (why: unknown) => { wasnt(why instanceof Error ? why.message : String(why)) },
      ).finally(() => {
        end()
        count(-1)
      })
    }
  }

  /** The issue that became of a draft since then, as far as the window can tell: by its title. */
  #filedAs({ title }: Texts, since: number): string | undefined {
    const its = this.#store.rows().filter((row) => row.title === title.trim() && row.created_at >= since)
    return its.length === 1 ? its[0]?.id : undefined
  }

  // ---- Filing ----

  /** Files the open draft as it stands. A second press does nothing until the server has
      answered the first. `anyway`: likely copies of it were on the screen. */
  readonly create = (anyway: boolean) => {
    if (this.#sent.length > 0) return
    const { open: id, another } = this.#now
    const draft = this.draft(id)
    const texts = textsOf(draft)
    const earlier = this.#mayBeFiled.get(id)
    this.#mayBeFiled.delete(id)
    const isSame = earlier !== undefined && isSameText(earlier.texts, texts)
    const waits = earlier && this.#store.unsaved().find(({ key }) => key === earlier.key)
    if (earlier && !isSame) {
      waits?.drop()
      this.#notes.drop(id)
    }
    const sent: Sent = isSame ? earlier : {
      id, texts, another, request: crypto.randomUUID(),
      op: { owner: { file_issue: { issue: toNewIssue(draft, this.#store.basics()?.labels ?? []), anyway } } },
    }
    sent.another = another
    // Before it goes: a second press can come in this very turn.
    this.#sent = [sent]
    this.#set({ creating: id, filed: undefined, refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
    // The next one begins at the press, so that nothing typed meanwhile is lost.
    if (another) this.begin('', draft)
    if (waits && isSame) {
      waits.again()
      return
    }
    // Also before it goes: the page can be loaded anew at any moment.
    this.#notes.put(id, { request: sent.request, op: sent.op, texts })
    const { key, answer } = this.#store.send(sent.op as { owner: { file_issue: never } }, (filed) => { this.#isFiled(sent, filed) }, { request: sent.request, isRepeat: isSame })
    sent.key = key
    answer.catch((why: unknown) => {
      const likely = likelyIn(why)
      if (likely) sent.likely = likely
    })
    this.#look()
  }

  /** What has become of those that were sent, by what the store says of them. */
  readonly #look = () => {
    this.#lookAtDrafts()
    const unsaved = this.#store.unsaved()
    const unsure: Record<string, string> = {}
    let creating: string | undefined
    for (const sent of this.#sent) {
      if (sent.key === undefined) return
      const one = unsaved.find(({ key }) => key === sent.key)
      // Whoever waits for the answer hears of it a moment later.
      if (!one || one.needsYou) setTimeout(() => { this.#settle(sent) })
      if (one?.state === 'only_here') unsure[sent.id] = one.says
      else creating = sent.id
    }
    this.#set({ creating, unsure })
  }

  /** The server said no, or somebody let go of it in the list of what isn't saved. */
  #settle(sent: Sent) {
    if (!this.#sent.includes(sent)) return
    const one = this.#store.unsaved().find(({ key }) => key === sent.key)
    if (one && !one.needsYou) return
    this.#sent = this.#sent.filter((other) => other !== sent)
    const { id, likely } = sent
    const isShown = this.#screen !== undefined && this.#now.open === id
    // Other data is loaded, or this window can’t save any more: the window says so of all of it.
    if (one && one.before === undefined && one.state === 'refused') {
      if (one.mayBeDone) {
        this.#mayBeFiled.set(id, sent)
        this.#isUnclear(id, one.says)
        if (!isShown) this.#say({ text: UNCLEAR, note: `${this.draft(id).title.trim()}: ${one.says} Open it among your drafts, and press “Create issue” again to find out.`, wrong: true, stays: true })
      } else {
        const says = likely ? LOOKS_FILED : one.says
        this.#notes.drop(id)
        this.#no.set(id, sent)
        this.#set({ refused: { ...this.#now.refused, [id]: says } })
        // The words are in the draft. So nothing is lost.
        one.drop()
        const isGone = isNothing(this.#textsOf(id))
        if (!isShown && !(likely && isGone)) this.#say({ text: 'It wasn’t filed.', note: says, wrong: true, stays: true })
      }
    } else if (!one) this.#mayBeFiled.set(id, sent)
    this.#look()
  }

  #isUnclear(id: string, why: string) {
    this.#set({ unclear: { ...this.#now.unclear, [id]: `${why} ${AGAIN}` } })
  }

  /** Looks at the drafts for what is said about them. One with a no can be gone: thrown away in
      another window, or filed there a moment before. Then nothing stands here any more that the
      no is about. */
  #lookAtDrafts() {
    for (const [id, { likely, texts }] of this.#no) {
      if (!(id in this.#now.refused)) this.#no.delete(id)
      else if (isNothing(this.#textsOf(id))) {
        this.#no.delete(id)
        this.#set({ refused: without(this.#now.refused, id) })
        const its = likely?.find(({ title }) => title === texts.title.trim()) ?? likely?.[0]
        if (its) this.#tell(`${its.id} was filed already, from another window.`)
      }
    }
    // The last part of a draft can get to the server after this page did.
    for (const { id, texts, isFromBefore } of this.#mayBeFiled.values()) {
      if (isFromBefore === true && !(id in this.#now.unclear) && isSameText(this.#textsOf(id), texts)) this.#isUnclear(id, LOADED_ANEW)
    }
    for (const id of Object.keys(this.#now.unclear)) {
      if (isNothing(this.#textsOf(id))) this.#set({ unclear: without(this.#now.unclear, id) })
    }
  }

  #isFiled(sent: Sent, filed: Filed | undefined) {
    this.#sent = this.#sent.filter((other) => other !== sent)
    const { id, texts } = sent
    // It can be filed long after, from the list of what isn't saved.
    this.#mayBeFiled.delete(id)
    this.#notes.drop(id)
    const { team, project, owners } = draftIn(id, texts, this.#last())
    // All of it goes, or all of it stays: half a draft would say something that nobody wrote.
    const isAsSent = isSameText(this.#textsOf(id), texts)
    if (isAsSent) for (const part of parts) this.#store.putAway(aboutNew(id), part, texts[part])
    if (!same(this.#store.pref(prefs.last), { team, project })) this.#store.setPref(prefs.last, { team, project })
    this.#set({ refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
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
      else this.#tell(text, note)
    }
  }

  /** Whether this change only comes along with something else that isn't saved, or with nothing that
      anybody wrote: where New issue was, and what a draft has beside its words. It is said by
      itself as soon as somebody has to decide about it alone. */
  readonly isBeside = ({ key, op, needsYou }: Pick<Unsaved, 'key' | 'op' | 'needsYou'>) => {
    const pref = prefOf(op)?.key
    if (pref === prefs.open || pref === prefs.last) return !needsYou
    if (pref === undefined || !isDraftKey(pref)) return false
    const { about, name } = draftPlace(pref)
    const id = idOfNew(about)
    if (id === undefined || name !== ('picks' satisfies Part)) return false
    const isWithWords = this.#store.unsaved().some((other) => {
      const its = prefOf(other.op)?.key
      return other.key !== key && its !== undefined && isDraftKey(its) && draftPlace(its).about === about && (other.needsYou || !needsYou)
    })
    return isWithWords || (!needsYou && isEmpty(this.draft(id)))
  }

  /** Whether New issue shows by itself what the store says of this change: of the draft that is
      open, of its filing, and of what the window notes about them without anybody asking for it. */
  readonly isShownHere = ({ key, op }: Pick<Unsaved, 'key' | 'op'>) => {
    const { open } = this.#now
    if (this.#sent.some((one) => one.key === key && one.id === open) || this.#mayBeFiled.get(open)?.key === key) return true
    const pref = prefOf(op)?.key
    return pref !== undefined && (pref === prefs.open || pref === prefs.last || (isDraftKey(pref) && draftPlace(pref).about === aboutNew(open)))
  }
}

const all = new WeakMap<Store, NewIssues>()

/** The one of this window. */
export function newIssuesOf(store: Store): NewIssues {
  let its = all.get(store)
  if (!its) all.set(store, (its = new NewIssues(store)))
  return its
}
