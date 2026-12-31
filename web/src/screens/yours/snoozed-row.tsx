import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Known } from '../issues/view.ts'
import { Face } from '../issues/words.tsx'
import { Until } from './issue-snooze.tsx'
import type { Snoozed, SnoozeOp } from './made-of.ts'
import { SnoozeAt } from './snooze.tsx'

/** What a list knows of issues that are put away. Its rows don't say it yet. */
export interface Snoozing {
  /** By the number of the issue. What is awake isn't in it. */
  of: ReadonlyMap<string, Snoozed>
  /** What is being put away or woken right now. */
  going: ReadonlySet<string>
  onSnooze: (id: string, op: SnoozeOp) => void
  onWake: (id: string) => void
}

/** In a line of the list: until when, and what wakes it. */
export function SnoozedUntil({ id, snoozed, snoozing, off }: { id: string; snoozed: Snoozed; snoozing: Snoozing; off: string | undefined }) {
  return (
    <>
      <span className="snooze-until">
        <Icon name="moon" size={15} />
        <span className="where-wide"><Until {...snoozed} form="long" /></span>
        <span className="where-narrow"><Until {...snoozed} /></span>
      </span>
      <Button
        size="small"
        label={`Unsnooze ${id}`}
        off={off}
        isPending={snoozing.going.has(id)}
        onPress={() => {
          snoozing.onWake(id)
        }}
      >
        Unsnooze
      </Button>
    </>
  )
}

interface SnoozeRowProps {
  row: IssueRow
  known: Known
  anchor: Anchor
  snoozing: Snoozing
  off: string | undefined
  returnTo: ReturnTo
  onSnooze: (op: SnoozeOp) => void
  onClose: () => void
}

/** H on a line of the list or on a card. */
export function SnoozeRow({ row: { id, claim, finished_at: finishedAt }, known, snoozing, ...hung }: SnoozeRowProps) {
  return (
    <SnoozeAt
      id={id}
      claim={claim && { crew: claim.crew, since: claim.since, face: <Face name={claim.crew} known={known} size={22} /> }}
      isOpen
      // One that is on its way already can't be put away once more either.
      isFinished={finishedAt !== null || snoozing.going.has(id)}
      {...hung}
    />
  )
}
