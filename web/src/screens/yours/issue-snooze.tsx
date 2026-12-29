import { useRef, useState, type ReactNode } from 'react'
import { when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useClock } from '../../parts/ago.tsx'
import type { Anchor } from '../../parts/hanging.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { Face, issueMenu, useOwnDoing, type People } from '../issue/pieces.tsx'
import { isOnItsWay, type Writing } from '../issue/props.ts'
import { SavingNote } from '../issue/saving.tsx'
import type { Snoozed, SnoozeOp } from './made-of.ts'
import type { IssueYours } from './of-issue.ts'
import { useOwnKey } from './own-key.ts'
import { SnoozeAt, SnoozeBar, useUntil } from './snooze.tsx'

interface IssueSnooze {
  /** Opens it at the menu of the issue. */
  open: (() => void) | undefined
  /** On the page, below the title. */
  bar: ReactNode
  /** What "Snoozed" is set to, for the column at the right. `null`: it is awake. */
  fact: ReactNode
  /** When agents find it again. Nothing while it is awake. */
  findsAgain: string | undefined
  /** What hangs on the page. */
  hanging: ReactNode
}

const none: IssueSnooze = { open: undefined, bar: null, fact: null, findsAgain: undefined, hanging: null }

interface Given {
  issue: IssueView
  people: People
  writing: Writing
  snooze: IssueYours['snooze']
  off: string | undefined
}

/** Everything about snoozing on the page of an issue. */
export function useIssueSnooze({ issue, people, writing, snooze, off }: Given): IssueSnooze {
  /** What it hangs on, while it is open. */
  const [at, setAt] = useState<{ by: 'menu' | 'bar' | 'fact' } | null>(null)
  const change = useRef<HTMLButtonElement>(null)
  const fact = useRef<HTMLSpanElement>(null)
  const { did, isMine } = useOwnDoing(writing)
  const isGoing = isOnItsWay(writing, 'snooze')
  const isOver = issue.finished_at !== null
  const until = snooze?.snoozed?.until ?? null
  const findsAgain = useClock((now) => againFrom(until, now))
  const canOpen = snooze !== undefined && off === undefined && !isGoing && !isOver
  useOwnKey({ letter: 'H' }, () => {
    if (canOpen) setAt({ by: 'menu' })
    return canOpen
  })
  if (!snooze) return none
  const { snoozed, onSnooze, onWake } = snooze
  const anchor: Anchor = {
    get current() {
      const own = at?.by === 'bar' ? change.current : at?.by === 'fact' ? fact.current?.querySelector('button') : null
      return own ?? issueMenu()
    },
  }
  const close = () => {
    setAt(null)
  }
  const put = (op: SnoozeOp) => {
    did('snooze', 'awake')
    onSnooze(op)
  }
  return {
    open: isOver ? undefined : () => {
      if (!isGoing) setAt({ by: 'menu' })
    },
    bar: (
      <div className="snooze-place">
        {snoozed && (
          <SnoozeBar
            snoozed={snoozed}
            isGoing={isGoing}
            changeRef={change}
            returnTo={issueMenu}
            isOwn={() => isMine('snoozed')}
            onChange={() => {
              setAt({ by: 'bar' })
            }}
            onWake={() => {
              did('snooze', 'snoozed')
              onWake()
            }}
          />
        )}
        <SavingNote place="snooze" writing={writing} />
        <Heard snoozed={snoozed} />
      </div>
    ),
    fact: snoozed && (
      <span ref={fact} className="issue-value">
        <Button
          look="plain"
          size="small"
          icon="moon"
          isPending={isGoing}
          onPress={() => {
            setAt({ by: 'fact' })
          }}
        >
          <span className="unseen">Snoozed: </span>
          <Until {...snoozed} />
        </Button>
      </span>
    ),
    findsAgain: snoozed ? findsAgain : undefined,
    hanging: (
      <SnoozeAt
        id={issue.id}
        claim={issue.claim && { crew: issue.claim.crew, face: <Face of={issue.claim.crew} people={people} size={22} /> }}
        anchor={anchor}
        isOpen={at !== null}
        isFinished={isOver}
        onClose={close}
        onSnooze={put}
        off={off}
        returnTo={issueMenu}
        side={at?.by === 'fact' ? 'left top' : 'bottom end'}
      />
    ),
  }
}

/** "Until December 21", with a capital letter: it stands by itself. */
export function Until({ until, form = 'short' }: Snoozed & { form?: 'long' | 'short' }) {
  const words = useUntil(until, form)
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function againFrom(until: number | null, now: number): string {
  if (until === null) return 'Once you wake it, agents find it again when they ask what they could do.'
  const day = when(until, now, 'day')
  const from = day === 'Today' ? `From ${when(until, now, 'time')}` : day === 'Tomorrow' ? 'From tomorrow' : `From ${when(until, now, 'date').split(',')[0] ?? day}`
  return `${from} on, agents find it again when they ask what they could do.`
}

/** What VoiceOver hears when it was put away or woke. The place is always there. */
function Heard({ snoozed }: { snoozed: Snoozed | null }) {
  const words = useUntil(snoozed?.until ?? null, 'long')
  // Nothing is said of how it was when the page opened.
  const [first] = useState(snoozed)
  const [hasChanged, setChanged] = useState(false)
  if (!hasChanged && snoozed?.until !== first?.until) setChanged(true)
  if (!hasChanged && (snoozed === null) !== (first === null)) setChanged(true)
  return (
    <p role="status" className="unseen">
      {hasChanged && (snoozed ? `Snoozed ${words}` : 'It is awake again')}
    </p>
  )
}
