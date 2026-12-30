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
import { More } from './listing.tsx'
import type { OutsideChange } from './made-of.ts'
import { toOpen, useTurnsOff } from './places.ts'
import { changeInWords, iconOf, plainEntry } from './words.ts'

export const CHANGED = 'What Nonlinear changed here'
/** So many show at first, and so many more each time. */
const FIRST = 100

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
  const [most, setMost] = useState(FIRST)
  const list = useNextLine()
  const all = useRef<HTMLDivElement>(null)
  // Once they are back, none is ticked, and the button waits for the next one. The list has it then.
  const go = useTurnsOff<HTMLDivElement>(() => all.current?.querySelector<HTMLElement>('li input') ?? toOpen())
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('back')
  const said = useClock((now) => JSON.stringify((changes ?? []).slice(0, most).map(({ at }) => when(at, now, 'day'))))
  const days = useMemo(() => {
    const names = JSON.parse(said) as string[]
    const found: { day: string; its: OutsideChange[] }[] = []
    for (const [i, change] of (changes ?? []).slice(0, most).entries()) {
      const day = names[i] ?? ''
      const last = found.at(-1)
      if (last?.day === day) last.its.push(change)
      else found.push({ day, its: [change] })
    }
    return found
  }, [changes, most, said])
  if (changes === undefined) return <p className="docs-waits" aria-busy="true">Looking up the changes…</p>
  if (changes.length === 0) {
    return (
      <Quiet>
        <Empty icon="undo" title="Nonlinear has changed nothing here yet">
          Before each change, Nonlinear keeps the file as it was. Then you can put it back from here.
        </Empty>
      </Quiet>
    )
  }
  // Only those that are still in the list: nobody puts back what they can't see.
  const chosen = changes.filter(({ id }) => ticked.has(id))
  const count = chosen.length
  const rest = changes.length - most
  return (
    <Scroller label={CHANGED} className="folder-scroll">
      <div ref={all} className="folder-column" data-narrow>
        <h2>{CHANGED}</h2>
        <p className="way-back-intro">Before each change, Nonlinear kept the file as it was.</p>
        <div ref={list}>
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
                      <Button look="text" label={`Look at ${name} as it was`} onPress={() => { onLookAt(id) }}>Look</Button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
        {rest > 0 && (
          <More
            count={Math.min(rest, FIRST)}
            onPress={() => {
              setMost(most + FIRST)
            }}
            returnTo={() => all.current?.querySelectorAll<HTMLElement>('li input')[most]}
          />
        )}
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
                toast({ text: its.length === 1 ? 'It is as it was' : `${String(its.length)} are as they were`, note: 'That is on this list now, too, so you can undo it.', icon: 'undo' })
              })
            }}
          >
            {count === 0 ? 'Put back what you tick' : count === 1 ? 'Put 1 back as it was' : `Put ${String(count)} back as they were`}
          </Button>
          <span>Putting one back is on this list, too, so you can undo it.</span>
        </div>
        {problem !== undefined && <Refused what="Nothing was put back.">{problem}</Refused>}
      </div>
    </Scroller>
  )
}
