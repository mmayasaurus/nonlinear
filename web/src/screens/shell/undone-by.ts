import type { Unsaved } from '../../store/store.ts'

/** The event that an undo on its way is about. */
export function undoneBy({ op, needsYou, before }: Pick<Unsaved, 'op' | 'needsYou' | 'before'>): number | undefined {
  if (needsYou || before !== undefined || typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object') return undefined
  return 'undo' in op.owner ? op.owner.undo.event : undefined
}
