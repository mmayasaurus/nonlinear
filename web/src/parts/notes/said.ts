import type { NoteView } from '../../wire/NoteView.ts'
import type { PinnedTo } from '../../wire/PinnedTo.ts'

export type CanvasNote = Omit<NoteView, 'pin'> & { pin: Extract<PinnedTo, { canvas: unknown }> }
export type CodeNote = Omit<NoteView, 'pin'> & { pin: Extract<PinnedTo, { lines: unknown }> }
export const isOnCanvas = (note: NoteView): note is CanvasNote => 'canvas' in note.pin
export const isOnCode = (note: NoteView): note is CodeNote => 'lines' in note.pin

/** How far a note is, in a few words, and in which color. `lost`: what it was on is gone. */
export function howFar(note: NoteView): { says: string; color: 'done' | 'prog' | 'mut' } {
  const { state, found, for_who: who, seen_by: seen, replies } = note
  if (state === 'settled') return { says: 'Resolved', color: 'mut' }
  if (state === 'did') return { says: 'Done. Review changes', color: 'done' }
  if (found === 'lost') return { says: 'The item this note was on is gone', color: 'prog' }
  if (found === 'guess') return { says: 'This note may be misplaced', color: 'prog' }
  const last = replies.at(-1)
  if (last && last.author !== 'owner') return { says: `${last.author} replied`, color: 'mut' }
  if (who === 'owner') return { says: 'For you', color: 'mut' }
  // Whoever has the issue by now hears of a note on its code too.
  const heard = seen.filter(({ who: by, reply }) => by !== note.author && (reply ?? 0) >= (last?.id ?? 0))
  const by = heard.find((one) => one.who === who) ?? heard.reduce<(typeof heard)[number] | undefined>((one, other) => one && one.at > other.at ? one : other, undefined)
  if (by) return { says: `${by.who} has seen it`, color: 'mut' }
  return { says: who === null ? 'No agent has been asked' : `${who} hasn’t seen it yet`, color: 'mut' }
}
/** Who hears what the owner writes here next: whoever it is for, or else the last agent that wrote. The core goes by the
    same, in `hears_back` of `notes.rs`. On code it is also whoever has the issue, so there this can be nobody. */
export function whoHears({ for_who: who, author, replies }: NoteView): string | null {
  if (who !== null && who !== 'owner') return who
  return replies.findLast((one) => one.author !== 'owner')?.author ?? (author === 'owner' ? null : author)
}
/** The one who is asked, by name, and "You" for the owner. */
export const whoIs = (author: string) => (author === 'owner' ? 'You' : author)
