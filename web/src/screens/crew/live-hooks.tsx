import { useCallback, useEffect, useRef, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import { useAnswer, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { HookDoes } from '../../wire/HookDoes.ts'
import type { HookPlace } from '../../wire/HookPlace.ts'
import { Section } from '../settings/section.tsx'
import { HooksChange } from './hooks-change.tsx'
import { HooksPage } from './hooks-page.tsx'
import { byCrew, HOOKS, useAfterYes, useAskedEvery, useAskedOnReturn, useClosesWithItsData } from './live-asks.ts'
import type { HookAnswer } from './types.ts'

// "Activity from each program" with what the store has.

interface Open {
  does: HookDoes
  place: HookPlace
}

export function LiveHooks() {
  const store = useStore()
  const off = useNotNow()
  const { answer: places, problem } = useAnswer(HOOKS, byCrew)
  // A sign comes without a word, and so does whatever somebody writes into the settings. While
  // the owner waits for the first sign, it is looked for more often.
  const waits = places?.some(({ added, last_sign }) => added && last_sign === null) === true
  useAskedEvery(HOOKS, waits ? 10_000 : 60_000)
  useAskedOnReturn(HOOKS)
  const [open, setOpen] = useState<Open | null>(null)
  useClosesWithItsData(open !== null, () => { setOpen(null) })
  const ask = (does: HookDoes) => (place: HookPlace) => { setOpen({ does, place }) }
  const lookAgain = () => {
    store.askAgain(HOOKS).catch(() => {
      // It is asked again with everything else, once Nonlinear answers.
    })
  }
  if (!places) {
    return (
      <Section name="Activity from each program" setting="manage-hooks">
        <div className="crew-empty" aria-busy={problem === undefined || undefined}>
          {problem === undefined ? <p role="status">Checking your AI programs…</p>
            : <Empty icon="blocked" title="Activity can’t be shown now">{problem}</Empty>}
        </div>
      </Section>
    )
  }
  return (
    <>
      <HooksPage places={places} off={off} onAdd={ask('add')} onTakeAway={ask('take_away')} onLookAgain={lookAgain} />
      {open && (
        <Asking
          does={open.does}
          place={places.find(({ id }) => id === open.place.id) ?? open.place}
          off={off}
          onLook={lookAgain}
          onClose={() => { setOpen((now) => (now === open ? null : now)) }}
        />
      )}
    </>
  )
}

interface AskingProps {
  does: HookDoes
  place: HookPlace
  off: string | undefined
  /** The settings are read anew, so the list behind this is too. */
  onLook: () => void
  onClose: () => void
}

/** The question about one place. The lines that it shows are what the owner says yes to, so they
    are asked for once, and don't change while somebody reads them. They go with the question: the
    next one looks anew, also about the same place. */
function Asking({ does, place, off, onLook, onClose }: AskingProps) {
  const store = useStore()
  const { id } = place
  const [seen, setSeen] = useState<{ answer: HookAnswer } | { refused: string }>()
  const { send, isSaving, refused, forget } = useSend()
  const afterYes = useAfterYes(onClose)
  /** Only the last look counts. */
  const looks = useRef(0)
  const look = useCallback(() => {
    const mine = ++looks.current
    store.call({ window: { hook_change: { place: id, does } } }).then(
      (change) => {
        if (mine === looks.current) setSeen({ answer: { place: id, does, change } })
      },
      (why: unknown) => {
        if (mine === looks.current) setSeen({ refused: why instanceof Error ? why.message : String(why) })
      },
    )
  }, [store, id, does])
  useEffect(look, [look])
  return (
    <HooksChange
      does={does}
      place={place}
      answer={seen && 'answer' in seen ? seen.answer : null}
      refused={refused ?? (seen && 'refused' in seen ? seen.refused : undefined)}
      isSaving={isSaving}
      off={off}
      onYes={(_, change) => {
        send({ window: { change_hooks: { place: id, does, seen: change.seen } } }, () => { afterYes() })
      }}
      onLookAgain={() => {
        if (refused !== undefined) forget()
        setSeen(undefined)
        look()
        onLook()
      }}
      onClose={() => {
        if (refused !== undefined) forget()
        onClose()
      }}
    />
  )
}
