import { useEffect, useRef, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { dayAt, later } from '../../parts/days.ts'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageChanges } from './made-of.ts'
import { Answers, Panel } from './panel.tsx'

/** For how long a page counts as checked. */
export type GoodFor = 'month' | 'quarter' | 'day' | 'good'

/** The day until which it is good then. `null`: for good. */
export function untilOf(goodFor: GoodFor, today: string, day: string | null): string | null {
  if (goodFor === 'good') return null
  if (goodFor === 'day') return day
  return later(today, { months: goodFor === 'month' ? 1 : 3 })
}

interface CheckProps extends Pick<PageChanges, 'onCheck' | 'onKeepWords' | 'onIssue'> {
  page: number
  /** The day that is over. */
  due: string | null
  writing: Drafting
  onNotNow: () => void
  returnTo: ReturnTo
  off?: string | undefined
}

/** "Is this page still right?", once its day is over. */
export function Check({ page, due, writing, onCheck, onKeepWords, onIssue, onNotNow, returnTo, off }: CheckProps) {
  const [isWrong, setWrong] = useState(false)
  const today = useClock(dayAt)
  const { send, stateOf } = useSending()
  const [yes, keep, issue] = [stateOf('yes'), stateOf('keep'), stateOf('issue')]
  const isSending = yes.isSending || keep.isSending || issue.isSending
  const { sent, taken, typed, isOwn } = useSentIt(isSending)
  const box = useGoesAway<HTMLElement>(returnTo, isOwn)
  const steps = { today, due, writing, off, typed }
  return (
    <Panel ref={box} label={isWrong ? 'What needs to change?' : 'Is this page still accurate?'}>
      {isWrong ? (
        <Wrong
          key="wrong"
          // "Back" goes with its step. The question has the focus, and none of its answers.
          returnTo={() => box.current}
          {...steps}
          sending={keep.isSending ? 'keep' : issue.isSending ? 'issue' : undefined}
          problem={keep.problem ?? issue.problem}
          onKeep={(words) => {
            sent()
            send('keep', () => onKeepWords(page, words), () => {
              taken()
              writing.putAway('wrong', words)
              toast({ text: 'Feedback saved', note: 'The page still needs a fresh look.', icon: 'check' })
              onNotNow()
            })
          }}
          onIssue={(words) => {
            const result = onIssue(page, words)
            if (!result) return
            sent()
            let isMade = false
            send('issue', () => result.then((made) => { isMade = made }), () => {
              // Closed without an issue: the words are still in the field.
              if (!isMade) return
              taken()
              writing.putAway('wrong', words)
              onNotNow()
            })
          }}
          onBack={() => {
            setWrong(false)
          }}
        />
      ) : (
        <StillRight
          key="right"
          {...steps}
          isSending={yes.isSending}
          problem={yes.problem}
          onYes={(until, how) => {
            sent()
            send('yes', () => onCheck(page, until, how), () => {
              taken()
              writing.putAway('how', how)
              toast({ text: until === null ? 'Checked, no expiration' : `Checked, valid until ${dayInWords(until, today, 'plain')}`, icon: 'seal' })
            })
          }}
          onNo={() => {
            setWrong(true)
          }}
          onNotNow={onNotNow}
        />
      )}
    </Panel>
  )
}

interface StepProps {
  today: string
  due: string | null
  writing: Drafting
  typed: () => void
  problem: string | undefined
  off?: string | undefined
}

interface StillRightProps extends StepProps {
  isSending: boolean
  onYes: (until: string | null, how: string) => void
  onNo: () => void
  onNotNow: () => void
}

function StillRight({ today, due, writing, typed, isSending, problem, onYes, onNo, onNotNow, off }: StillRightProps) {
  const [goodFor, setGoodFor] = useState<GoodFor>('month')
  const [day, setDay] = useState<string | null>(null)
  const [isPicking, setPicking] = useState(false)
  const around = useRef<HTMLSpanElement>(null)
  const how = textOf(writing, 'how')
  const until = untilOf(goodFor, today, day)
  return (
    <div className="docs-panel-inside">
      <h3>Is this page still accurate?</h3>
      {due !== null && <p>Review was due {dayInWords(due, today, 'plain')}. No one has reviewed it since.</p>}
      <div className="docs-check-line">
        <span className="docs-check-label" aria-hidden="true">Valid for</span>
        <span ref={around} className="docs-check-for">
          <Segments<GoodFor>
            label="Valid for"
            size="medium"
            off={off}
            value={goodFor}
            onChange={(to) => {
              if (to === 'day') setPicking(true)
              else setGoodFor(to)
            }}
            choices={[
              { id: 'month', name: '1 month' },
              { id: 'quarter', name: '3 months' },
              { id: 'day', name: 'Until a date…' },
              { id: 'good', name: 'No expiration' },
            ]}
          />
          <DayPick
            label="Review by"
            value={day}
            onChange={(to) => {
              if (to === null) return
              setDay(to)
              setGoodFor('day')
            }}
            anchor={around}
            isOpen={isPicking}
            onOpenChange={setPicking}
            returnTo={() => around.current?.querySelector<HTMLElement>('.segment:nth-child(3)')}
            side="bottom start"
          />
        </span>
        <span className="docs-check-until" role="status">
          {until !== null &&
            (goodFor === 'day' ? (
              // The way to another day: the choice itself is taken already.
              <Button look="text" off={off} onPress={() => { setPicking(true) }}>{`until ${dayInWords(until, today, 'plain')}`}</Button>
            ) : (
              `until ${dayInWords(until, today, 'plain')}`
            ))}
        </span>
      </div>
      <div className="docs-check-line">
        <span className="docs-check-label" aria-hidden="true">How you checked</span>
        <div className="docs-check-how">
          <Field
            label="How you checked"
            hideLabel
            look="medium"
            placeholder="Optional"
            value={how}
            onChange={(text) => {
              typed()
              writing.write('how', text)
            }}
          />
        </div>
      </div>
      <Answers
        sending={isSending ? 'yes' : undefined}
        answers={[
          { id: 'yes', name: 'Yes, it’s accurate', off, onPress: () => { onYes(until, how) } },
          { id: 'no', name: 'No, it needs work…', onPress: onNo },
          { id: 'later', name: 'Not now', onPress: onNotNow },
        ]}
      />
      {problem !== undefined && <Refused what="The page hasn’t been checked.">{problem}</Refused>}
    </div>
  )
}

interface WrongProps extends StepProps {
  sending: 'keep' | 'issue' | undefined
  onKeep: (words: string) => void
  onIssue: (words: string) => void
  onBack: () => void
  returnTo: ReturnTo
}

function Wrong({ writing, typed, sending, problem, onKeep, onIssue, onBack, returnTo, off }: WrongProps) {
  const step = useGoesAway<HTMLDivElement>(returnTo)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const end = field.current?.value.length ?? 0
    field.current?.focus()
    field.current?.setSelectionRange(end, end)
  }, [])
  const words = textOf(writing, 'wrong')
  const isEmpty = words.trim() === ''
  return (
    <div ref={step} className="docs-panel-inside">
      <h3>What needs to change?</h3>
      <Field
        label="What needs to change?"
        hideLabel
        lines={2}
        inputRef={field}
        value={words}
        onChange={(text) => {
          typed()
          writing.write('wrong', text)
        }}
      />
      <p className="docs-panel-note">The page still says “Needs a fresh look”. Your note appears next to it.</p>
      <Answers
        sending={sending}
        answers={[
          { id: 'issue', name: 'Create issue…', off, isDisabled: isEmpty, onPress: () => { onIssue(words) } },
          { id: 'keep', name: 'Save feedback only', off, isDisabled: isEmpty, onPress: () => { onKeep(words) } },
          { id: 'back', name: 'Back', onPress: onBack },
        ]}
      />
      {problem !== undefined && <Refused what="Your feedback is still here.">{problem}</Refused>}
    </div>
  )
}
