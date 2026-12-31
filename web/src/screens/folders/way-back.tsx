import { useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock, when, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Tick } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { Quiet } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { LongList } from '../../parts/long-list.tsx'
import type { OutsideChange } from './made-of.ts'
import { toOpen, useTurnsOff } from './places.ts'
import { changeInWords, iconOf, plainEntry } from './words.ts'

export const CHANGED = 'Changes by Nonlinear'

interface WayBackProps {
  /** The newest first. `undefined` while they are looked for. */
  changes: readonly OutsideChange[] | undefined
  /** Puts each of these files back as it was before that change. All of them, or none. */
  onPutBack: (changes: readonly number[]) => Promise<void>
  /** Shows a file as it was before a change, beside what it is now. */
  onLookAt: (change: number) => void
  off?: string | undefined
}

/** All that Nonlinear changed in a folder outside, and the way back for each of it. */
export function WayBack({ changes, onPutBack, onLookAt, off }: WayBackProps) {
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set())
  const all = useRef<HTMLDivElement>(null)
  // Once they are back, none is ticked, and the button waits for the next one. The list has it then.
  const go = useTurnsOff<HTMLDivElement>(() => all.current?.querySelector<HTMLElement>('li input') ?? toOpen())
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('back')
  if (changes === undefined) return <p className="docs-waits" aria-busy="true">Loading changes…</p>
  if (changes.length === 0) {
    return (
      <Quiet>
        <Empty icon="undo" title="No changes by Nonlinear yet">
          Nonlinear saves a copy before each edit. Restore a previous version here.
        </Empty>
      </Quiet>
    )
  }
  // Only those that are still in the list: nobody puts back what they can't see.
  const chosen = changes.filter(({ id }) => ticked.has(id))
  const count = chosen.length
  return (
    <Scroller label={CHANGED} className="folder-scroll">
      <div ref={all} className="folder-column" data-narrow>
        <h2>{CHANGED}</h2>
        <p className="way-back-intro">Nonlinear saved a copy before each change.</p>
        <LongList label={CHANGED} rows={changes} first={10} keep={({ id }) => ticked.has(id)}>
          {(shown) => <Days changes={shown} {...{ ticked, setTicked, isSending, onLookAt }} />}
        </LongList>
        <div ref={go} className="folder-go">
          <Button
            look="primary"
            icon="undo"
            off={off}
            // It says another number with each tick, and does the same.
            again
            isPending={isSending}
            isDisabled={count === 0 && !isSending}
            onPress={() => {
              const its = chosen.map(({ id }) => id)
              send('back', () => onPutBack(its), () => {
                setTicked(new Set())
                toast({ text: its.length === 1 ? '1 file restored' : `${String(its.length)} files restored`, note: 'You can undo this restore from the list.', icon: 'undo' })
              })
            }}
          >
            {count === 0 ? 'Restore selected' : count === 1 ? 'Restore 1 file' : `Restore ${String(count)} files`}
          </Button>
          <span>Restores appear here too, so you can undo them.</span>
        </div>
        {problem !== undefined && <Refused what="No version was restored.">{problem}</Refused>}
      </div>
    </Scroller>
  )
}

function Days({ changes, ticked, setTicked, isSending, onLookAt }: {
  changes: readonly OutsideChange[]
  ticked: ReadonlySet<number>
  setTicked: (now: ReadonlySet<number>) => void
  isSending: boolean
  onLookAt: WayBackProps['onLookAt']
}) {
  const said = useClock((now) => JSON.stringify(changes.map(({ at }) => when(at, now, 'day'))))
  const days = useMemo(() => {
    const names = JSON.parse(said) as string[]
    // A ticked change can come first even when others from that day come later.
    const found = new Map<string, OutsideChange[]>()
    for (const [i, change] of changes.entries()) {
      const day = names[i] ?? ''
      const its = found.get(day) ?? []
      its.push(change)
      found.set(day, its)
    }
    return [...found].map(([day, its]) => ({ day, its }))
  }, [changes, said])
  return (
    <div ref={useNextLine()}>
      {days.map(({ day, its }) => (
        <section key={day} className="way-back-day" aria-label={day}>
          <h3>{day}</h3>
          <ul className="folder-card">
            {its.map(plainEntry).map((change) => {
              const { id, name, kind, at } = change
              const says = changeInWords(change)
              const isOn = ticked.has(id)
              return (
                <li key={id} data-key={id} data-on={isOn || undefined}>
                  <Tick
                    label={`${name}. ${says}`}
                    hideLabel
                    isSelected={isOn}
                    isDisabled={isSending}
                    onChange={(now) => {
                      const next = new Set(ticked)
                      if (now) next.add(id)
                      else next.delete(id)
                      setTicked(next)
                    }}
                  />
                  <Icon name={iconOf[kind]} size={20} />
                  <span className="way-back-what">
                    <strong><Title>{name}</Title></strong>
                    <small><Words>{says}</Words></small>
                  </span>
                  <small className="way-back-when"><When at={at} form="time" /></small>
                  <Button look="text" label={`Preview the previous version of ${name}`} onPress={() => { onLookAt(id) }}>Preview</Button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
