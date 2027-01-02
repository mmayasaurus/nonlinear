import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { Until } from './issue-snooze.tsx'
import type { Snoozed, SnoozeOp } from './made-of.ts'
import { SnoozeAt } from './snooze.tsx'

/** What a list knows of issues that are put away. Its rows don't say it yet. */
export interface Snoozing {
  /** By the number of the issue. What is awake isn't in it. */
  of: ReadonlyMap<string, Snoozed>
  /** What is being put away or woken right now. */
  going: ReadonlySet<string>
  onSnooze: (ids: string[], op: SnoozeOp) => void
  onWake: (ids: string[]) => void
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
          snoozing.onWake([id])
        }}
      >
        Unsnooze
      </Button>
    </>
  )
}

interface SnoozeRowProps {
  /** One, or those that are chosen. What is closed among them stays as it is. */
  rows: readonly IssueRow[]
  anchor: Anchor
  snoozing: Snoozing
  off: string | undefined
  returnTo: ReturnTo
  onClose: () => void
}

/** Those that can be put away now. One that is on its way already can't be once more. */
export function toSnooze(rows: readonly IssueRow[], snoozing: Snoozing): string[] {
  return rows.filter((row) => row.finished_at === null && !snoozing.going.has(row.id)).map(({ id }) => id)
}

/** H on a line of the list or on a card, or on several that are chosen. */
export function SnoozeRow({ rows, snoozing, ...hung }: SnoozeRowProps) {
  const ids = toSnooze(rows, snoozing)
  return (
    <SnoozeAt
      id={ids.length === 1 ? ids[0] ?? '' : `${String(ids.length)} issues`}
      isOpen
      isFinished={ids.length === 0}
      onSnooze={(op) => { snoozing.onSnooze(ids, op) }}
      {...hung}
    />
  )
}
