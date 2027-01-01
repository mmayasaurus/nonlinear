import { useEffect, useMemo, useRef, useState } from 'react'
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
import { Lost, Refused as CallRefused } from '../../store/carrier.ts'
import type { OutsideChange } from './made-of.ts'
import { toOpen, useTurnsOff } from './places.ts'
import { changeInWords, iconOf, plainEntry } from './words.ts'

export const CHANGED = 'Changes by Nonlinear'
/** So many show at first, and so many more each time. */
const FIRST = 100

interface WayBackProps {
  /** The newest first. `undefined` while they are looked for. */
  changes: readonly OutsideChange[] | undefined
  /** Puts each of these files back as it was before that change. All of them, or none. */
  onPutBack: (changes: readonly number[]) => Promise<void>
  /** Shows a file as it was before a change, beside what it is now. */
  onLookAt: (change: number) => void
  single?: boolean
  total?: number | undefined
  load?: (() => void) | undefined
  off?: string | undefined
}

/** All that Nonlinear changed in a folder outside, and the way back for each of it. */
export function WayBack({ changes, onPutBack, onLookAt, single, total = changes?.length, load, off }: WayBackProps) {
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set())
  const [most, setMost] = useState(FIRST)
  const [unsure, setUnsure] = useState(false)
  const list = useNextLine()
  const end = useRef<HTMLDivElement>(null)
  const length = changes?.length ?? 0
  const shown = load ? length : Math.min(most, length)
  const more = shown < (total ?? 0)
  useEffect(() => {
    const target = end.current
    if (!target || !more) return
    const next = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        next.disconnect()
        if (load) load()
        else setMost(shown + FIRST)
      }
    }, { root: target.closest('.folder-scroll'), rootMargin: '0px 0px 80%' })
    next.observe(target)
    return () => { next.disconnect() }
  }, [shown, more, load])
  const all = useRef<HTMLDivElement>(null)
  // Once they are back, none is ticked, and the button waits for the next one. The list has it then.
  const go = useTurnsOff<HTMLDivElement>(() => all.current?.querySelector<HTMLElement>('li input') ?? toOpen())
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('back')
  const said = useClock((now) => JSON.stringify((changes ?? []).slice(0, shown).map(({ at }) => when(at, now, 'day'))))
  const days = useMemo(() => {
    const names = JSON.parse(said) as string[]
    const found: { day: string; its: OutsideChange[] }[] = []
    for (const [i, change] of (changes ?? []).slice(0, shown).entries()) {
      const day = names[i] ?? ''
      const last = found.at(-1)
      if (last?.day === day) last.its.push(change)
      else found.push({ day, its: [change] })
    }
    return found
  }, [changes, shown, said])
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
  const removes = single && chosen[0]?.did === 'made'
  return (
    <Scroller label={CHANGED} className="folder-scroll">
      <div ref={all} className="folder-column" data-narrow>
        <h2>{CHANGED}</h2>
        <p className="way-back-intro">{total === 1 ? '1 change' : `${String(total)} changes`}. Nonlinear saved a copy before each change.</p>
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
                          const next = new Set(single ? [] : ticked)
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
        {more && <div ref={end} role="status">Loading changes…</div>}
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
              send('back', () => onPutBack(its).catch((why: unknown) => {
                setUnsure(why instanceof Lost ? why.uncertain : why instanceof CallRefused &&
                  typeof why.detail === 'object' && why.detail !== null && 'uncertain' in why.detail && why.detail.uncertain === true)
                throw why
              }), () => {
                setTicked(new Set())
                toast({ text: removes ? 'File moved to Trash' : its.length === 1 ? '1 file restored' : `${String(its.length)} files restored`, note: 'You can undo this restore from the list.', icon: 'undo' })
              })
            }}
          >
            {removes ? 'Move to Trash' : count === 0 ? 'Restore selected' : count === 1 ? 'Restore 1 file' : `Restore ${String(count)} files`}
          </Button>
          <span>{removes ? 'Undoing creation moves this file to the Mac’s Trash.' : 'Restores appear here too, so you can undo them.'}</span>
        </div>
        {problem !== undefined && <Refused what={unsure ? 'Check the file before trying again.' : 'No version was restored.'}>{problem}</Refused>}
      </div>
    </Scroller>
  )
}
