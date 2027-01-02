import { ACCEPTED } from '../parts/drafts.ts'
import type { Change } from '../wire/Change.ts'
import type { Field } from '../wire/Field.ts'
import type { Op } from '../wire/Op.ts'
import type { Reply } from '../wire/Reply.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { callName, dialogFor } from './calls.ts'
import { Lost, Refused } from './carrier.ts'
import { asFrom, bothTexts, changedIn, changesLinks, changesOf, choiceOf, claimIn, confirmed, conflictsWithProof, DRAFT, draftAbout, draftsOf, eachChange, hasSeen, isDraftKey, isKeptIn, isTyped, isWritten, keeps, nameAfter, ownerName, prefOf, prefThing, putOnto, rebase, savedForm, statusNumber, textOf, thingsOf, withoutChange, writtenIn } from './ops.ts'
import type { OnTop } from './seen.ts'
import { same } from './shown.ts'
import { words } from './words.ts'

// Everything that changes something waits here in one line, until the server has it and the
// screen shows what the server says about it. Nothing leaves the line without a word: it is
// saved, or somebody lets it go.

export type Winner = 'mine' | 'theirs' | 'both'

/** A change that the page hasn't caught up with.
    - `said`: saved, while a box could still show the old question or issue.
    - `saving`: it is on its way.
    - `only_here`: it waits, because Nonlinear doesn't answer, has given no answer about this
      one yet, or has other data now.
    - `refused`: the server said no, and why.
    - `changed`: somebody else changed the field first. `both` has the two values. */
export interface Unsaved {
  key: number
  /** The number that `send` gave. It stays when this is saved again, and `key` is a new one then. */
  first: number
  op: Op
  /** When this was written, if it belongs to earlier data. */
  before?: number
  state: 'said' | 'saving' | 'only_here' | 'refused' | 'changed'
  says: string
  /** The mark of a question in the server's refusal. */
  shown?: string
  linkInTrash?: { id: string; event: number; title: string }
  /** It doesn't go by itself any more. Somebody has to decide what becomes of it. */
  needsYou: boolean
  /** `about`: an issue's ID, or what the thing is and its name, for a sentence. `what`: the
      thing as this call names it. One call can change the same field of several things, and
      only one of them is in question: `mine` is what the owner wants for that one. */
  both?: { about: string; what?: What; field: Field; now: JsonValue; mine: JsonValue }
  /** Sends it once more, for what is there now. Nothing happens while it goes by itself. */
  again: () => void
  /** It can be let go now: somebody has to decide about it, or it only waits because
      Nonlinear is away. Not while it is being sent, and not once the server has it. */
  canDrop: boolean
  /** Whether it may be sent again at all. */
  canAgain: boolean
  /** It was sent, and nobody knows whether Nonlinear did it. Whoever lets it go is told so. */
  mayBeDone: boolean
  /** Lets it go, if `canDrop`. Gives back what takes that back, for an "Undo". */
  drop: () => () => string | undefined
  /** Ends `changed`. With `theirs`, a text of the owner's is put away and the field shows what
      is there: the window says so, with an Undo. `both` is for two texts only: what is there
      now, and mine below it, to be tidied up by hand. `shown` is what the question showed as
      being there: the answer is for that value and for no other. If it is another one by now,
      "mine" and "both" are refused and asked again. Without it, it is what the refusal said. */
  answer: (which: Winner, shown?: JsonValue) => void
}

/** Just the change, with no promise or callback from the old data. */
export interface Before {
  key: number
  data: number
  before: number
  op: Op
  mayBeDone: boolean
  /** Repeat this exact request if doing it twice could make a second copy. */
  repeat?: string
  /** Its own number, if it keeps that whatever was said to it. */
  id?: string
  /** Undo asked for these words back, even if a newer choice wins. */
  restored?: true
}

interface Waiting {
  key: number
  at: number
  /** Since when something in its place waits. Whoever goes on typing puts a newer draft into the
      place of the one before with each pause, and nothing is saved all that time. */
  since: number
  /** Retrying an older edit never makes it newer than another refusal. */
  first: number
  /** Repeating a call under the same id never does it twice. */
  id: string
  op: Op
  things: readonly string[]
  choice: string | undefined
  /** `said`: the server has it, and the screen doesn't show yet what it says about it. */
  state: 'waiting' | 'sending' | 'said' | 'refused' | 'changed'
  /** It was sent, and nobody knows whether it was done. */
  unsure: boolean
  tries: number
  says: string
  shown?: string
  linkInTrash?: Unsaved['linkInTrash']
  /** What is there instead, once it is `changed`, and of which thing of the call. */
  clash?: { about: string; what?: What; field: Field; now: JsonValue }
  /** It isn't sent by itself any more, and why. */
  held?: string
  /** It shows on the screen until everything that this load brings is there. */
  untilLoad: number
  /** A form clears its drafts when it hears this answer. Its saved values must be visible first. */
  undoEvent?: number
  afterLoad?: JsonValue | Refused
  /** When it was sent last. */
  sentAt: number
  /** Somebody was told that it has no answer yet. */
  isSlow?: true
  /** The server ran into a fault with it, and may have done it all the same. */
  mayBeDone?: true
  /** It went out once as it is. The same request can't say another thing the next time. */
  wasSent?: true
  /** Who waits for its answer. Each of them hears the first thing that becomes of it. */
  tell: Tell[]
  /** What is to happen once the server has it, whenever that is: it stays with the change for
      as long as that can still be saved, also when nobody waits for an answer any more. */
  then: Then[]
}

type Then = (answer: JsonValue | undefined, saved: Op, undoEvent?: number) => void

interface Tell {
  kept: (answer: JsonValue) => void
  broken: (why: Error) => void
}

/** What the line needs from the store around it. */
export interface Around {
  send: (op: Op, id: string) => Promise<Reply>
  /** Whether the server is there, and is known to have the same data as before. */
  canSend: () => boolean
  isHere: () => boolean
  /** Somebody sent this one once more, whichever way. Whoever sent it at first has heard a no long
      ago, or that it was let go. `answer` is what becomes of this try. */
  goesAgain: (op: Op, answer: Promise<JsonValue>) => void
  /** The same as `canSend`, or it was so until a moment ago. */
  wasJustSure: () => boolean
  /** Why nothing can ever be sent from this window again. */
  forGood: () => string | undefined
  nextKey: () => number
  /** Asks for whatever a call changed. Gives the number of the load that will bring it, or 0
      if nothing on a screen can be another now. */
  askFor: (op: Op) => number
  /** The key is no good any more. */
  isOver: (why: Refused) => void
  /** What the server said last about a field, if this window knows it. */
  valueNow: (what: What, field: Field) => JsonValue | undefined
  /** What the owner is called on the server, if this window knows it. */
  ownerNow: () => string | null | undefined
  /** The same of a list of lines, which has to be asked for. Nothing if it isn't one. */
  listNow: (what: What, field: Field) => Promise<JsonValue> | undefined
  /** Whether the field of a check has these words already. */
  hasCheckDraft: (about: string, text: string) => boolean
  keepDraft: (about: string, name: string, draft: { from: string; text: string }, now?: boolean) => void
  /** Somebody answered the question about two texts of a field. `asked` is the owner's text
      that it was about, `shown` what it showed as being there. `kept`: that one stays. */
  isAnswered: (what: What, field: Field, texts: { asked: string; shown: string }, kept: boolean) => void
  putAside: (what: What, field: Field, text: string, from: string) => void
  /** The server has this change of a field. */
  saved: (what: What, change: Change) => void
  /** Puts the draft away if it still says this, and leaves it as it is if it doesn't. */
  putAwayIf: (about: string, name: string, says: string) => void
  /** The text that this window believes the server keeps as a draft. `null`: none. */
  believed: (key: string) => string | null
  /** The server has this value of a draft. */
  draftKept: (key: string, value: JsonValue) => void
  /** Another window wrote something else into a draft first, and `now` is what is there. `mine`
      wasn't saved: the newest text of it that this window has sent or was about to. */
  isOtherDraft: (key: string, mine: JsonValue, now: JsonValue, copiedTo?: string) => void
  draw: () => void
  /** How long is waited before the next try, by the number of the last one. */
  pause: (tries: number) => number
  /** After this long without an answer, a change is spoken of. */
  slow: number
}

/** A draft keeps its text in the field, whatever becomes of it. */
const isDraft = ({ op }: Waiting) => isDraftKey(prefOf(op)?.key ?? '')

const isSaidToBoxes = ({ choice, op }: Waiting) =>
  !prefOf(op) && (choice !== undefined || (typeof op === 'object' && ('comment' in op || 'learn' in op)))

// These must check the value, claim or losses the owner saw against the new data.
const withExpectations = new Set(['skip_automation', 'undo_automation', 'triage_rule', 'judge', 'edit', 'edit_issue', 'place', 'set_draft', 'move_to_team', 'join_labels', 'done', 'mark_done', 'undo', 'trash', 'put_back', 'restore_shown', 'empty_trash',
  'work_folder', 'may_merge', 'trust_author', 'goes_first', 'link_pull'])

/** A pasted list or a batch of hand edits has one number of its own, and goes under no other: by that the server knows it,
    whoever sends it again. A call that was refused has used nothing up. */
const keepsNumber = (op: Op) => ['create_many', 'change_part'].includes(callName(op))

/** It is sent by itself, now or as soon as Nonlinear answers. */
const isOnItsWay = ({ state, held }: Waiting) => state === 'sending' || (state === 'waiting' && held === undefined)

/** Since when it waits for Nonlinear: since it was sent, or since it could have been. */
const waitsSince = ({ state, sentAt, since }: Waiting) => (state === 'sending' ? sentAt : since)

// A slow answer may just mean the Mac is waiting for the owner.
const waitsForOwner = (one: Waiting) => one.state === 'sending' && dialogFor(one.op) !== undefined

// Undo concerns the whole edit, even if just one of its fields changed again.
const inPieces = (field: Field) => field === 'owners' || field === 'labels' || field === 'own' || field === 'links'
const choicesOf = ({ op, choice = choiceOf(op) }: { op: Op; choice?: string }) => choice === undefined
  ? changesOf(op).flatMap(({ what, change }) => inPieces(change.field) ? [] : [JSON.stringify([what, change.field])])
  : [choice]

// A single pick can replace the whole request. Keep typed edits and anything else it changes.
function singleChoice(op: Op) {
  const choice = choiceOf(op)
  if (choice !== undefined || changesLinks(op)) return choice
  const [one, more] = changesOf(op)
  if (one && !more && !isWritten(one.change.field) && !inPieces(one.change.field)) return JSON.stringify([one.what, one.change.field])
  return undefined
}

export class Line {
  readonly #around: Around
  #all: Waiting[] = []
  readonly data: number
  #before: Before[] | undefined
  // A newer save can rule out an Undo even after the save has left the line.
  readonly #dropped = new Map<string, Set<number>>()
  #noes = 0
  #later: ReturnType<typeof setTimeout> | undefined

  constructor(around: Around) {
    this.#around = around
    this.data = around.nextKey()
  }

  /** Puts a change in line. `answer` comes once the server has it, or with the first no.
      `then` happens once the server has it, also if that is after a no and "Save it again". */
  add(op: Op, then: readonly Then[] = [], { first, repeat, id = repeat }: { first?: number; repeat?: string; id?: string } = {}): { key: number; answer: Promise<JsonValue> } {
    const key = this.#around.nextKey()
    const at = Date.now()
    if (this.#before) {
      // The window still shows the old board while the new one loads.
      this.#remember(this.#before, { key, data: this.data, before: at, op, mayBeDone: false, ...(id !== undefined && keepsNumber(op) && { id }) })
      this.#around.draw()
      return { key, answer: Promise.reject(new Lost(words.otherData)) }
    }
    const answer = new Promise<JsonValue>((kept, broken) => {
      const tell: Tell[] = [{ kept, broken }]
      const after = [...then]
      const pref = prefOf(op)
      const choice = choiceOf(op)
      for (const { what, change } of changesOf(op)) this.#passedBy(what, change, first ?? key)
      const one: Waiting = {
        key, at,
        since: at,
        first: first ?? key,
        id: id ?? crypto.randomUUID(),
        ...(repeat && { mayBeDone: true }),
        op,
        choice,
        things: thingsOf(op, choice),
        state: 'waiting',
        unsure: false,
        tries: 0,
        says: words.saving,
        untilLoad: 0,
        sentAt: 0,
        tell,
        then: after,
      }
      const replaces = pref ? prefThing(pref.key) : choice
      for (const passed of replaces === undefined ? [] : this.#passed(replaces, one)) {
        if (isOnItsWay(passed)) one.since = Math.min(one.since, passed.since)
        if (pref) {
          tell.push(...passed.tell)
          after.push(...passed.then)
        } else {
          // A box only puts its draft away for its own yes.
          for (const { broken } of passed.tell) broken(new Lost(words.newerChoice))
        }
      }
      this.#all.push(one)
      if (this.#around.forGood()) this.#hold(one)
      this.#around.draw()
      this.send()
    })
    return { key, answer }
  }

  /** Of a choice, and of a draft, only the last one counts. Takes out those before it that
      nobody has been asked about, and gives them back. One that is held back
      goes too, also if it may have been done: else somebody could save the older text again,
      over the newer one. */
  #passed(thing: string, next?: Waiting) {
    const isPassed = (one: Waiting) =>
      one.things.includes(thing) && one.state !== 'said' && one.state !== 'sending' && (!one.unsure || one.held !== undefined)
    const gone = this.#all.filter(isPassed)
    for (const one of gone) this.#take(one, next)
    return gone
  }

  // A proof's line number can mean another line by now. A new check
  // replaces the decision, but its reason can be different.
  #reason(old: Op, next: Op) {
    if (typeof old !== 'object' || typeof next !== 'object') return
    if ('prove' in old && 'prove' in next && old.prove.text && old.prove.text !== next.prove.text) {
      return { id: old.prove.id, name: 'prove', text: old.prove.text }
    }
    if ('check' in old && 'check' in next && old.check.text !== ACCEPTED && !isKeptIn(next.check.text, old.check.text)) {
      return { id: old.check.id, name: 'check', text: old.check.text }
    }
    return undefined
  }

  #keepReason(one: Waiting, next: Op) {
    const reason = this.#reason(one.op, next)
    if (!reason || (reason.name === 'check' && this.#around.hasCheckDraft(reason.id, reason.text))) return
    this.#around.keepDraft(reason.id, reason.name, { from: '', text: reason.text }, true)
  }

  #newer(one: Waiting) {
    if (one.choice === undefined) return undefined
    return this.#all.findLast((other) => other.key > one.key && other.choice === one.choice)
  }

  /** Sends whatever can go. Of those that change the same thing the first one goes, and the
      next one after its answer: so no two answers can come the wrong way round. */
  send() {
    this.#lookLater()
    if (!this.#around.canSend()) return
    const busy = new Set<string>()
    let sent = false
    for (const one of this.#all) {
      if (!isOnItsWay(one)) continue
      const isFree = one.state === 'waiting' && !one.things.some((what) => busy.has(what))
      for (const what of one.things) busy.add(what)
      if (isFree) {
        this.#sendOne(one)
        sent = true
      }
    }
    if (sent) this.#around.draw()
  }

  /** At closing the window can go before the older choice gets its reply. */
  keepReasons() {
    // The page may stay open after all. Keep the words without taking out the request.
    for (const one of this.#all) {
      const next = this.#newer(one)
      if (next && isOnItsWay(one)) this.#keepReason(one, next.op)
    }
  }

  /** The page is thrown away, and nobody waits for it: the app asks first, with `leave` of the
      store, and this is for when it can't. WebKit cancels whatever is on its way, and lets only
      those through that are sent now. So all that has no answer goes once more, as the same
      request: the server does none of them twice. Nothing waits for another any more, nor for the
      stream: WebKit ends that first, and says only then that the page goes. Of a draft and of a
      choice only the last one goes, because an older one could get there after it. Edits on top of each other
      that were never sent go as one, for the same reason. If one of them was sent before, they can
      still arrive the wrong way round. */
  sendLast() {
    if (!this.#around.wasJustSure()) return
    this.#fold()
    this.keepReasons()
    const all = this.#all.filter(isOnItsWay)
    const isLast = (one: Waiting, i: number) => (one.choice === undefined && !prefOf(one.op)) || !all.slice(i + 1).some(({ things }) => things[0] === one.things[0])
    for (const one of all.filter(isLast)) {
      this.#asItGoes(one)
      this.#around.send(one.op, one.id).catch(() => {
        // Nobody is left to hear of it. If the window stays after all, it is sent as usual.
      })
      // A draft that goes on top of a save without an answer says that it expects that text.
      // If that save never got there, it would be refused, with nobody to hear of it. So it
      // goes a second time, as a request of its own, over what the server surely has. Only one
      // of the two fits what is there, and the other one changes nothing.
      const pref = prefOf(one.op)
      if (!pref || !('there' in pref) || pref.copied_to) continue
      const surely = this.#around.believed(pref.key)
      if (surely === pref.there) continue
      this.#around.send(keeps(pref.key, pref.value, surely), crypto.randomUUID()).catch(() => undefined)
    }
  }

  /** A draft says what its window believes is there, at the moment when it first goes: the
      text of its own save before this one if the server has that or is about to, and else
      what the store believes. */
  #asItGoes(one: Waiting) {
    const pref = prefOf(one.op)
    // A move puts away only the text that was copied, always against that same copy.
    if (one.wasSent || !pref || !('there' in pref) || pref.copied_to) return
    one.wasSent = true
    const mayBeThere = (other: Waiting) => other.state === 'said' || other.state === 'sending' || other.unsure
    const before = this.#all.findLast((other) => other.key < one.key && other.things[0] === one.things[0] && mayBeThere(other))
    one.op = keeps(pref.key, pref.value, before ? textOf(prefOf(before.op)?.value) : this.#around.believed(pref.key))
  }

  /** Makes one of edits that were made on top of each other and never sent: what the first
      expected to find, and what the last one wants. Whoever waits for the first hears what
      becomes of the last. */
  #fold() {
    for (const one of [...this.#all]) {
      if (one.state === 'waiting' && !one.unsure && one.held === undefined && this.#passOn(one, 'all or nothing')) this.#take(one)
    }
  }

  #sendOne(one: Waiting) {
    this.#asItGoes(one)
    one.state = 'sending'
    one.sentAt = Date.now()
    this.#lookLater()
    this.#around.send(one.op, one.id).then(
      ({ ok, undo_event }) => {
        if (undo_event != null) one.undoEvent = undo_event
        if (!this.#before) this.#isKept(one, ok)
      },
      (why: unknown) => {
        if (this.#before) return
        if (why instanceof Refused && why.status === 401) this.#around.isOver(why)
        // Page writes must get a definite answer before the next edit can pick its base.
        else if (typeof one.op === 'object' && 'write_page' in one.op && why instanceof Refused &&
          one.unsure && !why.nothingDone &&
            !(typeof why.detail === 'object' && why.detail !== null && 'done' in why.detail && why.detail.done === true)) this.#isUnknown(one)
        // A 503 can come before the server looks up the earlier try.
        else if (why instanceof Refused && why.status !== 503) this.#isRefused(one, why)
        else this.#isUnknown(one)
      },
    )
  }

  /** Draws once more when the oldest one that is on its way has been so for long. */
  #lookLater() {
    if (this.#later !== undefined) return
    const waits = this.#all.filter((one) => isOnItsWay(one) && !waitsForOwner(one) && !this.#hasNoAnswer(one)).map(waitsSince)
    if (waits.length === 0) return
    this.#later = setTimeout(() => {
      this.#later = undefined
      // Before it is drawn. If the time were up only after that, nobody would draw it again.
      this.#lookLater()
      this.#around.draw()
      // Never longer than the patience itself, whatever the clock says by now.
    }, Math.min(this.#around.slow, Math.max(1, Math.min(...waits) + this.#around.slow - Date.now())))
  }

  /** Nonlinear hasn't said yes or no to it: after the first try, or for long. Also if the
      Mac's clock was set back since then: nobody knows how long it has been. */
  #hasNoAnswer(one: Waiting): boolean {
    return one.unsure || one.isSlow === true || (!waitsForOwner(one) && Math.abs(Date.now() - waitsSince(one)) >= this.#around.slow)
  }

  /** The same, or it waits behind one of which that is so. */
  #isSlow(one: Waiting): boolean {
    if (!isOnItsWay(one)) return false
    const isAhead = (other: Waiting) => other.key < one.key && isOnItsWay(other) && other.things.some((what) => one.things.includes(what))
    return this.#hasNoAnswer(one) || this.#all.some((other) => isAhead(other) && this.#hasNoAnswer(other))
  }

  /** Notices of requests that were done too long ago to give back the answer. */
  readonly done: string[] = []

  #isKept(one: Waiting, answer: JsonValue | Refused) {
    one.state = 'said'
    for (const thing of choicesOf(one)) {
      const dropped = this.#dropped.get(thing)
      if (!dropped) continue
      for (const key of dropped) if (key < one.key) dropped.delete(key)
      if (dropped.size === 0) this.#dropped.delete(thing)
    }
    delete one.held
    const pref = prefOf(one.op)
    if (pref && isDraftKey(pref.key)) this.#around.draftKept(pref.key, pref.value)
    // Before anything is asked for anew: the draft of a field is kept under the ID that its
    // issue has now, and the window asks that anew with everything else.
    for (const { what, change } of changesOf(one.op)) this.#around.saved(what, change)
    one.untilLoad = this.#around.askFor(one.op)
    if (one.untilLoad === 0) this.#take(one)
    if (one.untilLoad && savedForm(one.op)) one.afterLoad = answer
    else this.#tellSaved(one, answer)
    this.#around.draw()
    this.send()
  }

  #tellSaved(one: Waiting, answer: JsonValue | Refused) {
    // The form can put its draft away, but a caller waiting for a number can't get one.
    const expired = answer instanceof Refused
    if (expired && !this.#newer(one)) this.done.push(answer.message)
    for (const { kept, broken } of one.tell.splice(0)) {
      if (expired) broken(answer)
      else kept(answer)
    }
    // After whoever waits for the answer has heard it, as it was when this hung on the answer.
    for (const then of one.then.splice(0)) {
      queueMicrotask(() => {
        if (!this.#before) then(expired ? undefined : answer, one.op, one.undoEvent)
      })
    }
  }

  /** The answer got lost. It goes again as the same request, once there is somebody to ask. */
  #isUnknown(one: Waiting) {
    if (one.state !== 'sending') return
    one.state = 'waiting'
    one.unsure = true
    this.#around.draw()
    // If all is well besides, nobody else would send it.
    setTimeout(() => {
      this.send()
    }, this.#around.pause(one.tries++))
  }

  #isRefused(one: Waiting, why: Refused) {
    const { field, now, what, draft, changed, done, answered_at, shown, uncertain, link_in_trash } = (why.detail ?? {}) as {
      field?: Field; now?: JsonValue; what?: string; draft?: string; changed?: unknown; done?: boolean; answered_at?: number; shown?: unknown; uncertain?: boolean; link_in_trash?: Unsaved['linkInTrash']
    }
    if (done === true) {
      this.#isKept(one, why)
      return
    }
    const pref = prefOf(one.op)
    const newerChoice = this.#newer(one)
    if (newerChoice) {
      this.#take(one, newerChoice)
      for (const { broken } of one.tell.splice(0)) broken(why)
      this.#around.draw()
      this.send()
      return
    }
    if (pref && why.status === 409 && draft === pref.key && now !== undefined) {
      // Another window wrote into the same draft first. That is no no to anybody: the store
      // puts both texts together and saves that, and nothing of this one is left to decide.
      this.#take(one)
      for (const { broken } of one.tell.splice(0)) broken(why)
      // A newer text of this window that waits behind it has this one in it.
      const newer = this.#all.findLast((other) => other.key > one.key && other.things[0] === one.things[0])
      this.#around.isOtherDraft(pref.key, newer ? (prefOf(newer.op)?.value ?? null) : pref.value, now, 'copied_to' in pref ? pref.copied_to?.[0] : undefined)
      this.#around.draw()
      this.send()
      return
    }
    // A core conflict comes after the check for a saved reply. A 400 can
    // come from an incomplete call, and hooks check the file first.
    if (why.status === 409 && callName(one.op) !== 'change_hooks') delete one.mayBeDone
    else if (uncertain === true || why.status >= 500 || one.unsure) one.mayBeDone = true
    one.unsure = false
    one.says = why.message
    // The reason says which answer is there. Whoever saves this one again has read that.
    if (why.status === 409 && answered_at !== undefined) one.op = hasSeen(one.op, answered_at)
    if (link_in_trash) one.linkInTrash = link_in_trash
    else delete one.linkInTrash
    one.shown = why.status === 409 && typeof shown === 'string' && shown !== '' ? shown : undefined
    this.#noes += 1
    one.state = 'refused'
    if (why.status === 409 && field !== undefined && now !== undefined) {
      const mine = changedIn(one.op, field, changed, what)
      const issue = field === 'status' && claimIn(now) ? (changed as { issue?: string } | null)?.issue ?? what : undefined
      const asked = mine?.what ?? (issue ? { issue } : undefined)
      const canAnswer = mine ? field !== 'done_means' || !conflictsWithProof(mine.change.to, now) : confirmed(one.op, field, asked, now) !== undefined
      if (canAnswer) {
        one.state = 'changed'
        one.clash = { about: what ?? '', ...(asked && { what: asked }), field, now: field === 'labels' || field === 'owners' ? now : asFrom(field, now) }
      }
    }
    // Whoever changed it once more meanwhile wants that, and not this one.
    one.untilLoad = this.#around.askFor(one.op)
    const isPassed = this.#passOn(one)
    const superseded = isDraft(one) && this.#all.some((other) => other.key > one.key && other.things[0] === one.things[0])
    if (isPassed || superseded) this.#take(one)
    for (const { broken } of one.tell.splice(0)) broken(why)
    this.#around.draw()
    this.send()
  }

  /** Gives what a change expected to find to those that were made on top of it. Gives back
      whether they change all that it wanted to change. With `all or nothing`, nothing is given
      unless that is so, and who waits for it goes along. */
  #passOn(one: Waiting, how?: 'all or nothing'): boolean {
    // None of them has been sent: they wait for this one.
    const later = this.#all.filter((other) => other.key > one.key && isOnItsWay(other))
    const follows = (next: Change, first: Change) => first.field === 'status'
      ? statusNumber(next.from) === statusNumber(first.to)
      : same(next.from, first.to)
    const heirs = changesOf(one.op).map(({ what, change }) => ({
      what,
      change,
      next: inPieces(change.field) ? undefined : later.find(({ op }) =>
        changesOf(op).some((other) => other.change.field === change.field && same(other.what, what) && follows(other.change, change)),
      ),
    }))
    const isPassed = !changesLinks(one.op) && heirs.length > 0 && heirs.every(({ next }) => next)
    if (how === 'all or nothing' && !isPassed) return false
    for (const { what, change, next } of heirs) {
      if (!next) continue
      next.op = eachChange(next.op, (other, about) => {
        if (other.field !== change.field || !same(about, what) || !follows(other, change)) return other
        // Two successive cycle picks include both changes. Keep the first pick in the final value.
        return other.field === 'cycles' || other.field === 'estimates' || other.field === 'reviewers' ? { ...other, from: change.from } : rebase(other, change.from)
      })
      if (how === 'all or nothing') {
        next.tell.push(...one.tell.splice(0))
        next.then.push(...one.then.splice(0))
      } else {
        if (!isPassed) this.#keepRest(one, what, change.field)
        const newer = changedIn(next.op, change.field, what)
        if (newer && (isPassed || !one.mayBeDone)) this.#keepWords(what, change, newer.change)
      }
    }
    return isPassed
  }

  /** A retry must leave the newer field alone. An uncertain request can only go
      again unchanged, with its original expectations. */
  #keepRest(one: Waiting, what: What, field: Field): boolean {
    const rest = withoutChange(one.op, what, field)
    if (!rest) return false
    if (!one.mayBeDone) {
      one.op = rest
      if (one.clash?.field === field && same(one.clash.what, what)) {
        delete one.clash
        one.state = 'refused'
      }
      if (one.state === 'refused') one.says = words.restLeft
    }
    return true
  }

  /** Put the whole line aside. Late replies and old buttons can no longer change anything. */
  retire(before: Before[]) {
    this.#before = before
    clearTimeout(this.#later)
    const drafts = new Map<string, Waiting>()
    for (const one of this.#all.splice(0)) {
      for (const { broken } of one.tell.splice(0)) broken(new Lost(words.otherData))
      if (one.state === 'said') continue
      const pref = prefOf(one.op)
      if (pref && isDraftKey(pref.key)) drafts.set(pref.key, one)
      else this.#remember(before, this.#snapshot(one), one.shown)
    }
    for (const one of drafts.values()) this.#remember(before, this.#snapshot(one))
  }

  #snapshot(one: Waiting): Before {
    const { key, at, op } = one
    const mayBeDone = one.unsure || one.state === 'sending' || !!one.mayBeDone
    // Choices and edits have to face what is there now, even if they once succeeded.
    const updatesTemplate = typeof op === 'object' && 'owner' in op && typeof op.owner === 'object'
      && 'save_template' in op.owner && op.owner.save_template.from !== null
    const repeat = mayBeDone && one.choice === undefined && !updatesTemplate && !savedForm(op)?.checks && !withExpectations.has(callName(op))
    return { key, data: this.data, before: at, op, mayBeDone, ...(repeat && { repeat: one.id }), ...(keepsNumber(op) && { id: one.id }) }
  }

  restore(before: Before[], entry: Before) {
    const why = this.#remember(before, { ...entry, restored: true })
    this.#around.draw()
    return why
  }

  #remember(before: Before[], entry: Before, shown?: string): string | undefined {
    const { op } = entry
    if (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object'
      && 'empty_trash' in op.owner) {
      // Leave unanswered questions behind. Keep a confirmed removal, but ask again on the new data.
      if (shown !== undefined) return
      const empty = op.owner.empty_trash
      if (!Array.isArray(empty)) {
        entry.op = { owner: { empty_trash: empty.these } }
        // It is another request than the one that may be done, so it gets a number of its own.
        delete entry.repeat
      }
    }
    // A submitted text can still have a draft while it waits for its answer.
    const pref = prefOf(op)
    // A removal has no words to keep. The same key can name another draft now.
    if (pref && isDraftKey(pref.key) && pref.value === null) return
    if (pref && isDraftKey(pref.key) && before.some(({ data, op }) => {
      if (data !== entry.data) return false
      const old = prefOf(op)
      if (old) return old.key === pref.key && textOf(old.value) === textOf(pref.value)
      return draftsOf(op).some(({ about, name, draft }) => pref.key === `${DRAFT}${about}.${name}` && draft.text === textOf(pref.value))
    })) return
    const choices = choicesOf(entry)
    if (choices.length) {
      // A newer edit can replace several single picks, never the other way round.
      for (let i = before.length - 1; i >= 0; i--) {
        const other = before[i]
        if (!other || other.data !== entry.data) continue
        const [old, next] = other.key < entry.key ? [other, entry] : [entry, other]
        const choice = singleChoice(old.op)
        const covered = next === entry ? choices : choicesOf(next)
        if (choice === undefined || !covered.includes(choice)) continue
        if (old === other) before.splice(i, 1)
        const reason = this.#reason(old.op, next.op)
        if (reason || old.restored) {
          for (const { about, name, draft } of draftsOf(old.op)) {
            if (!reason && writtenIn(next.op).some(({ text }) => isKeptIn(text, draft.text))) {
              next.restored = true
              continue
            }
            const op = keeps(`${DRAFT}${about}.${name}`, draft, null)
            this.#remember(before, { ...old, op, mayBeDone: false })
          }
        }
        if (old === entry) return words.newerChoice
      }
    }
    before.push(entry)
    return undefined
  }

  /** This window's key expired. What it shows still belongs to the same data. */
  hold() {
    for (const one of this.#all) this.#hold(one)
    for (const one of this.#all) {
      const next = this.#newer(one)
      if (next) this.#take(one, next)
      else if (prefOf(one.op) && one.held && this.#all.some((other) => other.key > one.key && other.things[0] === one.things[0])) this.#take(one)
    }
  }

  #hold(one: Waiting) {
    if (one.afterLoad !== undefined) {
      // No more reads in this window. The server already confirmed this save.
      this.#tellSaved(one, one.afterLoad)
      delete one.afterLoad
    }
    if (!isOnItsWay(one)) return
    this.#noes += 1
    const uncertain = one.unsure || one.state === 'sending'
    one.held = uncertain ? words.overUnsure : words.over
    one.state = 'waiting'
    for (const { broken } of one.tell.splice(0)) broken(new Lost(one.held, uncertain))
  }

  // ---- What somebody decides ----

  #again(one: Waiting, op: Op) {
    // One that is on its way goes by itself, and always as the same request. A new one could do
    // it twice.
    if (one.state === 'said' || isOnItsWay(one) || this.#around.forGood() !== undefined || !this.#all.includes(one)) return
    if (one.mayBeDone) {
      // The same request once more, as it was: if the server did it, it says so, and does
      // nothing twice.
      one.state = 'waiting'
      one.unsure = true
      this.#goesAgain(one)
      this.#around.draw()
      this.send()
      return
    }
    this.#take(one)
    // What was to happen once it is saved goes along: it hangs on the change, and whoever sent
    // it has heard a no long ago.
    const { answer } = this.add(op, one.then.splice(0), { first: one.first, ...(keepsNumber(op) && { id: one.id }) })
    this.#around.goesAgain(op, answer)
    answer.catch(() => {
      // It is in the line again, with the new reason.
    })
  }

  /** The same for one that is in the line still, or is put back into it. */
  #goesAgain(one: Waiting) {
    if (!isOnItsWay(one)) return
    const answer = new Promise<JsonValue>((kept, broken) => { one.tell.push({ kept, broken }) })
    this.#around.goesAgain(one.op, answer)
    answer.catch(() => {
      // The list of what isn't saved has it again.
    })
  }

  /** Nothing goes that is being sent at this moment, or that the server has: its answer comes.
      What goes by itself as soon as Nonlinear answers can go while it is away: else a window
      with it could never be closed. */
  #canDrop(one: Waiting): boolean {
    if (!this.#all.includes(one) || one.state === 'said' || one.state === 'sending') return false
    return !isOnItsWay(one) || !this.#around.isHere()
  }

  #drop(one: Waiting): () => string | undefined {
    if (!this.#canDrop(one)) return () => undefined
    this.#take(one)
    const things = choicesOf(one)
    for (const thing of things) {
      const dropped = this.#dropped.get(thing) ?? new Set<number>()
      dropped.add(one.key)
      this.#dropped.set(thing, dropped)
    }
    for (const { broken } of one.tell.splice(0)) broken(new Lost(words.letGo))
    this.#around.draw()
    this.send()
    let used = false
    return () => {
      if (used || one.state === 'said') return undefined
      if (things.some((thing) => !this.#dropped.get(thing)?.has(one.key))) return words.newerChoice
      if (this.#before) {
        used = true
        return this.restore(this.#before, this.#snapshot(one))
      }
      const pref = prefOf(one.op)
      // A newer draft may have left the line already. The first send would take its text
      // as what this older draft was written over.
      if (pref && 'there' in pref && pref.there !== this.#around.believed(pref.key)) return words.newerChoice
      if (pref && this.#all.some(({ key, op }) => key > one.key && prefOf(op)?.key === pref.key)) return words.newerChoice
      if (this.#all.some((other) => other.key > one.key && choicesOf(other).some((thing) => things.includes(thing)))) return words.newerChoice
      for (const thing of things) this.#dropped.get(thing)?.delete(one.key)
      if (this.#around.forGood()) this.#hold(one)
      if (one.choice !== undefined) {
        for (const old of this.#passed(one.choice, one)) for (const { broken } of old.tell) broken(new Lost(words.newerChoice))
      }
      used = true
      // Where it was in the line.
      this.#all = [...this.#all, one].sort((some, other) => some.key - other.key)
      this.#goesAgain(one)
      this.#around.draw()
      this.send()
      return undefined
    }
  }

  #answer(one: Waiting, which: Winner, shown?: JsonValue) {
    const { clash } = one
    if (one.state !== 'changed' || !clash || !this.#all.includes(one)) return
    const { field } = clash
    const now = shown === undefined ? clash.now : shown
    const mine = this.#mineIn(one)
    const to = mine?.change.to
    // A text that somebody typed into a field, sentences or a word. Where nothing is, a field
    // shows an empty one.
    const typed =
      isWritten(field) && typeof to === 'string' && (typeof now === 'string' || now === null) ? { now: now ?? '', mine: to } : undefined
    // Only sentences can be put into one. With anything else, nothing is decided.
    const texts = typed && isTyped(field) ? typed : undefined
    if (which === 'both' && !texts) return
    if (mine && typed) this.#around.isAnswered(mine.what, field, { asked: typed.mine, shown: typed.now }, which === 'theirs')
    if (which === 'theirs') {
      // Of a list, the lines that somebody wrote: no field shows those, so they are kept as a
      // draft. Of what was only picked, nothing.
      const written = mine && !typed ? writtenIn({ edit: [{ what: mine.what, changes: [mine.change] }] }) : []
      const lines = written.map(({ text }) => text).join('\n')
      if (mine && lines !== '') this.#around.keepDraft(draftAbout(mine.what), field, { from: '', text: lines })
      // Marking a duplicate and closing it was one choice. Keeping the other status cancels
      // both. In a mixed edit the other fields and links still go on without this field.
      const edit = typeof one.op === 'object' && 'edit_issue' in one.op ? one.op.edit_issue : undefined
      const closing = field === 'status' && edit?.changes.length === 1 && edit.duplicate?.length === 1 &&
        !changesLinks({ edit_issue: { ...edit, duplicate: [] } })
      let rest = mine && !closing && withoutChange(one.op, mine.what, field)
      // These settings belonged to the orchestrator the owner just passed over.
      if (mine && field === 'orchestrator' && 'project' in mine.what) {
        for (const other of ['shown_name', 'orchestrator_face', 'orchestrator_model', 'orchestrator_tuning'] as const) {
          if (rest) rest = withoutChange(rest, mine.what, other)
        }
      }
      if (rest) this.#again(one, rest)
      else this.#drop(one)
      return
    }
    if (!mine) {
      const op = confirmed(one.op, field, clash.what, now)
      if (op) this.#again(one, op)
      return
    }
    // The combined text can still be refused. Only a yes to the edit retires its draft.
    if (which === 'both' && texts) {
      one.then.push((_, saved) => {
        // A later edit can leave only the blockers or other fields to retry.
        if (changedIn(saved, field, mine.what)) this.#around.putAwayIf(draftAbout(mine.what), field, texts.mine)
      })
    }
    this.#again(
      one,
      eachChange(one.op, (change, what) => {
        if (change.field !== field || !same(what, mine.what)) return change
        const to = which === 'both' && texts ? bothTexts(texts.now, texts.mine, field) : putOnto(change, now)
        return { ...change, from: asFrom(field, now), to }
      }),
    )
  }

  /** The owner's own change that a conflict is about: of that thing, and of that field. */
  #mineIn({ op, clash }: Waiting): { what: What; change: Change } | undefined {
    if (!clash) return undefined
    const all = changesOf(op).filter(({ change }) => change.field === clash.field)
    // Nobody could say which thing it was: then there is only the field to go by.
    return clash.what === undefined ? all[0] : all.find(({ what }) => same(what, clash.what))
  }

  #take(one: Waiting, next?: Waiting) {
    if (next && one.state !== 'said') {
      this.#keepReason(one, next.op)
      next.op = nameAfter(next.op, one.op)
      if ((one.held === words.overUnsure || one.held === words.overOlder) && next.held === words.over) next.held = words.overOlder
    }
    this.#all = this.#all.filter((other) => other !== one)
  }

  // ---- What the store asks ----

  /** Everything that this load was to bring is here. */
  loaded(number: number, stillOld: (op: Op) => boolean) {
    this.#all = this.#all.filter((one) => {
      if (one.state !== 'said' || one.untilLoad > number) return true
      if ((one.afterLoad !== undefined || isSaidToBoxes(one)) && stillOld(one.op)) return true
      if (one.afterLoad !== undefined) this.#tellSaved(one, one.afterLoad)
      return false
    })
    for (const one of this.#all) if (one.untilLoad <= number) one.untilLoad = 0
  }

  /** Nobody comes who could say what is there instead of what was refused. So it goes now. */
  isAlone() {
    for (const one of this.#all) if (one.state !== 'said') one.untilLoad = 0
  }

  /** What shows on top of what the server said, the last one last, and when each was made. */
  onTop(): OnTop[] {
    return this.#all.filter((one) => isDraft(one) || one.untilLoad > 0 ||
      (one.state !== 'refused' && one.state !== 'changed')).map(({ op, at }) => ({ op, at }))
  }

  hasUnsaved(): boolean {
    return this.#all.some(({ state }) => state !== 'said')
  }

  /** How many changes in this line got a no or were held back. */
  noes(): number {
    return this.#noes
  }

  /** Whether one of these is still sent by itself. */
  hasOnItsWay(which: (op: Op) => boolean): boolean {
    return this.#all.some((one) => isOnItsWay(one) && which(one.op))
  }

  /** Only a whole value can replace a refusal. A retry is still as old as the
      original edit, and a question about words waits for an explicit answer. */
  #passedBy(what: What, newer: Change, before: number) {
    const { field } = newer
    if (inPieces(field)) return
    this.#all = this.#all.filter((one) => {
      if (one.first >= before || (one.state !== 'refused' && one.state !== 'changed')) return true
      const old = changedIn(one.op, field, what)?.change
      if (!old || (isWritten(field) && one.clash?.field === field && same(one.clash.what, what))) return true
      const rest = this.#keepRest(one, what, field)
      if (!rest || !one.mayBeDone) this.#keepWords(what, old, newer)
      return rest
    })
  }

  #keepWords(what: What, old: Change, newer: Change) {
    const { field, from, to } = old
    if (!isWritten(field) || same(to, newer.to)) return
    if (typeof to === 'string') {
      if (typeof newer.to === 'string' && isKeptIn(newer.to, to, field)) return
      if (to.trim()) this.#around.putAside(what, field, to, typeof from === 'string' ? from : '')
      return
    }
    // Retrying the whole old list would wipe the newer lines.
    const lines = (value: JsonValue) => writtenIn({ edit: [{ what, changes: [{ field, from: null, to: value }] }] }).map(({ text }) => text)
    const known = [...lines(from), ...lines(newer.to)]
    const text = lines(to).filter((line) => !known.includes(line)).join('\n')
    if (text) this.#around.keepDraft(draftAbout(what), field, { from: '', text })
  }

  /** Somebody wanted to close the window, and what is on its way took too long. From now on it
      is spoken of. */
  sayNow() {
    for (const one of this.#all) if (isOnItsWay(one)) one.isSlow = true
  }

  /** The last value of a choice or a draft that is in the line, also if the server has it and
      the window hasn't loaded that yet. Nothing if none is. */
  newestOf(key: string): { value: JsonValue } | undefined {
    const pref = prefOf(this.#all.findLast(({ things }) => things.includes(prefThing(key)))?.op ?? 'whoami')
    return pref && { value: pref.value }
  }

  /** Takes out what waits of a choice or a draft and was never sent: something else counts by
      now. Whoever waited for it hears that it was let go. */
  passed(key: string) {
    for (const { tell } of this.#passed(prefThing(key))) for (const { broken } of tell) broken(new Lost(words.letGo))
  }

  /** How far the last value of a choice or a draft has come. Nothing if the server has it. */
  stateOf(key: string): Pick<Unsaved, 'state' | 'says'> | undefined {
    const one = this.#all.findLast(({ things }) => things.includes(prefThing(key)))
    return one && one.state !== 'said' ? this.#stateOf(one) : undefined
  }

  #stateOf(one: Waiting): Pick<Unsaved, 'state' | 'says'> {
    if (one.state === 'said') return { state: 'said', says: words.savedThere }
    if (one.state === 'refused' || one.state === 'changed') return { state: one.state, says: one.says }
    if (one.held !== undefined) return { state: 'only_here', says: one.held }
    if (!one.unsure && !this.#around.isHere()) return { state: 'only_here', says: words.onlyHere }
    return this.#isSlow(one) ? { state: 'only_here', says: words.notTakenYet } : { state: 'saving', says: words.saving }
  }

  /** Everything that isn't saved. A draft that is just being saved is nothing to speak of. */
  unsaved(forScreen = false): Unsaved[] {
    const isQuiet = (one: Waiting) => isDraft(one) && this.#stateOf(one).state === 'saving'
    return this.#all.filter((one) => {
      if (this.#newer(one)) return false
      if (one.state !== 'said') return !isQuiet(one)
      return forScreen && this.#around.forGood() === undefined && isSaidToBoxes(one)
    }).map((one) => this.#asUnsaved(one))
  }

  #asUnsaved(one: Waiting): Unsaved {
    const { key, op, clash } = one
    const mine = this.#mineIn(one)
    // What somebody has changed again since, once the window has loaded it after the refusal. Of
    // an issue the question loads that by itself, together with who it was.
    // Basics has the group setting, but only the refusal says how many would lose a label.
    const losses = clash && (clash.field === 'group' || clash.field === 'pick_one') && typeof clash.now === 'object' && clash.now !== null
    const beside = clash?.what && !('issue' in clash.what) && !losses ? clash.what : undefined
    const now =
      !clash || one.untilLoad !== 0 ? undefined
      : ownerName(op) !== undefined ? this.#around.ownerNow()
      : beside && this.#around.valueNow(beside, clash.field)
    const there = now === undefined ? clash?.now : now
    const wanted = (mine?.change.field === 'cycles' || mine?.change.field === 'estimates' || mine?.change.field === 'reviewers') && there !== undefined ? putOnto(mine.change, there) : mine?.change.to
    return {
      key,
      first: one.first,
      op,
      ...this.#stateOf(one),
      ...(one.state === 'refused' && one.linkInTrash && { linkInTrash: one.linkInTrash }),
      ...(one.state === 'refused' && one.shown !== undefined && { shown: one.shown }),
      needsYou: one.state === 'refused' || one.state === 'changed' || one.held !== undefined,
      canDrop: this.#canDrop(one),
      canAgain: true,
      mayBeDone: one.state !== 'said' && (one.unsure || one.mayBeDone === true),
      ...(clash && { both: { ...clash, ...(now !== undefined && { now }), mine: wanted ?? null } }),
      again: () => {
        const { valueNow, listNow } = this.#around
        const { op } = one
        const changes = changesOf(op)
        const send = (lists: readonly (JsonValue | undefined)[]) => {
          if (op !== one.op) return
          // changesOf walks in this same order. An edit_issue makes a new what on each walk.
          let at = 0
          this.#again(
            one,
            eachChange(op, (change, what) => {
              const now = lists[at++] ?? valueNow(what, change.field)
              return now === undefined ? change : rebase(change, asFrom(change.field, now))
            }),
          )
        }
        const lists = changes.map(({ what, change }) => listNow(what, change.field))
        // At once, unless a list of lines has to be asked for first. If Nonlinear doesn't
        // answer that, it stays as it is.
        if (lists.every((list) => list === undefined)) send([])
        else Promise.all(lists.map((list) => list ?? Promise.resolve(undefined))).then(send, () => undefined)
      },
      drop: () => this.#drop(one),
      answer: (which, shown) => {
        this.#answer(one, which, shown)
      },
    }
  }
}
