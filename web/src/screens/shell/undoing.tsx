import { createContext, use, useCallback, useLayoutEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { few } from '../../parts/listed.ts'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useBasics, useNotNow, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import type { Op } from '../../wire/Op.ts'
import { saysNoWayBack, wayBack } from './way-back.ts'
import { UndoChanged } from '../history/undo-changed.tsx'
import { counted } from '../said/said.ts'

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
  /** For ⌘Z once no message with an "Undo" is there any more: takes back the last change that was
      made in this window, then the one before it. Says whether there was one. `here`: the only
      issue that shows. If that change was about others, it is asked first. */
  undoLast: (here?: string) => boolean
  /** Takes back the call that an event belongs to. `others`: how many issues that call changed
      besides what whoever presses has before them, `together` of a line of the history. If there
      are some, it is asked first. `then` comes once the server has done it, with the event of the
      undo itself. */
  undo: (event: number, others?: number, then?: Then) => void
}

const Undo = createContext<Undoing | undefined>(undefined)

export function useUndoing(): Undoing {
  const undoing = use(Undo)
  if (!undoing) throw new Error('This needs the window around it: only a screen in the list of screens can use it.')
  return undoing
}

const isUndo = (op: Op) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'undo' in op.owner

interface Since {
  event: number
  data: number
  changed: readonly ChangedSince[]
  shown: string
}

/** What the server says if something has changed again since then. */
function sinceIn(why: unknown, event: number, data: number): Since | undefined {
  if (!(why instanceof Refused) || typeof why.detail !== 'object' || why.detail === null) return undefined
  const { changed, shown } = why.detail as { changed?: unknown; shown?: unknown }
  return Array.isArray(changed) && typeof shown === 'string' ? { event, data, changed: changed as ChangedSince[], shown } : undefined
}

interface Mine {
  /** The first event. `null`: it can't be taken back, such as something new. */
  event: number | null
  /** What was sent, if it can't be taken back. */
  op?: Op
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
let going: readonly { answer: Promise<unknown>; data: number; at: number }[] = []
/** When this window changed something last, as `performance.now()` has it. A message that was there
    before is about something older. */
export const lastChange = () => Math.max(mine.at(-1)?.at ?? 0, going.at(-1)?.at ?? 0)

const note = (one: Omit<Mine, 'at'>) => {
  mine = [...mine, { ...one, at: performance.now() }].slice(-MOST)
}
const forget = (which: (one: Mine) => boolean) => {
  mine = mine.filter((one) => !which(one))
}
/** ⌘Z waits for this one. */
const waitFor = (answer: Promise<unknown>, data: number) => {
  const one = { answer, data, at: performance.now() }
  const isOver = () => {
    going = going.filter((other) => other !== one)
  }
  going = [...going, one]
  answer.then(isOver, isOver)
}
/** More than anybody takes back one by one. */
const MOST = 50

/** What is taken back. `data`: which one the event is from. In any other that number is something
    that somebody else did. `one`: what was noted of it. */
interface Goes {
  event: number
  data: number
  then?: Then | undefined
  one: Mine | undefined
}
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

/** `asked`: the question that was answered with a yes. `isAgain`: it was taken back, and is done
    again. Then it is the last change of this window. */
function takeBack(store: Store, setSince: Dispatch<SetStateAction<Asked[]>>, { event, data, then, one }: Goes, asked?: Asked, isAgain = false) {
  forget((its) => its.event === event && its.data === data)
  if (data !== store.whichData()) {
    if (asked) setSince(answered(asked))
    toast({ text: 'It wasn’t taken back.', note: words.notInThisData, wrong: true })
    return
  }
  const { key, answer } = store.send({ owner: { undo: { event, anyway: asked?.shown ?? null } } })
  if (isAgain) waitFor(answer, data)
  answer.then(
    ({ message, events: [again] }) => {
      then?.(again)
      if (isAgain && one && again !== undefined) note({ event: again, issues: one.issues, data, text: one.text })
      if (asked) setSince(answered(asked))
      // No `undo` as its icon: ⌘Z goes on to the change before, and not back and forth.
      toast({
        text: message,
        ...(again !== undefined && { action: { name: 'Do it again', onPress: () => { takeBack(store, setSince, { event: again, data, one }, undefined, !isAgain) } } }),
      })
    },
    (why: unknown) => {
      // What only waits for Nonlinear goes on by itself, and the window says so.
      if (!(why instanceof Refused)) return
      store.unsaved().find((one) => one.key === key && one.needsYou)?.drop()
      const now = sinceIn(why, event, data)
      setSince(answered(asked, now && { ...now, then, one, isOpen: true, isGoing: false }))
      if (!now) toast({ text: 'It wasn’t taken back.', note: why.message, wrong: true })
    },
  )
}

/** Says once that the last change can't be taken back. The changes before it stay as they are, and
    the next ⌘Z goes on with them. */
function saysNo(store: Store, last: Mine) {
  const says = ({ event, op }: Mine) => (event === null && op ? saysNoWayBack(op, store.basics(), store.calledNow) : undefined)
  const why = says(last)
  // Several files, say: nobody has to read the same words for each of them.
  const other = mine.findLast((one) => one.data === last.data && says(one) !== why)
  const since = other ? mine.indexOf(other) : -1
  forget((one) => one.data === last.data && mine.indexOf(one) > since)
  toast({ text: 'It wasn’t taken back.', ...(why !== undefined && { note: why }), wrong: true })
}

export function UndoingProvider({ children }: { children: ReactNode }) {
  const store = useStore()
  const { crew, owner_name: owner } = useBasics()
  const off = useNotNow()
  const [asking, setAsking] = useState<{ event: number; data: number; others: number; then?: Then | undefined; elsewhere?: string; isOpen: boolean }>()
  const [[since], setSince] = useState<Asked[]>([])

  // A no to an undo is said here, and never a second time.
  useLayoutEffect(() => store.showsItself(({ op, needsYou }) => needsYou && isUndo(op)), [store])

  // The store knows of all that is sent here. So no screen has to tell of what can't be taken
  // back: ⌘Z says that, and doesn't take back the change before it in its place.
  useLayoutEffect(() => store.hears((op) => {
    if (wayBack(op) !== 'none') return undefined
    const data = store.whichData()
    return {
      sent: (answer) => { waitFor(answer, data) },
      saved: () => { note({ event: null, issues: [], data, op }) },
    }
  }), [store])

  const send = useCallback(({ event, data, then }: Omit<Goes, 'one'>, asked?: Asked) => {
    const one = mine.find((its) => its.event === event && its.data === data)
    one?.close?.()
    takeBack(store, setSince, { event, data, then, one: one ?? asked?.one }, asked)
  }, [store])
  const undoing = useMemo<Undoing>(() => {
    const undo = (event: number, others = 0, then?: Then, data = store.whichData()) => {
      const why = store.notNow()
      if (why !== undefined) toast({ text: 'It wasn’t taken back.', note: why, wrong: true })
      else if (others > 0) setAsking({ event, data, others, then, isOpen: true })
      else send({ event, data, then })
    }
    const noted = ([event]: readonly number[], issues: readonly string[], text?: string) => {
      if (event !== undefined) note({ event, issues, data: store.whichData(), text })
    }
    const undoLast = (here?: string): boolean => {
      // What belongs to other data gets no answer any more.
      const waits = going.findLast(({ data }) => data === store.whichData())
      if (waits && store.notNow() === undefined) {
        // It is noted right after its answer. A no is said where the change was made, and
        // nothing goes back then.
        waits.answer.then(() => { setTimeout(() => undoLast(here)) }, () => undefined)
        return true
      }
      const last = mine.findLast(({ data }) => data === store.whichData())
      if (!last) return false
      const { event, data, text } = last
      if (event === null) {
        saysNo(store, last)
        return true
      }
      const issues = last.issues.map(store.calledNow)
      const others = here === undefined ? [] : issues.filter((one) => one !== here)
      const elsewhere = others.length > 0 ? `on ${few(others)}.` : `on no issue${text === undefined ? '.' : `: ${text}`}`
      // Nobody sees it go: it was made somewhere else.
      if (here !== undefined && !issues.includes(here) && store.notNow() === undefined) setAsking({ event, data, others: others.length, elsewhere, isOpen: true })
      else undo(event, others.length, undefined, data)
      return true
    }
    return {
      undo,
      noted,
      undoLast,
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
      {children}
      {asking && (
        <Dialog
          title={asking.elsewhere ? 'Undo a change that isn’t on this page?' : 'Undo all of these changes?'}
          sub={
            asking.elsewhere
              ? `The last change of this window was ${asking.elsewhere}`
              : `They were made in one go, so they go back together: here, and on ${counted(asking.others, 'other issue')}.`
          }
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
                {asking.elsewhere ? 'Undo it' : 'Undo all'}
              </Button>
            </>
          }
        >
          <p>All of it stays in the history.</p>
        </Dialog>
      )}
      {since && (
        <UndoChanged
          isOpen={since.isOpen}
          since={since.changed}
          shown={since.shown}
          ownerName={owner ?? 'You'}
          faceOf={(name) => crew.find((one) => one.name === name)?.portrait ?? null}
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
