import { createContext, use, useCallback, useLayoutEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useBasics, useNotNow, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import type { Op } from '../../wire/Op.ts'
import { UndoChanged } from '../history/undo-changed.tsx'
import { counted } from '../said/said.ts'

// Taking something back, once for the whole window. The message with the "Undo" goes on when
// somebody leaves the screen where they changed something, and so do its questions.

export interface Undoing {
  /** Says that something was changed here, with an "Undo". `events` is what the call gave: the
      events of one call go back together. Without any, nothing was changed, and nothing is said. */
  changed: (text: string, events: readonly number[], note?: string) => void
  /** The same for a change that shows by itself where it was made, and needs no message. */
  noted: (events: readonly number[]) => void
  /** For ⌘Z once no message with an "Undo" is there any more: takes back the last change that was
      made in this window, then the one before it. Says whether there was one. */
  undoLast: () => boolean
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
let mine: readonly number[] = []
/** More than anybody takes back one by one. */
const MOST = 50

type Asked = Since & { isOpen: boolean; isGoing: boolean }

function takeBack(store: Store, setSince: Dispatch<SetStateAction<Asked | undefined>>, event: number, anyway: string | null) {
  const { key, answer } = store.send({ owner: { undo: { event, anyway } } })
  answer.then(
    ({ message, events: [again] }) => {
      setSince((now) => now && { ...now, isOpen: false, isGoing: false })
      // No `undo` as its icon: ⌘Z goes on to the change before, and not back and forth.
      toast({
        text: message,
        ...(again !== undefined && { action: { name: 'Do it again', onPress: () => { takeBack(store, setSince, again, null) } } }),
      })
    },
    (why: unknown) => {
      // What only waits for Nonlinear goes on by itself, and the window says so.
      if (!(why instanceof Refused)) return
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
  const [asking, setAsking] = useState<{ event: number; others: number; isOpen: boolean }>()
  const [since, setSince] = useState<Asked>()

  // A no to an undo is said here, and never a second time.
  useLayoutEffect(() => store.showsItself(({ op, needsYou }) => needsYou && isUndo(op)), [store])

  const send = useCallback((event: number, anyway: string | null = null) => { takeBack(store, setSince, event, anyway) }, [store])
  const undoing = useMemo<Undoing>(() => {
    const undo = (event: number, others = 0) => {
      mine = mine.filter((one) => one !== event)
      const why = store.notNow()
      if (why !== undefined) toast({ text: 'It wasn’t taken back.', note: why, wrong: true })
      else if (others > 0) setAsking({ event, others, isOpen: true })
      else send(event)
    }
    const noted = ([first]: readonly number[]) => {
      if (first !== undefined) mine = [...mine, first].slice(-MOST)
    }
    return {
      undo,
      noted,
      undoLast: () => {
        const last = mine.at(-1)
        if (last !== undefined) undo(last)
        return last !== undefined
      },
      changed: (text, events, note) => {
        const [first] = events
        if (first === undefined) return
        noted(events)
        toast({ text, ...(note !== undefined && { note }), action: { name: 'Undo', icon: 'undo', onPress: () => { undo(first) } } })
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
          title="Undo all of these changes?"
          sub={`They were made in one go, so they go back together: here, and on ${counted(asking.others, 'other issue')}.`}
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
                Undo all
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
