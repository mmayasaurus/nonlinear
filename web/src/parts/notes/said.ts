import type { NoteView } from '../../wire/NoteView.ts'

/** How far a note is, in a few words, and in which color. `lost`: what it was on is gone. */
export function howFar(note: NoteView): { says: string; color: 'done' | 'prog' | 'mut' } {
  const { state, found, for_who: who, seen_by: seen, replies } = note
  if (state === 'settled') return { says: 'Resolved', color: 'mut' }
  if (state === 'did') return { says: 'Done. Review changes', color: 'done' }
  if (found === 'lost') return { says: 'The item this note was on is gone', color: 'prog' }
  if (found === 'guess') return { says: 'This note may be misplaced', color: 'prog' }
  const last = replies.at(-1)
  if (last && last.author !== 'owner') return { says: `${last.author} replied`, color: 'mut' }
  if (who === null) return { says: 'No agent has been asked', color: 'mut' }
  if (who === 'owner') return { says: 'For you', color: 'mut' }
  const heard = seen.some(({ who: by, reply }) => by === who && (reply ?? 0) >= (last?.id ?? 0))
  return { says: heard ? `${who} has seen it` : `${who} hasn’t seen it yet`, color: 'mut' }
}
/** The one who is asked, by name, and "You" for the owner. */
export const whoIs = (author: string) => (author === 'owner' ? 'You' : author)
