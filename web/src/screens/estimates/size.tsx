import { activeScreen } from '../../parts/panes/active.ts'
import { use, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Boxes } from '../../parts/boxes.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { AllOff, type CanBeOff } from '../../parts/off.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { useGoesOn } from '../panes/goes-on.ts'
import type { Estimates } from '../../wire/Estimates.ts'
import { AskVote, type AskVoteProps } from '../votes/ask.tsx'
import { isOnScale, sizeName, stepsOf } from './scale.ts'
import { Size } from './size-mark.tsx'
import './estimates.css'

interface StepsProps extends CanBeOff {
  label: string
  estimates: Estimates
  /** `null`: nothing is chosen. */
  value: number | null
  onChange: (value: number) => void
  /** 0 is no answer here. */
  isAboveZero?: boolean
  /** For a part with a button of its own: each letter goes there, and the field has none. */
  typing?: { text: string; onType: (text: string) => void } | undefined
}

/** The steps of a team's scale to choose from, or a field if it takes any number. */
export function Steps({ label, estimates, value, onChange, isAboveZero, typing, off }: StepsProps) {
  const steps = stepsOf(estimates)
  if (steps.length === 0) return <AnyNumber {...{ label, value, onChange, isAboveZero, typing, off }} />
  return (
    <Boxes
      label={label}
      choices={steps.map((step) => ({ id: String(step.value), name: step.name }))}
      value={value === null ? null : String(value)}
      off={off}
      onChange={(to) => { onChange(Number(to)) }}
    />
  )
}

/** The number that somebody typed. Nothing as long as it is none. */
export const typedSize = (text: string): number | null => (/^\s*\d{1,6}(?:[.,]\d{1,2})?\s*$/.test(text) ? Number(text.replace(',', '.')) : null)

function AnyNumber({ label, value, onChange, isAboveZero = false, typing, off }: Omit<StepsProps, 'estimates'>) {
  const around = use(AllOff)
  const isOff = (off ?? around) !== undefined
  const [writing, setWriting] = useState<string | null>(null)
  const typed = typing?.text ?? writing ?? (value === null ? '' : String(value))
  const size = typedSize(typed)
  const given = isAboveZero && size === 0 ? null : size
  const field = (
    <Field
      label={label} hideLabel look="medium" inputMode="decimal" off={off} value={typed} onChange={typing?.onType ?? setWriting}
      error={typed.trim() === '' || given !== null ? undefined : isAboveZero ? 'Enter a number from 0.01 to 999,999.99, with up to two decimal places.' : 'Enter a number from 0 to 999,999.99, with up to two decimal places.'}
    />
  )
  if (typing) return field
  const accept = () => {
    if (isOff || given === null) return
    if (writing !== null) setWriting(null)
    onChange(given)
  }
  return (
    <div
      className="size-any"
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        if (typeof Element !== 'undefined' && event.target instanceof Element && event.target.closest('button') !== null) return
        event.preventDefault()
        accept()
      }}
    >
      {field}
      <Button off={off} isDisabled={given === null} onPress={accept}>{isAboveZero ? 'Set limit' : 'Set estimate'}</Button>
    </div>
  )
}

export interface EstimatePickProps extends Pick<AskVoteProps, 'crew' | 'suggested' | 'today' | 'onAsk'> {
  value: number | null
  estimates: Estimates
  /** Somebody votes on it now, so nothing is chosen here meanwhile. */
  isVotedOn: boolean
  /** Another part of the page opens the question who votes here. */
  asks?: boolean | undefined
  onAsked?: (() => void) | undefined
  /** `from` is what stood there when the choices opened. It gives back what ends with the server's answer. */
  onEstimate: (to: number | null, from: number | null) => Promise<unknown>
  off?: string | undefined
}

/** How big an issue is: its number, and the choices that one press opens. */
export function EstimatePick({ isVotedOn, ...props }: EstimatePickProps) {
  return isVotedOn ? <span className="size-none">Vote in progress</span> : <Pick {...props} />
}

/** The vote that runs on this issue. Whatever stood here for it gives the focus to it. */
export const runningVote = () => activeScreen().querySelector<HTMLElement>('[data-vote-runs]')

function Pick({ value, estimates, onEstimate, asks = false, onAsked, off, ...voting }: Omit<EstimatePickProps, 'isVotedOn'>) {
  const around = use(AllOff)
  const isOff = (off ?? around) !== undefined
  /** The owner has just started the vote that takes the place of this button. */
  const started = useRef(false)
  const next = () => runningVote() ?? activeScreen().querySelector<HTMLElement>('[data-fact=status] button')
  const button = useGoesAway<HTMLButtonElement>(next, () => started.current || undefined)
  const { now, sent } = useGoesOn(value)
  /** What stands in the small window, and what stood there when it opened. */
  const [chosen, setChosen] = useState<{ step: 'size' | 'ask'; from: number | null } | null>(null)
  const open = asks && !isOff ? { step: 'ask' as const, from: now } : chosen
  const setOpen = (to: typeof chosen) => {
    setChosen(to)
    onAsked?.()
  }
  const pick = (to: number | null) => {
    if (isOff) return
    const from = open ? open.from : now
    setOpen(null)
    if (to === now) return
    const over = sent(to)
    onEstimate(to, from).then(over, over)
  }
  return (
    <Popup
      label={open?.step === 'ask' ? 'Ask agents to vote' : 'Estimate'}
      side="left top"
      returnTo={() => button.current ?? next()}
      width={open?.step === 'ask' ? 340 : 300}
      isOpen={open !== null}
      onOpenChange={(isOpen) => { setOpen(isOpen ? { step: 'size', from: now } : null) }}
      button={
        <Button ref={button} look="plain" size="small" off={off}>
          <span className="unseen">Estimate: </span>{now === null ? <span className="size-none">None</span> : sizeName(now, estimates)}
        </Button>
      }
    >
      {open?.step === 'ask' ? (
        <AskVote key="ask" {...voting} issues={1} onDone={() => { started.current = true; setOpen(null) }} off={off} />
      ) : (
        <SizeChoices key="size" value={now} estimates={estimates} onPick={pick} onAsk={voting.crew.length === 0 ? undefined : () => { setChosen((one) => one && { ...one, step: 'ask' }) }} />
      )}
    </Popup>
  )
}

interface SizeChoicesProps {
  inMenu?: boolean
  /** `null`: none, or several issues that differ. */
  value: number | null
  estimates: Estimates
  onPick: (to: number | null) => void
  /** Goes on to the question who votes. Without it nobody can be asked here. */
  onAsk?: (() => void) | undefined
}

/** What is in the small window: the steps, a vote, or none. */
export function SizeChoices({ value, estimates, onPick, onAsk, inMenu }: SizeChoicesProps) {
  const steps = inMenu ? stepsOf(estimates) : []
  const isOdd = value !== null && !isOnScale(value, estimates)
  return (
    <div className="size-pick">
      {isOdd ? (
        <div className="size-odd">
          <Size value={value} estimates={estimates} />
          <div>
            <h3>{sizeName(value, estimates)} is not on this team’s scale</h3>
            <p>You can keep this estimate or choose one from the team’s scale.</p>
          </div>
        </div>
      ) : <h3>Estimate</h3>}
      {steps.length > 0 ? (
        <Picker label="Estimate" none="Choose an estimate" look="field" size="medium" value={isOdd ? null : value}
          choices={steps.map(({ value: id, name }) => ({ id, name }))} onChange={onPick} />
      ) : (
        <Steps label="Estimate" estimates={estimates} value={isOdd ? null : value} onChange={onPick} />
      )}
      <div className="size-more">
        {onAsk && <MayBeOff className="size-line" onPress={onAsk}><Icon name="crew" size={17} />Ask agents to vote…</MayBeOff>}
        <MayBeOff className="size-line" onPress={() => { onPick(null) }}><Icon name="close" size={15} />No estimate</MayBeOff>
      </div>
    </div>
  )
}

/** What says how big the issue is, on its page: what was about that gives the focus to it. */
export const estimateButton = () => activeScreen().querySelector<HTMLElement>('[data-fact=estimate] button')

interface TooBigProps {
  value: number
  estimates: Estimates
  onAddSubIssue: () => void
  /** The owner has seen it, and it isn’t said again for this number. */
  onLeave: () => void
  off?: string | undefined
}

/** It is above what the team wants for one piece. */
export function TooBig({ value, estimates, onAddSubIssue, onLeave, off }: TooBigProps) {
  const box = useGoesAway<HTMLElement>(estimateButton)
  return (
    <section ref={box} aria-label="Too large for one issue" className="size-big">
      <Size value={value} estimates={estimates} />
      <div>
        <h2>This issue is estimated at {sizeName(value, estimates)}. Consider splitting it into sub-issues.</h2>
        <p>Agents also see this warning before starting. They can still claim the issue.</p>
        <div className="size-ways">
          <Button off={off} onPress={onAddSubIssue}>Add a sub-issue</Button>
          <Button off={off} onPress={onLeave}>Keep estimate</Button>
        </div>
      </div>
    </section>
  )
}
