import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { clockNow } from '../../parts/clock.ts'
import { DayPick } from '../../parts/day-pick.tsx'
import { restKeys, useGoesAway, type Anchor, type ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Ms, Snoozed, SnoozeOp } from './made-of.ts'
import { backOn, isPast, snoozeChoices, untilWords, zoneNow } from './snooze-times.ts'
import './snooze.css'

/** `until when`, as the clock has it now. */
export function useUntil(until: Ms | null, form: 'long' | 'short'): string {
  return useClock((now) => untilWords(until, now)[form])
}

interface SnoozeAtProps {
  /** Its number, such as TST-14, or how many they are. A claim goes on: this only hides them from the owner. */
  id: string
  /** What was pressed, or the line of a list. */
  anchor: Anchor
  isOpen: boolean
  /** Somebody finished the issue: there is nothing to put away any more. */
  isFinished: boolean
  onClose: () => void
  onSnooze: (op: SnoozeOp) => void
  off?: string | undefined
  returnTo?: ReturnTo | undefined
  side?: 'bottom end' | 'left top' | 'top start'
}

type Step = 'when' | 'day'

/** Until when an issue is put away: the quick choices, any day, or no date. All of it hangs on what
    opened it, one thing after the other. */
export function SnoozeAt({ isOpen, off, ...props }: SnoozeAtProps) {
  // Whoever opens it again begins at the beginning.
  return isOpen ? <Steps {...props} isOff={off !== undefined} /> : null
}

function Steps({ id, isFinished, isOff, anchor, onClose, onSnooze, returnTo, side = 'bottom end' }: Omit<SnoozeAtProps, 'isOpen' | 'off'> & { isOff: boolean }) {
  const [step, setStep] = useState<Step>('when')
  // What each line says is worked out once: "Later today" mustn't go from under the pointer.
  const [choices] = useState(() => snoozeChoices(clockNow(), zoneNow()))
  // All of it goes if somebody finished the issue, or if the server is away. Whoever opened it hears
  // that, or it would come back by itself later.
  const isOver = isFinished || isOff
  useLayoutEffect(() => {
    if (!isOver) return
    restKeys()
    onClose()
  }, [isOver, onClose])

  /** Something was chosen, so what closes now closes for that. */
  const isPicked = useRef(false)
  const tooLate = (what: 'day' | 'time') => {
    toast({ text: 'That time has passed', note: `Pick a later ${what} for ${id}.`, wrong: true })
  }
  /** The one place where it is sent. What hangs here can stay open for hours, so the clock is asked
      now, and not when "Later today" was drawn. */
  const send = (op: SnoozeOp) => {
    if (isPast(op.until)) tooLate('time')
    else onSnooze(op)
    onClose()
  }
  const pick = (until: Ms | null) => {
    send({ until })
  }
  const hung = { anchor, returnTo }
  if (step === 'day') {
    return (
      <DayPick
        label={`Snooze ${id} until`}
        value={null}
        {...hung}
        side={side}
        isOpen={!isOver}
        onOpenChange={(open) => {
          if (!open && !isPicked.current) onClose()
        }}
        onChange={(day) => {
          const until = day === null ? null : backOn(day)
          if (day !== null && until === null) tooLate('day')
          else {
            isPicked.current = true
            pick(until)
          }
        }}
      />
    )
  }
  return (
    <Menu
      label={`Snooze ${id} until`}
      {...hung}
      side={side}
      width={322}
      isOpen={!isOver}
      onOpenChange={(open) => {
        if (!open && !isPicked.current) onClose()
        isPicked.current = false
      }}
      head={
        <>
          <span className="snooze-title">Snooze {id} until</span>
          <Keys press={['H']} />
        </>
      }
      foot="Activity brings the issue back early. Inbox tells you why."
    >
      {choices.map(({ id: which, name, at, says }) => (
        <MenuItem
          key={which}
          text={name}
          right={says}
          onAction={() => {
            isPicked.current = true
            pick(at)
          }}
        >
          {name}
        </MenuItem>
      ))}
      <MenuItem
        onAction={() => {
          isPicked.current = true
          setStep('day')
        }}
      >
        Pick a day…
      </MenuItem>
      <MenuRule />
      <MenuItem
        text="No date"
        right="Until the next update"
        onAction={() => {
          isPicked.current = true
          pick(null)
        }}
      >
        No date
      </MenuItem>
    </Menu>
  )
}

interface SnoozeBarProps {
  snoozed: Snoozed
  /** A change is on its way. */
  isGoing: boolean
  onWake: () => void
  /** Opens `SnoozeAt` at the button. */
  onChange: (at: HTMLElement) => void
  /** Where the focus goes when the issue is awake. */
  returnTo: ReturnTo
  /** Whether it was woken here. */
  isOwn: () => boolean
  changeRef: RefObject<HTMLButtonElement | null>
}

/** On the page of an issue that is put away. */
export function SnoozeBar({ snoozed: { until }, isGoing, onWake, onChange, returnTo, isOwn, changeRef }: SnoozeBarProps) {
  const words = useUntil(until, 'long')
  const time = useClock((now) => (until === null ? '' : when(until, now, 'time')))
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return (
    <div ref={box} className="snooze-bar">
      <Icon name="moon" size={21} color="acc" />
      <p>
        <strong>Snoozed {words}</strong>
        <span>{time === '' ? 'The issue returns with the next update.' : `The issue returns at ${time} or sooner if there’s new activity.`}</span>
      </p>
      <div className="snooze-bar-does">
        <Button
          ref={changeRef}
          isPending={isGoing}
          onPress={({ target }) => {
            onChange(target as HTMLElement)
          }}
        >
          Change…
        </Button>
        <Button look="primary" isPending={isGoing} onPress={onWake}>
          Unsnooze
        </Button>
      </div>
    </div>
  )
}
