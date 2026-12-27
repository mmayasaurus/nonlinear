import { Portrait } from '../../icons/portraits.tsx'
import { agoShort, useClock, when } from '../../parts/ago.tsx'
import type { IconName } from '../../icons/icons.ts'
import { endingOf, fileKind } from './kinds.ts'

/** The server's name for the owner, wherever it says who did something. */
const OWNER = 'owner'

/** Which face somebody of the crew has. */
export type FaceOf = (name: string) => string | null | undefined

export function whoIs(author: string): string {
  return author === OWNER ? 'You' : author
}

/** `owner`: what the owner is called. The first letter of that is their face. */
export function Face({ author, owner, faceOf, size }: { author: string; owner: string; faceOf: FaceOf; size: number }) {
  const isOwner = author === OWNER
  return <Portrait name={isOwner ? owner : author} face={faceOf(author)} owner={isOwner} size={size} silent />
}

/** "9 min ago", "yesterday", "Tuesday", "December 19". */
export function Since({ at }: { at: number }) {
  return <time dateTime={new Date(at).toISOString()}>{useClock((now) => (when(at, now, 'day') === 'Today' ? agoShort(at, now) : when(at, now, 'on')))}</time>
}

export function fileIcon(name: string): IconName {
  const kind = fileKind(name)
  if (['csv', 'tsv'].includes(endingOf(name))) return 'table'
  return ({ picture: 'proof', film: 'film', pdf: 'docs', page: 'text', text: 'file', sound: 'play', other: 'file' } as const)[kind]
}
