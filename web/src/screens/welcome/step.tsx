import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { Logo, StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { Scroller } from '../../parts/scroller.tsx'
import { Refused } from '../said/refused.tsx'
import './welcome.css'

const steps = [
  { id: 'you', name: 'You' },
  { id: 'team', name: 'Your first team' },
  { id: 'backup', name: 'A second backup folder' },
  { id: 'accounts', name: 'Your AI accounts' },
  { id: 'agent', name: 'Your first agent' },
] as const

/** Why nothing of a step can be changed while it is being saved: what is typed then would be
    lost with the step, and nobody would see it go. */
export const SAVING = 'Not while this is being saved'

/** What every step of the first start has. */
export interface StepProps {
  /** It is being saved now. */
  isGoing: boolean
  /** Why it couldn't be saved and what to do, in the server's words. */
  error: string | null
  /** Why nothing can be changed at the moment, such as while Nonlinear doesn't answer. What is
      written stays, and can be written on. */
  off?: string | undefined
  /** The steps that were left for later. They are no done ones. */
  left?: readonly string[]
  /** Whether another window has moved the first start on to this step. It is asked when the step
      comes up. */
  isMoved?: () => boolean
}

interface AroundProps extends StepProps {
  /** Which step, from 0. */
  at: 0 | 1 | 2 | 3 | 4
  title: string
  text: string
  /** What a word of this step means: an `About`. It stands behind the text. */
  about?: ReactNode
  children: ReactNode
  /** What the main button says. */
  go: string | undefined
  /** Something here is still missing. */
  isWaiting?: boolean
  /** While a folder is checked, only the main button waits. It keeps the focus. */
  isChecking?: boolean
  goOff?: string | undefined
  onFocus?: () => void
  onGo: () => void
  /** Leaves this step for later. Without it there is no such button. */
  onLater?: () => void
}

/** One step of the first start, alone in the window. The steps stand at the left, with
    the marks that issues have too. */
export function Step({ at, title: head, text, about, children, go, isWaiting = false, isChecking = false, goOff, isGoing, error, off, left = [], isMoved, onFocus, onGo, onLater }: AroundProps) {
  const page = useRef<HTMLDivElement>(null)
  const canGo = go !== undefined && !isWaiting && !isChecking && !isGoing && off === undefined && goOff === undefined
  const space = useRef<string>(undefined)
  // The first field has the focus, at once: whoever types on after Enter loses no letter. With
  // `autoFocus` it would come a picture later, because the Enter that sends a form presses its
  // button, and React Aria takes that for a press by VoiceOver. A step without a field gives the
  // focus to the page, so that the keys are somewhere, and Enter does nothing yet. So does one to
  // which another window went: whoever is in the middle of a word here meant another field.
  const wasMoved = useEffectEvent(() => isMoved?.() === true)
  useEffect(() => {
    const heading = page.current?.querySelector<HTMLElement>('h1[tabindex]')
    if (wasMoved()) {
      restKeys()
      ;(heading ?? page.current)?.focus()
      return
    }
    const field = page.current?.querySelector<HTMLInputElement>('input:not([type="radio"], [type="checkbox"])')
    ;(field ?? heading ?? page.current)?.focus()
  }, [at])
  return (
    <div className="start">
      <nav aria-label="Setting up">
        <div className="start-name">
          <Logo />
          <strong>Nonlinear</strong>
        </div>
        <ol>
          {steps.map(({ id, name }, i) => {
            const isLeft = i < at && left.includes(id)
            return (
              <li key={id} aria-current={i === at ? 'step' : undefined}>
                <StatusMark kind={isLeft ? 'backlog' : i < at ? 'done' : i === at ? 'progress' : 'todo'} silent={isLeft || i >= at} />
                {name}
                {isLeft && <small>Later</small>}
              </li>
            )
          })}
        </ol>
        <p>You can change all of this later.</p>
      </nav>
      {/* The window has the `<main>` around all of this. */}
      <div className="start-page" tabIndex={-1} ref={page}>
        <Scroller label={head} className="start-scroll">
          <form
            // Each step is new on the page, whoever draws it: its buttons say the same as
            // those of the step before, and mean something else.
            key={at}
            className="start-step"
            onFocus={onFocus}
            // Holding Enter mustn't confirm the folder it just chose. Space presses the button
            // on the way up, when the check may have finished or iCloud Drive gone away.
            onKeyDownCapture={(event) => {
              if (event.key === 'Enter' && event.repeat) event.preventDefault()
              if (event.key === ' ' && !event.repeat) space.current = canGo ? go : undefined
            }}
            onKeyUpCapture={(event) => {
              if (event.key === ' ' && event.target instanceof HTMLButtonElement && event.target.type === 'submit' && space.current !== go) event.preventDefault()
            }}
            onSubmit={(event) => {
              event.preventDefault()
              if (canGo) onGo()
            }}
          >
            <h1 tabIndex={steps[at].id === 'accounts' ? -1 : undefined}>{head}</h1>
            <p className="start-text">
              {text}
              {about}
            </p>
            {children}
            {error !== null && <Refused>{error}</Refused>}
            <div className="start-go">
              {go !== undefined && (
                <Button type="submit" look="primary" size="large" isDisabled={isWaiting} isPending={isGoing || isChecking} off={off ?? goOff}>
                  {go}
                </Button>
              )}
              {onLater && (
                <Button look="quiet" onPress={onLater} off={isGoing ? SAVING : off}>
                  Do this later
                </Button>
              )}
            </div>
          </form>
        </Scroller>
      </div>
    </div>
  )
}
