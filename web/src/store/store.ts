import { onClock } from '../parts/clock.ts'
import { draftFrom, leftOf, type DraftKind } from '../parts/drafts.ts'
import { CODE_QUOTES_DRAFT, quotesIn } from '../parts/side-tabs/code-quote.ts'
import type { Basics } from '../wire/Basics.ts'
import type { Change } from '../wire/Change.ts'
import type { Changes } from '../wire/Changes.ts'
import type { ChatNews } from '../wire/ChatNews.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { DraftView } from '../wire/DraftView.ts'
import type { Edit } from '../wire/Edit.ts'
import type { Field } from '../wire/Field.ts'
import type { Had } from '../wire/Had.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { MovedToTeam } from '../wire/MovedToTeam.ts'
import type { Newest } from '../wire/Newest.ts'
import type { Op } from '../wire/Op.ts'
import type { Part } from '../wire/Part.ts'
import type { Reply } from '../wire/Reply.ts'
import type { RoomPage } from '../wire/RoomPage.ts'
import type { RowsPage } from '../wire/RowsPage.ts'
import type { SaidId } from '../wire/SaidId.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { asksOthers, callName, changeName, dialogFor, kindOf, takesMinutes, type AnswerTo, type Look } from './calls.ts'
import { Lost, Refused, type Carrier } from './carrier.ts'
import { Line, type Before, type Unsaved } from './line.ts'
import { asDraft, bothTexts, changesOf, linesShown, DRAFT, draftAbout, draftPlace, draftsOf, isDraftKept, isDraftKey, isForFolder, isKeptIn, issuesOf, keeps, moreOf, prefOf, savedForm, statusSeen, textOf } from './ops.ts'
import { Turns } from './turns.ts'
import { byTeamAndNumber, isView, nothingSeen, see, viewSeen, type OnTop, type Seen, type SharedBasics, type There } from './seen.ts'
import { plain, same, thingOf } from './shown.ts'
import { words } from './words.ts'

export type { Unsaved, Winner } from './line.ts'
export type { SharedBasics } from './seen.ts'

// What every screen goes by. It loads everything once and follows the changes from then on.
// What the server said is kept apart from what was changed here and isn't there yet, which
// waits in `Line`. A screen always sees the first with the second on top, which `see` puts
// together. So no answer, however late, takes away what somebody has just typed.

/** Whether Nonlinear answers.
    - `starting`: nothing is here yet. `problem` says why it takes long.
    - `away`: everything on the screen is as it was at `asOf`. It comes back by itself. `says`
      is there if the server gave a reason.
    - `over`: Nonlinear was started again, and this window's key is no good any more. */
export type Standing =
  | { is: 'starting'; problem?: string }
  | { is: 'here' }
  | { is: 'away'; asOf: number; says?: string }
  | { is: 'over'; asOf: number; says: string }

/** What a window says when the app asks whether it may go.
    - `done`: nothing in it is unsaved.
    - `saving`: something is on its way. Ask again.
    - `needs_you`: something wasn't saved, or can't be saved now. The window stays. */
export type Leaving = 'done' | 'saving' | 'needs_you'

interface AllGoesBy {
  issues: readonly string[]
  /** Any issue, also one that isn't known yet: such as for a list of what waits. */
  anyIssue: boolean
  team: string
  parts: readonly Part[]
  /** For a page of what was finished longer than 14 days ago: any issue that was finished in that
      time and isn't among `issues`. It can come out of the trash, or get back the time that it
      had. `since` belongs to it and `before` doesn't. `null`: without an end on that side. */
  finished: { since: number | null; before: number | null }
  /** For a part of a room: the messages in its answer, if one of them looks different. */
  said: boolean
}
/** What an answer goes by: it is asked for again when one of these changes. At least one of
    them has to be said, or it would never be asked again. */
export type GoesBy = Partial<AllGoesBy> & (Pick<AllGoesBy, 'issues'> | Pick<AllGoesBy, 'anyIssue'> | Pick<AllGoesBy, 'parts'>)

export interface Answered<T> {
  answer: T | undefined
  /** Which data was read, as in whichData(). A fault can leave an earlier answer here. */
  data?: number
  /** The newest event that the data had when this was answered. Two answers with the same
      number are of one moment. */
  at?: number
  /** Why the last look failed. A temporary fault leaves the previous answer in place. */
  problem: string | undefined
  /** There is no such thing, or not any more. */
  isGone: boolean
  goneIssue?: string
}
const nothingYet: Answered<JsonValue> = { answer: undefined, problem: undefined, isGone: false }

/** What somebody has written and not sent. `from` is what stood there when they began: the
    store notes it at the first letter. */
export interface Draft {
  from: string
  text: string
  /** When it was chosen, for what is picked and not written. Of two choices for one thing the
      newer one stays. Two texts go below each other, so that no words are lost. */
  chosen?: number
}
/** What somebody who hears of a change wants to know of it. Nothing: this one is of no interest.
    `sent`: as soon as it is on its way, with the first answer. `saved`: once the server has it,
    also if that takes a "Save it again" long after, with its answer.

    `how`: `again` is a change that somebody sends once more: whoever sent it has heard a no, and
    only `sent` is called for this try, because `saved` stays with the change. `taken along` is
    one from before the owner went back to a backup, and somebody saves it here now: whoever sent it
    then never hears of that. */
export type Hears = (op: Op, how: 'first' | 'again' | 'taken along') => { sent: (answer: Promise<unknown>) => void; saved: (answer: JsonValue | undefined, undoEvent?: number) => void } | undefined

/** What comes once the server has some edits, whenever that is: also after a no and "Save it
    again", and after an answer to the question what counts. `events` is empty if nothing was
    changed, or if nobody can say any more. `saved` is what was saved in the end. */
export type SavedEdits = (events: readonly number[], saved: readonly Edit[]) => void

/** A change that a screen keeps by itself until it can be sent, or since it was refused. */
export type Beside = Pick<Unsaved, 'op' | 'state' | 'says' | 'needsYou' | 'canDrop' | 'mayBeDone' | 'again' | 'drop'> & { canAgain?: boolean }
/** A text of the owner's that the window put away, because they chose to keep what somebody
    else wrote into the field. */
export interface PutAway {
  what: What
  field: Field
  text: string
  /** Puts it back into the field, still written over what was shown. If something else was
      written there meanwhile, it comes below that. */
  undo: () => void
}
export type DraftState = { state: 'saved' | 'saving' } | { state: 'only_here' | 'refused'; says: string }
/** One of all drafts, for a list of them. */
export interface DraftLine extends Draft {
  about: string
  name: string
  /** When the server got it last. `null`: it doesn't have it yet. */
  at: number | null
}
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
  /** Who had it when it was seen. The server asks before a claim ends that nobody was shown. */
  had: Had | null
}

interface Asked {
  op: Op
  said: Answered<JsonValue>
  /** What it goes by for each one who watches it. */
  watchers: Set<GoesBy>
  isOld: boolean
  /** The number of the last time that it was asked. */
  asked: number
  tries: number
  retry?: ReturnType<typeof setTimeout>
  /** One for which the server asks others: it is on its way, and once more after that. */
  underWay?: Promise<void>
  next?: Promise<void>
  /** Nobody waits for it any more. */
  end?: () => void
  seen: Answered<JsonValue>
  /** What `seen` was made of. To compare long texts with every letter that somebody types
      would take too long. */
  madeOf: Pick<There, 'basics' | 'onTop'> & { said: Answered<JsonValue> }
}
const nothingMade = { basics: undefined, onTop: [], said: nothingYet }

/** Where this window has got to in the history: enough to tell one database from another. */

export interface Patience {
  /** How long an answer may take. */
  answer: number
  /** The same if the server asks others for it, and a screen goes on watching. For a list of repositories it asks GitHub ten
      times, and each of those can take 20 seconds. */
  others: number
  /** The server gives a sign of life every 15 seconds. After this long without one, the
      connection is taken for dead. */
  silence: number
  /** How long is waited between two tries: the first, and the longest. */
  first: number
  longest: number
  /** After this long without a letter, a draft is saved. */
  typing: number
  /** After this long without an answer, the window says of a change that it isn't taken yet. */
  slow: number
}
const usual: Patience = { answer: 60_000, others: 5 * 60_000, silence: 45_000, first: 250, longest: 2_000, typing: 500, slow: 5_000 }

/** As long as the server keeps a finished issue among the current ones. */
const LINGERS = 14 * 24 * 60 * 60_000
/** The server gives so many rows by name at once. */
const AT_ONCE = 1_000
/** How often what changes without an event is looked at, such as when an agent was last heard. */
const REFRESH = 60_000
/** A page that is left has no stream any more when it hears of that. On a slow Mac this takes a
    while. In so short a time nobody goes back to a backup. */
const A_MOMENT = 5_000
/** How many answers are kept that no screen shows any more. */
const KEPT = 30
/** And how many halves of a draft, one for each pause of whoever writes. */
const KEPT_HALVES = 20

const place = { program: 'window', folder: '/', worktree: null, session: null }

// Field covers other things too. Leaving those out makes a new field need a place here.
type IssueField = Exclude<Field,
  | 'cycles' | 'estimates' | 'reviewers' | 'name' | 'goal' | 'color' | 'lead' | 'health' | 'agreement' | 'orchestrator'
  | 'orchestrator_face' | 'orchestrator_model' | 'orchestrator_tuning'
  | 'shown_name' | 'state' | 'waits_for' | 'proof_rules' | 'who_checks' | 'repos' | 'related_by_name' | 'hidden' | 'position'
  | 'group' | 'pick_one' | 'portrait' | 'family' | 'strengths' | 'account' | 'teams' | 'text'
  | 'checked_by' | 'check_again_on' | 'body' | 'picked' | 'look' | 'links'
>

/** A question goes by the issue's page. A row may be gone two weeks after it was finished.
    Only the row has the order and the flag. */
const issueValues = {
  title: (view) => view.title,
  description: (view) => view.description,
  type: (view) => view.type,
  area: (view) => view.area,
  status: (view, row, basics) => {
    const status = basics?.teams.find(({ prefix }) => prefix === view.team)
      ?.statuses.find(({ name }) => name === view.status)?.id ?? row?.status
    return status === undefined ? undefined : statusSeen(status, view.claim)
  },
  priority: (view) => view.priority,
  cycle: (view) => view.cycle ?? null,
  estimate: (view) => view.estimate,
  own: (view) => Object.fromEntries(Object.entries(view.fields ?? {}).map(([id, item]) => [id, item.value])),
  starts_on: (view) => view.starts_on,
  due_on: (view) => view.due_on,
  project: (view) => view.project,
  milestone: (view) => view.milestone?.id ?? null,
  parent: (view) => view.parent,
  proof_level: (view) => view.own_proof_level,
  touches: (view) => view.touches,
  owners: (view) => view.owners,
  labels: (view) => view.labels,
  done_means: (view) => linesShown(view.done_means),
  order: (_, row) => row?.order,
  flagged: (_, row) => row?.flags.includes('flagged'),
  not_stuck: (view) => view.stuck,
} satisfies Record<IssueField, (view: IssueView, row: IssueRow | undefined, basics: Basics | undefined) => JsonValue | undefined>

export class Store {
  readonly #carrier: Carrier
  readonly #patience: Patience
  #line: Line
  #keys = 0
  readonly #before: Before[] = []
  /** Until the new board is visible, letters still belong to the old one. */
  #previous: Line | undefined
  readonly #listeners = new Set<() => void>()

  #standing: Standing = { is: 'starting' }
  /** The stream runs, and the server has the same data as before. Only then is anything sent. */
  #isSure = false
  /** When that was so last. */
  #sureUntil = -Infinity
  #life: string | undefined
  /** The last event that this window has heard of. */
  #at = 0
  /** The newest event that any answer of this server has named: all that the window shows is
      from up to there. By it the window knows the same data again after a new start. */
  #newest: Newest | undefined
  /** The ID that an issue has now, by each one that it had before, as far as this window was
      told. What somebody writes for an issue is kept under the ID that it has now. */
  #renamed = new Map<string, string>()
  /** How often the server came back with other data than this window knew. */
  #otherData = 0
  /** What this window sent as the draft of a key, the last ones. */
  readonly #wrote = new Map<string, readonly string[]>()
  /** Drafts under an old ID whose words this window took along to the ID of now, by their key:
      all that they were. Under the old one the server can still get, or give, an earlier half.
      `isOver`: this window has sent or thrown away what became of them. */
  readonly #tookAlong = new Map<string, { texts: ReadonlySet<string>; isOver: boolean }>()
  /** File drafts still waiting for both copies to be confirmed. */
  readonly #continued = new Map<string, { to: string; text: string; expected: string | null }>()
  /** Files that are on their way to the server. */
  #files = 0
  /** What isn't saved and isn't in the line, by numbers that no call of the line has. */
  readonly #beside = new Map<number, Unsaved>()
  #besides = 0
  /** How many of those were refused so far. */
  #noesBeside = 0
  /** IDs that an issue had, of which the window has to hear anew what the issue is called
      now, each with the number of the last time that it asked. */
  readonly #unnamed = new Map<string, number>()
  #namings = 0
  /** Counts what the window asks and what it hears about the ID of an issue, in the order in
      which that happens. */
  #moments = 0
  /** When the window last heard what the issue of an ID is called, by that ID. */
  readonly #namedAt = new Map<string, number>()
  /** Nothing that was asked before this says what an issue is called: the data was another. */
  #namesSince = 0
  /** Moves that were sent and have no answer yet, by their request. One that is sent again is
      answered as it was the first time, whenever that was. */
  readonly #moves = new Set<string>()
  #lastHeard = Date.now()
  #lastBeat = performance.now()
  /** Why the server couldn't give something, in its own words. */
  #trouble: string | undefined

  /** What the server said. */
  #rows = new Map<string, IssueRow>()
  #basics: Basics | undefined
  #draftsSaid: readonly DraftView[] = []
  readonly #asked = new Map<string, Asked>()
  #asks = 0
  /** The turns of what the server asks others for: what screens watch, and what somebody asks
      once. A window has six connections to the server (see `incognito` in the app's windows.rs).
      One is for its news, and what is typed and loaded needs the rest. */
  readonly #watched = new Turns(1)
  readonly #called = new Turns(2)
  /** Drafts that are being typed right now. */
  readonly #typing = new Map<string, { value: JsonValue; timer: ReturnType<typeof setTimeout> }>()
  /** The last words typed here, by draft, since the field was
      last sent, or a question about it answered. Only those are sent when the field is left: a
      draft of yesterday isn't saved because somebody clicked through its field. */
  readonly #typedHere = new Map<string, Draft>()
  /** One text per window and page, including when the editor is opened again. */
  readonly pageDraft = `text-${crypto.randomUUID()}`
  /** The same for what is suggested for a page. It has a name of its own, so nothing that saves the
      page ever sends it. */
  readonly pageSuggestion = `suggest-${crypto.randomUUID()}`
  readonly #pageWrites = new Map<number, { flush: boolean }>()
  /** What a draft of a field stood over right after its edit was saved: `#fieldSaved` sees to that. */
  readonly #wentOn = new Map<string, string>()
  /** Which draft a text was sent from, by what it is about and the text itself, if the draft has
      another name than the field: an edit names only the field. */
  readonly #sentFrom = new Map<string, string>()
  /** Different pairs of titles can join to the same text. Keep the two parts
      until somebody writes again, so "Keep theirs" settles only that pair. */
  readonly #joined = new Map<string, { text: string; mine: string; theirs: string }>()
  /** The text that this window believes the server keeps as a draft, for each draft that it
      is writing itself: what its own text was written over, moved on with each of its own
      saves. A draft says that when it is saved, so that it never goes over what another window
      wrote meanwhile. Without an entry it is what the server said last. Not the newest text
      that the window has heard of: it may show its own on top of that. */
  readonly #over = new Map<string, string | null>()
  /** Drafts of which a refusal said what is there, each with the number of the load that was the
      last one then. What that load or an earlier one says of them is older. */
  readonly #toldSince = new Map<string, number>()
  /** Who hears of a text that was put away, and those that nobody has heard of yet. */
  readonly #hearers = new Set<(one: PutAway) => void>()
  #unheard: PutAway[] = []

  /** What has to be asked for anew. Of the drafts all, or those with these names: a draft
      can be as long as a description, and somebody may have many. */
  #old = { all: false, rows: false, basics: false, drafts: false, parts: false, named: new Set<string>(), issues: new Set<string>() }
  #loads = 0
  #loading: Promise<boolean> | undefined
  #refreshed = Date.now()
  #rowsChecked = this.#refreshed

  /** What the screens see. */
  #seen: Seen = nothingSeen
  /** Drafts by what they are about: of now, and of the time before that. */
  #drafts = new Map<string, Drafts>()
  #draftsBefore = new Map<string, Drafts>()
  #draftLines: readonly DraftLine[] | undefined
  #linesBefore: readonly DraftLine[] = []

  readonly #showers = new Set<{ which: (one: Unsaved) => boolean }>()
  readonly #ears = new Set<Hears>()
  #unshown: readonly Unsaved[] = []

  #closed = false
  #isGoing = false
  /** How many changes had got a no when somebody last wanted to close the window. */
  #noesBefore: number | undefined
  #stream: AbortController | undefined
  #wake: (() => void) | undefined
  readonly #ends: (() => void)[] = []
  /** The next try of following the changes, after one that broke. */
  #again: ReturnType<typeof setTimeout> | undefined
  /** One `/v1/words` stream for every open chat in this window. */
  readonly #wordWatchers = new Map<number, Set<(news: ChatNews) => void>>()
  #wordChats = ''
  #wordStream: AbortController | undefined
  #wordAgain: ReturnType<typeof setTimeout> | undefined
  #wordEnd: ReturnType<typeof setTimeout> | undefined
  #wordBusy = new Set<number>()
  #lastWordsHeard = Date.now()
  #lastWordBeat = performance.now()

  /** The carrier comes from outside, and has to: the phone brings another one (stage 2), and so
      do the tests. */
  constructor(carrier: Carrier, patience: Partial<Patience> = {}) {
    this.#carrier = carrier
    this.#patience = { ...usual, ...patience }
    this.#line = this.#newLine()
  }

  #newLine() {
    return new Line(
      {
        send: (op, id) => this.#once(op, id),
        canSend: this.#canSend,
        isHere: () => this.#standing.is === 'here',
        goesAgain: (op, answer) => { this.#told(op, 'again').sent(answer) },
        wasJustSure: () => Math.abs(Date.now() - this.#sureUntil) < A_MOMENT,
        forGood: () => (this.#standing.is === 'over' ? words.over : undefined),
        nextKey: () => ++this.#keys,
        askFor: this.#askFor,
        isOver: ({ message }) => {
          this.#isOver(message)
        },
        valueNow: this.#valueNow,
        ownerNow: () => this.#basics && (this.#basics.owner_name ?? null),
        listNow: this.#listNow,
        keepDraft: this.#keepDraft,
        hasCheckDraft: this.#hasCheckDraft,
        isAnswered: this.#isAnswered,
        putAside: this.#putAside,
        saved: (what, change) => {
          this.#fieldSaved(what, change)
          if (typeof change.to !== 'string') return
          const key = this.#fieldKey(what, change.field, change.to)
          const from = this.#draftNow(key)?.from
          if (from !== undefined && from === change.to) this.#wentOn.set(key, from)
        },
        putAwayIf: this.#putAwayIf,
        believed: this.#believed,
        draftKept: (key, value) => {
          this.#over.set(key, textOf(value))
        },
        isOtherDraft: this.#isOtherDraft,
        draw: () => {
          this.#draw()
        },
        pause: this.#pauseAfter,
        slow: this.#patience.slow,
      },
    )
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
      // What is saved in `pagehide` doesn't get there when the app closes a second window. But
      // whoever closes it turns away from what they wrote first: with ⌘, or with the pointer on
      // its way to the red button.
      const onKey = ({ key }: KeyboardEvent) => {
        if (key === 'Meta') this.saveDrafts()
      }
      const until = new AbortController()
      const { signal } = until
      document.addEventListener('visibilitychange', onSeen, { signal })
      document.addEventListener('focusout', this.saveDrafts, { signal })
      document.documentElement.addEventListener('mouseleave', this.saveDrafts, { signal })
      window.addEventListener('keydown', onKey, { capture: true, signal })
      window.addEventListener('blur', this.saveDrafts, { signal })
      window.addEventListener('pagehide', this.#goes, { signal })
      window.addEventListener('nonlinear:leaving', this.#onLeaving, { signal })
      this.#ends.push(() => {
        until.abort()
      })
    }
    this.#run()
    return this.close
  }

  /** Follows the changes for as long as the window is there. If something breaks that nobody
      thought of, it begins again after a pause. A window that has shown something never goes
      back to showing nothing: what isn't saved in it has to stay within reach. */
  #run() {
    this.#follow().catch((why: unknown) => {
      if (this.#closed || this.#standing.is === 'over') return
      const says = why instanceof Error ? why.message : words.notThereYet
      this.#isSure = false
      this.#stream?.abort()
      this.#standing = this.#standing.is === 'starting' ? { is: 'starting', problem: says } : { is: 'away', asOf: this.#lastHeard, says }
      try {
        this.#draw()
      } catch {
        // It was the drawing that broke. Whoever reads the standing still gets it.
      }
      // One timer, however often this happens: `close` stops the one that is still to come.
      clearTimeout(this.#again)
      this.#again = setTimeout(() => {
        this.#run()
      }, this.#patience.longest)
    })
  }

  readonly #canSend = () => this.#isSure && !this.#closed && !this.#isGoing

  /** Whether this window may go. The app asks before it closes a window and before it quits, and
      only a window that is `done` closes: so a no at the last moment still has somebody to hear
      it. `begin` saves the last letters, and the line of changes goes on in its order. `ask` asks
      again. `stayed`: it took too long, the window stays, and what is on its way is spoken of from
      now on. `last`: somebody leaves all the same, so every text that isn't saved is put into its
      draft, as far as Nonlinear still takes it. */
  readonly leave = (how: 'begin' | 'ask' | 'stayed' | 'last' = 'begin'): Leaving => {
    if (how === 'last') return this.#lastWords()
    if (how === 'begin' || this.#noesBefore === undefined) {
      for (const key of this.#typedHere.keys()) {
        const { about, name } = draftPlace(key)
        if (name === this.pageDraft) this.savePage(Number(about.slice('page-'.length)))
      }
      this.#saveForClose()
      this.#noesBefore = this.#noes()
      this.#line.send()
    }
    if (how === 'stayed') {
      this.#line.sayNow()
      this.#draw()
    }
    const isNew = this.#noes() !== this.#noesBefore
    if (!this.hasUnsaved() && !isNew) return 'done'
    const all = [...this.#line.unsaved(), ...this.#beside.values()]
    const cantNow = this.#before.length > 0 || this.#standing.is !== 'here' || all.some(({ needsYou }) => needsYou)
    // A no that came since, also if it was said once and is gone: nobody has read it yet.
    return cantNow || isNew ? 'needs_you' : 'saving'
  }

  readonly #noes = () => this.#line.noes() + this.#noesBeside

  #lastWords(): Leaving {
    for (const { op } of this.#line.unsaved()) {
      if (prefOf(op)) continue
      // A form for something new keeps its own drafts, and they are there when it opens again. A
      // second one would only stand among the drafts, and lead nowhere. What is written about something
      // that is there, such as a comment, has a number in its name and is no form's.
      const isKept = (about: string, text: string) => about === callName(op)
        && this.allDrafts().some((one) => one.text.trim() === text.trim() && !/-[1-9]\d*$/.test(one.about))
      for (const { about, name, draft } of draftsOf(op)) if (!isKept(about, draft.text)) this.#keepDraft(about, name, draft)
    }
    this.#line.keepReasons()
    this.#saveForClose()
    this.#line.send()
    const isDraft = (op: Op) => isDraftKey(prefOf(op)?.key ?? '')
    const savingCode = [...this.#beside.values()].some((one) => callName(one.op) === 'code_draft' && !one.needsYou)
    return this.#canSend() && (savingCode || this.#line.hasOnItsWay(isDraft)) ? 'saving' : 'done'
  }

  /** The app asks with an event, and reads the answer from what it gave: a page can't call the
      app. A page without a store leaves it as it was. */
  readonly #onLeaving = (event: Event) => {
    const { detail } = event as CustomEvent<unknown>
    if (typeof detail !== 'object' || detail === null) return
    const { how } = detail as { how?: unknown }
    Object.assign(detail, { state: this.leave(how === 'ask' || how === 'stayed' || how === 'last' ? how : 'begin') })
  }

  /** The window goes: the last letters too have to be on their way now. */
  readonly #goes = () => {
    if (this.#isSure) this.#sureUntil = Date.now()
    // Else some would go twice, and all together may only have 64 KB.
    this.#isGoing = true
    this.#saveForClose()
    this.#line.sendLast()
    this.#isGoing = false
  }

  readonly close = () => {
    this.#goes()
    this.#closed = true
    for (const asked of this.#asked.values()) clearTimeout(asked.retry)
    for (const end of this.#ends.splice(0)) end()
    clearTimeout(this.#again)
    clearTimeout(this.#wordAgain)
    clearTimeout(this.#wordEnd)
    this.#stream?.abort()
    this.#wordStream?.abort()
    this.#wake?.()
  }

  /** Follows streamed words and state updates for one chat over the window's shared `/v1/words`
      stream. Returns an unsubscribe function. */
  readonly followWords = (chat: number, heard: (news: ChatNews) => void): (() => void) => {
    let set = this.#wordWatchers.get(chat)
    if (!set) {
      set = new Set()
      this.#wordWatchers.set(chat, set)
    }
    set.add(heard)
    this.#syncWords(false)
    return () => {
      const current = this.#wordWatchers.get(chat)
      if (!current) return
      current.delete(heard)
      if (current.size === 0) this.#wordWatchers.delete(chat)
      // Plan, the issue panel and Chats can show the same conversation in turn.
      // Give the next view time to take over a quiet stream. Mid-answer it needs
      // a fresh stream that starts with the whole text, not just the next piece.
      if (this.#wordWatchers.size === 0 && this.#wordBusy.size === 0 && this.#wordStream && !this.#wordStream.signal.aborted) {
        this.#wordEnd = setTimeout(() => { this.#syncWords(false) }, 2_000)
      } else this.#syncWords(false)
    }
  }

  #syncWords(restart: boolean) {
    clearTimeout(this.#wordEnd)
    const ids = [...this.#wordWatchers.keys()].filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b)
    const key = ids.join(',')
    if (!restart && key === this.#wordChats) return
    this.#wordChats = key
    clearTimeout(this.#wordAgain)
    this.#wordAgain = undefined
    this.#wordStream?.abort()
    this.#wordStream = undefined
    if (ids.length === 0 || this.#closed || this.#standing.is === 'over' || !this.#carrier.words) return
    this.#runWords(ids, key, 0)
  }

  #runWords(ids: readonly number[], key: string, tries: number) {
    const follow = this.#carrier.words
    if (!follow || this.#closed || this.#standing.is === 'over' || this.#wordChats !== key) return
    const stream = new AbortController()
    this.#wordStream = stream
    this.#wordBusy = new Set(ids)
    this.#lastWordsHeard = Date.now()
    this.#lastWordBeat = performance.now()
    let gotAny = false
    follow(
      ids,
      (said) => {
        this.#lastWordsHeard = Date.now()
        this.#lastWordBeat = performance.now()
        gotAny = true
        if (!said || stream.signal.aborted) return
        // If the server restarted, wait for `#listen` to settle the new life and restart us.
        if (said.life != null && this.#life !== undefined && said.life !== this.#life) {
          stream.abort()
          return
        }
        const news = said.ok as unknown as ChatNews
        if ('state' in news && news.state === 'quiet') this.#wordBusy.delete(news.chat)
        else this.#wordBusy.add(news.chat)
        const listeners = this.#wordWatchers.get(news.chat)
        if (!listeners) {
          if (this.#wordBusy.size > 0) this.#syncWords(false)
          return
        }
        for (const tell of [...listeners]) tell(news)
      },
      stream.signal,
    ).then(
      () => {
        this.#afterWords(stream, ids, key, gotAny ? 0 : tries)
      },
      (why: unknown) => {
        if (why instanceof Refused && why.status === 401) {
          if (this.#wordStream === stream) this.#wordStream = undefined
          return
        }
        this.#afterWords(stream, ids, key, gotAny ? 0 : tries)
      },
    )
  }

  #afterWords(stream: AbortController, ids: readonly number[], key: string, tries: number) {
    if (this.#wordStream === stream) this.#wordStream = undefined
    if (stream.signal.aborted || this.#closed || this.#standing.is === 'over' || this.#wordChats !== key) return
    if (this.#wordWatchers.size === 0) {
      this.#syncWords(false)
      return
    }
    clearTimeout(this.#wordAgain)
    this.#wordAgain = setTimeout(() => {
      this.#wordAgain = undefined
      if (this.#wordChats === key && !this.#closed && this.#standing.is !== 'over') {
        this.#runWords(ids, key, tries + 1)
      }
    }, this.#pauseAfter(tries))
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

  // ---- Following the changes ----

  /** By the time on the clock, never by counting ticks: they come late in a hidden window, and
      not at all while the Mac sleeps. */
  readonly #onClock = () => {
    const now = Date.now()
    const elapsed = performance.now()
    // The Mac's clock can go back, and WebKit's elapsed time can stand still during sleep.
    const silent = (heard: number, beat: number) => Math.max(now - heard, elapsed - beat) > this.#patience.silence
    if (silent(this.#lastHeard, this.#lastBeat)) this.#stream?.abort()
    if (this.#wordStream && silent(this.#lastWordsHeard, this.#lastWordBeat)) this.#syncWords(true)
    const wentBack = this.#rowsChecked - now > A_MOMENT
    if ((!wentBack && now - this.#refreshed < REFRESH) || this.#standing.is !== 'here') return
    // Nobody sees this window. It is told once it is seen again, and then this comes at once.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    // A finished row that aged out may be current again, and we no longer have its ID.
    this.#old.rows ||= wentBack
    this.#refreshed = now
    this.#rowsChecked = now
    for (const row of this.#rows.values()) {
      if (row.claim) this.#isOld({ issues: [row.id], clock: true })
      if (isCurrent(row, now)) continue
      this.#rows.delete(row.id)
      this.#isOfLongAgo(row)
    }
    // Also when nobody is on shift: whoever is heard from again is back without an event.
    // What the server asks other programs for is left out: none of them knows who is on shift.
    if ((this.#basics?.crew.length ?? 0) > 0) {
      this.#old.basics = true
      for (const asked of this.#asked.values()) {
        asked.isOld ||= asked.watchers.size === 0 || (!isView(asked.op) && !asksOthers(asked.op) && [...asked.watchers].some((by) => by.parts?.includes('crew') === true))
      }
    }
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
      this.#trouble = undefined
      try {
        if (this.#life === undefined) await this.#first()
        wasHere = await this.#listen()
      } catch (why) {
        if (why instanceof Refused) this.#trouble = why.message
        if (why instanceof Refused && why.status === 401) {
          this.#isOver(why.message)
          return
        }
        if (this.#standing.is === 'starting' && why instanceof Error) {
          this.#set({ is: 'starting', problem: why.message })
        }
      } finally {
        this.#isUnsure()
      }
      if (wasHere) {
        tries = 0
        asOf = this.#lastHeard
        // The first try comes at once, and nobody sees a break that is over by then.
        if (Math.abs(Date.now() - began) > this.#patience.first) continue
      } else if (this.#standing.is === 'here' || this.#standing.is === 'away') {
        this.#isAway(asOf)
      }
      await this.#pause(this.#pauseAfter(tries++))
    }
  }

  readonly #pauseAfter = (tries: number, longest = this.#patience.longest) => Math.min(this.#patience.first * 2 ** tries, longest)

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
    // Afterwards, because it doesn't say of which moment it is: it is never older than the others.
    const drafts = await this.#look({ window: 'drafts' })
    // The server was started again in between.
    if (basics.life !== rows.life || basics.life !== drafts.life) throw new Lost(words.notThereYet)
    const [b, r] = [basics.ok as Basics, rows.ok as RowsPage]
    this.#basics = b
    this.#draftsSaid = drafts.ok as unknown as DraftView[]
    this.#take(r, undefined)
    this.#at = Math.min(b.at, r.at)
    this.#life = basics.life ?? ''
    for (const reply of [basics, rows, drafts]) this.#saw(reply)
    // A window may have closed halfway through taking a draft to another team.
    for (const { key } of this.#draftsSaid) {
      const { about } = draftPlace(key)
      if (!this.#rows.has(about) && !this.#unnamed.has(about) && /^[A-Z][A-Z0-9]*-\d+$/.test(about)) this.#askWhatItIsCalled(about)
    }
    // What a screen asked for meanwhile may be from before a change that nobody tells of now.
    for (const asked of this.#asked.values()) asked.isOld = true
    this.#draw()
  }

  /** Hears what changes until the connection breaks. Gives back whether all was well before. */
  async #listen(): Promise<boolean> {
    // The window was closed while everything was loaded for the first time.
    if (this.#closed) return false
    const stream = new AbortController()
    this.#stream = stream
    this.#lastHeard = Date.now()
    this.#lastBeat = performance.now()
    let wrong: unknown
    // Whatever waits for an answer here stops waiting when the stream is over. An answer can
    // take a minute not to come, and for so long the window would neither say that Nonlinear is
    // away nor look for it again.
    const over = new Promise<'over'>((resolve) => {
      stream.signal.addEventListener('abort', () => { resolve('over') }, { once: true })
    })
    const catchUp = async (said: Reply) => {
      const changes = said.ok as unknown as Changes
      if (this.#isSure || said.life === this.#life) this.#hear(changes)
      else if ((await this.#anotherLife(said.life ?? '', changes, said.newest, over)) === 'over') return
      this.#saw(said)
      const isLoaded = await Promise.race([this.#reload(), over])
      if (isLoaded === 'over') return
      if (!isLoaded) throw new Lost(words.notThereYet)
      // All of it was loaded anew since.
      if (this.#isSure || stream.signal.aborted) return
      this.#isSure = true
      this.#set({ is: 'here' })
      this.#line.send()
      for (const old of [...this.#unnamed.keys()]) this.#askWhatItIsCalled(old)
      if (this.#wordChats !== '') this.#syncWords(true)
    }
    // Keep just one catch-up waiting behind the one in progress. The first reply
    // still goes through the check for a different database before any reload.
    let pending: Reply | undefined
    let last = Promise.resolve()
    const breaks = (why: unknown) => {
      wrong ??= why
      stream.abort()
    }
    await this.#carrier
      .changes(
        this.#at,
        (said) => {
          this.#lastHeard = Date.now()
          this.#lastBeat = performance.now()
          if (!said || stream.signal.aborted) return
          if (pending) {
            const a = pending.ok as Changes
            const b = said.ok as Changes
            const issues = [...new Set([...a.issues, ...b.issues])]
            const parts = [...new Set([...a.parts, ...b.parts])]
            const allDrafts = [a, b].some((changes) => changes.parts.includes('drafts') && !changes.drafts.length)
            const drafts = allDrafts ? [] : [...new Set([...a.drafts, ...b.drafts])]
            const all = a.too_many || b.too_many || issues.length > AT_ONCE || drafts.length > AT_ONCE
            const posts = a.said && b.said ? [...a.said, ...b.said] : null
            pending = { ...said, ok: all ? { ...b, too_many: true } : { ...b, issues, parts, drafts, said: posts } }
            return
          }
          pending = said
          last = last.then(() => {
            const next = pending
            pending = undefined
            return next && !stream.signal.aborted ? catchUp(next) : undefined
          }).catch(breaks)
        },
        stream.signal,
      )
      .catch(breaks)
    // The stream is over. From here on nothing is sent on its word, however long the window
    // still waits for something that it asked for meanwhile: who answers by now can be a server
    // with other data.
    const wasSure = this.#isSure
    this.#isUnsure()
    stream.abort()
    await last
    if (wrong instanceof Refused) throw wrong
    return wasSure
  }

  #isUnsure() {
    if (this.#isSure) this.#sureUntil = Date.now()
    this.#isSure = false
  }

  /** Notes what changed. It stays noted until it is here, whatever breaks meanwhile. */
  #hear({ at, issues, parts, drafts, said, too_many }: Changes) {
    this.#at = at
    if (too_many) this.#isAllOld()
    else this.#isOld({ issues, parts, drafts, said: said ?? null })
  }

  /** Notes that these may be others by now. If nobody says which drafts, it is all of them. */
  #isOld({ issues = [], parts = [], drafts = [], said = [], clock = false }: { issues?: readonly string[]; parts?: readonly Part[]; drafts?: readonly string[]; said?: readonly SaidId[] | null; clock?: boolean }) {
    if (parts.includes('pulls')) {
      const linked = new Set(issues)
      for (const row of this.#rows.values()) if (row.pulls.some(isOpenPull)) linked.add(row.id)
      issues = [...linked]
    }
    this.#mayBeCalledAnew(issues)
    for (const id of issues) this.#old.issues.add(id)
    this.#old.basics ||= parts.some((part) => basicParts.has(part))
    for (const key of drafts) this.#old.named.add(key)
    this.#old.drafts ||= parts.includes('drafts') && drafts.length === 0
    const changed = new Set(issues.map((id) => this.#calledNow(id)))
    const touches = (id: string) => changed.has(this.#calledNow(id))
    for (const asked of this.#asked.values()) {
      // A claim’s age changes on the clock. Rooms follow the claim events themselves.
      if (clock && (asked.op === 'rooms' || callName(asked.op) === 'room_page')) continue
      // What nobody looks at is forgotten with the next change: nobody says what it goes by.
      asked.isOld ||= asked.watchers.size === 0 || goesBy(asked, touches, issues, parts, said)
    }
  }

  #isAllOld() {
    // A move may have been undone while this window missed the stream.
    for (const old of this.#renamed.keys()) this.#askWhatItIsCalled(old)
    this.#old.all = true
    for (const asked of this.#asked.values()) asked.isOld = true
  }

  /** The server was started again. Everything is loaded anew. What isn't saved is only sent if
      it works with the same data: `TST-14` can be another issue in an old backup. */
  async #anotherLife(life: string, { at }: Changes, newest: Newest | null | undefined, over: Promise<'over'>): Promise<'over' | undefined> {
    this.#sureUntil = -Infinity
    const seen = this.#newest
    // It is the same data if the newest event that this window was ever told of is still there,
    // as the same event. Fewer events are older data. As many or more can be older data too,
    // which has grown again with events of its own: those were at another time.
    const mayBeSame = seen !== undefined && newest != null && newest.event >= seen.event
    const isSame = mayBeSame && (await Promise.race([this.#isStillThere(seen), over]))
    // The stream ended before it was known. Nothing is taken from it: the next one says it anew.
    if (isSame === 'over') return 'over'
    if (!isSame) {
      this.#finishDrafts()
      this.#line.retire(this.#before)
      this.#previous ??= this.#line
      this.#line = this.#newLine()
      this.#noesBefore = undefined
      this.#otherData++
      // A fault may keep the last answer only from the same data. Forget late answers too.
      for (const asked of this.#asked.values()) {
        asked.asked = 0
        asked.said = nothingYet
        // What went wrong with the old data is no reason to wait long for the new.
        clearTimeout(asked.retry)
        delete asked.retry
        asked.tries = 0
      }
      this.#draw()
      this.#newest = undefined
      // The same ID can be another issue there.
      this.#renamed.clear()
      this.#wrote.clear()
      this.#continued.clear()
      this.#tookAlong.clear()
      this.#unnamed.clear()
      this.#namedAt.clear()
      this.#moves.clear()
      this.#namesSince = ++this.#moments
    }
    this.#life = life
    this.#at = at
    this.#isAllOld()
    return undefined
  }

  /** Even a draft save, which has no line in the history, can be the last event we saw. */
  async #isStillThere(seen: Newest): Promise<boolean> {
    if (seen.event === 0) return true
    const { ok } = await this.#look({ window: { has_event: seen } })
    return ok === true
  }

  /** Notes the newest event that an answer of this server names. One of another start doesn't
      count before the window has looked at what that one has. */
  #saw({ newest, life }: Reply) {
    if (!newest || life !== this.#life) return
    if (!this.#newest || newest.event > this.#newest.event) this.#newest = newest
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
      while (this.#hasOld()) {
        if (this.#closed || this.#standing.is === 'over' || !(await this.#loadOnce())) return false
      }
      return true
    } finally {
      this.#loading = undefined
    }
  }

  #hasOld(): boolean {
    for (const [key, { isOld, watchers, underWay }] of this.#asked) if (isOld && watchers.size === 0 && !underWay) this.#asked.delete(key)
    const { all, basics, drafts, named, issues } = this.#old
    return all || this.#old.rows || basics || drafts || this.#old.parts || named.size > 0 || issues.size > 0 || [...this.#asked.values()].some(isWanted)
  }

  async #loadOnce(): Promise<boolean> {
    const { all, basics, issues, parts } = this.#old
    const keys = [...this.#old.named]
    // More names than the server takes at once: then all of them.
    const drafts = this.#old.drafts || all || keys.length > AT_ONCE
    const every = all || this.#old.rows || issues.size > AT_ONCE
    // With all rows those of long ago don't come, so nobody says whether one of them is new here.
    const old = [...this.#asked.values()].filter((one) => isWanted(one) || (every && [...one.watchers].some(({ finished }) => finished)))
    const asked = old.filter(({ op }) => !asksOthers(op))
    this.#old = { all: false, rows: false, basics: false, drafts: false, parts: false, named: new Set(), issues: new Set() }
    for (const one of old) {
      one.isOld = false
      if (asksOthers(one.op)) this.#askBeside(one).catch(() => {
        // It says itself what went wrong.
      })
    }
    const number = ++this.#loads
    const names = [...issues]
    // All of it is asked on the word of this stream. When that is over, nobody waits for the
    // answers any more: who gives them by then isn't known, and it is all asked anew.
    const stream = this.#stream
    const until = stream?.signal
    try {
      const [page, named, written] = await Promise.all([
        every || names.length > 0
          ? this.#look({ window: { rows: every ? { current: { team: null } } : { these: names } } }, until)
          : undefined,
        basics || all ? this.#look({ window: 'basics' }, until) : undefined,
        drafts ? this.#look({ window: 'drafts' }, until) : keys.length > 0 ? this.#look({ window: { drafts_named: { keys } } }, until) : undefined,
        ...asked.map((one) => this.#ask(one, until)),
      ])
      if (page) this.#take(page.ok as RowsPage, every ? undefined : names)
      if (named) this.#basics = named.ok as Basics
      if (written) {
        const isKnownBetter = ({ key }: DraftView) => (this.#toldSince.get(key) ?? 0) >= number
        const found = (written.ok as unknown as DraftView[]).filter((one) => !isKnownBetter(one))
        // One that was asked for by name and didn't come is no more.
        const others = this.#draftsSaid.filter((one) => isKnownBetter(one) || (!drafts && !keys.includes(one.key)))
        for (const [key, load] of this.#toldSince) if (load < number) this.#toldSince.delete(key)
        this.#draftsSaid = [...others, ...found].sort((one, other) => other.at - one.at || (one.key < other.key ? -1 : 1))
      }
    } catch (why) {
      // Nothing of it is forgotten.
      this.#old.all ||= all
      this.#old.rows ||= every
      this.#old.parts ||= parts
      this.#old.basics ||= basics
      this.#old.drafts ||= drafts && !all
      for (const key of keys) this.#old.named.add(key)
      for (const id of issues) this.#old.issues.add(id)
      for (const one of asked) one.isOld = true
      if (why instanceof Refused) this.#trouble = why.message
      if (why instanceof Refused && why.status === 401) this.#isOver(why.message)
      else if (this.#previous) this.#finishDrafts()
      // Whoever follows the changes finds out what is wrong, and tries again. Not a stream
      // that began since: that one loads all of it for itself.
      stream?.abort()
      return false
    }
    if (all && this.#previous) {
      this.#finishDrafts()
      this.#previous = undefined
    }
    // A temporary fault leaves the old answer visible until that particular read succeeds. So
    // does one that takes long.
    const failed = [...this.#asked.values()].filter((one) => one.watchers.size > 0 && (one.retry ?? one.underWay ?? one.next) !== undefined)
    this.#line.loaded(number, (op) => {
      if (failed.length === 0) return false
      // A failed history or preview must not hold up a form that already has its saved value.
      const form = savedForm(op)
      if (form) return failed.some((one) => callName(one.op) === form.read)
      const issues = issuesOf(op)
      const part = moreOf(op)
      const parts = part && part !== 'basics' ? [part] : []
      // What comes with everything else doesn't wait for a slow answer: that would hide newer news.
      const isShown = part !== undefined && part !== 'basics' && basicParts.has(part)
      return failed.some((one) => !(isShown && asksOthers(one.op)) && ((part === 'asks' && isView(one.op)) ||
        goesBy(one, (id) => issues.some((issue) => this.#calledNow(issue) === this.#calledNow(id)), issues, parts)))
    })
    if (drafts || keys.length > 0) {
      this.#finishContinuations()
      this.#takeAlong()
    }
    this.#draw()
    // What was asked beside this is old again if the stream is over. Only the next one asks it.
    return until?.aborted !== true
  }

  /** Puts rows in. An issue that went to another team comes under its new ID, so all that were
      asked for go first. */
  #take({ rows }: RowsPage, names: readonly string[] | undefined) {
    const now = Date.now()
    // A reply can age a row out between ticks. Only the clock resets the refresh schedule.
    this.#rowsChecked = Math.max(this.#rowsChecked, now)
    const next = new Map(names ? this.#rows : [])
    for (const id of names ?? []) next.delete(id)
    for (const row of rows) {
      if (!isCurrent(row, now)) {
        this.#isOfLongAgo(row)
        continue
      }
      const old = this.#rows.get(row.id)
      next.set(row.id, old && same(old, row) ? old : row)
    }
    this.#rows = next
  }

  /** This one isn't among the current ones. So whoever shows what was finished at that time, and
      doesn't have it, asks again. */
  #isOfLongAgo({ id, finished_at }: IssueRow) {
    const at = finished_at ?? 0
    for (const asked of this.#asked.values()) {
      asked.isOld ||= [...asked.watchers].some(
        ({ finished, issues }) => finished !== undefined && at >= (finished.since ?? -Infinity) && at < (finished.before ?? Infinity) && issues?.includes(id) !== true,
      )
    }
  }

  /** Asks once, for something that changes nothing. */
  #look(op: Op, until?: AbortSignal): Promise<Reply> {
    return this.#once(op, crypto.randomUUID(), until)
  }

  /** Sends a call once, and gives up on an answer that doesn't come. */
  async #once(op: Op, id: string, ends?: AbortSignal): Promise<Reply> {
    const until = new AbortController()
    const giveUp = () => {
      until.abort()
    }
    const isSlow = asksOthers(op)
    const watched = isSlow && ends !== undefined
    // A one-time call counts the wait too. A watched question gets its whole turn.
    const dialog = dialogFor(op)
    const wait = dialog === 'maybe' || takesMinutes(op) ? this.#patience.others : this.#patience.answer
    let timer = dialog === 'always' || watched ? undefined : setTimeout(giveUp, wait)
    // `ends`: whoever asked doesn't want the answer after that.
    if (ends?.aborted === true) giveUp()
    ends?.addEventListener('abort', giveUp, { once: true })
    const turns = ends ? this.#watched : this.#called
    if (isSlow && !turns.take()) {
      await turns.wait(until.signal).catch((why: unknown) => {
        clearTimeout(timer)
        throw why
      })
    }
    if (watched) timer = setTimeout(giveUp, this.#patience.others)
    // What an answer says about the ID of an issue is no older than its call. Only a move that
    // was sent before can have been answered long ago: then nobody knows how old it is.
    const asked = this.#moves.has(id) ? undefined : ++this.#moments
    const line = this.#line
    if (isMove(op)) this.#moves.add(id)
    try {
      const reply = await this.#carrier.call({ request_id: id, place, is_read: false, op }, until.signal)
      if (line !== this.#line && kindOf(op) === 'changes') throw new Lost(words.otherData)
      this.#saw(reply)
      this.#moves.delete(id)
      this.#namesNow(op, reply.ok, asked)
      return reply
    } finally {
      if (isSlow) turns.end()
      clearTimeout(timer)
      ends?.removeEventListener('abort', giveUp)
    }
  }

  // ---- What screens ask for ----

  /** Asks for something, and again whenever what it goes by changes. Gives back what ends it. */
  readonly watch = (op: Look, by: GoesBy): (() => void) => {
    if (kindOf(op) !== 'looks') throw new Error('Only a read can be watched.')
    const key = JSON.stringify(op)
    const known = this.#asked.get(key)
    const asked: Asked = known ?? { op, said: nothingYet, watchers: new Set(), isOld: false, asked: 0, tries: 0, seen: nothingYet, madeOf: nothingMade }
    const isLeft = asked.retry !== undefined || (asksOthers(op) && (asked.isOld || asked.underWay !== undefined))
    if (!known || (asked.watchers.size === 0 && isLeft)) {
      this.#asked.set(key, asked)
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
    // A copy, because two who watch the same may go by the same object.
    const mine = { ...by }
    asked.watchers.add(mine)
    const unwatched = [...this.#asked].filter(([, { watchers }]) => watchers.size === 0)
    for (const [old] of unwatched.slice(0, Math.max(0, unwatched.length - KEPT))) this.#asked.delete(old)
    return () => {
      asked.watchers.delete(mine)
      if (asked.watchers.size === 0) {
        asked.end?.()
        // Two whole texts can take several MB. Nothing else needs them after Close.
        if (callName(op) === 'history_texts') this.#asked.delete(key)
      }
      if (asked.watchers.size === 0 && asked.retry !== undefined) {
        clearTimeout(asked.retry)
        this.#old.parts = true
        this.#reloadSoon()
      }
    }
  }

  /** What the server asks others for goes one time after the other. Each takes one of the few
      connections that a browser has to one place, and whatever is typed needs one too. */
  async #ask(asked: Asked, until?: AbortSignal): Promise<void> {
    if (!asksOthers(asked.op)) return this.#askNow(asked, until)
    if (asked.underWay) {
      const next = async () => {
        delete asked.next
        if (asked.watchers.size > 0) await this.#ask(asked)
      }
      return (asked.next ??= asked.underWay.then(next, next))
    }
    const stream = until ?? this.#stream?.signal
    const ends = new AbortController()
    const end = () => { ends.abort() }
    if (stream?.aborted === true) end()
    stream?.addEventListener('abort', end, { once: true })
    asked.end = end
    asked.underWay = this.#askNow(asked, ends.signal).finally(() => {
      stream?.removeEventListener('abort', end)
      delete asked.end
      delete asked.underWay
    })
    await asked.underWay
    // What was saved meanwhile may have waited in the line for this answer.
    if (!asked.isOld) this.#old.parts = true
    // The next stream may be here already, and have asked for everything else.
    else if (this.#stream?.signal === stream) return
    this.#reloadSoon()
  }

  async #askNow(asked: Asked, until?: AbortSignal) {
    asked.isOld = false
    clearTimeout(asked.retry)
    delete asked.retry
    const number = (asked.asked = ++this.#asks)
    const data = this.whichData()
    let said: Answered<JsonValue>
    try {
      const { ok, newest } = await this.#look(asked.op, until)
      said = { ...nothingYet, answer: ok, data, ...(newest && { at: newest.event }) }
    } catch (why) {
      // Only this one got no answer. That says nothing about the connection.
      const no = why instanceof Lost && asksOthers(asked.op) ? new Refused(408, { message: words.noAnswerToThis, detail: null, life: null }) : why
      if (!(no instanceof Refused) || no.status === 401) throw no
      if (asked.asked !== number || this.#closed) return
      if (no !== why && until?.aborted === true) {
        // Its stream is over, and the next one asks it with everything else. Or nobody watches it.
        asked.isOld = true
        return
      }
      if (no.status >= 500 || no.status === 408) {
        asked.said = { ...asked.said, problem: no.message }
        asked.retry = setTimeout(() => {
          asked.isOld = true
          if (this.#canSend()) this.#reloadSoon()
        }, this.#pauseAfter(asked.tries++, 60_000))
        return
      }
      said = { answer: undefined, problem: no.message, isGone: no.status === 404 }
      const detail = no.detail
      if (said.isGone && typeof detail === 'object' && detail !== null && 'issue' in detail && typeof detail.issue === 'string') {
        said.goneIssue = detail.issue
      }
    }
    // Else a newer answer is here already.
    if (asked.asked === number) {
      asked.tries = 0
      asked.said = said
    }
  }

  /** Asks for one thing beside everything else that is loaded. If there is no answer, it is asked
      again with everything else, once Nonlinear answers. */
  async #askBeside(asked: Asked) {
    const stream = this.#stream
    try {
      await this.#ask(asked, stream?.signal)
      this.#draw()
    } catch {
      asked.isOld = true
      stream?.abort()
    }
  }

  /** Asks anew for something that a screen shows and that can be another by now without a word:
      how a program is signed in, when somebody was last heard from. For "Ask again", and for what
      changes with the time alone. Its last answer stays until the next one is there. It is over
      when the server has answered, or when nobody answers. */
  readonly askAgain = async (op: Look): Promise<void> => {
    const asked = this.#asked.get(JSON.stringify(op))
    if (asked) await this.#askBeside(asked)
  }

  /** Asks once more for all that goes by these issues, as if they had changed. For whoever
      needs two answers of one moment, and got them from either side of an event. */
  readonly lookAgain = (issues: readonly string[]) => {
    this.#isOld({ issues })
    this.#reloadSoon()
  }

  readonly answered = (op: Op): Answered<JsonValue> => this.#asked.get(JSON.stringify(op))?.seen ?? nothingYet

  /** The same as the server gave it, without what waits in this window on top. For whoever
      shows what is there beside what the owner wants in its place. */
  readonly said = (op: Op): Answered<JsonValue> => this.#asked.get(JSON.stringify(op))?.said ?? nothingYet

  /** Any call. What changes something goes in line, and comes back only when the server has it. */
  readonly call = <O extends Op>(op: O): Promise<AnswerTo<O>> => {
    return this.send(op).answer
  }

  /** The same, for whoever shows by themselves what becomes of it: `key` finds it in `unsaved`.
      What changes nothing, or can't be sent twice, is never in there and has none.

      `then` is what is to happen once the server has it: a comment that was posted is no draft
      any more. `answer` ends with the first no, and somebody can still say "Save it again" in
      the list long after. `then` happens then too, and never after "Let it go". So it has to be
      right also when whoever sent it is gone. `saved` is what the server has: whoever kept what
      somebody else wrote saves less than was sent.

      `as`: the number of the request, for whoever has to know it when this page is gone.
      `isRepeat`: it went out before under this number, from a page that was loaded anew since. */
  readonly send = <O extends Op>(op: O, then?: (said: AnswerTo<O> | undefined, saved: Op, undoEvent?: number) => void, as?: { request: string; isRepeat: boolean }): { key: number | undefined; answer: Promise<AnswerTo<O>> } => {
    const after = then as ((said: JsonValue | undefined, saved: Op, undoEvent?: number) => void) | undefined
    if (kindOf(op) === 'changes') {
      const { saved, sent } = this.#told(op, 'first')
      const its = (this.#previous ?? this.#line).add(op, after ? [...saved, after] : saved, as && (as.isRepeat ? { repeat: as.request } : { id: as.request })) as { key: number; answer: Promise<AnswerTo<O>> }
      sent(its.answer)
      return its
    }
    // Nothing keeps this one: it is answered once, or not at all.
    const answer = this.#askOnce(op)
    if (after) answer.then((said) => { after(said, op) }, () => undefined)
    return { key: undefined, answer: answer as Promise<AnswerTo<O>> }
  }

  /** Whoever hears of the changes that are sent. */
  #told(op: Op, how: Parameters<Hears>[1]) {
    const heard = [...this.#ears].flatMap((hears) => hears(op, how) ?? [])
    return {
      saved: heard.map(({ saved }) => (answer: JsonValue | undefined, _op: Op, undoEvent?: number) => { saved(answer, undoEvent) }),
      sent: (answer: Promise<unknown>) => { for (const { sent } of heard) sent(answer) },
    }
  }

  async #askOnce(op: Op): Promise<JsonValue> {
    const { is } = this.#standing
    if (is === 'away' || is === 'starting') throw new Lost(words.away)
    if (is === 'over') throw new Lost(words.notInThisWindow)
    const lost = (says: string, uncertain = false) => (why: unknown) => {
      throw why instanceof Lost ? new Lost(says, uncertain) : why
    }
    if (kindOf(op) === 'once') return (await this.#look(op).catch(lost(words.unsureOnce, true))).ok
    // One connection can break by itself. If the second does too, nobody is there.
    const again = (why: unknown) => {
      if (why instanceof Lost) return this.#look(op).catch(lost(words.away))
      throw why
    }
    return (await this.#look(op).catch(again)).ok
  }

  /** `then` as in `send`. */
  readonly edit = (edits: Edit[], then?: SavedEdits): Promise<number[]> =>
    this.send({ edit: edits }, then && ((events, saved) => {
      then(events ?? [], typeof saved === 'object' && 'edit' in saved ? saved.edit : edits)
    })).answer
  readonly place = (to: Place, then?: (events: readonly number[]) => void): Promise<number[]> =>
    this.send({ owner: { place: to } }, then && ((events) => { then(events ?? []) })).answer
  readonly followFolder = (id: string, n: string, changed: () => void, until: AbortSignal) =>
    this.#carrier.folder?.(id, n, changed, until)

  readonly fetchFile: Carrier['file']['fetch'] = (sha, how) => this.#carrier.file.fetch(sha, how)
  /** While a file is on its way, the window has something that isn't saved: whoever sent it
      attaches it once it is there, and that never happens if the window goes before. */
  readonly sendFile: Carrier['file']['send'] = (file, how) => {
    this.#files += 1
    return this.#carrier.file.send(file, how).finally(() => {
      this.#files -= 1
    })
  }

  // ---- What the line of changes needs ----

  readonly #askFor = (op: Op): number => {
    if (this.#standing.is === 'over') return 0
    const [issues, more] = [issuesOf(op), moreOf(op)]
    if (issues.length === 0 && more === undefined) return 0
    const part = more === 'basics' || more === 'drafts' ? undefined : more
    this.#isOld({ issues, parts: part ? [part] : [] })
    // Even if the last box goes before the load, retire the answer with that load.
    if (part) this.#old.parts = true
    // Only the one that it changed.
    if (more === 'drafts') this.#old.named.add(prefOf(op)?.key ?? '')
    if (more === 'basics') this.#old.basics = true
    if (more === 'basics' || more === 'asks') {
      // An edited comment and an answered question name no issue, but its page shows them.
      for (const asked of this.#asked.values()) asked.isOld ||= isView(asked.op)
    }
    this.#reloadSoon()
    return this.#loads + 1
  }

  /** What the question shows and its answer expects, without any changes still on their way. */
  readonly issueValue = (field: Field, view: IssueView): JsonValue | undefined =>
    Object.hasOwn(issueValues, field) ? issueValues[field as IssueField](view, this.#rows.get(view.id), this.#basics) : undefined

  /** What a field of a row is now, in the form in which an edit names it. Nothing for what a row
      doesn't have, such as the description. */
  readonly valueNow = (what: What, field: Field): JsonValue | undefined => this.#valueNow(what, field)

  readonly #valueNow = (what: What, field: Field): JsonValue | undefined => {
    if (!('issue' in what)) return this.#valueBeside(what, field)
    const row = this.#rows.get(what.issue)
    if (!row) return undefined
    if (field === 'status') return statusSeen(row.status, row.claim)
    if (field === 'order') return row.order
    if (field === 'milestone') return row.milestone ?? null
    return Object.hasOwn(plain, field) ? row[plain[field as keyof typeof plain]] ?? null : undefined
  }

  /** The same for what is no issue. A comment is on the page of its issue, if a screen shows
      that. Not of a list: an edit names what comes and goes of it. */
  #valueBeside(what: Exclude<What, { issue: string }>, field: Field): JsonValue | undefined {
    if ('comment' in what) {
      for (const { op, said } of this.#asked.values()) {
        const view = isView(op) ? (said.answer as unknown as Partial<IssueView> | undefined) : undefined
        const comment = view?.comments?.find(({ id }) => id === what.comment)
        if (comment && field === 'body') return comment.body
      }
      return undefined
    }
    const thing = this.#basics && thingOf(this.#basics, what)
    const value = thing && Object.hasOwn(thing, field) ? (thing as unknown as Record<string, JsonValue>)[field] : undefined
    if ((field === 'cycles' || field === 'estimates' || field === 'reviewers') && thing && 'team' in what) return value ?? null
    return typeof value === 'object' && value !== null ? undefined : value
  }

  /** The lines of a list as they are on the server now, in the form in which an edit expects
      to find them. Nothing if this isn't such a list. */
  readonly #listNow = (what: What, field: Field): Promise<JsonValue> | undefined => {
    if (!('issue' in what) || (field !== 'done_means' && field !== 'touches')) return undefined
    return this.#look({ view: { id: what.issue } }).then(({ ok }) => {
      const view = ok as unknown as IssueView
      return issueValues[field](view)
    })
  }

  /** A text that lost goes below what somebody has written there since, never in its place.
      Of two choices the newer one stays. */
  readonly #keepDraft = (about: string, name: string, draft: Draft, now = false) => {
    const key = `${DRAFT}${this.#calledNow(about)}.${name}`
    const there = this.#draftNow(key)
    if (!there || there.text.trim() === '') this.#setDraft(key, draft)
    else if (isDraftKept(there, draft, name)) return
    else if (there.chosen !== undefined || draft.chosen !== undefined) this.#setDraft(key, draft)
    else {
      const text = joinedDraftText(there.text, draft.text, name)
      this.#setDraft(key, { from: there.from, text })
      this.#joined.set(key, { text, mine: draft.text, theirs: there.text })
    }
    // A replaced request can lose its reply while the window is closing.
    if (now) this.#saveDraft(key)
  }

  /** A check has a field of its own, whose draft is called by when the work was finished. */
  readonly #hasCheckDraft = (about: string, text: string) => Object.keys(this.drafts(about).drafts).some((name) =>
    /^(check|send back) \d+$/.test(name) && isKeptIn(this.#draftNow(`${DRAFT}${this.#calledNow(about)}.${name}`)?.text ?? '', text))

  /** The edit names only the field. A line of the shared brain keeps its project in the
      draft's name too, so its words can be found after the line goes. One that counts in every
      project can have a draft in each, and then it is the one that `text` was sent from. */
  #fieldKey(what: What, field: Field, text: string) {
    const about = this.#calledNow(draftAbout(what))
    const key = `${DRAFT}${about}.${field}`
    if (!('fact' in what) || field !== 'text') return key
    const sent = this.#sentFrom.get(`${about} ${text}`)
    if (sent !== undefined) return `${DRAFT}${about}.${sent}`
    if (this.#draftNow(key)) return key
    const name = Object.keys(this.drafts(about).drafts).find((one) => /^text\.\d+$/.test(one))
    return name ? `${DRAFT}${about}.${name}` : key
  }

  /** Somebody answered the question about two texts of a field. The text that was asked about
      is decided: if they keep what is there, it is put away, and the field shows what is there.
      What they have written into the field since was never asked about, so it stays. It counts
      as written over what the question showed. */
  readonly #isAnswered = (what: What, field: Field, { asked, shown }: { asked: string; shown: string }, kept: boolean) => {
    const about = draftAbout(what)
    const key = this.#fieldKey(what, field, asked)
    // Whatever is in the field was typed before this answer.
    const isByHand = this.#typedHere.delete(key)
    const there = this.#draftNow(key)
    const joined = this.#joined.get(key)
    // Another window has put the two together, and only that one has a note of it.
    const isJoinedElsewhere = !isByHand && [bothTexts(asked, shown, field), bothTexts(shown, asked, field)].some((both) => both === there?.text)
    // A late draft can follow mine under the new ID. Either half can be mine.
    const other = kept && joined && joined.text === there?.text
      ? joined.mine === asked ? joined.theirs : joined.theirs === asked ? joined.mine : undefined
      : kept && isJoinedElsewhere ? shown : undefined
    const hasNewer = there !== undefined && other !== shown && there.text !== asked && there.text.trim() !== ''
    if (other !== undefined && other !== shown) {
      this.#setDraft(key, { from: shown, text: other })
      this.#saveDraft(key)
      this.#joined.delete(key)
    } else if (hasNewer && there.from !== shown) this.#setDraft(key, { ...there, from: shown })
    if (!kept) return
    if (there && !hasNewer) this.#putAway(key)
    // A late draft under the old ID could otherwise bring the discarded words back.
    const old = `${DRAFT}${about}.${field}`
    if (old !== key && this.#draftNow(old)?.text === asked) this.#putAway(old)
    // Still in the field, as a part of what was written since.
    if (hasNewer && isKeptIn(this.#draftNow(key)?.text ?? '', asked)) return
    this.#putAside(what, field, asked, shown, draftPlace(key).name)
  }

  readonly #putAside = (what: What, field: Field, asked: string, shown: string, name: string = field) => {
    const line = this.#line
    const undo = () => {
      const about = draftAbout(what)
      const mine = { from: shown, text: asked }
      if (line !== this.#line) {
        // The same ID can be another issue in other data. So the words wait until somebody
        // decides, with everything else that belongs to the data from before.
        line.add(keeps(`${DRAFT}${about}.${name}`, mine, null)).answer.catch(() => {
          // They are in the list of what isn't saved, with the reason.
        })
        return
      }
      this.#keepDraft(about, name, mine)
    }
    this.#tellPutAway({ what, field, text: asked, undo })
  }

  /** Each notice of an expired answer is shown once, even if its form is gone. */
  readonly takeDone = (): string[] => this.#line.done.splice(0)

  #tellPutAway(one: PutAway) {
    if (this.#hearers.size === 0) this.#unheard.push(one)
    for (const tell of [...this.#hearers]) tell(one)
  }

  /** Tells of each text of the owner's that the window puts away, so that something says it
      and offers the way back: `<NotSaved />` does. What was put away before anybody listened
      comes at once. Gives back what ends it. */
  readonly onPutAway = (tell: (one: PutAway) => void): (() => void) => {
    this.#hearers.add(tell)
    for (const one of this.#unheard.splice(0)) tell(one)
    return () => {
      this.#hearers.delete(tell)
    }
  }

  /** The server has an edit. If the draft of that field says the same, it has done its work. If
      somebody has gone on writing, they write on top of what was saved from now on. */
  readonly #fieldSaved = (what: What, { field, from, to }: Change) => {
    if (typeof to !== 'string') return
    // Under the ID that the issue has now: that is where `write` keeps it.
    const key = this.#fieldKey(what, field, to)
    const draft = this.#draftNow(key)
    // Another text of this field comes after it. So whoever has gone back to this one meanwhile
    // wrote it anew, and it isn't saved yet.
    const isPassed = this.#line.hasOnItsWay((op) => changesOf(op).some((one) =>
      one.change.field === field && one.change.to !== to && this.#calledNow(draftAbout(one.what)) === this.#calledNow(draftAbout(what))))
    if (draft?.text === to && !isPassed) this.#putAway(key)
    else if (draft && (draft.from === from || draft.text === to)) this.#goesOnFrom(key, draft, to)
  }

  #goesOnFrom(key: string, draft: Draft, from: string) {
    const next = { ...draft, from }
    if (this.#typedHere.has(key)) this.#typedHere.set(key, next)
    this.#setDraft(key, next)
  }

  // ---- An issue that has another ID by now ----

  /** Takes from an answer which ID an issue has now: the page of an issue that was asked for
      under an old one, and the answer to a move. `asked`: when its call was sent, or nothing if
      nobody knows how old the answer is. */
  #namesNow(op: Op, ok: JsonValue, asked: number | undefined) {
    if (typeof op !== 'object') return
    if ('view' in op && typeof ok === 'object' && ok !== null && 'id' in ok && typeof ok.id === 'string') this.#isCalled(op.view.id, ok.id, asked)
    if (isMove(op) && typeof ok === 'object' && ok !== null) {
      for (const moved of (ok as unknown as Partial<MovedToTeam>).issues ?? []) this.#isCalled(moved.from, moved.to, asked)
    }
  }

  /** Which data the window works with: another number once the owner has gone back to a backup.
      The number of an event is only good for the data that it came from, as another event can have
      the same one elsewhere. */
  readonly whichData = (): number => this.#otherData

  /** The ID that an issue has now, by one that it had, as far as this window was told. */
  readonly calledNow = (id: string): string => this.#calledNow(id)

  /** The ID that something has now. What is no issue, or was never moved, is called as it is. */
  #calledNow(about: string): string {
    let now = about
    // An issue that went back and forth: never round in a circle.
    for (let turns = 0; turns < 8; turns++) {
      const next = this.#renamed.get(now)
      if (next === undefined) break
      now = next
    }
    return now
  }

  #isCalled(old: string, now: string, asked: number | undefined) {
    // An answer that was asked for before the window heard what it knows can be the older one
    // of the two: answers come in any order. So it changes no name. If it says another ID
    // than the window knows, only a new question can tell which one holds.
    if (asked === undefined || asked < (this.#namedAt.get(old) ?? this.#namesSince)) {
      if (now !== (this.#renamed.get(old) ?? old)) this.#askWhatItIsCalled(old)
      return
    }
    this.#namedAt.set(old, ++this.#moments)
    if (this.#renamed.get(old) === now) return
    // It is called as it was asked for. If the window knew another ID for it, it is back.
    if (old === now) {
      if (this.#renamed.delete(old)) this.#draw()
      return
    }
    // It may have been there before, and be back.
    this.#renamed.delete(now)
    this.#renamed.set(old, now)
    this.#takeAlong()
    this.#draw()
  }

  /** Something happened to these issues, and it may be that one of them has another ID again:
      a move can be taken back. Ask even if no screen watches that issue any more, because a
      draft can still be on its way. Until the answer is here the window goes on by what it
      knew, or a field would lose its draft for a moment at each thing that happens to its issue.
      It takes no draft along meanwhile, because the issue may no longer have that ID. */
  #mayBeCalledAnew(issues: readonly string[]) {
    for (const [old, now] of [...this.#renamed]) {
      if (issues.includes(old) || issues.includes(now)) this.#askWhatItIsCalled(old)
    }
  }

  /** Asks for the page of an issue by an ID that it had, to hear which one it has now. If
      Nonlinear doesn't answer, that is asked again when it is back. */
  #askWhatItIsCalled(old: string) {
    const number = ++this.#namings
    this.#unnamed.set(old, number)
    // Only the last answer counts: an older one is from before something else happened.
    const isLast = () => this.#unnamed.get(old) === number
    this.#look({ view: { id: old } }).then(
      () => {
        if (!isLast()) return
        this.#unnamed.delete(old)
        this.#takeAlong()
        this.#draw()
      },
      (why: unknown) => {
        // There is no such issue any more. Nothing is left to ask, or to go by.
        if (!isLast() || !(why instanceof Refused) || why.status === 503 || why.status === 401) return
        this.#unnamed.delete(old)
        if (this.#renamed.delete(old)) this.#draw()
      },
    )
  }

  /** What the window has under an ID that an issue had before goes to the one that it has now:
      what is still being typed, and what the server keeps under the old one because it got
      there after the move. Nothing is written over. */
  #takeAlong() {
    if (this.#renamed.size === 0) return
    const places = (key: string) => {
      if (!isDraftKey(key)) return undefined
      const { about, name } = draftPlace(key)
      // Not while the window isn't sure what it is called now.
      if (this.#unnamed.has(about)) return undefined
      const now = this.#calledNow(about)
      if (now === about) return undefined
      return { about: now, name }
    }
    for (const [key, draft] of [...this.#typedHere]) {
      const place = places(key)
      if (!place) continue
      this.#typedHere.delete(key)
      this.#typedHere.set(`${DRAFT}${place.about}.${place.name}`, draft)
    }
    for (const [key, { value, timer }] of [...this.#typing]) {
      const [place, draft] = [places(key), asDraft(value ?? undefined)]
      if (!place || !draft) continue
      clearTimeout(timer)
      this.#typing.delete(key)
      this.#takeOne(key, place, draft, true)
    }
    // What was sent and has no answer yet is still a draft that a field shows. It doesn't wait for
    // the answer: the next letter would begin anew.
    for (const key of [...this.#seen.prefs.keys()]) {
      const place = this.#tookAlong.has(key) ? undefined : places(key)
      const draft = place && asDraft(this.#line.newestOf(key)?.value)
      if (place && draft) this.#takeOne(key, place, draft, true)
    }
    for (const { key, value } of this.#draftsSaid) {
      const [place, draft] = [places(key), asDraft(value)]
      // A newer save may have arrived while these drafts were being read.
      if (!place || !draft || this.#line.newestOf(key) !== undefined) continue
      const to = `${DRAFT}${place.about}.${place.name}`
      // The save asks for this draft again. Only the copy read back from the server
      // lets us put the old one away, even if another window made the copy.
      const saved = asDraft(this.#saidDraft(to))
      const took = this.#tookAlong.get(key)
      // Unless the ID of now has nothing, and nobody here did that: then this is the only copy.
      if (took?.texts.has(draft.text) && ((saved ?? took.isOver) || this.#typing.has(to) || this.#line.newestOf(to))) {
        // Its words went along already, and somebody may have written on, or sent them.
        // The old one stays until the new one is safe, and that needn't wait for a pause.
        this.#saveDraft(to)
        if (this.#line.newestOf(to)) continue
        this.call({ window: { set_draft: { key, there: draft.text, value: null, ...(saved && { copied_to: [to, saved.text] }) } } }).catch(() => {
          // A changed copy is read again. Other refusals stay in the line.
        })
        continue
      }
      if (saved && isDraftKept(saved, draft, place.name)) {
        if (!this.#line.newestOf(to)) {
          this.call({ window: { set_draft: { key, there: draft.text, value: null, copied_to: [to, saved.text] } } }).catch(() => {
            // A changed copy is read again. Other refusals stay in the line.
          })
        }
        continue
      }
      this.#takeOne(key, place, draft, false)
      // Nobody is typing this one: there is no pause to wait for.
      this.#saveDraft(to)
    }
  }

  /** Takes one along to the ID of now. */
  #takeOne(key: string, { about, name }: { about: string; name: string }, draft: Draft, isMine: boolean) {
    const wrote = [...(this.#wrote.get(key) ?? []), ...(isMine ? [draft.text] : [])]
    this.#tookAlong.set(key, { texts: new Set([...wrote, draft.text]), isOver: false })
    if (!wrote.includes(draft.text)) {
      this.#keepDraft(about, name, draft)
      return
    }
    const to = `${DRAFT}${about}.${name}`
    // The server takes along what it has, too, and that can be an earlier half of the same.
    // None there isn't the same as one that somebody emptied.
    const there = this.#draftNow(to)
    const half = there ? wrote.lastIndexOf(there.text) : -1
    if (half < 0) this.#keepDraft(about, name, draft)
    else if (half < wrote.lastIndexOf(draft.text)) this.#setDraft(to, draft)
  }

  /** Whether a text under the ID of now is what this window wrote itself under an old one. */
  #isOwnHalf(key: string, text: string): boolean {
    return [...this.#tookAlong].some(([old]) => this.#isOldOf(old, key) && this.#wrote.get(old)?.includes(text) === true)
  }

  /** Whether a draft had this key before its issue got the ID of the other one. */
  #isOldOf(old: string, key: string): boolean {
    const [was, is] = [draftPlace(old), draftPlace(key)]
    return old !== key && was.name === is.name && this.#calledNow(was.about) === is.about
  }

  /** A draft as it is at this moment, with the last letter. */
  #draftNow(key: string): Draft | undefined {
    // A move can bring two drafts in the same load, before either has been drawn.
    const here = this.#typing.get(key) ?? this.#line.newestOf(key)
    return asDraft(here ? here.value : this.#saidDraft(key))
  }

  // ---- Choices and drafts ----

  readonly setPref = (key: string, value: JsonValue) => {
    const line = this.#previous ?? this.#line
    line.add(keeps(key, value, this.#believed(key))).answer.catch(() => {
      // It is in the list of what isn't saved, with the reason.
    })
  }

  readonly #saidDraft = (key: string): JsonValue | undefined => this.#draftsSaid.find((one) => one.key === key)?.value

  readonly #believed = (key: string): string | null => {
    const over = this.#over.get(key)
    return over === undefined ? textOf(this.#saidDraft(key)) : over
  }

  /** Another window wrote something else into a draft before this one's text got there, so
      this one wasn't saved. Nothing is written over and nobody is asked: theirs stays, and
      what this window has by now comes below it, as one draft. Of two choices the newer one
      stays, with what stood there when it was chosen. If this window wanted to put
      the draft away, it stays as the other window left it. */
  readonly #isOtherDraft = (key: string, mine: JsonValue, now: JsonValue, copiedTo?: string) => {
    // What the server says is there is newer than anything that was loaded.
    const at = this.#draftsSaid.find((one) => one.key === key)?.at ?? Date.now()
    const others = this.#draftsSaid.filter((one) => one.key !== key)
    this.#draftsSaid = now === null ? others : [{ key, value: now, at }, ...others]
    this.#over.set(key, textOf(now))
    this.#toldSince.set(key, this.#loads)
    this.#old.named.add(key)
    if (copiedTo) this.#old.named.add(copiedTo)
    this.#reloadSoon()
    // What this window has by now: the last letter, or a newer text that waits to be sent.
    const typing = this.#typing.get(key)
    const [here, theirs] = [asDraft(typing ? typing.value : mine), asDraft(now)]
    // It is no other window's: the server took it along when the issue went to another team.
    const isOwn = theirs !== undefined && this.#isOwnHalf(key, theirs.text)
    const both = (): Draft | undefined => {
      if (!here || !theirs || theirs.text.trim() === '' || isOwn) return here
      if (isDraftKept(theirs, here)) return undefined
      if (isDraftKept(here, theirs)) return here
      return { from: theirs.from, text: joinedDraftText(theirs.text, here.text, draftPlace(key).name) }
    }
    const kept = both()
    clearTimeout(typing?.timer)
    this.#typing.delete(key)
    this.#line.passed(key)
    if (!kept) {
      if (isOwn && !here) this.#putAway(key)
      return
    }
    this.#setDraft(key, kept)
    if (here && theirs && kept !== here) this.#joined.set(key, { text: kept.text, mine: here.text, theirs: theirs.text })
    this.#saveDraft(key)
  }

  readonly preferences = () => this.#seen.prefs

  readonly prefKeys = (prefix: string) => [...this.#seen.prefs.keys()].filter((key) => key.startsWith(prefix))
  readonly pref = (key: string): JsonValue | undefined => this.#seen.prefs.get(key)

  /** Keeps what somebody writes, from the first letter on. `shown` is what the field showed
      before that: it is noted at the first letter and kept, and an edit goes by it later. So
      what somebody else changes while the owner types is never written over without a question.
      `null` throws the draft away, whatever it says. After a send, use `putAway`.

      `kind`: whether somebody writes words here or picks something. Two windows can each have
      another one while Nonlinear is away. Two texts are joined then, and of two choices the
      newer one stays. */
  readonly write = (about: string, name: string, text: string | null, shown = '', kind: DraftKind = 'words') => {
    const key = `${DRAFT}${this.#calledNow(about)}.${name}`
    this.#joined.delete(key)
    const previous = name === this.pageDraft ? this.#typedHere.get(key) : this.#draftNow(key)
    const draft: Draft | null = text === null ? null : { from: draftFrom(previous, shown, kind), text, ...(kind === 'choice' && { chosen: Date.now() }) }
    if (draft) this.#typedHere.set(key, draft)
    else this.#typedHere.delete(key)
    this.#setDraft(key, draft)
  }

  /** More was typed while saving a version. Ask the server to check
      both drafts before it clears the old one, even after a lost reply. */
  readonly continueDraft = (about: string, name: string, next: string, sent: string) => {
    const prefix = `${DRAFT}${this.#calledNow(about)}.`
    const key = prefix + name
    const to = prefix + next
    const draft = this.#draftNow(key)
    if (!draft || draft.text === sent || key === to) {
      this.putAway(about, name, sent)
      return true
    }
    if (this.#draftNow(to)) return false
    this.#saveDraft(key)
    this.#keepDraft(about, next, { from: sent, text: draft.text }, true)
    this.#continued.set(key, { to, text: draft.text, expected: draft.text })
    return true
  }

  // A deletion would displace a queued save of the same key. Wait for
  // both writes to leave the line and for both copies to be read back.
  #finishContinuations() {
    for (const [key, move] of this.#continued) {
      const { to, text, expected } = move
      if (this.#typing.has(key) || this.#typing.has(to) ||
        this.#line.newestOf(key) !== undefined || this.#line.newestOf(to) !== undefined) continue
      // An absent copy or another window’s words do not confirm this move.
      if (textOf(this.#saidDraft(key)) !== text || textOf(this.#saidDraft(to)) !== expected) continue
      this.call({ window: { set_draft: { key, there: text, value: null, ...(expected !== null && { copied_to: [to, expected] }) } } }).then(() => {
        if (this.#continued.get(key) === move) this.#continued.delete(key)
      }, () => {
        // Keep both drafts. A later reload can confirm the copy again.
      })
    }
  }

  /** Blur, unmount and window close all flush the same edit. A second write must
      wait until the first has advanced the draft's starting text. */
  readonly savePage = (page: number, shown?: (sent: string, result: { at: number; text: string } | undefined) => void, refused?: (sent: string, why: string) => void) => {
    const about = `page-${String(page)}`
    const key = `${DRAFT}${about}.${this.pageDraft}`
    const draft = this.#typedHere.get(key)
    if (!draft || this.#previous || this.#closed) return
    const writing = this.#pageWrites.get(page)
    if (writing) {
      writing.flush = true
      return
    }
    const pending = { flush: false }
    this.#pageWrites.set(page, pending)
    const { text, from: start } = draft
    const finish = () => {
      if (this.#pageWrites.get(page) !== pending) return
      this.#pageWrites.delete(page)
      if (pending.flush && this.#typedHere.get(key)?.text !== text) this.savePage(page)
    }
    const { answer } = this.send({ write_page: { page, text, start, from: null, section: null, append: false, take_out: false, beside: false, cuts: false } }, (result) => {
      if (this.#pageWrites.get(page) !== pending) return
      if (result === undefined || (typeof result === 'object' && 'done' in result)) {
        shown?.(text, result && { at: result.done.at, text: result.done.text ?? text })
        if (this.#typedHere.get(key)?.text === text) this.#typedHere.delete(key)
        this.putAway(about, this.pageDraft, text, text)
      } else refused?.(text, 'Review the page and try saving again.')
      finish()
    })
    void answer.catch((why: unknown) => {
      // An expired reply also calls the success callback with no result.
      if (why instanceof Refused && typeof why.detail === 'object' && why.detail !== null && 'done' in why.detail && why.detail.done === true) return
      refused?.(text, why instanceof Error ? why.message : String(why))
      finish()
    })
  }

  /** Puts a draft away once the text that it had was sent and saved. If it says something else
      by now, somebody has gone on writing, and `leftOf` says what stays: in a comment what follows
      the sent words, and elsewhere all of it, written over what was sent. `saved`: for something
      that is there already, how it stands there now. Then it is written over that. */
  readonly putAway = (about: string, name: string, sent: string, saved?: string) => {
    const key = `${DRAFT}${this.#calledNow(about)}.${name}`
    const now = this.#draftNow(key) ?? (name === this.pageDraft ? this.#typedHere.get(key) : undefined)
    if (!now) return
    const left = leftOf(name, now, sent, saved)
    if (!left) this.#putAway(key)
    // The edit of a field has said already what it goes on from. With both texts in one that is
    // more than what was sent.
    else if (left !== now && now.from !== saved && this.#wentOn.get(key) !== now.from) {
      if (this.#typedHere.has(key)) this.#typedHere.set(key, left)
      this.#setDraft(key, left)
      this.#saveDraft(key)
    }
  }

  readonly #putAwayIf = (about: string, name: string, says: string) => {
    const key = `${DRAFT}${this.#calledNow(about)}.${name}`
    if (this.#draftNow(key)?.text === says) this.#putAway(key)
  }

  /** Nobody is writing it any more, so there is no pause to wait for. */
  #putAway(key: string) {
    this.#setDraft(key, null)
    this.#saveDraft(key)
  }

  /** Sends what somebody wrote into a field as an edit that expects what the field showed at
      the first letter. `typed` is for a field that is left: it sends only what was typed in this
      window since the field was last sent, or a question about it answered. `shown` is for
      Enter or a button: it sends what the field shows, also a draft from another day. Nothing
      if nothing was written, or if this text is in the line already, on its way or refused. An
      older text of the field that was refused goes: the field says something newer. The draft
      goes when the server has the text. `name` is that of the draft, if it isn't the field's.
      `then` as in `send`. */
  readonly saveField = (what: What, field: Field, which: 'typed' | 'shown', name: string = field, then?: SavedEdits): Promise<number[]> | undefined => {
    const about = this.#calledNow(draftAbout(what))
    const key = `${DRAFT}${about}.${name}`
    const draft = this.#draftNow(key)
    if (draft && name !== field) this.#sentFrom.set(`${about} ${draft.text}`, name)
    const mine = this.#typedHere.delete(key)
    if (which === 'typed' && !mine) return undefined
    if (!draft) return undefined
    const isOfIt = (op: Op) => {
      const [one, ...more] = changesOf(op)
      return one !== undefined && more.length === 0 && same(one.what, what) && one.change.field === field
    }
    const isThis = (op: Op) => isOfIt(op) && changesOf(op)[0]?.change.to === draft.text
    // Enter and then leaving the field, or leaving it again after a no: once is enough.
    const before = this.#line.unsaved().findLast(({ op, needsYou }) => !needsYou && isOfIt(op))
    const from = before ? (changesOf(before.op)[0]?.change.to ?? draft.from) : draft.from
    if (draft.text === from) {
      if (!before) this.#putAway(key)
      return undefined
    }
    if (!before && this.#line.unsaved().some(({ op }) => isThis(op))) return undefined
    return this.edit([{ what, changes: [{ field, from, to: draft.text }] }], then)
  }

  #setDraft(key: string, value: Draft | null) {
    this.#continued.delete(key)
    for (const move of this.#continued.values()) if (move.to === key) move.expected = value?.text ?? null
    // Somebody writes there anew, as after the issue went back.
    if (value) this.#tookAlong.delete(key)
    for (const [old, took] of this.#tookAlong) if (this.#isOldOf(old, key)) this.#tookAlong.set(old, { ...took, isOver: value === null })
    clearTimeout(this.#typing.get(key)?.timer)
    const save = () => {
      this.#saveDraft(key)
    }
    // What this text is written over, as far as this window knows.
    if (!this.#over.has(key)) this.#over.set(key, textOf(this.#saidDraft(key)))
    // Not the object itself: the next letter would change what a screen holds.
    this.#typing.set(key, { value: value && { ...value }, timer: setTimeout(save, this.#patience.typing) })
    this.#draw()
  }

  // Include the last letters typed while the window still showed the old board.
  #finishDrafts() {
    for (const key of [...this.#typing.keys()]) this.#saveDraft(key, true)
    this.#typedHere.clear()
    this.#pageWrites.clear()
    this.#joined.clear()
    this.#sentFrom.clear()
    this.#wentOn.clear()
    this.#over.clear()
  }

  #saveForClose() {
    for (const one of this.#beside.values()) {
      if (callName(one.op) === 'code_draft' && one.canAgain && !one.needsYou) one.again()
    }
    if (this.#previous) this.#finishDrafts()
    else this.saveDrafts()
  }

  /** Saves at once what is still being typed. */
  readonly saveDrafts = () => {
    for (const key of [...this.#typing.keys()]) this.#saveDraft(key)
  }

  #saveDraft(key: string, finishing = false) {
    const typing = this.#typing.get(key)
    if (!typing || (this.#previous && this.#loading && !finishing)) return
    clearTimeout(typing.timer)
    this.#typing.delete(key)
    const draft = asDraft(typing.value ?? undefined)
    if (draft && isDraftKey(key)) this.#wrote.set(key, [...(this.#wrote.get(key) ?? []), draft.text].slice(-KEPT_HALVES))
    this.setPref(key, typing.value)
  }

  /** The drafts of one thing. The same object as long as they say the same. */
  readonly drafts = (about: string): Drafts => {
    const known = this.#drafts.get(about)
    if (known) return known
    const now = this.#draftsOf(`${DRAFT}${this.#calledNow(about)}.`)
    const before = this.#draftsBefore.get(about)
    const seen = before && same(before, now) ? before : now
    this.#drafts.set(about, seen)
    return seen
  }

  /** Every draft there is, the one that was saved last first. */
  readonly allDrafts = (): readonly DraftLine[] => {
    if (this.#draftLines) return this.#draftLines
    const saved = new Map(this.#draftsSaid.map((one) => [one.key, one]))
    const lines: DraftLine[] = []
    for (const [key, value] of this.#seen.prefs) {
      const draft = isDraftKey(key) ? asDraft(value) : undefined
      if (!draft) continue
      const there = saved.get(key)
      lines.push({ ...draft, ...draftPlace(key), at: there && same(draft, asDraft(there.value)) ? there.at : null })
    }
    lines.sort((one, other) => (other.at ?? Infinity) - (one.at ?? Infinity) || 0)
    this.#draftLines = same(this.#linesBefore, lines) ? this.#linesBefore : lines
    this.#linesBefore = this.#draftLines
    return this.#draftLines
  }

  #draftsOf(start: string): Drafts {
    const drafts: Record<string, Draft> = {}
    const states: Record<string, DraftState> = {}
    for (const [key, value] of this.#seen.prefs) {
      const draft = key.startsWith(start) ? asDraft(value) : undefined
      if (!draft) continue
      const name = key.slice(start.length)
      drafts[name] = draft
      states[name] = this.#draftState(key)
    }
    // Removing a saved copy in another window must not clear this editor.
    const local = this.#typedHere.get(start + this.pageDraft)
    if (local) drafts[this.pageDraft] = local
    return { drafts, states }
  }

  #draftState(key: string): DraftState {
    const { state, says = '' } = this.#line.stateOf(key) ?? {}
    if (state === 'refused' || state === 'changed') return { state: 'refused', says }
    if (state === 'only_here') return { state, says }
    if (state === undefined && !this.#typing.has(key)) return { state: 'saved' }
    if (this.#standing.is === 'over') return { state: 'only_here', says: words.over }
    if (this.#previous) return { state: 'only_here', says: words.otherData }
    return this.#standing.is === 'here' ? { state: 'saving' } : { state: 'only_here', says: words.onlyHere }
  }

  // ---- What the screens see ----

  readonly standing = (): Standing => this.#standing
  readonly rows = (team = ''): readonly IssueRow[] => {
    const known = this.#seen.lists.get(team)
    if (known) return known
    const all = [...this.#seen.rows.values()]
    const list = (team === '' ? all : all.filter((row) => row.team === team)).sort(byTeamAndNumber)
    this.#seen.lists.set(team, list)
    return list
  }
  readonly row = (id: string): IssueRow | undefined => this.#seen.rows.get(id)
  readonly basics = (): SharedBasics | undefined => this.#seen.basics

  /** Also what the server has just saved, until the screen has loaded it. */
  readonly unsaved = (): readonly Unsaved[] => this.#seen.unsaved

  /** Nothing here is sent, retried or put on a field until the owner takes it along. */
  #fromBefore(entry: Before): Unsaved {
    const { op } = entry
    const canAgain = !isForFolder(op)
    const otherData = canAgain ? words.otherData : words.otherFolder
    const remove = () => {
      const i = this.#before.indexOf(entry)
      if (i < 0) return false
      this.#before.splice(i, 1)
      return true
    }
    return {
      ...entry, first: entry.key, state: 'only_here', says: this.#standing.is === 'over' ? words.over : otherData, needsYou: true, canDrop: true, canAgain,
      answer: () => undefined,
      again: () => {
        if (!canAgain || this.#previous || this.#standing.is === 'over' || !remove()) return
        const pref = prefOf(op)
        const draft = pref && isDraftKey(pref.key) && asDraft(pref.value)
        if (pref && draft) {
          const { about, name } = draftPlace(pref.key)
          this.#keepDraft(about, name, draft, true)
          this.#draw()
        } else {
          // A backup can have the saved reply even if this window never heard it.
          const { saved, sent } = this.#told(op, 'taken along')
          const { answer } = this.#line.add(op, saved, { repeat: entry.repeat, id: entry.id })
          sent(answer)
          answer.catch(() => {
            // The new request has its own place in Not saved.
          })
        }
      },
      drop: () => {
        if (!remove()) return () => undefined
        this.#draw()
        let used = false
        return () => {
          if (used) return undefined
          used = true
          return this.#line.restore(this.#before, entry)
        }
      },
    }
  }

  /** Hears of every change that this window sends, wherever that is, until what comes back is
      called. */
  readonly hears = (hears: Hears): (() => void) => {
    const mine: Hears = (op, how) => hears(op, how)
    this.#ears.add(mine)
    return () => {
      this.#ears.delete(mine)
    }
  }

  /** Some part of the window shows these by itself, until what comes back is called. */
  readonly showsItself = (which: (one: Unsaved) => boolean): (() => void) => {
    const mine = { which }
    this.#showers.add(mine)
    this.#draw()
    return () => {
      this.#showers.delete(mine)
      this.#draw()
    }
  }

  /** For whoever sends changes one after the other and knows alone what comes next. What waits
      there, or was refused, is no call that the line could send, and still it is said like one
      and the window doesn't close over it. Give `is` how it stands, and nothing once it is in the
      line or over. By `key` it is found in `unsaved`. */
  readonly keepsBeside = (): { key: number; is: (one: Beside | undefined) => void } => {
    const key = --this.#besides
    return {
      key,
      is: (one) => {
        if (!one && !this.#beside.has(key)) return
        if (one?.needsYou === true && this.#beside.get(key)?.needsYou !== true) this.#noesBeside++
        if (one) this.#beside.set(key, { canAgain: true, ...one, key, first: key, answer: () => undefined })
        else this.#beside.delete(key)
        this.#draw()
      },
    }
  }

  /** What isn't saved, and nobody else shows. */
  readonly unshown = (): readonly Unsaved[] => this.#unshown

  /** Whether closing the window now would lose something, also a letter that was just typed. */
  readonly hasUnsaved = (): boolean => this.#typing.size > 0 || this.#files > 0 || this.#beside.size > 0 || this.#line.hasUnsaved() || this.#before.length > 0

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
    const now: Standing = { is: 'away', asOf, ...(this.#trouble !== undefined && { says: this.#trouble }) }
    if (same(this.#standing, now)) return
    this.#line.isAlone()
    this.#set(now)
  }

  #isOver(says: string) {
    if (this.#standing.is === 'over') return
    this.#isSure = false
    this.#standing = { is: 'over', asOf: this.#lastHeard, says }
    this.#saveForClose()
    this.#previous = undefined
    this.#line.hold()
    clearTimeout(this.#wordAgain)
    clearTimeout(this.#wordEnd)
    this.#stream?.abort()
    this.#wordStream?.abort()
    this.#wake?.()
    this.#draw()
  }

  #makeSeen(asked: Asked, { basics, onTop }: Pick<There, 'basics' | 'onTop'>) {
    const { op, said, madeOf } = asked
    const isAsBefore = !isView(op) || (madeOf.basics === basics && isSameList(madeOf.onTop, onTop))
    if (madeOf.said === said && isAsBefore) return
    asked.madeOf = { said, basics, onTop }
    const seen = isView(op) ? { ...said, answer: viewSeen(said.answer, { basics, onTop }) } : said
    if (!same(asked.seen, seen)) asked.seen = seen
  }

  /** Works out what the screens see, and tells them. */
  #draw() {
    // Where this window writes nothing of its own any more, what the server says counts again.
    for (const key of [...this.#over.keys()]) {
      if (!this.#typing.has(key) && this.#line.newestOf(key) === undefined) this.#over.delete(key)
    }
    const there = {
      rows: this.#rows,
      basics: this.#basics,
      drafts: this.#draftsSaid,
      onTop: this.#line.onTop(),
      typing: [...this.#typing].map(([key, { value }]) => [key, value] as const),
      unsaved: [
        ...this.#line.unsaved(true),
        ...this.#beside.values(),
        ...this.#before.map((entry) => this.#fromBefore(entry)),
      ],
    }
    this.#seen = see(there, this.#seen)
    for (const [key, { text }] of this.#joined) {
      if (textOf(this.#seen.prefs.get(key)) !== text) this.#joined.delete(key)
    }
    for (const [key, mine] of this.#typedHere) {
      const shown = asDraft(this.#seen.prefs.get(key))
      // During a move the drafts reach the new ID one at a time.
      if (shown && (shown.text !== mine.text || shown.from !== mine.from)) this.#typedHere.delete(key)
    }
    const isShown = (one: Unsaved) => [...this.#showers].some(({ which }) => which(one))
    this.#unshown = this.#seen.unsaved.filter((one) => one.state !== 'said' && (one.before !== undefined || !isShown(one)))
    this.#draftsBefore = new Map([...this.#draftsBefore, ...this.#drafts].slice(-KEPT * 10))
    this.#drafts = new Map()
    this.#draftLines = undefined
    for (const asked of this.#asked.values()) this.#makeSeen(asked, there)
    for (const tell of [...this.#listeners]) tell()
  }
}

/** Two lists of quotes have to stay one readable list. Both windows may have begun with the same quotes. */
function joinedDraftText(there: string, mine: string, name: string) {
  if (name !== CODE_QUOTES_DRAFT) return bothTexts(there, mine, name)
  const saved = quotesIn(there)
  const keys = new Set(saved.map(({ key }) => key))
  return JSON.stringify([...saved, ...quotesIn(mine).filter(({ key }) => !keys.has(key))])
}

const isSameList = (some: readonly OnTop[], others: readonly OnTop[]) =>
  some.length === others.length && some.every(({ op, at }, i) => op === others[i]?.op && at === others[i].at)

const isOpenPull = ({ state }: IssueRow['pulls'][number]) => state === 'open' || state === 'draft'
const isCurrent = ({ finished_at }: IssueRow, now: number) => finished_at === null || finished_at >= now - LINGERS

/** Somebody looks at it, and it has to be asked for anew. */
const isWanted = ({ isOld, watchers }: Asked) => isOld && watchers.size > 0

const basicParts: ReadonlySet<Part> = new Set<Part>(['teams', 'projects', 'labels', 'crew', 'prefs'])

/** A call that gives issues another ID. */
const isMove = (op: Op) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'move_to_team' in op.owner

/** Whether one of these messages is in a part of a room. `posts`: `null` if it can be any. */
function hasSaid(page: RoomPage | undefined, posts: readonly SaidId[] | null): boolean {
  if (posts === null) return true
  // Until the first answer nobody knows what is in it.
  return posts.length > 0 && (!page || page.lines.some((line) => 'said' in line && posts.some((post) => same(post, line.said.id))))
}

function goesBy({ watchers, op, said }: Asked, touches: (id: string) => boolean, issues: readonly string[], parts: readonly Part[], posts: readonly SaidId[] | null = []): boolean {
  const any = issues.length > 0
  if (isView(op)) {
    const view = said.answer as unknown as Partial<IssueView> | undefined
    if (parts.includes('pulls') && (!view || view.pulls?.some(isOpenPull))) return true
    // Of the crew only names stand in there. Whoever claims something else changes nothing of it: that
    // happens all day long, and a window can have hundreds of issues that it goes by.
    if (parts.some((part) => part === 'teams' || part === 'labels' || part === 'names')) return true
    // Until the first answer we don't know which issues it links to.
    if (any && !view && !said.isGone) return true
    if (touches(op.view.id) || view?.links?.some(({ issue }) => touches(issue))) return true
    // A text that lost its last mention no longer names this issue on the server.
    if (view?.named_in?.some(({ id }) => touches(id))) return true
    if (any && view?.named_in && (view.named_in_total ?? 0) > view.named_in.length) return true
  }
  // A lead’s question depends on the current assignment, even without a chat
  // event. Other conversations don't need refreshing when a project changes.
  if (parts.some((part) => part === 'projects' || part === 'crew' || part === 'teams') && changeName(op) === 'chat open') {
    const page = said.answer as unknown as ChatPage | undefined
    if (!page || page.chat.lead_project !== undefined) return true
  }
  // A listed issue can change its title or leave the list when it closes.
  if (any && op === 'rooms') {
    const rooms = said.answer as AnswerTo<'rooms'> | undefined
    if (rooms?.some(({ room }) => typeof room === 'object' && 'issue' in room && touches(room.issue))) return true
  }
  // A source that just lost its last mention is only in the previous answer.
  if (typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'named_in' in op.window) {
    const lines = said.answer as { id: string }[] | undefined
    if (lines?.some(({ id }) => touches(id))) return true
  }
  return [...watchers].some(
    (by) =>
      (by.anyIssue === true && any) ||
      (by.team !== undefined && issues.some((id) => id.startsWith(`${by.team ?? ''}-`))) ||
      by.issues?.some(touches) === true ||
      by.parts?.some((part) => parts.includes(part)) === true ||
      (by.said === true && hasSaid(said.answer as RoomPage | undefined, posts)),
  )
}
