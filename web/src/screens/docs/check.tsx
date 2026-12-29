import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  due: string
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
  const wasWrong = useRef(false)
  useLayoutEffect(() => {
    // "Back" has gone with its step. The question has the focus, and none of its answers.
    if (wasWrong.current && !isWrong) box.current?.focus()
    wasWrong.current = isWrong
  }, [isWrong, box])
  return (
    <Panel ref={box} label={isWrong ? 'What is wrong with it?' : 'Is this page still right?'}>
      {isWrong ? (
        <Wrong
          key="wrong"
          {...steps}
          sending={keep.isSending ? 'keep' : issue.isSending ? 'issue' : undefined}
          problem={keep.problem ?? issue.problem}
          onKeep={(words) => {
            sent()
            send('keep', () => onKeepWords(page, words), () => {
              taken()
              writing.putAway('wrong', words)
              toast({ text: 'Your words are kept', note: 'The page still needs a fresh look.', icon: 'check' })
              onNotNow()
            })
          }}
          onIssue={(words) => {
            sent()
            let isMade = false
            const make = async () => {
              isMade = await onIssue(page, words)
            }
            send('issue', make, () => {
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
              toast({ text: until === null ? 'Checked, for good' : `Checked, good until ${dayInWords(until, today, 'plain')}`, icon: 'seal' })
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
  due: string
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
      <h3>Is this page still right?</h3>
      <p>It was good until {dayInWords(due, today, 'plain')}. Nobody has checked it since.</p>
      <div className="docs-check-line">
        <span className="docs-check-label" aria-hidden="true">Good for</span>
        <span ref={around} className="docs-check-for">
          <Segments<GoodFor>
            label="Good for"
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
              { id: 'day', name: 'Until a day…' },
              { id: 'good', name: 'For good' },
            ]}
          />
          <DayPick
            label="Good until"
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
        <span className="docs-check-label" aria-hidden="true">How you know</span>
        <div className="docs-check-how">
          <Field
            label="How you know"
            hideLabel
            look="medium"
            placeholder="You can leave this empty"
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
          { id: 'yes', name: 'Yes, it is still right', off, onPress: () => { onYes(until, how) } },
          { id: 'no', name: 'No, it needs work…', onPress: onNo },
          { id: 'later', name: 'Not now', onPress: onNotNow },
        ]}
      />
      {problem !== undefined && <Refused what="It isn’t checked.">{problem}</Refused>}
    </div>
  )
}

interface WrongProps extends StepProps {
  sending: 'keep' | 'issue' | undefined
  onKeep: (words: string) => void
  onIssue: (words: string) => void
  onBack: () => void
}

function Wrong({ writing, typed, sending, problem, onKeep, onIssue, onBack, off }: WrongProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const end = field.current?.value.length ?? 0
    field.current?.focus()
    field.current?.setSelectionRange(end, end)
  }, [])
  const words = textOf(writing, 'wrong')
  const isEmpty = words.trim() === ''
  return (
    <div className="docs-panel-inside">
      <h3>What is wrong with it?</h3>
      <Field
        label="What is wrong with it?"
        hideLabel
        lines={2}
        inputRef={field}
        value={words}
        onChange={(text) => {
          typed()
          writing.write('wrong', text)
        }}
      />
      <p className="docs-panel-note">The page keeps “Needs a fresh look”, and your words stand beside it.</p>
      <Answers
        sending={sending}
        answers={[
          { id: 'issue', name: 'Make an issue of it…', off, isDisabled: isEmpty, onPress: () => { onIssue(words) } },
          { id: 'keep', name: 'Only keep my words', off, isDisabled: isEmpty, onPress: () => { onKeep(words) } },
          { id: 'back', name: 'Back', onPress: onBack },
        ]}
      />
      {problem !== undefined && <Refused what="Your words are still here.">{problem}</Refused>}
    </div>
  )
}
