import { Icon } from '../../icons/icon.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { InTriage } from './made-of.ts'

/** Whether nobody of the crew filed it, nor the owner. The mark can be taken off its text, and it is
    still nobody's here. */
export const isFromElsewhere = ({ outside, creator_is_person: isPerson }: InTriage) => outside || isPerson

/** Who filed it, as the list and the page name them. Somebody from outside is called what they
    call themselves, also if that is "owner" or "system". */
export function filedBy(issue: InTriage): string {
  const by = issue.created_by
  return isFromElsewhere(issue) ? by : by === 'owner' ? 'You' : by === 'system' ? 'Nonlinear' : by
}

/** Who of the crew hears an answer, by name. The owner knows it, and nobody else would read it. */
export function readerOf(issue: InTriage): string | null {
  const by = issue.created_by
  return isFromElsewhere(issue) || by === 'owner' || by === 'system' ? null : by
}

/** The face of whoever filed it. Somebody from outside has none here. */
export function Filed({ issue, crew, size }: { issue: InTriage; crew: readonly CrewView[]; size: number }) {
  if (isFromElsewhere(issue)) {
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
