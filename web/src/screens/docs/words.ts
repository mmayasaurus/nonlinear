import type { IconName } from '../../icons/icons.ts'
import { dayInWords } from '../../parts/ago.tsx'
import type { Color } from '../../theme/palettes.ts'
import { counted } from '../said/said.ts'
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
  if ('until' in checked) return { says: checked.until === null ? 'Checked, no expiration' : `Checked, valid until ${dayInWords(checked.until, today, 'plain')}`, icon: 'seal', color: 'done' }
  if ('due' in checked || 'wrong' in checked) return { says: 'Needs a fresh look', icon: 'away', color: 'prog' }
  return { says: 'Changed since it was checked', icon: 'away', color: 'prog' }
}

/** What stands there instead for a page that only the owner sees. */
export const onlyMe: State = { says: 'Only me', icon: 'person', color: 'ink' }

/** The same under its name. */
export const unseen: State = { ...onlyMe, says: 'Agents can’t see it' }

/** The same in a table whose column is called "Checked". */
export function stateInTable(checked: Checked, today: string): State {
  if (checked === 'no') return { says: 'Not yet', color: 'mut' }
  if ('until' in checked) return { says: checked.until === null ? 'No expiration' : `Until ${dayInWords(checked.until, today, 'plain')}`, icon: 'seal', color: 'done' }
  return { says: 'due' in checked || 'wrong' in checked ? 'Needs a fresh look' : 'Changed since then', color: 'prog' }
}

/** Whether somebody has to look at it again: the day is over, or it was changed since. */
export const needsCheck = (checked: Checked) => checked !== 'no' && !('until' in checked)

export const whoIs = (name: string) => (name === 'owner' ? 'You' : name === 'outside' ? 'Another program' : name)

/** "a paragraph", in the words of whoever reads it: what a piece of a text is. */
export function pieceInWords(source: string): 'paragraph' | 'row' | 'point' | 'title' | 'code' {
  if (/^[ \t]*\|/.test(source)) return 'row'
  if (/^[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]/.test(source)) return 'point'
  if (/^[ \t]*#{1,6}[ \t]/.test(source)) return 'title'
  return /^[ \t]*(?:`{3,}|~{3,})/.test(source) ? 'code' : 'paragraph'
}

/** "2 paragraphs", "1 row", and "3 pieces" if they are of several kinds. */
export function piecesInWords(sources: readonly string[]): string {
  const kinds = new Set(sources.map(pieceInWords))
  const [kind = 'paragraph'] = kinds
  return counted(sources.length, kinds.size > 1 ? 'piece' : kind === 'code' ? 'block of code' : kind, kind === 'code' && kinds.size === 1 ? 'blocks of code' : undefined)
}

export function whosePage(owner: string | null, what: 'page' | 'note' = 'page'): string {
  return owner === null ? 'No owner' : owner === 'owner' ? `Your ${what}` : `${owner}’s ${what}`
}

/** "3 places", "1 place" */
export const placesInWords = (count: number) => `${String(count)} ${count === 1 ? 'place' : 'places'}`

const deeds: Record<Extract<PageVersion['how'], string>, (who: string) => string> = {
  written: (who) => `${who} edited this page`,
  joined: (who) => `${who} edited this page alongside someone else`,
  put_back: (who) => `${who} restored an earlier version`,
  outside: () => 'Edited outside Nonlinear',
  not_taken: (who) => (who === 'You' ? 'Your changes weren’t applied' : `Changes by ${who} weren’t applied`),
}
/** What made a version, as one line in a list of them. */
export function versionInWords({ version, how, author, places, left_out, checked_by }: PageVersion): string {
  if (typeof how === 'object' && 'accepted' in how) return `${whoIs(author)} suggested a change, accepted by ${how.accepted.by === 'owner' ? 'you' : how.accepted.by}`
  if (typeof how === 'object') return `Renamed from “${how.renamed.from}” to “${how.renamed.name}”`
  const who = whoIs(author)
  if (checked_by !== null) return `${whoIs(checked_by)} checked it`
  if (how === 'not_taken' && left_out > 0) return `${who} left out ${counted(left_out, 'paragraph')}, so this version wasn’t applied`
  if (how !== 'written') return deeds[how](who)
  if (version === 1) return `${who} created this page`
  return places > 0 ? `${who} changed ${placesInWords(places)}` : deeds.written(who)
}
