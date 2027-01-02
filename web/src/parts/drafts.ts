import { CODE_QUOTES_DRAFT, quotesAfter } from './side-tabs/code-quote.ts'

// What somebody has written and the server doesn't have yet, as the parts take it. The store
// of the window gives exactly this: `useDrafts(about)` is a `Drafting`, and `useSend()` is a
// `Sending`. So a screen hands both on as they are.

/** What "Accept" says without words of the owner's, because the server asks for a text. */
export const ACCEPTED = 'Accepted.'

/** A text that isn't sent yet. */
export interface Draft {
  /** What stood there when the writing began. A change says it as its `from`, so that the
      server can tell if somebody else has changed it meanwhile. */
  from: string
  text: string
  /** When it was chosen, for what is picked and not written. */
  chosen?: number
}

/** Whether somebody writes a draft, or picks something. If two windows have another one while
    Nonlinear is away, two texts are joined, and of two choices the newer one stays. */
export type DraftKind = 'words' | 'choice' | 'message'

/** A new chat message never edits an earlier text. Its unused `from` keeps the folds with
    the words, so sending, discarding or recovering a message always takes both together. */
export function draftFrom(previous: Draft | undefined, shown = '', kind?: DraftKind) {
  return kind === 'message' ? shown : previous?.from ?? shown
}

/** Whether the server has a draft: the store keeps drafts there too. */
export type DraftState = { state: 'saved' | 'saving' } | { state: 'only_here' | 'refused'; says: string }

/** The drafts of one thing, such as an issue, each by the name of its place. */
export interface Drafting {
  drafts: Readonly<Record<string, Draft>>
  states?: Readonly<Record<string, DraftState>>
  /** Keeps what somebody writes. With each letter. `from`: for something that is there already,
      what stands there. Only at the first letter it is kept. */
  write: (name: string, text: string, from?: string, kind?: DraftKind) => void
  /** Puts a draft away once the text that it had was sent and saved: for the `then` of the
      call that sent it, with the text as it stood in the field then. The draft stays if
      somebody has written on since. `saved`: for something that is there already, how it stands
      there now. What was written on is written over that. */
  putAway: (name: string, sent: string, saved?: string) => void
  /** Throws a draft away, whatever it says. */
  throwAway: (name: string) => void
}

/** How far the one thing has come that a form sends. */
export interface Sending {
  isSaving: boolean
  /** Why the server said no, in its own words. */
  refused: string | undefined
  /** Lets go of what was refused. */
  forget?: () => void
  /** Clears a refusal on edit unless the call may have succeeded. */
  changed?: () => void
}

/** A no goes away with the next letter: it was said of the words before. What is on its way is
    left alone. */
export function letGoOfNo({ refused, forget }: Sending) {
  if (refused !== undefined) forget?.()
}

/** The rule behind `putAway`, for whatever keeps drafts itself: what a draft is once the
    server has what was sent.

    A draft goes only if its text is still the one that was sent. Whoever has written on
    meanwhile keeps that, with what was sent as its new `from`: it is what stands there now.

    `sent` is the text of the draft as it was when it was sent, before anything was cut off its
    ends, and `saved` what the server has of it. `now` has to be the draft as it is when the
    answer comes, not as it was at the press. */
export function draftAfter(now: Draft | undefined, sent: string, saved = sent): Draft | null {
  if (!now || now.text === sent) return null
  return { ...now, from: saved }
}

/** The same for the field of something new, such as a comment, where what was sent is a thing
    of its own from then on: only the words that were sent go out of the field, and what was
    written after them stays, without the empty lines that kept the two apart. If the text
    doesn't begin with them any more, all of it stays. */
export function restAfter(now: Draft | undefined, sent: string): Draft | null {
  if (!now) return null
  if (!now.text.startsWith(sent)) return now
  const text = now.text.slice(sent.length).replace(/^(?:[^\S\n]*\n)+/, '')
  return text.trim() === '' ? null : { from: '', text }
}

/** The comment that goes to an issue with what a command printed. */
export const OUTPUT_COMMENT = 'output comment'

/** What `putAway` leaves of a draft, by its name. The store of the window and the one of the
    gallery both go by this, so that what is tried out there holds here too. */
export function leftOf(name: string, now: Draft | undefined, sent: string, saved?: string): Draft | null {
  if (name === 'comment' || name === OUTPUT_COMMENT) return restAfter(now, sent)
  if (name === CODE_QUOTES_DRAFT && now) return quotesAfter(now, sent)
  return draftAfter(now, sent, saved)
}

/** What a field shows: the draft, or what stands there. */
export function textOf({ drafts }: Pick<Drafting, 'drafts'>, name: string, shown = ''): string {
  return drafts[name]?.text ?? shown
}
