import { onClock } from '../parts/clock.ts'
import type { Basics } from '../wire/Basics.ts'
import type { Change } from '../wire/Change.ts'
import type { Changes } from '../wire/Changes.ts'
import type { Edit } from '../wire/Edit.ts'
import type { Field } from '../wire/Field.ts'
import type { HistoryLine } from '../wire/HistoryLine.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Op } from '../wire/Op.ts'
import type { Part } from '../wire/Part.ts'
import type { Reply } from '../wire/Reply.ts'
import type { RowsPage } from '../wire/RowsPage.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { kindOf, takesItsTime, type AnswerTo } from './calls.ts'
import { Lost, Refused, type Carrier } from './carrier.ts'
import { rowWith, same, viewWith } from './shown.ts'
import { words } from './words.ts'

// What every screen goes by. What the server said last is kept apart from what was changed
// here and isn't there yet. A screen always sees the first with the second on top. So no
// answer, however late, takes away what somebody has just typed, and nothing jumps back.

/** Whether Nonlinear answers.
    - `starting`: nothing is here yet. `problem` says why it takes long.
    - `away`: everything on the screen is as it was at `asOf`. It comes back by itself.
    - `over`: Nonlinear was started again, and this window's key is no good any more. */
export type Standing =
  | { is: 'starting'; problem?: string }
  | { is: 'here' }
  | { is: 'away'; asOf: number }
  | { is: 'over'; asOf: number; says: string }

export type Winner = 'mine' | 'theirs' | 'both'

/** A change that the server doesn't have.
    - `saving`: it is on its way.
    - `only_here`: it waits, because Nonlinear doesn't answer or has other data now.
    - `refused`: the server said no, and why.
    - `changed`: somebody else changed the field first. `both` has the two values. */
export interface Unsaved {
  key: number
  op: Op
  state: 'saving' | 'only_here' | 'refused' | 'changed'
  says: string
  both?: { about: string; field: Field; now: JsonValue; mine: JsonValue }
  /** Sends it once more, for what is there now. Nothing happens while it goes by itself. */
  again: () => void
  /** Lets it go. Not one that has been sent and may be done: wait for its answer. */
  drop: () => void
  /** Ends `changed`. A text that loses becomes a draft. `both` is for two texts only: what is
      there now, and mine below it, to be tidied up by hand. */
  answer: (which: Winner) => void
}

/** What an answer goes by: it is asked for again when one of these changes. */
export interface GoesBy {
  issues?: readonly string[]
  /** Any issue, also one that isn't known yet: such as for a list of what waits. */
  anyIssue?: boolean
  parts?: readonly Part[]
}

export interface Answered<T> {
  answer: T | undefined
  /** Why there is no answer, or none that is new. */
  problem: string | undefined
}

/** What somebody has written and not sent. `from` is what stood there when they began. */
export interface Draft {
  from: string
  text: string
}
export type DraftState = { state: 'saved' | 'saving' } | { state: 'only_here' | 'refused'; says: string }

export interface Drafts {
  drafts: Readonly<Record<string, Draft>>
  states: Readonly<Record<string, DraftState>>
}

export interface Place {
  id: string
  /** The status in which it was seen, and the one that it goes to. */
  from: number
  status: number
  /** The issue that it comes right below. `null`: at the top. */
  after: string | null
}
export type SharedBasics = Omit<Basics, 'prefs' | 'at'>

interface Tell {
  kept: (answer: JsonValue) => void
  broken: (why: Error) => void
}

interface Waiting {
  key: number
  /** Repeating a call under the same id never does it twice. */
  id: string
  op: Op
  /** What it changes. Of those that change the same thing, one goes after the other. */
  things: readonly string[]
  state: 'waiting' | 'sending' | 'said' | 'refused' | 'changed'
  /** It was sent, and nobody knows whether it was done. */
  unsure: boolean
  tries: number
  says: string
  now?: JsonValue
  field?: Field
  about?: string
  /** It isn't sent by itself any more, and why. */
  held?: string
  /** It shows on the screen until everything that this load brings is there. */
  untilLoad: number
  tell: Tell[]
}

interface Asked {
  op: Op
  answer: JsonValue | undefined
  problem: string | undefined
  /** What it goes by for each one who watches it. */
  watchers: Set<GoesBy>
  isOld: boolean
  /** The number of the last time that it was asked. */
  asked: number
  shown: Answered<JsonValue>
}

/** Where this window has got to in the history: enough to tell one database from another. */
type Landmark = Pick<HistoryLine, 'event' | 'at' | 'what'>

export interface Patience {
  /** How long an answer may take. */
  answer: number
  /** The server gives a sign of life every 15 seconds. After this long without one, the
      connection is taken for dead. */
  silence: number
  /** How long is waited between two tries: the first, and the longest. */
  first: number
  longest: number
  /** After this long without a letter, a draft is saved. */
  typing: number
}
const usual: Patience = { answer: 60_000, silence: 45_000, first: 250, longest: 2_000, typing: 500 }

const DAY = 24 * 60 * 60_000
/** As long as the server keeps a finished issue among the current ones. */
const LINGERS = 14 * DAY
/** The server gives so many rows by name at once. */
const AT_ONCE = 1_000
/** How often what changes without an event is looked at, such as when an agent was last heard. */
const REFRESH = 60_000
/** How many answers are kept that no screen shows any more. */
const KEPT = 30

const DRAFT = 'draft.'
const place = { program: 'window', folder: '/', worktree: null, session: null }

const isCurrent = ({ finished_at }: IssueRow, now: number) => finished_at === null || finished_at >= now - LINGERS

/** Where it stands in the list that the server gives: by team, then by number. */
function byTeamAndNumber(one: IssueRow, other: IssueRow): number {
  if (one.team !== other.team) return one.team < other.team ? -1 : 1
  return Number(one.id.slice(one.team.length + 1)) - Number(other.id.slice(other.team.length + 1))
}

const thing = (what: What) => JSON.stringify(what)
const prefThing = (key: string) => `pref ${key}`

function thingsOf(op: Op): string[] {
  if (typeof op === 'string') return []
  if ('edit' in op) return op.edit.map(({ what }) => thing(what))
  if ('owner' in op && typeof op.owner === 'object' && 'place' in op.owner) return [thing({ issue: op.owner.place.id })]
  const pref = prefOf(op)
  return pref ? [prefThing(pref.key)] : []
}

function prefOf(op: Op) {
  return typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'set_pref' in op.window
    ? op.window.set_pref
    : undefined
}

/** The issues whose rows are others once this is done. */
function issuesOf(op: Op): string[] {
  if (typeof op === 'string') return []
  if ('edit' in op) return op.edit.flatMap(({ what }) => ('issue' in what ? [what.issue] : []))
  if ('owner' in op && typeof op.owner === 'object' && 'place' in op.owner) return [op.owner.place.id]
  return []
}

/** Only an edit can be compared with what is there, field by field. */
function eachChange(op: Op, make: (change: Change, edit: Edit) => Change): Op {
  if (typeof op === 'string' || !('edit' in op)) return op
  return { edit: op.edit.map((edit) => ({ ...edit, changes: edit.changes.map((one) => make(one, edit)) })) }
}

/** Fields in which somebody writes sentences. A value of theirs is worth keeping. */
const typed: ReadonlySet<Field> = new Set<Field>(['title', 'description', 'goal', 'agreement', 'strengths', 'text', 'body'])

export class Store {
  readonly #carrier: Carrier
  readonly #patience: Patience
  readonly #listeners = new Set<() => void>()

  #standing: Standing = { is: 'starting' }
  #life: string | undefined
  /** The last event that this window has heard of. */
  #at = 0
  #landmark: Landmark | undefined
  #lastHeard = Date.now()

  /** What the server said. */
  #rows = new Map<string, IssueRow>()
  #basics: Basics | undefined
  readonly #asked = new Map<string, Asked>()

  /** What the server doesn't have, or what doesn't show yet that it has. */
  #waiting: Waiting[] = []
  readonly #draftsSeen = new Map<string, Drafts>()
  /** Drafts that are being typed right now. */
  readonly #typing = new Map<string, { value: JsonValue; timer: ReturnType<typeof setTimeout> }>()

  /** What has to be asked for anew. */
  #old = { all: false, basics: false, issues: new Set<string>() }
  #loads = 0
  #loading: Promise<boolean> | undefined

  /** What the screens see. */
  #shown = {
    rows: new Map<string, IssueRow>(),
    lists: new Map<string, readonly IssueRow[]>(),
    basics: undefined as SharedBasics | undefined,
    prefs: new Map<string, JsonValue>(),
    unsaved: [] as readonly Unsaved[],
  }

  #count = 0
  #refreshed = Date.now()
  #closed = false
  #stream: AbortController | undefined
  #wake: (() => void) | undefined
  readonly #ends: (() => void)[] = []

  /** The carrier comes from outside, and has to: the phone brings another one (stage 2), and so
      do the tests. */
  constructor(carrier: Carrier, patience: Partial<Patience> = {}) {
    this.#carrier = carrier
    this.#patience = { ...usual, ...patience }
  }

  // ---- Beginning and ending ----

  /** Loads everything and follows the changes from then on. Gives back what ends it. */
  readonly start = (): (() => void) => {
    this.#ends.push(onClock(this.#onClock))
    if (typeof document !== 'undefined') {
      const onSeen = () => {
        if (document.visibilityState === 'hidden') this.saveDrafts()
        else this.#onClock()
      }
      document.addEventListener('visibilitychange', onSeen)
      window.addEventListener('pagehide', this.saveDrafts)
      this.#ends.push(() => {
        document.removeEventListener('visibilitychange', onSeen)
        window.removeEventListener('pagehide', this.saveDrafts)
      })
    }
    this.#follow().catch((why: unknown) => {
      this.#set({ is: 'starting', problem: why instanceof Error ? why.message : words.away })
    })
    return this.close
  }

  readonly close = () => {
    // The last letters too.
    this.saveDrafts()
    this.#closed = true
    for (const end of this.#ends.splice(0)) end()
    this.#stream?.abort()
    this.#wake?.()
  }

  readonly subscribe = (tell: () => void): (() => void) => {
    this.#listeners.add(tell)
    return () => {
      this.#listeners.delete(tell)
    }
  }

  /** Asks now whether Nonlinear is back. */
  readonly tryNow = () => {
    this.#wake?.()
  }

  /** By the time on the clock, never by counting ticks: they come late in a hidden window, and
      not at all while the Mac sleeps. */
  readonly #onClock = () => {
    const now = Date.now()
    if (now - this.#lastHeard > this.#patience.silence) this.#stream?.abort()
    if (Math.abs(now - this.#refreshed) < REFRESH || this.#standing.is !== 'here') return
    this.#refreshed = now
    for (const row of this.#rows.values()) if (row.claim) this.#old.issues.add(row.id)
    for (const [id, row] of this.#rows) if (!isCurrent(row, now)) this.#rows.delete(id)
    this.#reloadSoon()
    this.#draw()
  }

  /** Follows the changes, and goes on trying when the connection breaks. */
  async #follow() {
    let tries = 0
    let asOf = this.#lastHeard
    while (!this.#closed && this.#standing.is !== 'over') {
      let wasHere = false
      const began = Date.now()
      try {
        if (this.#life === undefined) await this.#first()
        wasHere = await this.#listen()
      } catch (why) {
        if (why instanceof Refused && why.status === 401) {
          this.#isOver(why.message)
          return
        }
        if (this.#standing.is === 'starting' && why instanceof Error) {
          this.#set({ is: 'starting', problem: why.message })
        }
      }
      if (wasHere) {
        tries = 0
        asOf = this.#lastHeard
        // The first try comes at once, and nobody sees a break that is over by then.
        if (Math.abs(Date.now() - began) > this.#patience.first) continue
      } else if (this.#standing.is === 'here') {
        this.#isAway(asOf)
      }
      await this.#pause(Math.min(this.#patience.first * 2 ** tries, this.#patience.longest))
      tries += 1
    }
  }

  #pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const go = () => {
        clearTimeout(timer)
        this.#wake = undefined
        resolve()
      }
      const timer = setTimeout(go, ms)
      this.#wake = go
    })
  }

  /** Everything, for the first time. The changes are followed from the earlier of the two. */
  async #first() {
    const [basics, rows] = await Promise.all([
      this.#look({ window: 'basics' }),
      this.#look({ window: { rows: { current: { team: null } } } }),
    ])
    const [b, r] = [basics.ok as Basics, rows.ok as RowsPage]
    if (basics.life !== rows.life) throw new Lost(words.away)
    this.#basics = b
    this.#rows = new Map(r.rows.map((row) => [row.id, row]))
    this.#at = Math.min(b.at, r.at)
    await this.#mark()
    this.#life = basics.life ?? ''
    this.#draw()
  }

  /** Hears what changes until the connection breaks. Gives back whether all was well before. */
  async #listen(): Promise<boolean> {
    const stream = new AbortController()
    this.#stream = stream
    this.#lastHeard = Date.now()
    let isHere = false
    let wrong: unknown
    const catchUp = async (said: Reply) => {
      const changes = said.ok as unknown as Changes
      if (!isHere && said.life !== this.#life) await this.#anotherLife(said.life ?? '', changes)
      else this.#hear(changes)
      if (!(await this.#reload())) throw new Lost(words.away)
      if (isHere) return
      isHere = true
      this.#set({ is: 'here' })
      this.#send()
    }
    let last = Promise.resolve()
    await this.#carrier.changes(
      this.#at,
      (said) => {
        this.#lastHeard = Date.now()
        if (!said || stream.signal.aborted) return
        last = last
          .then(() => (stream.signal.aborted ? undefined : catchUp(said)))
          .catch((why: unknown) => {
            wrong ??= why
            stream.abort()
          })
      },
      stream.signal,
    ).catch((why: unknown) => {
      wrong ??= why
    })
    await last
    if (wrong instanceof Refused) throw wrong
    return isHere
  }

  /** Notes what changed. It is in no list that could get lost: it stays noted until it is here. */
  #hear({ at, issues, parts, too_many }: Changes) {
    this.#at = at
    if (too_many) this.#old.all = true
    for (const id of issues) this.#old.issues.add(id)
    if (parts.some((part) => basicParts.has(part))) this.#old.basics = true
    for (const asked of this.#asked.values()) {
      // What nobody looks at is forgotten with the next change: nobody says what it goes by.
      asked.isOld ||= too_many || asked.watchers.size === 0 || goesByOneOf(asked, issues) || goesByPart(asked, parts)
    }
  }

  /** The server was started again. Everything is loaded anew. What isn't saved is only sent if
      it works with the same data: `TST-14` can be another issue in an old backup. */
  async #anotherLife(life: string, { at }: Changes) {
    const isSame = at >= this.#at && (await this.#isStillThere())
    if (!isSame) {
      for (const one of this.#waiting) if (one.state !== 'said') this.#hold(one, words.otherData)
      this.#holdDrafts(words.otherData)
      this.#landmark = undefined
    }
    this.#life = life
    this.#at = at
    this.#old.all = true
    this.#old.basics = true
    for (const asked of this.#asked.values()) asked.isOld = true
  }

  async #isStillThere(): Promise<boolean> {
    const mark = this.#landmark
    if (!mark) return false
    const reply = await this.#look(newestBefore(mark.event + 1))
    const line = (reply.ok as unknown as HistoryLine[])[0]
    return line?.event === mark.event && line.at === mark.at && line.what === mark.what
  }

  async #mark() {
    const reply = await this.#look(newestBefore(this.#at + 1))
    const line = (reply.ok as unknown as HistoryLine[])[0]
    this.#landmark = line && { event: line.event, at: line.at, what: line.what }
  }

  // ---- Loading ----

  /** Loads what is old, one time after the other, so that no late answer comes over a newer
      one. Gives back whether all of it is here now. */
  #reload(): Promise<boolean> {
    this.#loading ??= this.#load()
    return this.#loading
  }

  /** The same, for whoever doesn't wait for it. */
  #reloadSoon() {
    this.#reload().catch(() => {
      this.#stream?.abort()
    })
  }

  async #load(): Promise<boolean> {
    // Not before the promise is where the others find it.
    await Promise.resolve()
    try {
      return await this.#loadAll()
    } finally {
      this.#loading = undefined
    }
  }

  async #loadAll(): Promise<boolean> {
    for (;;) {
      const asks = [...this.#asked.entries()].filter(([, one]) => one.isOld)
      for (const [key, one] of asks) if (one.watchers.size === 0) this.#asked.delete(key)
      const watched = asks.map(([, one]) => one).filter(({ watchers }) => watchers.size > 0)
      const { all, basics, issues } = this.#old
      if (!all && !basics && issues.size === 0 && watched.length === 0) return true
      if (this.#closed || this.#standing.is === 'over') return false
      this.#old = { all: false, basics: false, issues: new Set() }
      const number = ++this.#loads
      for (const one of watched) one.isOld = false
      const every = all || issues.size > AT_ONCE
      const names = [...issues]
      const rowsOf = every ? { current: { team: null } } : { these: names }
      try {
        const [page, named] = await Promise.all([
          every || names.length > 0 ? this.#look({ window: { rows: rowsOf } }) : undefined,
          basics || all ? this.#look({ window: 'basics' }) : undefined,
          ...watched.map((one) => this.#ask(one)),
          this.#mark(),
        ])
        if (page) this.#take(page.ok as unknown as RowsPage, every ? undefined : names)
        if (named) this.#basics = named.ok as unknown as Basics
      } catch (why) {
        // Nothing of it is forgotten.
        this.#old.all ||= all
        this.#old.basics ||= basics
        for (const id of issues) this.#old.issues.add(id)
        for (const one of watched) one.isOld = true
        // Whoever follows the changes finds out what is wrong, and tries again.
        this.#stream?.abort()
        if (why instanceof Refused && why.status === 401) this.#isOver(why.message)
        return false
      }
      this.#waiting = this.#waiting.filter((one) => one.state !== 'said' || one.untilLoad > number)
      for (const one of this.#waiting) if (one.untilLoad <= number) one.untilLoad = 0
      this.#draw()
    }
  }

  /** Puts rows in. An issue that went to another team comes under its new ID, so all that were
      asked for go first. */
  #take({ rows }: RowsPage, names: readonly string[] | undefined) {
    const now = Date.now()
    const next = new Map(names ? this.#rows : [])
    for (const id of names ?? []) next.delete(id)
    for (const row of rows) if (isCurrent(row, now)) next.set(row.id, row)
    this.#rows = next
  }

  /** Asks once, for something that changes nothing. */
  #look(op: Op): Promise<Reply> {
    return this.#once(op, newId())
  }

  /** Sends a call once, and gives up on an answer that doesn't come. */
  async #once(op: Op, id: string): Promise<Reply> {
    const until = new AbortController()
    const timer = takesItsTime(op)
      ? undefined
      : setTimeout(() => {
          until.abort()
        }, this.#patience.answer)
    try {
      return await this.#carrier.call({ request_id: id, place, op }, until.signal)
    } finally {
      clearTimeout(timer)
    }
  }

  // ---- What screens ask for ----

  /** Asks for something, and again whenever what it goes by changes. */
  readonly watch = (op: Op, goesBy: GoesBy): (() => void) => {
    const key = JSON.stringify(op)
    let asked = this.#asked.get(key)
    if (!asked) {
      asked = { op, answer: undefined, problem: undefined, watchers: new Set(), isOld: false, asked: 0, shown: nothingYet }
      this.#asked.set(key, asked)
      this.#askAlone(asked)
      const unseen = [...this.#asked].filter(([, one]) => one.watchers.size === 0 && one !== asked)
      for (const [old] of unseen.slice(0, Math.max(0, unseen.length - KEPT))) this.#asked.delete(old)
    }
    // A copy, because two who watch the same may go by the same object.
    const mine = { ...goesBy }
    const { watchers } = asked
    watchers.add(mine)
    return () => {
      watchers.delete(mine)
    }
  }

  #askAlone(asked: Asked) {
    this.#ask(asked).then(
      () => {
        this.#draw()
      },
      () => {
        // It is asked again with everything else, once Nonlinear answers.
        asked.isOld = true
        this.#stream?.abort()
      },
    )
  }

  async #ask(asked: Asked) {
    const number = (asked.asked = ++this.#count)
    try {
      const { ok } = await this.#look(asked.op)
      if (asked.asked !== number) return
      asked.answer = asked.answer !== undefined && same(asked.answer, ok) ? asked.answer : ok
      asked.problem = undefined
    } catch (why) {
      if (!(why instanceof Refused) || why.status === 401 || why.status === 503) throw why
      if (asked.asked !== number) return
      asked.answer = undefined
      asked.problem = why.message
    }
  }

  readonly answered = (op: Op): Answered<JsonValue> => this.#asked.get(JSON.stringify(op))?.shown ?? nothingYet

  /** Any call. What changes something goes in line, and comes back only when the server has it. */
  readonly call = <O extends Op>(op: O): Promise<AnswerTo<O>> => {
    const answer = kindOf(op) === 'changes' ? this.#change(op) : this.#direct(op)
    return answer as Promise<AnswerTo<O>>
  }

  async #direct(op: Op): Promise<JsonValue> {
    const { is } = this.#standing
    if (is === 'away' || is === 'starting') throw new Lost(words.away)
    if (is === 'over') throw new Lost(words.notInThisWindow)
    try {
      return (await this.#look(op)).ok
    } catch (why) {
      if (!(why instanceof Lost)) throw why
      if (kindOf(op) === 'once') throw new Lost(words.unsureOnce)
      try {
        return (await this.#look(op)).ok
      } catch (again) {
        throw again instanceof Lost ? new Lost(words.away) : again
      }
    }
  }

  readonly edit = (edits: Edit[]): Promise<number[]> => this.call({ edit: edits })

  readonly place = (to: Place): Promise<number[]> => this.call({ owner: { place: to } })

  readonly fetchFile: Carrier['file']['fetch'] = (sha, how) => this.#carrier.file.fetch(sha, how)
  readonly sendFile: Carrier['file']['send'] = (file, how) => this.#carrier.file.send(file, how)

  // ---- Changes on their way ----

  #change(op: Op): Promise<JsonValue> {
    return new Promise((kept, broken) => {
      const things = thingsOf(op)
      const pref = prefOf(op)
      const tell: Tell[] = [{ kept, broken }]
      if (pref) {
        // Of a choice, only the last one counts. One that failed before has a newer one now.
        const isPassed = (one: Waiting) =>
          one.things.includes(prefThing(pref.key)) && one.state !== 'said' && one.state !== 'sending' && !one.unsure
        tell.push(...this.#waiting.filter(isPassed).flatMap((one) => one.tell))
        this.#waiting = this.#waiting.filter((one) => !isPassed(one))
      }
      const one: Waiting = {
        key: ++this.#count,
        id: newId(),
        op,
        things,
        state: 'waiting',
        unsure: false,
        tries: 0,
        says: words.saving,
        untilLoad: 0,
        tell,
      }
      if (this.#standing.is === 'over') this.#hold(one, words.over)
      this.#waiting.push(one)
      this.#draw()
      this.#send()
    })
  }

  /** Sends whatever can go. */
  #send() {
    if (this.#standing.is !== 'here' || this.#closed) return
    const busy = new Set<string>()
    for (const one of this.#waiting) {
      if (!isOnItsWay(one)) continue
      const isFree = one.state === 'waiting' && !one.things.some((what) => busy.has(what))
      for (const what of one.things) busy.add(what)
      if (isFree) this.#sendOne(one)
    }
  }

  #sendOne(one: Waiting) {
    one.state = 'sending'
    this.#once(one.op, one.id).then(
      ({ ok }) => {
        this.#isKept(one, ok)
      },
      (why: unknown) => {
        if (why instanceof Refused && why.status === 401) this.#isOver(why.message)
        else if (why instanceof Refused && why.status !== 503) this.#isRefused(one, why)
        else this.#isUnknown(one)
      },
    )
  }

  #isKept(one: Waiting, answer: JsonValue) {
    one.state = 'said'
    delete one.held
    if (one.things.length > 0) this.#untilItShows(one)
    else this.#waiting = this.#waiting.filter((other) => other !== one)
    for (const { kept } of one.tell.splice(0)) kept(answer)
    this.#draw()
    this.#send()
  }

  /** It stays on the screen until what the server says about it now is here. */
  #untilItShows(one: Waiting) {
    one.untilLoad = this.#loads + 1
    for (const id of issuesOf(one.op)) this.#old.issues.add(id)
    this.#old.basics ||= one.things.length > issuesOf(one.op).length
    for (const asked of this.#asked.values()) {
      const isNamed = goesByOneOf(asked, issuesOf(one.op))
      // Which issue a comment is on isn't known here.
      const isPerhaps = typeof asked.op === 'object' && 'view' in asked.op && issuesOf(one.op).length === 0
      if (isNamed || isPerhaps) asked.isOld = true
    }
    this.#reloadSoon()
  }

  /** The answer got lost. It goes again as the same request, once there is somebody to ask. */
  #isUnknown(one: Waiting) {
    if (one.state !== 'sending') return
    one.state = 'waiting'
    one.unsure = true
    this.#draw()
    // If all is well besides, nobody else would send it.
    setTimeout(() => {
      this.#send()
    }, Math.min(this.#patience.first * 2 ** one.tries++, this.#patience.longest))
  }

  #isRefused(one: Waiting, why: Refused) {
    const { field, now, what } = (why.detail ?? {}) as { field?: Field; now?: JsonValue; what?: string }
    const isChanged = why.status === 409 && field !== undefined && now !== undefined
    one.state = isChanged ? 'changed' : 'refused'
    one.says = why.message
    one.unsure = false
    if (isChanged) Object.assign(one, { field, now, about: what ?? '' })
    // Whoever typed on wants the last value and not this one. What the next one expects to find
    // is then what this one found.
    const isPassed = this.#passOn(one)
    this.#untilItShows(one)
    for (const { broken } of one.tell.splice(0)) broken(why)
    if (isPassed) this.#waiting = this.#waiting.filter((other) => other !== one)
    this.#draw()
    this.#send()
  }

  /** Gives what an edit expected to find to those that were made on top of it. Gives back
      whether they change all that it wanted to change. */
  #passOn(one: Waiting): boolean {
    if (typeof one.op === 'string' || !('edit' in one.op)) return false
    const later = this.#waiting.filter((other) => other.key > one.key && other.state === 'waiting' && !other.unsure)
    let isPassed = true
    for (const { what, changes } of one.op.edit) {
      for (const { field, from, to } of changes) {
        let isTaken = false
        for (const other of later) {
          if (isTaken) break
          const op = eachChange(other.op, (change, edit) =>
            change.field === field && same(edit.what, what) && same(change.from, to) ? { ...change, from } : change,
          )
          isTaken = !same(op, other.op)
          other.op = op
        }
        isPassed &&= isTaken
      }
    }
    return isPassed
  }

  #hold(one: Waiting, says: string) {
    if (one.state !== 'waiting' && one.state !== 'sending') return
    one.held = one.unsure || one.state === 'sending' ? (says === words.over ? words.overUnsure : says) : says
    one.state = 'waiting'
    for (const { broken } of one.tell.splice(0)) broken(new Lost(one.held))
  }

  /** What there is now of each field that an edit changes, as far as this window knows it. */
  #asThereNow(op: Op): Op {
    return eachChange(op, (change, { what }) => {
      const row = 'issue' in what ? this.#rows.get(what.issue) : undefined
      const has = row as unknown as Partial<Record<Field, JsonValue>> | undefined
      return has && change.field in has && change.field !== 'labels' && change.field !== 'owners'
        ? { ...change, from: has[change.field] ?? null }
        : change
    })
  }

  #again(one: Waiting, op: Op) {
    // One that is on its way goes by itself, and always as the same request. A new one could do
    // it twice.
    if (isOnItsWay(one) || this.#standing.is === 'over' || !this.#waiting.includes(one)) return
    this.#waiting = this.#waiting.filter((other) => other !== one)
    this.#change(op).catch(() => {
      // It is in the list again, with the new reason.
    })
  }

  #drop(one: Waiting) {
    // One that may have been done can't be taken back by forgetting it.
    if (one.state === 'said' || (isOnItsWay(one) && (one.state === 'sending' || one.unsure))) return
    this.#waiting = this.#waiting.filter((other) => other !== one)
    for (const { broken } of one.tell.splice(0)) broken(new Lost(words.letGo))
    this.#draw()
    this.#send()
  }

  #answer(one: Waiting, which: Winner) {
    if (one.state !== 'changed') return
    const { field, now = null } = one
    const there = field !== undefined && typed.has(field) && typeof now === 'string' ? now : undefined
    let mine: { what: What; to: JsonValue } | undefined
    const op = eachChange(one.op, (change, { what }) => {
      if (mine || change.field !== field) return change
      mine = { what, to: change.to }
      const isBoth = which === 'both' && there !== undefined && typeof change.to === 'string'
      return { ...change, from: now, to: isBoth ? bothTexts(there, change.to as string, change.field) : change.to }
    })
    // Two that aren't texts can't be put into one. Then nothing is decided.
    if (which === 'both' && (there === undefined || typeof mine?.to !== 'string')) return
    if (which !== 'theirs') {
      this.#again(one, op)
      return
    }
    if (mine && field && typed.has(field) && typeof mine.to === 'string' && 'issue' in mine.what) {
      this.write(mine.what.issue, field, { from: typeof now === 'string' ? now : '', text: mine.to })
    }
    this.#drop(one)
  }

  // ---- Choices and drafts ----

  readonly setPref = (key: string, value: JsonValue) => {
    this.#change({ window: { set_pref: { key, value } } }).catch(() => {
      // It is in the list of what isn't saved, with the reason.
    })
  }

  readonly pref = (key: string): JsonValue | undefined => this.#shown.prefs.get(key)

  /** Keeps a draft from its first letter on. `null` puts it away. */
  readonly write = (about: string, name: string, draft: Draft | null) => {
    const key = `${DRAFT}${about}.${name}`
    clearTimeout(this.#typing.get(key)?.timer)
    const timer = setTimeout(() => {
      this.#saveDraft(key)
    }, this.#patience.typing)
    this.#typing.set(key, { value: draft && { from: draft.from, text: draft.text }, timer })
    this.#draw()
  }

  /** Saves at once what is still being typed. */
  readonly saveDrafts = () => {
    for (const key of [...this.#typing.keys()]) this.#saveDraft(key)
  }

  #saveDraft(key: string) {
    const typing = this.#typing.get(key)
    if (!typing) return
    clearTimeout(typing.timer)
    this.#typing.delete(key)
    this.setPref(key, typing.value)
  }

  #holdDrafts(says: string) {
    for (const key of [...this.#typing.keys()]) this.#saveDraft(key)
    for (const one of this.#waiting) this.#hold(one, says)
  }

  /** The drafts of one thing. The same object as long as they say the same. */
  readonly drafts = (about: string): Drafts => {
    const now = this.#draftsNow(about)
    const before = this.#draftsSeen.get(about)
    if (before && same(before, now)) return before
    this.#draftsSeen.delete(about)
    this.#draftsSeen.set(about, now)
    for (const old of [...this.#draftsSeen.keys()].slice(0, -KEPT)) this.#draftsSeen.delete(old)
    return now
  }

  #draftsNow(about: string): Drafts {
    const start = `${DRAFT}${about}.`
    const drafts: Record<string, Draft> = {}
    const states: Record<string, DraftState> = {}
    for (const [key, value] of this.#shown.prefs) {
      if (!key.startsWith(start)) continue
      const name = key.slice(start.length)
      if (!isDraft(value)) continue
      drafts[name] = value
      states[name] = this.#draftState(key)
    }
    return { drafts, states }
  }

  #draftState(key: string): DraftState {
    const one = this.#waiting.findLast(({ things }) => things.includes(prefThing(key)))
    if (this.#typing.has(key) || (one && one.state !== 'said')) {
      const { state, says } = one ? this.#stateOf(one) : { state: 'saving' as const, says: '' }
      if (state === 'refused' || state === 'changed') return { state: 'refused', says }
      if (state === 'only_here') return { state, says }
      return this.#standing.is === 'here' ? { state: 'saving' } : { state: 'only_here', says: words.onlyHere }
    }
    return { state: 'saved' }
  }

  // ---- What the screens see ----

  readonly standing = (): Standing => this.#standing
  readonly rows = (team?: string): readonly IssueRow[] => {
    const key = team ?? ''
    const known = this.#shown.lists.get(key)
    if (known) return known
    const list = [...this.#shown.rows.values()]
      .filter((row) => team === undefined || row.team === team)
      .sort(byTeamAndNumber)
    this.#shown.lists.set(key, list)
    return list
  }
  readonly row = (id: string): IssueRow | undefined => this.#shown.rows.get(id)
  readonly basics = (): SharedBasics | undefined => this.#shown.basics
  readonly unsaved = (): readonly Unsaved[] => this.#shown.unsaved

  /** Whether closing the window now would lose something, also a letter that was just typed. */
  readonly hasUnsaved = (): boolean => this.#typing.size > 0 || this.#waiting.some(({ state }) => state !== 'said')

  /** Why nothing can be changed now. */
  readonly notNow = (): string | undefined => {
    switch (this.#standing.is) {
      case 'starting':
        return words.notYet
      case 'away':
        return words.notWhileAway
      case 'over':
        return words.notInThisWindow
      case 'here': {
        const copy = this.#basics?.copy
        return typeof copy === 'object' && 'backup' in copy ? words.notInABackup : undefined
      }
    }
  }

  #set(standing: Standing) {
    this.#standing = standing
    this.#draw()
  }

  #isAway(asOf: number) {
    // What was refused shows no longer: nobody comes who could say what is there instead.
    for (const one of this.#waiting) if (one.state !== 'said') one.untilLoad = 0
    this.#set({ is: 'away', asOf })
  }

  #isOver(says: string) {
    if (this.#standing.is === 'over') return
    this.#standing = { is: 'over', asOf: this.#lastHeard, says }
    this.#holdDrafts(words.over)
    this.#stream?.abort()
    this.#wake?.()
    this.#draw()
  }

  #stateOf(one: Waiting): Pick<Unsaved, 'state' | 'says'> {
    if (one.state === 'refused' || one.state === 'changed') return { state: one.state, says: one.says }
    if (one.held !== undefined) return { state: 'only_here', says: one.held }
    return this.#standing.is === 'here'
      ? { state: 'saving', says: words.saving }
      : { state: 'only_here', says: words.onlyHere }
  }

  /** Whether a change is on the screen: until it shows what the server has, or doesn't have. */
  #isOnTop(one: Waiting): boolean {
    if (one.state !== 'refused' && one.state !== 'changed') return true
    // The text in a field stays there, whatever becomes of it.
    return one.untilLoad > 0 || prefOf(one.op)?.key.startsWith(DRAFT) === true
  }

  /** Works out what the screens see, and tells them. What says the same stays the same object,
      so only what changed is drawn again. */
  #draw() {
    const before = this.#shown
    const now = Date.now()
    const basics = this.#basics
    const onTop = this.#waiting.filter((one) => this.#isOnTop(one))
    const rows = new Map(this.#rows)
    if (basics) {
      for (const { op } of onTop) {
        for (const id of issuesOf(op)) {
          const row = rows.get(id)
          if (row) rows.set(id, rowWith(row, op, rows, basics, now))
        }
      }
    }
    let isSame = rows.size === before.rows.size
    for (const [id, row] of rows) {
      const old = before.rows.get(id)
      if (old === row) continue
      if (old && same(old, row)) rows.set(id, old)
      else isSame = false
    }
    const prefs = new Map<string, JsonValue>()
    for (const [key, value] of Object.entries(basics?.prefs ?? {})) prefs.set(key, value)
    for (const { op } of onTop) {
      const pref = prefOf(op)
      if (pref) prefs.set(pref.key, pref.value)
    }
    for (const [key, { value }] of this.#typing) prefs.set(key, value)
    for (const [key, value] of prefs) {
      const old = before.prefs.get(key)
      if (old !== undefined && same(old, value)) prefs.set(key, old)
    }
    let shared: SharedBasics | undefined
    if (basics) {
      const { teams, projects, labels, crew, copy } = basics
      shared = { teams, projects, labels, crew, copy }
      if (before.basics && same(before.basics, shared)) shared = before.basics
    }
    for (const asked of this.#asked.values()) {
      const { op, answer, problem } = asked
      let seen = answer
      if (basics && answer != null && typeof op === 'object' && 'view' in op) {
        for (const { op: change } of onTop) seen = viewWith(seen as unknown as IssueView, change, basics, now)
        if (asked.shown.answer !== undefined && same(asked.shown.answer, seen)) seen = asked.shown.answer
      }
      if (asked.shown.answer !== seen || asked.shown.problem !== problem) {
        asked.shown = { answer: seen, problem }
      }
    }
    const unsaved = this.#waiting
      .filter(({ state, op }) => state !== 'said' && !(prefOf(op)?.key.startsWith(DRAFT) === true && state !== 'refused' && this.#standing.is === 'here'))
      .map((one) => this.#asUnsaved(one))
    this.#shown = {
      rows: isSame ? before.rows : rows,
      lists: isSame ? before.lists : new Map<string, readonly IssueRow[]>(),
      basics: shared,
      prefs,
      unsaved: unsaved.length === before.unsaved.length && unsaved.every((one, i) => saysTheSame(one, before.unsaved[i])) ? before.unsaved : unsaved,
    }
    for (const tell of [...this.#listeners]) tell()
  }

  #asUnsaved(one: Waiting): Unsaved {
    const { key, op, field, now = null, about = '' } = one
    let mine: JsonValue = null
    eachChange(op, (change) => {
      if (change.field === field) mine = change.to
      return change
    })
    return {
      key,
      op,
      ...this.#stateOf(one),
      ...(one.state === 'changed' && field && { both: { about, field, now, mine } }),
      again: () => {
        this.#again(one, this.#asThereNow(one.op))
      },
      drop: () => {
        this.#drop(one)
      },
      answer: (which) => {
        this.#answer(one, which)
      },
    }
  }
}

/** It is sent by itself, now or as soon as Nonlinear answers. */
const isOnItsWay = ({ state, held }: Waiting) => state === 'sending' || (state === 'waiting' && held === undefined)

const goesByOneOf = ({ watchers }: Asked, issues: readonly string[]) =>
  issues.length > 0 && [...watchers].some(({ anyIssue, issues: by }) => anyIssue === true || by?.some((id) => issues.includes(id)))
const goesByPart = ({ watchers }: Asked, parts: readonly Part[]) =>
  [...watchers].some(({ parts: by }) => by?.some((part) => parts.includes(part)))

/** One below the other. Those of one line stay one line. */
function bothTexts(there: string, mine: string, field: Field): string {
  return field === 'title' ? `${there} ${mine}` : `${there.trimEnd()}\n\n${mine}`
}

const nothingYet: Answered<JsonValue> = { answer: undefined, problem: undefined }
const basicParts: ReadonlySet<Part> = new Set<Part>(['teams', 'projects', 'labels', 'crew', 'prefs'])

const newestBefore = (before: number): Op => ({ window: { history: { issue: null, before, limit: 1 } } })

function isDraft(value: JsonValue | undefined): value is { from: string; text: string } {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value['text'] === 'string'
}

function saysTheSame(one: Unsaved, other: Unsaved | undefined): boolean {
  return one.key === other?.key && one.state === other.state && one.says === other.says && same(one.op, other.op)
}

/** A random name for a request. */
function newId(): string {
  return crypto.randomUUID()
}
