import { RestOf } from '../../parts/long-list.tsx'
import { createContext, use, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { few } from '../../parts/listed.ts'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useBasics, useNotNow, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import { changeName } from '../../store/calls.ts'
import { nameOfChange } from '../../store/named.ts'
import type { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import type { Op } from '../../wire/Op.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { undoneBy } from './undone-by.ts'
import { hasEventBeside, saysNoWayBack, wayBack } from './way-back.ts'
import { useLook } from '../find/look.ts'
import { anything } from '../history/anything.ts'
import { MOST as PAGE, useHistoryLines } from '../history/reader.ts'
import { UndoChanged } from '../history/undo-changed.tsx'
import { counted } from '../said/said.ts'
import { withoutAccount } from '../trash/thrown.ts'
import { decide, issuesOf, type Here, type Last, type Made } from './last-change.ts'

// Taking something back, once for the whole window. The message with the "Undo" goes on when
// somebody leaves the screen where they changed something, and so do its questions.

type Then = (event: number | undefined) => void

export interface Undoing {
  /** Says that something was changed here, with an "Undo". `events` is what the call gave: the
      events of one call go back together. Without any, nothing was changed, and nothing is said.
      `issues`: which ones it changed. `note`: what else there is to know. */
  changed: (text: string, events: readonly number[], issues: readonly string[], note?: string) => void
  /** The same for a change that shows by itself where it was made, and needs no message. `text`:
      what was changed, if that is no issue. Else nobody could say what ⌘Z is about. */
  noted: (events: readonly number[], issues: readonly string[], text?: string) => void
  /** Tells of such a change as soon as it is sent. ⌘Z then waits for its answer, and doesn't take
      back the one before it. `answer` fails if the server says no. */
  sent: (answer: Promise<unknown>) => void
  /** For ⌘Z once no message with an "Undo" is there any more, and for the command menu: takes back
      what `useLastChange` names, then the one before it. Says whether there was one. `here`: the
      only issue that shows. If that change was about others, it is asked first. `isNamed`: whoever
      pressed has read which one it is, so neither something newer that is still on its way nor
      something new stands in between. */
  undoLast: (here?: string, isNamed?: boolean) => boolean
  /** Takes back the call that an event belongs to. `others`: how many issues that call changed
      besides what whoever presses has before them, `together` of a line of the history. If there
      are some, it is asked first. `then` comes once the server has done it, with the event of the
      undo itself. `data` says where the event came from if it was kept for later. */
  undo: (event: number, others?: number, then?: Then, data?: number) => void
}

const Undo = createContext<Undoing | undefined>(undefined)

export function useUndoing(): Undoing {
  const undoing = use(Undo)
  if (!undoing) throw new Error('This needs the window around it: only a screen in the list of screens can use it.')
  return undoing
}

/** What "Undo the last change" takes back: the last change that was made in this window and can
    still go back. If there is none, the last one of the owner's in the history. */
export interface LastOne {
  last: Last | null
  /** Why there is none. */
  none: string
}

const Newest = createContext<LastOne>({ last: null, none: '' })
export const useLastChange = (): LastOne => use(Newest)

const isUndo = (op: Op) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'undo' in op.owner

/** The events that a call gave, whichever way it says them. */
function eventsIn(answer: JsonValue | undefined): readonly number[] {
  if (typeof answer === 'number') return [answer]
  if (typeof answer === 'object' && answer !== null) {
    // The first picture goes back with its canvas, by the creation event.
    if ('created' in answer && Array.isArray(answer['created']) && typeof answer['created'][1] === 'number') return [answer['created'][1]]
    if ('event' in answer && typeof answer['event'] === 'number') return [answer['event']]
  }
  const events = typeof answer === 'object' && answer !== null && 'events' in answer ? answer['events'] : answer
  if (Array.isArray(events) && Array.isArray(events[1])) return events[1].filter((event) => typeof event === 'number')
  return Array.isArray(events) ? events.filter((one) => typeof one === 'number') : []
}
function issuesIn(op: Op): string[] {
  if (typeof op !== 'object') return []
  if ('owner' in op && typeof op.owner === 'object' && 'end_claim' in op.owner) return [op.owner.end_claim.id]
  return 'edit' in op ? op.edit.flatMap(({ what }) => ('issue' in what ? [what.issue] : [])) : []
}

interface Since {
  event: number
  data: number
  changed: readonly ChangedSince[]
  shown: string
}

/** What the server says if something has changed again since then. */
export function changedSince(why: unknown): Pick<Since, 'shown' | 'changed'> | undefined {
  if (!(why instanceof Refused) || typeof why.detail !== 'object' || why.detail === null) return undefined
  const { changed, shown } = why.detail as { changed?: unknown; shown?: unknown }
  return Array.isArray(changed) && typeof shown === 'string' ? { changed: changed as ChangedSince[], shown } : undefined
}

interface Mine {
  /** The first event. `null`: it can't be taken back, such as something new. */
  event: number | null
  /** What was sent, if it can't be taken back. */
  op?: Op
  instead?: string
  issues: readonly string[]
  /** Which data that was in. */
  data: number
  /** What was said of it. */
  text?: string | undefined
  at: number
  /** Takes the message with its "Undo" away. */
  close?: () => void
}
/** What was changed in this window and not taken back, the last one last. */
let mine: readonly Mine[] = []
/** What was changed here and has no answer yet, the last one last. */
let going: readonly Going[] = []
interface Going {
  answer: Promise<unknown>
  data: number
  at: number
  /** Later ones have a higher one. */
  place: number
  /** A ⌘Z that waited for it has taken it back. The next one is for the change before. */
  isUsed?: true
}
let places = 0
/** What was taken back from here, until "Do it again". The history knows it a moment later. */
let takenBack: readonly { event: number; data: number }[] = []
const listeners = new Set<() => void>()
const mineNow = () => mine
const takenNow = () => takenBack
const onMine = (tell: () => void) => {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}
const tellAll = () => {
  for (const tell of listeners) tell()
}
/** When this window changed something last, as `performance.now()` has it. A message that was there
    before is about something older. */
export const lastChange = () => Math.max(mine.at(-1)?.at ?? 0, going.at(-1)?.at ?? 0)

const note = (one: Omit<Mine, 'at'>) => {
  mine = [...mine, { ...one, at: performance.now() }].slice(-MOST)
  tellAll()
}
/** Gives back what is noted after this moment. */
const fromNow = () => {
  const began = performance.now()
  return () => mine.filter(({ at }) => at > began)
}
const forget = (which: (one: Mine) => boolean) => {
  mine = mine.filter((one) => !which(one))
  tellAll()
}
/** The change is there still: ⌘Z is about it again, in its old place. */
const putBack = (one: Mine) => {
  mine = [...mine, one].sort((some, other) => some.at - other.at).slice(-MOST)
  tellAll()
}
function setTaken(event: number, data: number, isTaken: boolean) {
  takenBack = [...takenBack.filter((one) => one.event !== event || one.data !== data), ...(isTaken ? [{ event, data }] : [])]
  tellAll()
}
/** ⌘Z waits for this one. */
const waitFor = (answer: Promise<unknown>, data: number) => {
  const one: Going = { answer, data, at: performance.now(), place: ++places }
  const isOver = () => {
    going = going.filter((other) => other !== one)
  }
  going = [...going, one]
  answer.then(isOver, isOver)
}
/** A file save goes straight to disk, outside the store's retry queue.
    Keep no copy of the file in the undo list. */
export function noteCodeSave(answer: Promise<{ saved: boolean }>, data: number) {
  waitFor(answer.then(({ saved }) => {
    if (!saved) return unchanged
    note({ event: null, issues: [], data, instead: 'Open Earlier versions in the Code tab to put this file back.' })
    return undefined
  }), data)
}
/** These presses go directly to the server. Even if the reply is lost, ⌘Z
    must not undo an unrelated edit while the owner checks Crew. */
export function noteWorkChange(answer: Promise<unknown>, data: number, stopping: boolean) {
  const instead = stopping ? 'Resume work in Crew instead.' : 'Use Stop everything in Crew instead.'
  const remember = () => { note({ event: null, issues: [], data, instead }) }
  waitFor(answer.then(remember, remember), data)
}
const unchanged = Symbol('Nothing changed')

/** More than anybody takes back one by one. */
const MOST = 50
/** So many lines of the history are read to find what goes back next. The server leaves out what
    can't, so more are only read after many undos in a row. It gives no more than the last at once. */
const LINES = [20, 200, 1_000] as const

/** Those of this data, by what their issues are called now. An event of other data has a number
    that means something else here. */
function madeIn(store: Store, its: readonly Mine[]): Made[] {
  const data = store.whichData()
  return its.flatMap(({ event, issues, text, data: of }) => (event === null || of !== data ? [] : [{ event, issues: issues.map(store.calledNow), text }]))
}
/** What was taken back, or is about to be: an undo that was let go can go again from "Not saved". */
const takenIn = (store: Store, taken: typeof takenBack, unsaved = store.unsaved()) =>
  new Set([...taken.flatMap(({ event, data }) => (data === store.whichData() ? [event] : [])), ...unsaved.flatMap((one) => undoneBy(one) ?? [])])

type History = Here & { data: number }

const asks = (limit: number) => ({ window: { can_go_back: { limit } } }) as const

// Where there is no window, as in tests, nobody can look away.
const hasFocus = () => typeof document === 'undefined' || document.hasFocus()
const onFocus = (tell: () => void) => {
  window.addEventListener('focus', tell)
  window.addEventListener('blur', tell)
  return () => {
    window.removeEventListener('focus', tell)
    window.removeEventListener('blur', tell)
  }
}

/** For so long ⌘Z waits for its answer. After that somebody may be busy with something else, and
    nothing goes back behind their back. */
const WAITS = 3_000

/** What can go back at this moment, for ⌘Z. What the window has can be old: it asks for nothing while
    it is behind another one, and a question can fail. An old answer names an older change, and
    taking that back would cost somebody their work without a word. */
function linesNow(store: Store, needsMore: (here: Here) => boolean): Promise<Here> {
  const ask = async ([limit, ...more]: readonly number[]): Promise<Here> => {
    const { lines, looked_to: lookedTo } = await store.call(asks(limit ?? LINES[0]))
    const here = { lines, lookedTo }
    return more.length > 0 && lines.length >= (limit ?? 0) && needsMore(here) ? ask(more) : here
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { reject(new Error('The request timed out.')) }, WAITS)
    ask(LINES).then(resolve, reject).finally(() => { clearTimeout(timer) })
  })
}

/** What the command menu names. */
function useLastOne(): LastOne & { lines: History | undefined } {
  const store = useStore()
  const data = useWhichData()
  const its = useSyncExternalStore(onMine, mineNow)
  const over = useSyncExternalStore(onMine, takenNow)
  const unsaved = useUnsaved()
  const [step, setStep] = useState(0)
  const limit = LINES[step] ?? LINES[0]
  const [kept, setKept] = useState<History>()
  const hasKeys = useSyncExternalStore(onFocus, hasFocus, hasFocus)
  // No key gets to a window behind another one, and nobody opens its command menu. It asks again
  // when it comes to the front.
  const read = useLook(hasKeys || kept?.data !== data ? asks(limit) : undefined, { anyIssue: true, parts: anything })
  // While more lines come, keep only those from this data. A number in a backup can mean another change.
  const answer = read?.data === data ? read.answer : undefined
  let lines = kept?.data === data ? kept : undefined
  if (answer && answer.lines !== lines?.lines) {
    lines = { lines: answer.lines, lookedTo: answer.looked_to, data }
    setKept(lines)
  }
  const { last, needsMore } = useMemo(() => lines
    ? decide(madeIn(store, its), lines, takenIn(store, over, unsaved))
    : { last: null, needsMore: false }, [store, its, over, unsaved, lines])
  const none = !lines ? words.noAnswerToThis : lines.lookedTo === null ? 'Nothing to undo' : 'You can’t undo any of your last 1,000 changes. Check History.'
  // With fewer lines than asked for, the server has looked at all that it ever looks at.
  if (answer && needsMore && answer.lines.length >= limit && step < LINES.length - 1) setStep(step + 1)
  // The next change stands among the first ones again.
  else if (step > 0 && answer && last && !decide(madeIn(store, its), { lines: answer.lines.slice(0, LINES[0]), lookedTo: answer.lines.at(LINES[0] - 1)?.event ?? 0 }, takenIn(store, over, unsaved)).needsMore) setStep(0)
  return useMemo(() => ({ last, none, lines }), [last, none, lines])
}

/** What is taken back. `data`: which one the event is from. In any other that number is something
    that somebody else did. `one`: what was noted of it. `isAgain`: it was taken back, and is done
    again. Then it is the last change of this window. */
interface Goes {
  event: number
  data: number
  then?: Then | undefined
  one: Mine | undefined
  isAgain?: boolean
}
const ALL = 'Undo all of these changes?'

type Asked = Since & Goes & { isOpen: boolean; isGoing: boolean }

// A new question waits its turn. Only an answer to the one in front can change it.
function answered(was?: Asked, next?: Asked) {
  return (all: Asked[]) => {
    if (!was && next) return all[0]?.isOpen ? [...all, next] : [next]
    if (!was || all[0] !== was) return all
    if (next) return [next, ...all.slice(1)]
    // Keep the last question's words while it closes.
    return all.length > 1 ? all.slice(1) : [{ ...was, isOpen: false, isGoing: false }]
  }
}

/** Every open question about other data goes, but for one whose yes is on its way: its answer comes. */
const closeOld = (data: number) => (all: Asked[]) => {
  const left = all.filter((one) => one.data === data || one.isGoing)
  // Keep the last question's words while it closes.
  return left.length > 0 ? left : all.slice(0, 1).map((one) => ({ ...one, isOpen: false }))
}

/** The undos whose answer is waited for here, by their key. What becomes of any other one is said
    by the window: one that was held back, and that somebody sent again from there. */
const waited = new Set<number | undefined>()

const isInOtherData = { text: 'Couldn’t undo this change.', note: words.notInThisData, wrong: true } as const

/** Says why nothing can be taken back now, if so. */
function isNotNow(store: Store): boolean {
  const why = store.notNow()
  if (why !== undefined) toast({ text: 'Couldn’t undo this change.', note: why, wrong: true })
  return why !== undefined
}

/** `asked`: the question that was answered with a yes. */
function takeBack(store: Store, setSince: Dispatch<SetStateAction<Asked[]>>, { event, data, then, one: known, isAgain = false }: Goes, asked?: Asked) {
  // Its number can be a new one since then: it was taken back, and done again.
  const one = mine.find((its) => its.event === event && its.data === data) ?? (known && { ...known, event })
  forget((its) => its.event === event && its.data === data)
  if (data !== store.whichData()) {
    if (asked) setSince(answered(asked))
    toast(isInOtherData)
    return
  }
  setTaken(event, data, true)
  const { key, answer } = store.send({ owner: { undo: { event, anyway: asked?.shown ?? null } } })
  waited.add(key)
  if (isAgain) waitFor(answer, data)
  /** Somebody let it go, or it broke. If Nonlinear did it all the same, the history says so. */
  const isStillThere = () => {
    setTaken(event, data, false)
    if (one && !isAgain) putBack(one)
  }
  answer.then(
    ({ message, events: [again], needs_account: needs }) => {
      waited.delete(key)
      then?.(again)
      if (isAgain && one && again !== undefined) note({ event: again, issues: one.issues, data, text: one.text })
      if (asked) setSince(answered(asked))
      // No `undo` as its icon: ⌘Z goes on to the change before, and not back and forth.
      const needsAccount = withoutAccount(needs)
      toast({
        text: message,
        ...(needsAccount !== undefined && { note: needsAccount }),
        ...(again !== undefined && { action: { name: 'Redo', onPress: () => {
          if (isNotNow(store)) return
          // What was noted here is noted once more when it is done again, by its new event. Else it
          // is found in the history, under the old one.
          if (!one) setTaken(event, data, false)
          takeBack(store, setSince, { event: again, data, one, isAgain: !isAgain })
        } } }),
      })
    },
    (why: unknown) => {
      // It can't be sent from here any more, and the window says so. The question can't be answered
      // either.
      if (!(why instanceof Refused)) {
        waited.delete(key)
        isStillThere()
        if (asked) setSince(answered(asked))
        return
      }
      // A fault says nothing about the change. After a real no ⌘Z goes on to the change before, as
      // after one that can't go back.
      if (why.status >= 500 || why.detail === 'permissions_cancelled') isStillThere()
      else setTaken(event, data, false)
      store.unsaved().find((one) => one.key === key && one.needsYou)?.drop()
      waited.delete(key)
      const changes = changedSince(why)
      const now = changes && { ...changes, event, data }
      setSince(answered(asked, now && { ...now, then, one, isAgain, isOpen: true, isGoing: false }))
      if (!now) toast({ text: 'Couldn’t undo this change.', note: why.message, wrong: true })
    },
  )
}

/** Says once that the last change can't be taken back. The changes before it stay as they are, and
    the next ⌘Z goes on with them. */
function saysNo(store: Store, last: Mine) {
  const says = ({ event, op, instead }: Mine) => instead ?? (event === null && op ? saysNoWayBack(op, store.basics(), store.calledNow) : undefined)
  const why = says(last)
  // Several files, say: nobody has to read the same words for each of them.
  const other = mine.findLast((one) => one.data === last.data && says(one) !== why)
  const since = other ? mine.indexOf(other) : -1
  forget((one) => one.data === last.data && mine.indexOf(one) > since)
  toast({ text: 'Couldn’t undo this change.', ...(why !== undefined && { note: why }), wrong: true })
}

// A change from another window can start before the first page of the undo history.
function UndoIssues({ event, data, known, total }: { event: number; data: number; known: readonly string[]; total: number }) {
  const [count, setCount] = useState(Math.min(total, PAGE))
  const { lines, hasMore, isLoading, problem } = useHistoryLines(null, 'local', count, data, event + 1)
  const line = lines.find((one) => one.event === event)
  const issues = line ? [...new Set([...known, ...issuesOf(line, lines)])] : known
  const last = lines.at(-1)
  if (issues.length < total && hasMore && !isLoading && !problem && line?.step != null && last && last.event > line.step) setCount(count + PAGE)
  return (
    <>
      {issues.length < total && <p>This change affects {counted(total, 'issue')}. This list shows only {String(issues.length)}.</p>}
      {issues.length > 0 && <p>{few(issues)}</p>}
      <RestOf names={issues} />
    </>
  )
}

export function UndoingProvider({ children }: { children: ReactNode }) {
  const store = useStore()
  const { crew, retired, owner_name: owner } = useBasics()
  const off = useNotNow()
  const [asking, setAsking] = useState<Omit<Goes, 'one'> & { title: string; sub: string; issues?: readonly string[]; total?: number; yes: string; isOpen: boolean }>()
  const [[since], setSince] = useState<Asked[]>([])
  const isLettingGo = useRef(false)

  // A no to an undo is said here, and never a second time. What is only held back got none: the
  // window says that.
  useLayoutEffect(() => store.showsItself(({ key, op, state }) => state === 'refused' && isUndo(op) && waited.has(key)), [store])

  // An undo that was on its way when the owner went back to a backup is let go. Sent again, it could
  // take back what somebody else did there.
  useLayoutEffect(() => {
    const letGo = () => {
      const old = store.unsaved().filter(({ op, before }) => before !== undefined && isUndo(op))
      // The first one tells whoever listens, and that is this too.
      if (old.length === 0 || isLettingGo.current) return
      isLettingGo.current = true
      for (const one of old) one.drop()
      isLettingGo.current = false
      toast(isInOtherData)
    }
    letGo()
    return store.subscribe(letGo)
  }, [store])

  // In a backup the same number can belong to another change.
  const data = useWhichData()
  const [over, setOver] = useState<object>()
  if (asking?.isOpen && asking.data !== data) {
    setAsking({ ...asking, isOpen: false })
    setOver({})
  }
  if (since?.isOpen && !since.isGoing && since.data !== data) {
    setSince(closeOld(data))
    setOver({})
  }
  useLayoutEffect(() => {
    if (!over) return
    // Somebody may be pressing a key for what was asked.
    restKeys()
    toast(isInOtherData)
  }, [over])

  // The store knows of all that is sent here. So no screen has to tell of what can't be taken
  // back: ⌘Z says that, and doesn't take back the change before it in its place.
  // Nor does any screen hear of a change that goes out once more, or of one from before a backup that
  // somebody saves here now. What goes back at the first try is told by the screen that sends it.
  useLayoutEffect(() => store.hears((op, how) => {
    const way = wayBack(op)
    const beside = hasEventBeside(op)
    if (way === undefined || (!beside && way === 'goes back' && (how === 'first' || isUndo(op)))) return undefined
    const data = store.whichData()
    return {
      sent: (answer) => { waitFor(answer, data) },
      saved: (answer, undoEvent) => {
        if (beside) {
          // Never use an item number as an event, even on a retry.
          if (undoEvent === undefined) return
          if (typeof op === 'object' && ('attach' in op || 'attach_to_page' in op) && answer && typeof answer === 'object' && 'version' in answer && answer.version !== 1) {
            note({ event: null, issues: [], data, instead: 'This added a new file version. Open Versions to restore an earlier version.' })
            return
          }
          const about = store.basics()
          const issues = typeof op === 'object' && 'comment' in op ? [op.comment.id]
            : typeof op === 'object' && 'attach' in op ? [op.attach.issue]
              : typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'add_link' in op.window ? [op.window.add_link.id]
                : typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'code_run_send' in op.window ? [op.window.code_run_send.id]
                : typeof op === 'object' && 'say' in op && typeof op.say.room === 'object' && 'issue' in op.say.room ? [op.say.room.issue] : []
          note({ event: undoEvent, issues, data, text: about && nameOfChange(op, about, store.calledNow) })
          return
        }
        const events = undoEvent === undefined ? eventsIn(answer) : [undoEvent]
        if (way === 'none' || (way === 'after answer' && wayBack(op, events) === 'none')) {
          note({ event: null, issues: [], data, op })
          return
        }
        // The screen reports undoable changes. Of a claim only this knows whether it was one.
        if (how === 'first' && changeName(op) !== 'end_claim') return
        const [event] = events
        const about = store.basics()
        if (event !== undefined) note({ event, issues: issuesIn(op), data, text: about && `${nameOfChange(op, about, store.calledNow)}.` })
      },
    }
  }), [store])

  const lastOne = useLastOne()
  // Whoever chooses it in the command menu has read which one it is.
  const lines = useRef(lastOne.lines)
  useLayoutEffect(() => {
    lines.current = lastOne.lines
  })

  const send = useCallback(({ event, data, then }: Omit<Goes, 'one'>, asked?: Asked) => {
    mine.find((its) => its.event === event && its.data === data)?.close?.()
    takeBack(store, setSince, { event, data, then, one: asked?.one, isAgain: asked?.isAgain ?? false }, asked)
  }, [store])
  const undoing = useMemo<Undoing>(() => {
    const undo = (event: number, others = 0, then?: Then, data = store.whichData(), issues: readonly string[] = [], total = others + 1) => {
      if (isNotNow(store)) return
      if (others > 0) setAsking({ event, data, then, title: ALL, issues, total, sub: `Undo reverses these changes together, here and on ${counted(others, 'other issue')}.`, yes: 'Undo all', isOpen: true })
      else send({ event, data, then })
    }
    const noted = ([event]: readonly number[], issues: readonly string[], text?: string) => {
      if (event !== undefined) note({ event, issues, data: store.whichData(), text })
    }
    /** `after`: only what was sent after this one is waited for. */
    const goBack = (here?: string, isNamed = false, after = 0): boolean => {
      const data = store.whichData()
      const isNow = store.notNow() === undefined
      if (!isNamed) {
        // What belongs to other data gets no answer any more.
        const waits = going.findLast((one) => one.data === data && one.place > after)
        if (waits && isNow) {
          // It is noted right after its answer. A no is said where the change was made, and
          // nothing goes back then.
          waits.answer.then((result) => {
            if (result === unchanged) return
            setTimeout(() => {
              // An older one can still be on its way. Whoever pressed meant this one.
              const isFirst = waits.isUsed !== true
              waits.isUsed = true
              goBack(here, false, isFirst ? waits.place : 0)
            })
          }, () => undefined)
          return true
        }
        const newest = mine.findLast((one) => one.data === data)
        if (newest?.event === null) {
          saysNo(store, newest)
          return true
        }
        if (isNotNow(store)) return true
        const madeSince = fromNow()
        const which = (lines: Here) => {
          // What is changed while the answer is on its way isn't what the key was for.
          const later = new Set(madeSince())
          return decide(madeIn(store, mine.filter((one) => !later.has(one))), lines, new Set([...takenIn(store, takenBack), ...[...later].flatMap(({ event }) => event ?? [])]))
        }
        linesNow(store, (lines) => which(lines).needsMore).then((lines) => {
          if (store.whichData() !== data) toast(isInOtherData)
          else takeLast(which(lines).last, data, here)
        }, () => {
          toast({ text: 'Couldn’t undo this change.', note: words.lastUnknown, wrong: true })
        })
        return true
      }
      if (lines.current?.data !== data) {
        toast({ text: 'Couldn’t undo this change.', note: words.noAnswerToThis, wrong: true })
        return true
      }
      return takeLast(decide(madeIn(store, mine), lines.current, takenIn(store, takenBack)).last, data, here)
    }
    const takeLast = (last: Last | null, data: number, here?: string): boolean => {
      if (!last) return false
      const isNow = store.notNow() === undefined
      const { event, issues, isMine } = last
      const about = issues.length > 0 ? `on ${few(issues)}.` : `on no issue${last.text === undefined ? '.' : `: ${last.text}`}`
      const sub = isMine ? `The last change of this window was ${about}` : `Your last change was “${last.words}”.`
      const list = isMine ? { issues } : { issues, total: last.total ?? issues.length }
      if (!isNow) undo(event)
      // Nobody sees it go: it was made somewhere else.
      else if (here !== undefined && last.total === undefined && !issues.includes(here)) setAsking({ event, data, title: 'Undo a change that isn’t on this page?', sub, ...list, yes: 'Undo', isOpen: true })
      // On a list, whoever changed several of its issues in this window did it there.
      else if (isMine) undo(event, here === undefined ? 0 : last.others, undefined, data, issues)
      else if ((here === undefined || last.total !== undefined) && last.others > 0) setAsking({ event, data, title: ALL, sub, ...list, yes: 'Undo all', isOpen: true })
      else undo(event, last.others, undefined, data, issues, last.total)
      return true
    }
    return {
      undo,
      noted,
      undoLast: (here, isNamed) => goBack(here, isNamed),
      sent: (answer) => {
        waitFor(answer, store.whichData())
      },
      changed: (text, events, issues, more) => {
        const [first] = events
        if (first === undefined) return
        const data = store.whichData()
        note({ event: first, issues, data, text, close: () => { close() } })
        const close = toast({ text, ...(more !== undefined && { note: more }), action: { name: 'Undo', icon: 'undo', onPress: () => { undo(first, 0, undefined, data) } } })
      },
    }
  }, [store, send])

  const close = () => {
    setAsking((now) => now && { ...now, isOpen: false })
  }
  return (
    <Undo value={undoing}>
      <Newest value={lastOne}>{children}</Newest>
      {asking && (
        <Dialog
          title={asking.title}
          sub={asking.sub}
          width={480}
          isOpen={asking.isOpen}
          onClose={close}
          role="alertdialog"
          stays
          actions={
            <>
              <Button onPress={close}>Cancel</Button>
              <Button
                look="primary"
                off={off}
                onPress={() => {
                  close()
                  send(asking)
                }}
              >
                {asking.yes}
              </Button>
            </>
          }
        >
          {asking.issues && (asking.total !== undefined && asking.total > asking.issues.length
            ? <UndoIssues key={asking.event} event={asking.event} data={asking.data} known={asking.issues} total={asking.total} />
            : <>
                {asking.total !== undefined && asking.issues.length > 1 && <p>{few(asking.issues)}</p>}
                <RestOf names={asking.issues} />
              </>)}
          <p>All changes stay in History.</p>
        </Dialog>
      )}
      {since && (
        <UndoChanged
          isOpen={since.isOpen}
          since={since.changed}
          shown={since.shown}
          ownerName={owner ?? 'You'}
          faceOf={(name) => [...crew, ...retired].find((one) => one.name === name)?.portrait ?? null}
          isGoing={since.isGoing}
          off={off}
          onKeep={() => {
            setSince(answered(since))
          }}
          onPutBack={(shown) => {
            const going = { ...since, shown, isGoing: true }
            setSince(answered(since, going))
            send(since, going)
          }}
        />
      )}
    </Undo>
  )
}
