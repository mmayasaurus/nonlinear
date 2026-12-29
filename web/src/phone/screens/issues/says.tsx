import type { ReactNode } from 'react'
import { Lasting, Overdue } from '../../../parts/ago.tsx'
import type { Color } from '../../../theme/palettes.ts'
import type { FlagKind } from '../../../icons/marks.tsx'
import { flagsOf } from '../../../screens/issues/flags.ts'
import { flagSaid } from '../../../screens/issues/words.tsx'
import type { IssueRow } from '../../../wire/IssueRow.ts'

const colors: Partial<Record<FlagKind, Color>> = { stuck: 'stuck', waiting_on_you: 'ask', needs_your_check: 'check', needs_owner: 'prog', running_quiet: 'prog', overdue: 'prog' }

/** A flag inside a sentence: "blocked by TST-21", "quiet for 2 hr". */
export function FlagInside({ kind, row }: { kind: FlagKind; row: IssueRow }) {
  if (kind === 'running_quiet' && row.claim) return <>quiet for <Lasting since={row.claim.last_heard} /></>
  if (kind === 'overdue' && row.due_on !== null) return <span className="inside"><Overdue on={row.due_on} /></span>
  const said = flagSaid(kind, row)
  return said.charAt(0).toLowerCase() + said.slice(1)
}

/** What a line says of an issue behind its ID, and in which color: the first reason why it needs
    a look, or else who is at it. `isAway`: whoever has it isn't on shift, so nobody works on it. */
export function saysOf(row: IssueRow, today: string, isAway = false): { color: Color; says: ReactNode } {
  const [flag] = flagsOf(row, today).filter((kind) => kind !== 'flagged')
  if (flag !== undefined) return { color: colors[flag] ?? 'mut', says: <FlagInside kind={flag} row={row} /> }
  if (row.claim) return { color: 'mut', says: <>{isAway ? 'has it' : row.claim.kind === 'check' ? 'being checked' : 'working'}, <Lasting since={row.claim.since} /></> }
  return { color: 'mut', says: null }
}
