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
import { withoutAccount } from '../trash/thrown.ts'

// Taking something back, once for the whole window. The message with the "Undo" goes on when
// somebody leaves the screen where they changed something, and so do its questions.

type Then = (event: number | undefined) => void

export interface Undoing {
  /** Says that something was changed here, with an "Undo". `events` is what the call gave: the
      events of one call go back together. Without any, nothing was changed, and nothing is said. */
  changed: (text: string, events: readonly number[], note?: string) => void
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
  then?: Then | undefined
  changed: readonly ChangedSince[]
  shown: string
}

/** What the server says if something has changed again since then. */
function sinceIn(why: unknown, event: number): Since | undefined {
  if (!(why instanceof Refused) || typeof why.detail !== 'object' || why.detail === null) return undefined
  const { changed, shown } = why.detail as { changed?: unknown; shown?: unknown }
  return Array.isArray(changed) && typeof shown === 'string' ? { event, changed: changed as ChangedSince[], shown } : undefined
}

type Asked = Since & { isOpen: boolean; isGoing: boolean }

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

/** Says why nothing can be taken back now, if so. */
function isNotNow(store: Store): boolean {
  const why = store.notNow()
  if (why !== undefined) toast({ text: 'It wasn’t taken back.', note: why, wrong: true })
  return why !== undefined
}

function takeBack(store: Store, setSince: Dispatch<SetStateAction<Asked[]>>, event: number, then?: Then, asked?: Asked) {
  const anyway = asked?.shown ?? null
  const { key, answer } = store.send({ owner: { undo: { event, anyway } } })
  answer.then(
    ({ message, events: [again], needs_account: needs }) => {
      then?.(again)
      if (asked) setSince(answered(asked))
      // No `undo` as its icon: ⌘Z goes on to the change before, and not back and forth.
      const note = withoutAccount(needs)
      toast({
        text: message,
        ...(note !== undefined && { note }),
        ...(again !== undefined && { action: { name: 'Do it again', onPress: () => { if (!isNotNow(store)) takeBack(store, setSince, again) } } }),
      })
    },
    (why: unknown) => {
      // It can't be sent from here any more, and the window says so. The question can't be answered
      // either.
      if (!(why instanceof Refused)) {
        if (asked) setSince(answered(asked))
        return
      }
      store.unsaved().find((one) => one.key === key && one.needsYou)?.drop()
      const now = sinceIn(why, event)
      setSince(answered(asked, now && { ...now, then, isOpen: true, isGoing: false }))
      if (!now) toast({ text: 'It wasn’t taken back.', note: why.message, wrong: true })
    },
  )
}

export function UndoingProvider({ children }: { children: ReactNode }) {
  const store = useStore()
  const { crew, retired, owner_name: owner } = useBasics()
  const off = useNotNow()
  const [asking, setAsking] = useState<{ event: number; others: number; then: Then | undefined; isOpen: boolean }>()
  const [[since], setSince] = useState<Asked[]>([])

  // A no to an undo is said here, and never a second time. What is only held back got none: the
  // window says that.
  useLayoutEffect(() => store.showsItself(({ op, state }) => state === 'refused' && isUndo(op)), [store])

  const send = useCallback((event: number, then: Then | undefined, asked?: Asked) => { takeBack(store, setSince, event, then, asked) }, [store])
  const undoing = useMemo<Undoing>(() => {
    const undo = (event: number, others = 0, then?: Then) => {
      if (isNotNow(store)) return
      if (others > 0) setAsking({ event, others, then, isOpen: true })
      else send(event, then)
    }
    return {
      undo,
      changed: (text, events, note) => {
        const [first] = events
        if (first === undefined) return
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
                  send(asking.event, asking.then)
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
          faceOf={(name) => [...crew, ...retired].find((one) => one.name === name)?.portrait ?? null}
          isGoing={since.isGoing}
          off={off}
          onKeep={() => {
            setSince(answered(since))
          }}
          onPutBack={(shown) => {
            const going = { ...since, shown, isGoing: true }
            setSince(answered(since, going))
            send(since.event, since.then, going)
          }}
        />
      )}
    </Undo>
  )
}
