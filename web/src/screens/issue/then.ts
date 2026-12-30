import type { IssueView } from '../../wire/IssueView.ts'

/** What comes after the work, behind "2 of 3 shown to work": who checks it then. Nothing where
    nobody has to look once every line is shown. With "Nobody" an agent's own word is enough at
    the level "Another agent", and the core decides that: `nobody_has_to_look` in proof.rs. */
export function afterTheWork({ owner_accepts: isOwners, proof_level: level, who_checks: checks }: Pick<IssueView, 'owner_accepts' | 'proof_level' | 'who_checks'>): string {
  if (isOwners) return '. Then you check it.'
  if (level !== 'agent') return ''
  return checks.who === 'nobody' ? '. Then nobody checks it.' : '. Then another agent checks it.'
}
