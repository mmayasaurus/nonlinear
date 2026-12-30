import { Portrait } from '../../icons/portraits.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Doer } from './made-of.ts'

/** Everybody who can do something in a plan. */
export interface Everybody {
  crew: readonly CrewView[]
  /** Only for the letter on the owner's picture. */
  ownerName: string
}

const GONE = 'somebody who isn’t in the crew'

/** What somebody is called. `you`: how the owner is addressed there. */
export function nameOf(who: Doer, crew: readonly CrewView[], you = 'You'): string {
  return who === 'owner' ? you : (crew.find(({ id }) => id === who)?.name ?? GONE)
}

/** "agent-a does it" */
export const doesIt = (who: Doer, crew: readonly CrewView[]) => `${nameOf(who, crew)} ${who === 'owner' ? 'do' : 'does'} it`

/** The picture of somebody. The name always stands beside it. */
export function FaceOf({ who, crew, ownerName, size }: Everybody & { who: Doer; size: number }) {
  if (who === 'owner') return <Portrait name={ownerName} face={null} owner size={size} silent />
  const one = crew.find(({ id }) => id === who)
  return <Portrait name={one?.name ?? '?'} face={one?.portrait} size={size} silent />
}
