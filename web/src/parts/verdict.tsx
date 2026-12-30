import { use, useRef, useState } from 'react'
import { sendKeyCaps, sendKeyHint, sendsHere } from '../keys.ts'
import { whileAway } from './away.ts'
import { Icon } from '../icons/icon.tsx'
import type { DoneMeans } from '../wire/DoneMeans.ts'
import type { IssueView } from '../wire/IssueView.ts'
import { Button } from './button.tsx'
import { ACCEPTED, letGoOfNo, textOf, type Drafting, type Sending } from './drafts.ts'
import { Field } from './field.tsx'
import { useGoesAway, type ReturnTo, useSentIt } from './hanging.ts'
import { Words } from './long-words.tsx'
import { AllOff, StillWrites } from './off.tsx'
import type { CheckOnItsWay } from './on-its-way.ts'
import { Refused } from './refused.tsx'
import { useSendGuard, useSendWith } from './send-with.ts'
import './verdict.css'

type Kind = 'check' | 'send back'

/** The names of the two drafts of one check, among the drafts of its issue: what was seen,
    and what is missing. They go by the check and not only by the issue, or the words about
    one piece of work would stand there again when the next one is finished. */
export function checkDrafts(finishedAt: number): { saw: string; missing: string } {
  return { saw: `check ${String(finishedAt)}`, missing: `send back ${String(finishedAt)}` }
}

/** The check that a draft belongs to, by the draft's name. Nothing for any other draft. For
    `gone` of `YouWereWriting`: words that weren't sent stay when their check is over. */
export function checkOfDraft(name: string): { kind: Kind; finishedAt: number } | null {
  const [, kind, at] = /^(check|send back) (\d+)$/.exec(name) ?? []
  return kind === undefined || at === undefined ? null : { kind: kind as Kind, finishedAt: Number(at) }
}

/** What Accept does to the lines of "Done means" that nobody has shown. Nothing if all were. */
export function linesLeft(lines: readonly Pick<DoneMeans, 'met_at'>[]): string | null {
  const all = lines.length
  const shown = lines.filter(({ met_at }) => met_at !== null).length
  const left = all - shown
  if (left === 0) return null
  if (all === 1) return 'The only requirement hasn’t been marked as met. Accepting the work marks it as met too.'
  if (shown === 0) return `None of the ${String(all)} requirements are marked as met. Accepting marks them all as met.`
  const were = `${String(shown)} of ${String(all)} requirements ${shown === 1 ? 'is' : 'are'} marked as met.`
  return `${were} Accepting marks the remaining ${left === 1 ? 'one' : String(left)} as met too.`
}

/** Why nobody else can say that it is done. Nothing if somebody else can. */
export function OnlyYou({ issue }: { issue: Pick<IssueView, 'owner_accepts' | 'own_proof_level' | 'waiting_check_by'> }) {
  if (!issue.owner_accepts) return null
  return (
    <p className="only-you">
      <Icon name="seal" size={17} />
      {issue.waiting_check_by !== null ? (
        <span><Words>{issue.waiting_check_by}</Words> checked this in the same run that did the work. Only you can accept it.</span>
      ) : (
        <>Only you can accept it: {issue.own_proof_level === 'owner' ? 'that was chosen for this issue' : 'the rules of its team say so'}</>
      )}
    </p>
  )
}

export interface VerdictProps {
  issue: Pick<IssueView, 'id' | 'done_means'>
  /** Which check it is: when the work was finished that is checked now. */
  finishedAt: number
  /** The drafts of the issue, as `useDrafts(issue.id)` gives them. */
  writing: Drafting
  /** How far the answer has come, as `useSend()` gives it. One `useSend()` for each check,
      never one for the page: put the check into a component of its own that calls it, and
      give that `key={checkKey(issue.id, finishedAt)}` where it is used. Else the server's no
      to one check stands at the next. */
  sending: Sending
  /** What the owner said and is on its way, as the store knows it:
      `checkOnItsWay(useUnsaved(), issue.id)`. `sending` forgets it when somebody looks at
      something else and comes back. */
  onItsWay: CheckOnItsWay | undefined
  /** Accepts it: `(text, then) => send({ check: { id, pass: true, text } }, then)`. Without
      words of the owner's the text is "Accepted.", because the server asks for one. `then` has
      to be called once the server has it, and not before. */
  onAccept: (text: string, then: () => void) => unknown
  /** Sends it back with what is missing. `then` as above. */
  onSendBack: (text: string, then: () => void) => unknown
  /** Why nothing can be sent now. What is written can still be written. */
  off?: string | undefined
  /** What the team calls the two statuses, if not this. */
  names?: { todo?: string | undefined; done?: string | undefined }
  /** Where the focus goes when the check is over while somebody writes here. */
  returnTo?: ReturnTo
}

/** What the owner says about finished work: Accept, with or without words, or "Send back…"
    with what is missing. The same on every page.

    Both texts are drafts until the server has exactly what was sent. "Cancel" keeps what was
    written, and the button that opens it again says so. Words that were not sent stay as
    drafts when the check is over, and `YouWereWriting` shows them. */
export function Verdict(props: VerdictProps) {
  // Another issue, or the same one finished anew, begins anew: nothing is carried over.
  return <Said key={checkKey(props.issue.id, props.finishedAt)} {...props} />
}

/** The `key` for the component around a check, the one that has its `useSend()`. Another
    issue has another one, and so has the same issue when it is finished anew. */
export function checkKey(issue: string, finishedAt: number): string {
  return `${issue} ${String(finishedAt)}`
}

function Said({ issue, finishedAt, writing, sending, onItsWay, onAccept, onSendBack, off, names, returnTo }: VerdictProps) {
  const { saw, missing } = checkDrafts(finishedAt)
  const [seen, lacks] = [textOf(writing, saw), textOf(writing, missing)]
  // Whoever comes back while it is being sent back sees that, and not the button to accept it.
  // The focus goes into the field only if they opened it here.
  const [back, setBack] = useState<'shut' | 'opened' | 'was open'>(onItsWay?.pass === false ? 'was open' : 'shut')
  const isBack = back !== 'shut'
  // The server has it, and the page doesn't show so yet. Until then nothing is pressed twice.
  const [isTaken, setTaken] = useState(false)
  const isGoing = sending.isSaving || onItsWay !== undefined
  const isBusy = isGoing || isTaken
  const again = useRef<HTMLButtonElement>(null)
  const sentIt = useSentIt(isGoing)
  const box = useGoesAway<HTMLDivElement>(returnTo, sentIt.isOwn)
  const allOff = use(AllOff)
  const sendWith = useSendWith()
  const guard = useSendGuard(isBusy)
  const mayNot = off !== undefined || allOff !== undefined
  /** For the `then` of a call: the draft goes, unless somebody has written on meanwhile. */
  const sent = (name: string, text: string) => () => {
    sentIt.taken()
    setTaken(true)
    writing.putAway(name, text)
  }

  const accept = () => {
    if (mayNot || isBusy) return
    guard.run(() => {
      sentIt.sent()
      return onAccept(seen.trim() || ACCEPTED, sent(saw, seen))
    })
  }
  const sendBack = () => {
    if (mayNot || isBusy || lacks.trim() === '') return
    guard.run(() => {
      sentIt.sent()
      return onSendBack(lacks.trim(), sent(missing, lacks))
    })
  }
  const cancel = () => {
    // While it is on its way, the issue goes back whatever is pressed here.
    if (isBusy) return
    setBack('shut')
    // The button that opened this isn't there before the next moment.
    requestAnimationFrame(() => again.current?.focus())
  }
  const said = <Refused isKept={(isBack ? lacks : seen).trim() !== ''}>{sending.refused}</Refused>

  if (isBack) {
    return (
      <div
        ref={box}
        className="verdict"
        onKeyDown={(event) => {
          if (sendsHere(event, sendWith)) {
            if (!event.repeat) sendBack()
          } else if (event.key === 'Escape') cancel()
          else return
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        <Field
          label="What is missing?"
          hint={sendKeyHint(sendWith)}
          lines={2}
          autoFocus={back === 'opened'}
          off={whileAway(off)}
          value={lacks}
          onChange={(now) => {
            sentIt.typed()
            letGoOfNo(sending)
            writing.write(missing, now)
          }}
        />
        <div className="verdict-row">
          <p className="verdict-note">
            <Words>{`The issue returns to ${names?.todo ?? 'To do'} with your feedback for the next person or agent.`}</Words>
          </p>
          <Button isDisabled={isBusy} onPress={cancel}>
            Cancel
          </Button>
          <Button look="primary" isDisabled={lacks.trim() === ''} isPending={isBusy} off={off} keys={sendKeyCaps(sendWith)} onPress={sendBack}>
            Send back
          </Button>
        </div>
        {said}
      </div>
    )
  }
  const left = linesLeft(issue.done_means)
  return (
    <div ref={box} className="verdict">
      <div className="verdict-row">
        <Field
          label="What you saw"
          hideLabel
          placeholder="Describe what you saw (optional)"
          look="medium"
          off={whileAway(off)}
          value={seen}
          onChange={(now) => {
            sentIt.typed()
            letGoOfNo(sending)
            writing.write(saw, now)
          }}
        />
        {/* It only opens the field. */}
        <StillWrites>
          <Button
            ref={again}
            size="tall"
            icon="undo"
            isDisabled={isBusy}
            label={lacks === '' ? undefined : 'Resume feedback'}
            onPress={() => {
              setBack('opened')
            }}
          >
            {lacks === '' ? 'Send back…' : 'Resume draft'}
          </Button>
        </StillWrites>
        <Button look="primary" size="tall" icon="check" isPending={isBusy} off={off} onPress={accept}>
          Accept
        </Button>
      </div>
      {said}
      <p className="verdict-note">
        <Words>{`Accepting moves the issue to ${names?.done ?? 'Done'}. Feedback is optional.${left === null ? '' : ` ${left}`}`}</Words>
      </p>
    </div>
  )
}
