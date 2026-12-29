import type { IconName } from '../../icons/icons.ts'
import { dayInWords } from '../../parts/ago.tsx'
import type { Color } from '../../theme/palettes.ts'
import type { Checked, PageVersion } from './made-of.ts'

/** How far a page can be trusted: in words, and as a mark. */
export interface State {
  says: string
  icon?: IconName
  color: Color
}

/** Under the name of a page. */
export function stateOf(checked: Checked, today: string): State {
  if (checked === 'no') return { says: 'Not checked yet', color: 'mut' }
  if ('until' in checked) return { says: `Checked, good until ${dayInWords(checked.until, today, 'plain')}`, icon: 'seal', color: 'done' }
  if ('due' in checked) return { says: 'Needs a fresh look', icon: 'away', color: 'prog' }
  return { says: 'Changed since it was checked', icon: 'away', color: 'prog' }
}

/** The same in a table whose column is called "Checked". */
export function stateInTable(checked: Checked, today: string): State {
  if (checked === 'no') return { says: 'Not yet', color: 'mut' }
  if ('until' in checked) return { says: `Until ${dayInWords(checked.until, today, 'plain')}`, icon: 'seal', color: 'done' }
  return { says: 'due' in checked ? 'Needs a fresh look' : 'Changed since then', color: 'prog' }
}

/** Whether somebody has to look at it again: the day is over, or it was changed since. */
export const needsCheck = (checked: Checked) => checked !== 'no' && !('until' in checked)

export const whoIs = (name: string) => (name === 'owner' ? 'You' : name)

export function whosePage(owner: string | null): string {
  return owner === null ? 'Nobody looks after it' : owner === 'owner' ? 'Your page' : `${owner}’s page`
}

/** "3 places", "1 place" */
export const placesInWords = (count: number) => `${String(count)} ${count === 1 ? 'place' : 'places'}`

const deeds: Record<PageVersion['how'], (who: string) => string> = {
  written: (who) => `${who} wrote in it`,
  joined: (who) => `${who} wrote in it, beside somebody else`,
  put_back: (who) => `${who} put an earlier one back`,
  outside: () => 'It was changed outside of Nonlinear',
  not_taken: (who) => (who === 'You' ? 'What you wrote wasn’t taken' : `What ${who} wrote wasn’t taken`),
}
export const versionInWords = ({ how, author }: PageVersion) => deeds[how](whoIs(author))
