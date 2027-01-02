import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { bothTexts, DRAFT, draftPlace, isDraftKey, isKeptIn, keeps, prefOf } from '../../store/ops.ts'
import { same } from '../../store/shown.ts'
import type { DraftLine as Kept, Store, Unsaved } from '../../store/store.ts'
import type { Filed } from '../../wire/Filed.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { MadeIssue } from '../../wire/MadeIssue.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import { staysWithNext } from '../files/files.tsx'
import { onTheirWay, type Goes } from '../files/on-their-way.ts'
import { isEmpty, oneLine, toNewIssue, UNCLEAR, type IssueDraft } from './draft.ts'
import type { Undoing } from '../shell/undoing.tsx'
import { notesOfThisWindow, type Note, type Notes } from './notes.ts'
import { aboutNew, draftIn, FROM_TITLE, idOfNew, isNothing, isSameText, leftOver, listRequest, parts, textsIn, textsOf, type Begins, type Part, type Texts } from './kept.ts'
import { addedWords, countedIssues } from './several.ts'
import { isOfTeam } from '../issues/of-team.ts'

// What the window knows about new issues, beside their drafts, which are the store's: which one
// is open, which are on their way to the server, and what it said to them. New issue can be
// closed and opened again meanwhile, so none of this can belong to its screen.

/** Under these names the window keeps which draft was open last, and where the last issue was filed. */
const prefs = { last: 'new.last' } as const

type Close = (added?: { id: string; title: string; hasOwner: boolean }) => void

/** Where an issue belongs: its team, and its project if it is in one. */
export interface ParentPlace {
  team: string
  project: number | null
}

/** What an issue belongs to that is begun on a page. Without `project` only the team is given:
    the one where the last issue was filed counts, if that was in this team. */
export interface PagePlace {
  team: string
  project?: number | null | undefined
  cycle?: number | undefined
}

/** A pasted list that was added before, and what there is of it. */
export interface Added {
  /** The last one in which it was added, see `listRequest`. */
  round: number
  made: readonly MadeIssue[]
  /** How often it was said: each time somebody hears it anew. */
  times: number
}

/** What a paste has put into an empty draft: the text as the browser took it over, and what the two
    fields say since then. */
export interface Landed {
  id: string
  team: string
  from: 'title' | 'description'
  text: string
  title: string
  description: string
}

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
  /** Of a pasted list whose Add button added nothing, because it was added before. By the `id` of
      the draft, until that goes. */
  added: Readonly<Record<string, Added>>
}

interface Sent extends Note<Texts> {
  id: string
  another: boolean
  /** Several issues from a pasted list (`Op::CreateMany`). */
  isMany?: true
  /** By this the store knows it. Nothing for the moment in which it goes out, and after the page
      was loaded anew. */
  key?: number | undefined
  /** From before the page was loaded anew. */
  isFromBefore?: boolean
  /** Somebody pressed again. */
  isAgain?: boolean
  /** It had no answer for long, or none at all, so the one that comes can be from long ago. */
  mayBeOld?: boolean
  /** The server is asked what there is of it: before a list goes out, and after a yes. */
  isLookedUp?: boolean
  /** The server said no. A fault is no such answer: then it can be filed all the same. */
  isRefused?: boolean
  /** Of a list: which `round` its number is of. */
  round?: number
  /** The server said that it looks like these. */
  likely?: readonly { id: string; title?: string }[]
}

/** What the window hears when an issue is filed. */
type Tells = Pick<Undoing, 'changed' | 'noted' | 'sent'> & { openIssue?: (id: string) => void }

const without = <T>(all: Readonly<Record<string, T>>, id: string) => Object.fromEntries(Object.entries(all).filter(([one]) => one !== id))

const LOOKS_FILED = 'This issue may already exist. Check the issues above. If yours is different, choose “Create issue” again.'
const MANY_LOOKS_FILED = 'Some lines match existing issues or repeat other lines. If they describe different work, choose Add again.'
/** The same request never files anything twice, so pressing once more is always right. */
const AGAIN = 'Choose “Create issue” again to check. This won’t create a duplicate.'
const MANY_AGAIN = 'Choose Add again to check. This won’t add anything twice.'
const ADDED_ALREADY = 'This list was already added.'
const LOADED_ANEW = 'The request was still in progress when the page reloaded.'
const KEEPS_NOTHING = 'This browser doesn’t save information for this page. If you chose “Create issue” before reloading, check for the issue first.'
/** The server names the likely ones, and says how a program files it all the same. */
const likelyIn = (why: unknown) => (why instanceof Refused && typeof why.detail === 'object' && why.detail !== null && 'issues' in why.detail ? (why.detail as unknown as { issues: Sent['likely'] }).issues : undefined)
const isThere = ({ now }: MadeIssue) => now === 'there'
/** In which round of its list an issue was made. */
const roundOf = ({ id, round = 0 }: Sent, { request }: MadeIssue) => Array.from({ length: round + 1 }, (_, i) => listRequest(id, i)).indexOf(request)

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
  readonly #notes: Notes<Texts>
  readonly #say: typeof toast
  /** Of what was thrown away, until the word about it is gone. */
  readonly #thrown = new Map<string, readonly Kept[]>()
  /** Team and project of parents handed to `opens`, for ones finished long ago or in the trash. */
  readonly #parents = new Map<string, ParentPlace>()
  #data: number
  /** What closes New issue, while it is on the screen. */
  #screen: Close | undefined
  readonly #openPref: string
  #undoing: Tells = { changed: (text, _events, _issues, note) => { this.#tell(text, note) }, noted: () => undefined, sent: () => undefined }

  constructor(store: Store, notes = notesOfThisWindow<Texts>(), say = toast, quick = false) {
    this.#openPref = quick ? 'quick.open' : 'new.open'
    this.#store = store
    this.#data = store.whichData()
    this.#notes = notes
    this.#say = say
    for (const [id, note] of Object.entries(notes.all())) {
      this.#mayBeFiled.set(id, { ...note, id, another: false, isFromBefore: true })
    }
    const kept = store.pref(this.#openPref)
    const isKept = typeof kept === 'string' && !isNothing(this.#textsOf(kept))
    this.#now = {
      open: isKept ? kept : this.#newId(), begins: this.#last(), another: false, unsure: {}, refused: {}, added: {},
      unclear: isKept && notes.isOff ? { [kept]: KEEPS_NOTHING } : {},
    }
    store.subscribe(this.#look)
    this.#look()
  }

  #newId() {
    return (this.#openPref === 'quick.open' ? 'quick-' : '') + crypto.randomUUID()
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
  readonly shows = (close: Close) => {
    this.#screen = close
    return () => {
      if (this.#screen !== close) return
      this.#screen = undefined
      this.#set({ filed: undefined })
    }
  }

  /** Says what was filed, with the way back, wherever somebody is in the window. ⌘Z waits for
      what is still on its way. */
  readonly onFiled = (tells: Tells) => {
    const before = this.#undoing
    this.#undoing = tells
    return () => {
      if (this.#undoing === tells) this.#undoing = before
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
    const found = its && projects.find((one) => one.id === project && isOfTeam(one, its.prefix))
    return { team: (its ?? teams[0])?.prefix ?? '', project: found?.id ?? null, priority: 0, parent: null }
  }

  /** Keeps what somebody writes or picks, each part of it by itself: another window can be
      writing in another part of the same draft. `had`: the draft as the form showed it. By now
      that window may have written on, so only what is different from that was changed here. */
  readonly change = (draft: IssueDraft, had = this.draft(draft.id)) => {
    const { id } = draft
    const now = this.draft(id)
    const mine = Object.entries(draft).filter(([name, value]) => !same(value, had[name as keyof IssueDraft]))
    const left = leftOver(this.#store.drafts(aboutNew(id)).drafts)
    const [before, shown, next] = [this.#textsOf(id), textsOf(now), textsOf({ ...now, ...Object.fromEntries(mine) })]
    // Whoever clears the title doesn't want the words of the list back in the description. And what
    // somebody writes there is no list any more: it begins anew.
    if (left === 'description' && (next.title === '' || next.description !== '')) this.#store.write(aboutNew(id), 'description', null)
    const isNoList = now.list === undefined && /^list /m.test(before.picks)
    for (const part of parts) {
      // The first word is kept together with what the draft began with, such as its team.
      // `picks` also notes what it began with in `from`, so `#isAsBegun` knows after a reload
      // whether somebody picked anything, even if its parent isn't among the store's rows.
      if (next[part] !== before[part] && (next[part] !== shown[part] || before[part] === '' || (part === 'picks' && isNoList))) {
        this.#store.write(aboutNew(id), part, next[part] === '' ? null : next[part], part === 'picks' ? shown[part] : '')
      }
    }
    this.#set({ filed: undefined, refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
    if (!isNothing(next) && this.#store.pref(this.#openPref) !== id && id === this.#now.open) this.#store.setPref(this.#openPref, id)
  }

  /** Drafts whose words are on their way from one field into the other. */
  readonly #moving = new Set<string>()

  /** Makes a list of what was pasted, if the draft still says exactly that: nobody wrote on, here
      or in another window. Says whether it did. What was pasted into the title goes into the
      description first, and the picks follow once it is there: they say which of the two counts.
      Only then the title is cleared, by `#tidy`. So whatever stops it in between, the words are
      saved, and it opens as it was or as a list. */
  readonly convertToList = async ({ id, team, from, text, title, description }: Landed): Promise<boolean> => {
    const isAsLanded = () => {
      const now = this.draft(id)
      return now.list === undefined && now.team === team && now.title === title && now.description === description
    }
    if (!isAsLanded() || this.#moving.has(id)) return false
    if (from === 'title' && !(await this.#move(id, 'description', { from: FROM_TITLE, text }))) return false
    if (!isAsLanded()) return false
    const now = this.draft(id)
    this.change({ ...now, list: from, listTicks: undefined }, now)
    this.#store.saveDrafts()
    return true
  }

  /** The pasted list is one issue after all, with the words where they were pasted. The same way
      back, in the same order. */
  readonly writeOne = async (id: string): Promise<void> => {
    const { list, description } = this.draft(id)
    if (list === undefined || this.#moving.has(id)) return
    const title = oneLine(description)
    if (list === 'title' && !(await this.#move(id, 'title', { from: '', text: title }))) return
    const now = this.draft(id)
    if (now.list !== list || now.description !== description) return
    this.change({ ...now, list: undefined, listTicks: undefined }, now)
    this.#store.saveDrafts()
  }

  /** Copies words into the other field. Says whether the server has them. */
  async #move(id: string, to: 'title' | 'description', draft: { from: string; text: string }): Promise<boolean> {
    this.#moving.add(id)
    // What is there now may still wait for a pause in the typing.
    this.#store.saveDrafts()
    try {
      await this.#store.call(keeps(`${DRAFT}${aboutNew(id)}.${to}`, draft, null))
      return true
    } catch {
      // The store says what isn't saved. The words stay where they were.
      return false
    } finally {
      this.#moving.delete(id)
    }
  }

  /** Clears the field that the words have left, once all of the draft is saved. The server looks
      whether the other field still has them. Also after it was stopped in the middle. */
  #tidy(id: string) {
    const { drafts, states } = this.#store.drafts(aboutNew(id))
    const left = leftOver(drafts)
    if (left === undefined || this.#moving.has(id) || parts.some((part) => states[part] && states[part].state !== 'saved')) return
    const [key, other] = [`${DRAFT}${aboutNew(id)}.${left}`, left === 'title' ? 'description' : 'title']
    const [there, saved] = [drafts[left]?.text ?? '', drafts[other]?.text ?? '']
    this.#store.call({ window: { set_draft: { key, there, value: null, copied_to: [`${DRAFT}${aboutNew(id)}.${other}`, saved] } } }).catch(() => {
      // Somebody wrote there in another window. The next look decides anew.
    })
  }

  /** Takes a draft out as a whole, if it still says this. */
  #putAll(id: string) {
    const { drafts } = this.#store.drafts(aboutNew(id))
    for (const part of parts) this.#store.putAway(aboutNew(id), part, drafts[part]?.text ?? '')
  }

  /** Another draft is open from now on. One in which nothing was written is let go: it only had
      a team, say, and nobody would find it among the drafts. Not if a file is about to come. */
  #goTo(id: string, begins: Begins) {
    const { open } = this.#now
    if (open === id) return
    const old = this.#textsOf(open)
    if (!isNothing(old) && isEmpty(this.draft(open)) && !this.#awaitsFiles(open) && !this.#sent.some(({ id: one }) => one === open)) {
      this.#putAll(open)
    }
    this.#set({ open: id, begins })
  }

  #openingAt: string | undefined
  /** The draft that has the place of a page where "New issue" was pressed. */
  #ofPage: string | undefined

  /** A column, day or milestone starts a fresh draft, leaving any words in the previous one. */
  readonly beginAt = (place: Omit<Begins, 'parent' | 'priority'>) => {
    this.#openingAt = this.#newId()
    this.#goTo(this.#openingAt, { ...place, priority: 0, parent: null })
  }

  /** The next one is open: an empty one, or one with this title and optional description.
      `after`: another of its kind. */
  readonly begin = (title = '', after?: Begins, description = '', page?: number, github?: IssueDraft['github']) => {
    const id = this.#newId()
    this.#goTo(id, after ? { team: after.team, project: after.project, priority: after.priority, parent: after.parent, ...(after.cycle && { cycle: after.cycle }) } : this.#last())
    if (title.trim() !== '' || description.trim() !== '') {
      const draft = this.draft(id)
      if (page !== undefined || github) {
        if (github) draft.github = github
        if (page !== undefined) draft.feedback = { page, words: title }
        // The core counts Unicode characters. Keep the rest of the note in the description.
        const words = title.trimStart()
        const first = /^[^\r\n\v\f\u0085\u2028\u2029]{0,500}/u.exec(words)?.[0] ?? ''
        title = oneLine(first).replaceAll('\t', ' ').trimEnd()
        if (!github) description = words.slice(first.length).trimStart()
      }
      this.change({ ...draft, ...(title.trim() !== '' && { title }), ...(description.trim() !== '' && { description }) })
    }
  }

  readonly #pages: PagePlace[] = []

  /** The page that shows says where an issue belongs that is begun on it. Gives back what says
      that it has gone. */
  readonly showsPage = (place: PagePlace) => {
    this.#pages.push(place)
    return () => {
      const at = this.#pages.lastIndexOf(place)
      if (at >= 0) this.#pages.splice(at, 1)
    }
  }

  /** "New issue" was pressed, by whatever button, line or key: it begins where the page says, with
      this title if there is one. Gives back the address that shows it. */
  readonly opensHere = (title = ''): string => {
    const place = this.#pages.at(-1)
    if (!place) {
      if (title !== '') this.begin(title)
      return '/new'
    }
    const { team, cycle } = place
    if (cycle !== undefined) {
      if (title !== '' || !this.#isWrittenFor(team, cycle)) this.begin(title, { team, cycle, project: null, priority: 0, parent: null })
    }
    else if (title !== '') this.begin(title, { team, project: this.#projectOf(place), priority: 0, parent: null })
    else this.opens(null, place)
    return cycle === undefined ? '/new' : `/new?cycle=${String(cycle)}`
  }

  /** Whether somebody has written in the open one, and it is for this cycle. */
  #isWrittenFor(team: string, cycle: number): boolean {
    const { open } = this.#now
    const draft = this.draft(open)
    return draft.team === team && draft.cycle === cycle && draft.parent === null &&
      !this.#isAsBegun(null) && !this.#sent.some(({ id }) => id === open)
  }

  #projectOf({ team, project }: PagePlace): number | null {
    if (project !== undefined) return project
    const last = this.#last()
    return last.team === team ? last.project : null
  }

  /** "New issue" was asked for, or a sub-issue of `parent`. What is on its way isn't what somebody
      goes on writing, and neither is a draft that belongs somewhere else. A sub-issue in which
      somebody has written or picked something stays: they go on with it. `place` comes from the
      page of a project or team, or from a parent that may no longer be among the current issues. */
  readonly opens = (parent: string | null = null, place?: PagePlace, cycle?: number) => {
    // It began when there was no team yet, as at the first start, so nobody has written in it.
    if (this.#now.begins.team === '') this.#set({ begins: this.#last() })
    const { open } = this.#now
    const draft = this.draft(open)
    const { parent: its } = draft
    const { cycle: fromCycle, status, dueOn, milestone, owners } = this.#now.begins
    const leftUntouched = this.#openingAt !== open && (status != null || dueOn != null || milestone != null || !!owners?.length || this.#ofPage === open) && this.#isAsBegun(its)
    this.#openingAt = undefined
    const isSent = this.#sent.some(({ id }) => id === open)
    if (parent !== null) {
      const known = this.#knownOf(parent, place && { team: place.team, project: place.project ?? null })
      if (known) this.#parents.set(parent, known)
      const isOutdated = its === parent && known !== undefined && this.#isAsBegun(its) && (draft.team !== known.team || draft.project !== known.project)
      if (its !== parent || isSent || isOutdated) this.begin('', this.#partOf(parent, known))
    } else if (place) {
      const project = this.#projectOf(place)
      const isElsewhere = draft.team !== place.team || (draft.project !== project && (place.project !== undefined || this.#isAsBegun(its)))
      if (its !== null || isElsewhere || isSent || leftUntouched || (fromCycle != null && this.#isAsBegun(its))) {
        this.begin('', { team: place.team, project, priority: 0, parent: null })
      }
      this.#ofPage = this.#now.open
      // The form asks once more when it opens.
      this.#openingAt = this.#ofPage
    } else if (isSent || leftUntouched || ((its !== null || (fromCycle != null && fromCycle !== cycle)) && this.#isAsBegun(its))) this.begin()
  }

  /** Where `parent` belongs, if known from the store or from an earlier `opens` call. */
  readonly placeOf = (parent: string): ParentPlace | undefined => this.#knownOf(parent)

  /** Where `parent` belongs now if the store knows it, else what the caller handed over. */
  #knownOf(parent: string, place?: ParentPlace): ParentPlace | undefined {
    if (this.#store.whichData() !== this.#data) {
      this.#parents.clear()
      this.#data = this.#store.whichData()
    }
    const now = this.#store.calledNow(parent)
    const row = this.#store.row(now)
    if (row) return { team: row.team, project: row.project }
    const view = (this.#store.answered({ view: { id: now } }).answer ?? this.#store.answered({ view: { id: parent } }).answer) as IssueView | undefined
    if (view) return { team: view.team, project: view.project }
    return place ?? this.#parents.get(now) ?? this.#parents.get(parent)
  }

  /** What a sub-issue has before anybody writes. */
  #partOf(parent: string, place?: ParentPlace): Begins {
    const known = this.#knownOf(parent, place)
    return { ...this.#last(), ...(known && { team: known.team, project: known.project }), parent }
  }

  /** Whether the open issue has only what it began with. After the page was loaded anew nobody
      knows `begins` any more, so `picks` keeps what it began with in `from`. */
  #isAsBegun(parent: string | null): boolean {
    const { open, begins } = this.#now
    const draft = this.draft(open)
    const kept = this.#store.drafts(aboutNew(open)).drafts['picks']?.from ?? ''
    const known = kept === '' && parent !== null ? this.#knownOf(parent) : undefined
    // Use the starting choices of this draft. "Create another" leaves out the status, day and milestone.
    const picks = kept !== ''
      ? [kept]
      : [begins, ...(known && parent !== null ? [this.#partOf(parent, known)] : [])].map((one) => textsOf(draftIn(open, textsIn({}), one)).picks)
    return isEmpty(draft) && !this.#awaitsFiles(open) && picks.includes(textsOf(draft).picks)
  }

  readonly openDraft = (id: string) => {
    this.#goTo(id, this.#last())
    this.#set({ filed: undefined })
    this.#store.setPref(this.#openPref, id)
  }

  /** Takes these drafts away, under one name, and keeps them until `forget`. */
  readonly throwAway = (name: string, all: readonly Kept[]) => {
    this.#thrown.set(name, all)
    if (name === this.#now.open) this.begin()
    for (const one of all) this.#store.write(one.about, one.name, null)
    this.#set({ refused: without(this.#now.refused, name), unclear: without(this.#now.unclear, name), added: without(this.#now.added, name) })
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

  /** Of the drafts that files are on their way to: what stood in each of them last, and since when. */
  readonly #awaiting = new Map<string, { known: Texts; since: number }>()

  /** Whether a file can still come into this draft: it is on its way, or somebody can try it again. */
  #awaitsFiles(id: string): boolean {
    return onTheirWay(this.#store).of(aboutNew(id)).some(staysWithNext)
  }

  /** Where files go that are chosen for this draft. Each comes into it once the server has the
      bytes, also if New issue is closed by then. */
  readonly intoDraft = (id: string): Goes => ({
    place: aboutNew(id),
    address: '/new',
    takes: ({ name, sha }) => {
      const before = this.#awaiting.get(id)
      const comes = () => {
        const draft = this.draft(id)
        // The same contents can go along under two names.
        if (!draft.files.some((one) => one.sha === sha && one.name === name)) this.change({ ...draft, files: [...draft.files, { sha, name }] })
      }
      // Whoever wrote there threw it away since, or another window has filed it. With the file
      // alone it would be a draft that nobody wrote. What stood there goes in more than one step,
      // so without its title it may be on the way out.
      if (before && !isNothing(before.known) && (this.#textsOf(id).title === '' && before.known.title !== '' || isNothing(this.#textsOf(id)))) {
        return this.#filedSoon(before.known, before.since).then((its) => {
          if (its !== undefined) throw new Error(`${its} was filed meanwhile. Attach it there.`)
          if (isNothing(this.#textsOf(id))) throw new Error('The draft for this file is no longer available.')
          comes()
          return undefined
        })
      }
      comes()
      return undefined
    },
  })

  readonly attach = (id: string, files: readonly File[]) => {
    const queue = onTheirWay(this.#store)
    if (!this.#awaiting.has(id)) {
      this.#awaiting.set(id, { known: this.#textsOf(id), since: Date.now() })
      const end = queue.subscribe(() => {
        if (this.#awaitsFiles(id)) return
        end()
        this.#awaiting.delete(id)
      })
    }
    queue.add(files, this.intoDraft(id))
  }

  /** The issue that became of a draft since then, as far as the window can tell: by its title. */
  #filedAs({ title }: Texts, since: number): string | undefined {
    const its = this.#store.rows().filter((row) => row.title === title.trim() && row.created_at >= since)
    return its.length === 1 ? its[0]?.id : undefined
  }

  /** The same, or a moment later: that a draft is gone can be here before the issue is. */
  #filedSoon(texts: Texts, since: number): Promise<string | undefined> {
    return new Promise((resolve) => {
      const look = () => {
        const its = this.#filedAs(texts, since)
        if (its !== undefined) end(its)
      }
      const end = (its?: string) => {
        clearTimeout(late)
        stop()
        resolve(its)
      }
      const late = setTimeout(() => { end() }, 1_000)
      const stop = this.#store.subscribe(look)
      look()
    })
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
    const isSame = earlier !== undefined && earlier.isMany !== true && isSameText(earlier.texts, texts)
    const waits = earlier && this.#store.unsaved().find(({ key }) => key === earlier.key)
    if (earlier && !isSame) {
      waits?.drop()
      this.#notes.drop(id)
    }
    const sent: Sent = isSame ? earlier : {
      id, texts, another, request: crypto.randomUUID(),
      op: { owner: { file_issue: { issue: toNewIssue(draft, this.#store.basics()?.labels ?? [], this.#store.basics()?.projects ?? []), anyway, ...(draft.template !== undefined && { template: draft.template }) } } },
    }
    sent.another = another
    sent.isAgain = isSame
    // Before it goes: a second press can come in this very turn.
    this.#sent = [sent]
    this.#set({ creating: id, filed: undefined, refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
    // The next one begins at the press, so that nothing typed meanwhile is lost.
    if (another) this.begin('', draft)
    if (waits && isSame) {
      waits.again()
      return
    }
    this.#send(sent, isSame)
  }

  /** Adds the chosen lines of a pasted list together (`Op::CreateMany`). "Create another" plays no
      part here. The number of the request belongs to the list and not to the press, so nothing has
      to be noted for a page that is loaded anew: whatever happens in between, the server adds it
      once. `anew`: the owner has read that it was added already, and wants these all the same. */
  readonly createMany = (issues: NewIssue[], under: (number | null)[], anyway: boolean, anew = false) => {
    if (this.#sent.length > 0 || issues.length === 0) return
    const { open: id } = this.#now
    const draft = this.draft(id)
    // Another window wrote an independent title into this draft: don't silently file over it.
    if (draft.title.trim() !== '') return
    // If it was a list too, it has the same number, so this one asks for both.
    const earlier = this.#mayBeFiled.get(id)
    this.#mayBeFiled.delete(id)
    if (earlier) this.#notes.drop(id)
    this.#store.unsaved().find(({ key }) => key === earlier?.key)?.drop()
    // A second Add confirms only the list that the visible warning was about.
    const no = this.#no.get(id)
    const op = { create_many: { issues, under, anyway } }
    if (no?.likely !== undefined && id in this.#now.refused && same(no.op, op)) op.create_many.anyway = true
    this.#no.delete(id)
    // What the owner has read about already doesn't hold up the second button.
    const known = anew ? (this.#now.added[id]?.round ?? -1) : -1
    const round = Math.max(draft.round ?? 0, known + 1)
    const sent: Sent = { id, texts: textsOf(draft), another: false, isMany: true, isLookedUp: true, request: listRequest(id, round), op, round }
    this.#sent = [sent]
    this.#set({ creating: id, filed: undefined, refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
    const added = this.#addList(sent, draft, known)
    this.#undoing.sent(added)
    added.catch(() => {
      // It is said already.
    })
  }

  /** Asks what there is of the list, in every round until now, and sends it only if nothing of it
      is there. So an answer to it is about this press, and never about an old one. If somebody takes
      an earlier set out of the trash in the moment between the look and the adding, both are there:
      that is left as it is. */
  async #addList(sent: Sent, draft: IssueDraft, known: number) {
    // Whoever closes the window now has pressed Add already, so it stays until the list is on its way.
    const looking = this.#store.keepsBeside()
    const nothing = () => undefined
    looking.is({ op: sent.op, state: 'saving', says: '', needsYou: false, canDrop: false, mayBeDone: false, again: nothing, drop: () => nothing })
    const ends = this.#store.showsItself(({ key }) => key === looking.key)
    let answer: Promise<unknown>
    try {
      await this.#findRound(sent, draft, known)
      ;({ answer } = this.#send(sent, false))
    } finally {
      looking.is(undefined)
      ends()
    }
    await answer
  }

  /** Looks for the first round of this list that was never added, or says that it was added already. */
  async #findRound(sent: Sent, draft: IssueDraft, known: number) {
    const { id } = sent
    for (;;) {
      let made: readonly MadeIssue[]
      try {
        made = await this.#madeIn(sent)
      } catch (why) {
        // Without the look nobody knows whether it is there. The words are in the draft.
        this.#sent = this.#sent.filter((other) => other !== sent)
        this.#isNo(sent, why instanceof Error ? why.message : String(why))
        this.#look()
        throw why
      }
      if (made.some((one) => isThere(one) && roundOf(sent, one) > known)) {
        this.#isAddedAlready(sent, made)
        throw new Error('Nothing was added.')
      }
      if (!made.some(({ request }) => request === sent.request)) break
      // Whoever adds it again after all of it went into the trash wants it again.
      sent.round = (sent.round ?? 0) + 1
      sent.request = listRequest(id, sent.round)
    }
    sent.isLookedUp = false
    const { round = 0 } = sent
    if (round > (draft.round ?? 0)) {
      sent.texts = textsOf({ ...draft, round })
      // Another window can have put it away meanwhile. This would bring half of it back.
      if (!isNothing(this.#textsOf(id))) this.change({ ...this.draft(id), round })
    }
  }

  /** What requests made, whatever became of it since. */
  #madeBy(requests: string[]): Promise<readonly MadeIssue[]> {
    return this.#store.call({ window: { made_by: { requests } } })
  }

  /** What was made of a list, from the first round to the one of this press. */
  #madeIn({ id, round = 0 }: Sent) {
    return this.#madeBy(Array.from({ length: round + 1 }, (_, i) => listRequest(id, i)))
  }

  /** It was added before, and not by this press. The draft stays, and says so. */
  #isAddedAlready(sent: Sent, made: readonly MadeIssue[]) {
    const { id } = sent
    this.#sent = this.#sent.filter((other) => other !== sent)
    const isDraft = !isNothing(this.#textsOf(id))
    const round = Math.max(...made.map((one) => roundOf(sent, one)))
    if (isDraft) this.#set({ added: { ...this.#now.added, [id]: { round, made, times: (this.#now.added[id]?.times ?? 0) + 1 } } })
    this.#look()
    if (isDraft && this.#screen !== undefined && this.#now.open === id) return
    this.#say({ text: ADDED_ALREADY, note: `${addedWords(made)}${isDraft ? ' What you pasted is still a draft.' : ''}`, stays: true })
  }

  #send(sent: Sent, isRepeat: boolean): { answer: Promise<unknown> } {
    const { id, request, op, texts } = sent
    // Before it goes: the page can be loaded anew at any moment.
    if (sent.isMany !== true) this.#notes.put(id, { request, op, texts })
    const sentCall = sent.isMany === true
      ? this.#sendMany(sent, op as { create_many: never }, { request, isRepeat })
      : this.#sendOne(sent, op as { owner: { file_issue: never } }, { request, isRepeat })
    sent.key = sentCall.key
    sentCall.answer.catch((why: unknown) => {
      sent.isRefused = why instanceof Refused && why.status < 500
      const likely = likelyIn(why)
      if (likely) sent.likely = likely
    })
    this.#look()
    return sentCall
  }

  #sendOne(sent: Sent, op: { owner: { file_issue: never } }, how: { request: string; isRepeat: boolean }) {
    const { key, answer } = this.#store.send(op, (filed) => { this.#isFiled(sent, filed) }, how)
    this.#undoing.sent(answer)
    return { key, answer }
  }

  #sendMany(sent: Sent, op: { create_many: never }, how: { request: string; isRepeat: boolean }) {
    const { key, answer } = this.#store.send(op, (ids) => { this.#isManyFiled(sent, ids) }, how)
    this.#undoing.sent(answer)
    return { key, answer }
  }

  /** What has become of those that were sent, by what the store says of them. */
  readonly #look = () => {
    this.#lookAtDrafts()
    // After whoever drew this is done with it.
    if (leftOver(this.#store.drafts(aboutNew(this.#now.open)).drafts)) setTimeout(() => { this.#tidy(this.#now.open) })
    const unsaved = this.#store.unsaved()
    const unsure: Record<string, string> = {}
    let creating: string | undefined
    for (const sent of this.#sent) {
      if (sent.isLookedUp === true) {
        creating = sent.id
        continue
      }
      if (sent.key === undefined) return
      const one = unsaved.find(({ key }) => key === sent.key)
      // Whoever waits for the answer hears of it a moment later.
      if (!one || one.needsYou) setTimeout(() => { this.#settle(sent) })
      if (one?.mayBeDone === true || one?.state === 'only_here') sent.mayBeOld = true
      if (one?.state === 'only_here') unsure[sent.id] = one.says
      else creating = sent.id
    }
    this.#set({ creating, unsure })
  }

  /** The server said no, or somebody let go of it in the list of what isn't saved. */
  #settle(sent: Sent) {
    if (!this.#sent.includes(sent) || sent.isLookedUp === true) return
    const one = this.#store.unsaved().find(({ key }) => key === sent.key)
    if (one && !one.needsYou) return
    const { id, likely } = sent
    // Other data is loaded, or this window can’t save any more: the window says so of all of it.
    const isNo = one !== undefined && one.before === undefined && one.state === 'refused'
    if (isNo && sent.isMany === true && sent.isRefused === true && !likely) {
      one.drop()
      this.#isNoToList(sent, one.says)
      return
    }
    this.#sent = this.#sent.filter((other) => other !== sent)
    if (isNo) {
      if (one.mayBeDone) this.#nobodyKnows(sent, one.says)
      else {
        // The words are in the draft. So nothing is lost.
        one.drop()
        const duplicate = this.#openPref === 'quick.open' ? 'This issue may already exist. Choose “Try again” to create it anyway.' : LOOKS_FILED
        this.#isNo(sent, likely ? (sent.isMany === true ? MANY_LOOKS_FILED : duplicate) : one.says)
      }
    } else if (!one) this.#mayBeFiled.set(id, sent)
    this.#look()
  }

  /** The number of a list can be used already, with other lines or a week ago. The server's no
      doesn't say which issues those are. */
  #isNoToList(sent: Sent, says: string) {
    sent.isLookedUp = true
    this.#look()
    const heard = (made: readonly MadeIssue[]) => {
      sent.isLookedUp = false
      if (made.some(({ request }) => request === sent.request)) {
        this.#isAddedAlready(sent, made)
        return
      }
      this.#sent = this.#sent.filter((other) => other !== sent)
      this.#isNo(sent, says)
      this.#look()
    }
    // Without an answer the server's own words are all there is to say.
    this.#madeIn(sent).then(heard, () => { heard([]) })
  }

  #isNo(sent: Sent, says: string) {
    const { id, likely } = sent
    this.#notes.drop(id)
    this.#no.set(id, sent)
    this.#set({ refused: { ...this.#now.refused, [id]: says } })
    const isShown = this.#screen !== undefined && this.#now.open === id
    if (!isShown && !(likely && isNothing(this.#textsOf(id)))) {
      this.#say({ text: sent.isMany === true ? 'They weren’t added.' : 'It wasn’t filed.', note: says, wrong: true, stays: true })
    }
  }

  /** It can be filed or not. The draft stays, and the number too: with that one can find out. */
  #nobodyKnows(sent: Sent, why: string) {
    const { id, texts, isMany } = sent
    this.#mayBeFiled.set(id, sent)
    sent.mayBeOld = true
    // With other words in it by now, one more press would be another issue.
    const isAsSent = isSameText(this.#textsOf(id), texts)
    if (isAsSent) this.#isUnclear(id, why, isMany)
    if (isAsSent && this.#screen !== undefined && this.#now.open === id) return
    const label = isMany === true ? 'A list of new issues' : texts.title.trim()
    const press = isMany === true ? 'the Add button' : '“Create issue”'
    this.#say({ text: UNCLEAR, note: `${label}: ${why}${isAsSent ? ` Open it among your drafts, and press ${press} again to find out.` : ''}`, wrong: true, stays: true })
  }

  #isUnclear(id: string, why: string, isMany?: true) {
    const again = this.#openPref === 'quick.open' ? 'Choose “Try again” to check. This won’t create a duplicate.' : AGAIN
    this.#set({ unclear: { ...this.#now.unclear, [id]: `${why} ${isMany === true ? MANY_AGAIN : again}` } })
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
        if (its) this.#tell(`${its.id} was already created in another window.`)
      }
    }
    for (const [id, one] of this.#awaiting) {
      const now = this.#textsOf(id)
      // By its title the filed issue is found, so that is kept when the rest goes a step later.
      if (!isNothing(now)) one.known = { ...now, title: now.title === '' ? one.known.title : now.title }
    }
    // The last part of a draft can get to the server after this page did.
    for (const { id, texts, isFromBefore } of this.#mayBeFiled.values()) {
      if (isFromBefore === true && !(id in this.#now.unclear) && isSameText(this.#textsOf(id), texts)) this.#isUnclear(id, LOADED_ANEW)
    }
    for (const id of Object.keys(this.#now.added)) {
      if (isNothing(this.#textsOf(id))) this.#set({ added: without(this.#now.added, id) })
    }
    for (const id of Object.keys(this.#now.unclear)) {
      if (isNothing(this.#textsOf(id))) this.#set({ unclear: without(this.#now.unclear, id) })
    }
  }

  /** The server says yes. The same number gets its first answer again, however long ago that was,
      and by now the issue can be in the trash. Whoever got the answer straight away needn't ask:
      the next issue can be written already, and waits for this one. */
  #isFiled(sent: Sent, filed: Filed | undefined) {
    // Without an answer it was done long ago, and the store says that by itself.
    if (!filed || (sent.isAgain !== true && sent.mayBeOld !== true)) {
      this.#ends(sent, filed)
      return
    }
    sent.isLookedUp = true
    this.#mayBeFiled.delete(sent.id)
    // It can be filed long after, from the list of what isn't saved.
    if (!this.#sent.includes(sent)) this.#sent = [sent, ...this.#sent]
    this.#look()
    // Quick Add can check its own filing without asking for a row by issue ID.
    const there = this.#openPref === 'quick.open'
      ? this.#madeBy([sent.request]).then(([made]) => {
          if (!made) throw new Error(UNCLEAR)
          return isThere(made)
        })
      : this.#store.call({ window: { rows: { these: [filed.id] } } }).then(({ gone }) => !gone.includes(filed.id))
    const known = there.then(
      (found) => {
        sent.isLookedUp = false
        if (found) this.#ends(sent, filed)
        else if (sent.isAgain === true) this.#goesAnew(sent)
        else {
          this.#isGone(sent, filed.id)
          throw new Error('Nothing to undo.')
        }
      },
      (why: unknown) => {
        sent.isLookedUp = false
        this.#sent = this.#sent.filter((other) => other !== sent)
        this.#nobodyKnows(sent, why instanceof Error ? why.message : String(why))
        this.#look()
        throw why
      },
    )
    // ⌘Z is about this one, and it isn't told of it before that.
    this.#undoing.sent(known)
    known.catch(() => {
      // It is said already.
    })
  }

  /** What was filed isn't there any more, and somebody pressed Create since. */
  #goesAnew(sent: Sent) {
    const { id, op, texts, another } = sent
    const next: Sent = { id, op, texts, another, request: crypto.randomUUID() }
    this.#sent = this.#sent.map((one) => (one === sent ? next : one))
    this.#send(next, false)
  }

  /** It went before anybody here knew that it is filed. So it stays gone, and what was written
      stays too: those words are what somebody sees. */
  #isGone(sent: Sent, issue: string) {
    const { id } = sent
    this.#sent = this.#sent.filter((other) => other !== sent)
    this.#notes.drop(id)
    this.#look()
    const isDraft = !isNothing(this.#textsOf(id))
    this.#say({
      text: `${issue} is no longer there.`,
      note: `It was put in the trash or removed before this window heard that it is filed.${isDraft ? ' What you wrote is still a draft.' : ''}`,
      stays: true,
    })
  }

  /** It is filed, and there. */
  #ends(sent: Sent, filed: Filed | undefined) {
    this.#sent = this.#sent.filter((other) => other !== sent)
    const { id, texts } = sent
    this.#mayBeFiled.delete(id)
    this.#notes.drop(id)
    const { team, project, owners, feedback } = draftIn(id, texts, this.#last())
    if (feedback && filed) {
      const page = `page-${String(feedback.page)}`
      if (this.#store.drafts(page).drafts['wrong']?.text === feedback.words) this.#store.putAway(page, 'wrong', feedback.words)
    }
    // All of it goes, or all of it stays: half a draft would say something that nobody wrote.
    const isAsSent = isSameText(this.#textsOf(id), texts)
    if (isAsSent) this.#putAll(id)
    if (!same(this.#store.pref(prefs.last), { team, project })) this.#store.setPref(prefs.last, { team, project })
    this.#set({ refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id) })
    this.#look()
    const wasOpen = this.#now.open === id
    if (wasOpen && isAsSent) {
      const close = this.#screen
      this.begin()
      close?.(filed && { id: filed.id, title: texts.title, hasOwner: owners.length > 0 })
      // Quick Add shows the confirmation in place of its field.
      if (close && this.#openPref === 'quick.open') return
    }
    if (!filed) return
    const open = this.#undoing.openIssue
    if (feedback && open) {
      this.#undoing.noted(filed.events, [filed.id])
      this.#say({ text: `Created ${filed.id}.`, action: { name: 'Open', onPress: () => { open(filed.id) } } })
    } else if (sent.another && this.#screen) {
      this.#undoing.noted(filed.events, [filed.id])
      this.#set({ filed: { id: filed.id, hasOwner: owners.length > 0 } })
    } else {
      const [text, note] = [`Created ${filed.id}.`, isAsSent ? undefined : 'Later edits are still in your draft.']
      if (filed.events.length > 0) this.#undoing.changed(text, filed.events, [filed.id], note)
      else this.#tell(text, note)
    }
  }

  /** The server says yes to a list: now, or long ago to the same number. */
  #isManyFiled(sent: Sent, ids: readonly string[] | undefined) {
    sent.isLookedUp = true
    this.#mayBeFiled.delete(sent.id)
    // It can be added long after, from the list of what isn't saved.
    if (!this.#sent.includes(sent)) this.#sent = [sent, ...this.#sent]
    this.#look()
    const asked = this.#madeBy([sent.request]).then((made) => {
      if (made.length === 0) throw new Error('Nonlinear names no issue of it.')
      return made
    })
    const known = asked.then(
      (made) => {
        sent.isLookedUp = false
        // Without its answer it was done long ago.
        if (ids && made.every(isThere)) this.#endsMany(sent, made)
        else {
          this.#isAddedAlready(sent, made)
          throw new Error('Nothing to undo.')
        }
      },
      (why: unknown) => {
        sent.isLookedUp = false
        this.#sent = this.#sent.filter((other) => other !== sent)
        this.#nobodyKnows(sent, why instanceof Error ? why.message : String(why))
        this.#look()
        throw why
      },
    )
    this.#undoing.sent(known)
    known.catch(() => {
      // It is said already.
    })
  }

  /** The pasted list is added, and all of it is there. */
  #endsMany(sent: Sent, made: readonly MadeIssue[]) {
    this.#sent = this.#sent.filter((other) => other !== sent)
    const { id, texts } = sent
    this.#no.delete(id)
    const { team, project } = draftIn(id, texts, this.#last())
    const current = this.#textsOf(id)
    const isAsSent = isSameText(current, texts)
    // Another window can have added the same list, and put the draft away.
    const isLeft = !isAsSent && !isNothing(current)
    if (isAsSent) this.#putAll(id)
    if (!same(this.#store.pref(prefs.last), { team, project })) this.#store.setPref(prefs.last, { team, project })
    this.#set({ refused: without(this.#now.refused, id), unclear: without(this.#now.unclear, id), added: without(this.#now.added, id) })
    this.#look()
    if (this.#now.open === id && !isLeft) {
      const close = this.#screen
      this.begin()
      close?.()
    }
    const [first] = made
    // One Undo takes all of them back together.
    if (first) this.#undoing.changed(`${countedIssues(made.length)} added`, [first.event], made.map((one) => one.id), isLeft ? 'Later edits are still in your draft.' : undefined)
  }

  /** Whether this change only comes along with something else that isn't saved, or with nothing that
      anybody wrote: where New issue was, and what a draft has beside its words. It is said by
      itself as soon as somebody has to decide about it alone. */
  readonly isBeside = ({ key, op, needsYou }: Pick<Unsaved, 'key' | 'op' | 'needsYou'>) => {
    const pref = prefOf(op)?.key
    if (pref === this.#openPref || pref === prefs.last) return !needsYou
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
    return pref !== undefined && (pref === this.#openPref || pref === prefs.last || (isDraftKey(pref) && draftPlace(pref).about === aboutNew(open)))
  }
}

const all = new WeakMap<Store, NewIssues>()

/** The one of this window. */
export function newIssuesOf(store: Store, quick = false): NewIssues {
  let its = all.get(store)
  if (!its) all.set(store, (its = new NewIssues(store, undefined, undefined, quick)))
  return its
}
