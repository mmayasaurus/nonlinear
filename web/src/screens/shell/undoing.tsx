import { createContext, use, useCallback, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useBasics, useNotNow, useStore, useWhichData } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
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
      undo itself. `data` says where the event came from if it was kept for later. */
  undo: (event: number, others?: number, then?: Then, data?: number) => void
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

/** What is taken back. `data`: which one the event is from. In any other that number is something
    that somebody else did. */
interface Goes {
  event: number
  data: number
  then?: Then | undefined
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

/** Every open question about other data goes, but for one whose yes is on its way: its answer comes. */
const closeOld = (data: number) => (all: Asked[]) => {
  const left = all.filter((one) => one.data === data || one.isGoing)
  // Keep the last question's words while it closes.
  return left.length > 0 ? left : all.slice(0, 1).map((one) => ({ ...one, isOpen: false }))
}

/** The undos whose answer is waited for here, by their key. What becomes of any other one is said
    by the window: one that was held back, and that somebody sent again from there. */
const waited = new Set<number | undefined>()

const isInOtherData = { text: 'It wasn’t taken back.', note: words.notInThisData, wrong: true } as const

/** Says why nothing can be taken back now, if so. */
function isNotNow(store: Store): boolean {
  const why = store.notNow()
  if (why !== undefined) toast({ text: 'It wasn’t taken back.', note: why, wrong: true })
  return why !== undefined
}

function takeBack(store: Store, setSince: Dispatch<SetStateAction<Asked[]>>, { event, data, then }: Goes, asked?: Asked) {
  if (data !== store.whichData()) {
    if (asked) setSince(answered(asked))
    toast(isInOtherData)
    return
  }
  const { key, answer } = store.send({ owner: { undo: { event, anyway: asked?.shown ?? null } } })
  waited.add(key)
  answer.then(
    ({ message, events: [again], needs_account: needs }) => {
      waited.delete(key)
      then?.(again)
      if (asked) setSince(answered(asked))
      // No `undo` as its icon: ⌘Z goes on to the change before, and not back and forth.
      const note = withoutAccount(needs)
      toast({
        text: message,
        ...(note !== undefined && { note }),
        ...(again !== undefined && { action: { name: 'Do it again', onPress: () => { if (!isNotNow(store)) takeBack(store, setSince, { event: again, data }) } } }),
      })
    },
    (why: unknown) => {
      // It can't be sent from here any more, and the window says so. The question can't be answered
      // either.
      if (!(why instanceof Refused)) {
        waited.delete(key)
        if (asked) setSince(answered(asked))
        return
      }
      store.unsaved().find((one) => one.key === key && one.needsYou)?.drop()
      waited.delete(key)
      const now = sinceIn(why, event, data)
      setSince(answered(asked, now && { ...now, then, isOpen: true, isGoing: false }))
      if (!now) toast({ text: 'It wasn’t taken back.', note: why.message, wrong: true })
    },
  )
}

export function UndoingProvider({ children }: { children: ReactNode }) {
  const store = useStore()
  const { crew, retired, owner_name: owner } = useBasics()
  const off = useNotNow()
  const [asking, setAsking] = useState<Goes & { others: number; isOpen: boolean }>()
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

  const send = useCallback((goes: Goes, asked?: Asked) => { takeBack(store, setSince, goes, asked) }, [store])
  const undoing = useMemo<Undoing>(() => {
    const undo = (event: number, others = 0, then?: Then, data = store.whichData()) => {
      if (isNotNow(store)) return
      if (others > 0) setAsking({ event, data, others, then, isOpen: true })
      else send({ event, data, then })
    }
    return {
      undo,
      changed: (text, events, note) => {
        const [first] = events
        if (first === undefined) return
        const data = store.whichData()
        toast({ text, ...(note !== undefined && { note }), action: { name: 'Undo', icon: 'undo', onPress: () => { undo(first, 0, undefined, data) } } })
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
                  send(asking)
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
            send(since, going)
          }}
        />
      )}
    </Undo>
  )
}
