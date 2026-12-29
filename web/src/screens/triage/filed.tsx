import { Icon } from '../../icons/icon.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { InTriage } from './made-of.ts'

/** Who filed it, as the list and the page name them. */
export const filedBy = ({ created_by: by }: InTriage) => (by === 'owner' ? 'You' : by === 'system' ? 'Nonlinear' : by)

/** The face of whoever filed it. Somebody from outside has none here. */
export function Filed({ issue, crew, size }: { issue: InTriage; crew: readonly CrewView[]; size: number }) {
  if (issue.outside) {
    return (
      <span className="triage-cloud" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}>
        <Icon name="cloud" size={Math.round(size * 0.6)} color="mut" />
      </span>
    )
  }
  const by = issue.created_by
  if (by === 'system') return <OurPortrait size={size} silent />
  return <Portrait name={filedBy(issue)} owner={by === 'owner'} face={crew.find(({ name }) => name === by)?.portrait} size={size} silent />
}
