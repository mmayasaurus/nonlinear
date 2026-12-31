import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { clockNow } from '../../parts/clock.ts'
import { DayPick } from '../../parts/day-pick.tsx'
import { restKeys, useGoesAway, type Anchor, type ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Had } from '../../wire/Had.ts'
import type { Ms, Snoozed, SnoozeOp } from './made-of.ts'
import { asked, backOn, isPast, snoozeChoices, untilWords, zoneNow } from './snooze-times.ts'
import './snooze.css'

/** `until when`, as the clock has it now. */
export function useUntil(until: Ms | null, form: 'long' | 'short'): string {
  return useClock((now) => untilWords(until, now)[form])
}

interface SnoozeAtProps {
  /** Its number, such as TST-14. */
  id: string
  /** Who has it. Before their claim ends, that is asked. */
  claim: (Had & { face: ReactNode }) | null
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

type Step = { is: 'when' } | { is: 'day' } | { is: 'claim'; until: Ms | null; had: Had }

/** Until when an issue is put away: the quick choices, any day, or no date. All of it hangs on what
    opened it, one thing after the other. */
export function SnoozeAt({ isOpen, off, ...props }: SnoozeAtProps) {
  // Whoever opens it again begins at the beginning.
  return isOpen ? <Steps {...props} isOff={off !== undefined} /> : null
}

function Steps({ id, claim, isFinished, isOff, anchor, onClose, onSnooze, returnTo, side = 'bottom end' }: Omit<SnoozeAtProps, 'isOpen' | 'off'> & { isOff: boolean }) {
  const [step, setStep] = useState<Step>({ is: 'when' })
  // What each line says is worked out once: "Later today" mustn't go from under the pointer.
  const [choices] = useState(() => snoozeChoices(clockNow(), zoneNow()))
  // It was asked about one claim. If somebody else has the issue by now, or nobody, or the same agent
  // anew, the question goes: a press would end another claim, or none. All of it goes if somebody finished it, or
  // if the server is away. Whoever opened it hears that, or it would come back by itself later.
  const isOver = isFinished || isOff || (step.is === 'claim' && (step.had.crew !== claim?.crew || step.had.since !== claim.since))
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
    if (claim) setStep({ is: 'claim', until, had: { crew: claim.crew, since: claim.since } })
    else send({ until, end_claim: null })
  }
  const hung = { anchor, returnTo }
  if (step.is === 'claim') {
    const { had, until } = step
    const { crew } = had
    return (
      <Ask
        title={asked(id, until, clockNow())}
        about={null}
        anchor={anchor}
        {...(returnTo && { returnTo })}
        isOpen={!isOver}
        onClose={onClose}
        side={side}
        width={344}
        answers={
          <>
            <Button
              look="primary"
              onPress={() => {
                send({ until, end_claim: had })
              }}
            >
              End claim and snooze
            </Button>
            <Button onPress={onClose}>Cancel</Button>
          </>
        }
      >
        <span className="snooze-who">
          {claim?.face}
          <span>
            <strong>{crew} claimed this issue.</strong> The claim ends. The agent’s findings stay with the issue. {crew} is told at its next step.
          </span>
        </span>
      </Ask>
    )
  }
  if (step.is === 'day') {
    return (
      <DayPick
        label={`Snooze ${id} until`}
        value={null}
        {...hung}
        side={side}
        isOpen={!isOver}
        onOpenChange={(open) => {
          // A day that was picked can lead to the question, and then this goes on.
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
          setStep({ is: 'day' })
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
