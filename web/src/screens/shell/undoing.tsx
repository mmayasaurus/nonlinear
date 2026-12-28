import { createContext, use, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { few } from '../../parts/listed.ts'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useNotNow, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import type { Op } from '../../wire/Op.ts'
import { UndoChanged } from '../history/undo-changed.tsx'
import { counted } from '../said/said.ts'
import { decide, type Here, type Last, type Mine } from './last-change.ts'

// Taking something back, once for the whole window. The message with the "Undo" goes on when
// somebody leaves the screen where they changed something, and so do its questions.

export interface Undoing {
  /** Says that something was changed here, with an "Undo". `events` is what the call gave: the
      events of one call go back together. Without any, nothing was changed, and nothing is said.
      `issues`: which ones it changed. */
  changed: (text: string, events: readonly number[], issues: readonly string[], note?: string) => void
  /** The same for a change that shows by itself where it was made, and needs no message. */
  noted: (events: readonly number[], issues: readonly string[]) => void
  /** For ⌘Z once no message with an "Undo" is there any more, and for the command menu: takes back
      what `useLastChange` names, then the one before it. Says whether there was one. `here`: the
      only issue that shows. If that change was about others, it is asked first. */
  undoLast: (here?: string) => boolean
  /** Takes back the call that an event belongs to. `others`: how many issues that call changed
      besides what whoever presses has before them, `together` of a line of the history. If there
      are some, it is asked first. */
  undo: (event: number, others?: number) => void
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

interface Since {
  event: number
  changed: readonly ChangedSince[]
  shown: string
}

/** What the server says if something has changed again since then. */
function sinceIn(why: unknown, event: number): Since | undefined {
  if (!(why instanceof Refused) || typeof why.detail !== 'object' || why.detail === null) return undefined
  const { changed, shown } = why.detail as { changed?: unknown; shown?: unknown }
  return Array.isArray(changed) && typeof shown === 'string' ? { event, changed: changed as ChangedSince[], shown } : undefined
}

/** What was changed in this window and not taken back, the last one last: the first event of each. */
let mine: readonly Mine[] = []
/** What was taken back from here, until "Do it again". The history knows it a moment later. */
let going: ReadonlySet<number> = new Set()
const listeners = new Set<() => void>()
const mineNow = () => mine
const goingNow = () => going
function setMine(now: readonly Mine[]) {
  mine = now
  for (const tell of listeners) tell()
}
function setGoing(event: number, isGoing: boolean) {
  going = new Set(isGoing ? [...going, event] : [...going].filter((one) => one !== event))
  for (const tell of listeners) tell()
}
const onMine = (tell: () => void) => {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}
/** More than anybody takes back one by one. */
const MOST = 50
/** So many lines of the history are read to find what can go back, and more only while nothing in
    them can. The server gives no more than the last at once. */
const LINES = [20, 200, 1_000] as const

function useLastOne(): LastOne {
  const its = useSyncExternalStore(onMine, mineNow)
  const over = useSyncExternalStore(onMine, goingNow)
  const [step, setStep] = useState(0)
  const limit = LINES[step] ?? LINES[0]
  const { answer } = useAnswer({ window: { history: { issue: null, before: null, limit, by: 'owner' } } }, { anyIssue: true, parts: ['teams', 'projects', 'labels', 'crew', 'brain'] })
  // While more of them come, those that are there stay.
  const [kept, setKept] = useState<Here>({ lines: [], isAll: true })
  if (answer && answer !== kept.lines) setKept({ lines: answer, isAll: answer.length < limit })
  const now = useMemo(() => {
    const { last, needsMore } = decide(its, kept, over)
    const isEnd = needsMore && limit === LINES.at(-1)
    return { last, needsMore, none: isEnd ? `None of your last ${limit.toLocaleString('en')} changes can go back. Look in the history.` : 'There is nothing to undo' }
  }, [its, over, kept, limit])
  if (answer && now.needsMore && step < LINES.length - 1) setStep(step + 1)
  // The next change stands among the first ones again.
  else if (step > 0 && answer && now.last && !decide(its, { lines: answer.slice(0, LINES[0]), isAll: false }, over).needsMore) setStep(0)
  return now
}

const ALL = 'Undo all of these changes?'

type Asked = Since & { isOpen: boolean; isGoing: boolean }

function takeBack(store: Store, setSince: Dispatch<SetStateAction<Asked | undefined>>, event: number, anyway: string | null) {
  setGoing(event, true)
  const { key, answer } = store.send({ owner: { undo: { event, anyway } } })
  answer.then(
    ({ message, events: [again] }) => {
      setSince((now) => now && { ...now, isOpen: false, isGoing: false })
      // No `undo` as its icon: ⌘Z goes on to the change before, and not back and forth.
      toast({
        text: message,
        ...(again !== undefined && { action: { name: 'Do it again', onPress: () => { setGoing(event, false); takeBack(store, setSince, again, null) } } }),
      })
    },
    (why: unknown) => {
      // What only waits for Nonlinear goes on by itself, and the window says so.
      if (!(why instanceof Refused)) return
      setGoing(event, false)
      store.unsaved().find((one) => one.key === key && one.needsYou)?.drop()
      const now = sinceIn(why, event)
      setSince(now ? { ...now, isOpen: true, isGoing: false } : (was) => was && { ...was, isOpen: false, isGoing: false })
      if (!now) toast({ text: 'It wasn’t taken back.', note: why.message, wrong: true })
    },
  )
}

export function UndoingProvider({ children }: { children: ReactNode }) {
  const store = useStore()
  const { crew, owner_name: owner } = useBasics()
  const off = useNotNow()
  const [asking, setAsking] = useState<{ event: number; title: string; sub: string; yes: string; isOpen: boolean }>()
  const [since, setSince] = useState<Asked>()

  // A no to an undo is said here, and never a second time.
  useLayoutEffect(() => store.showsItself(({ op, needsYou }) => needsYou && isUndo(op)), [store])

  const lastOne = useLastOne()
  // A key can come at any moment. It means what the command menu would name now.
  const newest = useRef(lastOne)
  useLayoutEffect(() => {
    newest.current = lastOne
  })

  const send = useCallback((event: number, anyway: string | null = null) => {
    setMine(mine.filter((one) => one.event !== event))
    takeBack(store, setSince, event, anyway)
  }, [store])
  const undoing = useMemo<Undoing>(() => {
    const undo = (event: number, others = 0) => {
      const why = store.notNow()
      if (why !== undefined) toast({ text: 'It wasn’t taken back.', note: why, wrong: true })
      else if (others > 0) setAsking({ event, title: ALL, sub: `They were made in one go, so they go back together: here, and on ${counted(others, 'other issue')}.`, yes: 'Undo all', isOpen: true })
      else send(event)
    }
    const noted = ([event]: readonly number[], issues: readonly string[]) => {
      if (event !== undefined) setMine([...mine, { event, issues }].slice(-MOST))
    }
    return {
      undo,
      noted,
      undoLast: (here) => {
        const { last } = newest.current
        if (!last) return false
        const { event, issues, isMine } = last
        const isElsewhere = here !== undefined && !issues.includes(here)
        const sub = isMine ? `The last change of this window was on ${few(issues)}.` : `Your last change was this: ${last.words}.`
        if (store.notNow() !== undefined) undo(event)
        // Nobody sees it go: it was made somewhere else.
        else if (isElsewhere) setAsking({ event, title: 'Undo a change that isn’t on this page?', sub, yes: 'Undo it', isOpen: true })
        // On a list, whoever changed several of its issues in this window did it there.
        else if (isMine) undo(event, here === undefined ? 0 : last.others)
        else if (here === undefined && last.others > 0) setAsking({ event, title: ALL, sub, yes: 'Undo all', isOpen: true })
        else undo(event, last.others)
        return true
      },
      changed: (text, events, issues, note) => {
        const [first] = events
        if (first === undefined) return
        noted(events, issues)
        toast({ text, ...(note !== undefined && { note }), action: { name: 'Undo', icon: 'undo', onPress: () => { undo(first) } } })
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
                  send(asking.event)
                }}
              >
                {asking.yes}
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
            setSince({ ...since, isOpen: false })
          }}
          onPutBack={(shown) => {
            setSince({ ...since, isGoing: true })
            send(since.event, shown)
          }}
        />
      )}
    </Undo>
  )
}
