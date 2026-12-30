import type { Op } from '../../wire/Op.ts'

// What went out to be filed or made, until there is an answer. The store knows it for as long as the page
// is there. If the page is loaded anew in the middle, only this still knows under which number it
// went: with that the server never files it twice. It goes with the window, and not with the app's
// data, because nobody else can have sent it.

export interface Note<T = Readonly<Record<string, string>>> {
  /** The number of the request. The server gives the same one its first answer again. */
  request: string
  /** Exactly what went out. The same request can't say another thing the next time. */
  op: Op
  /** What was written then. */
  texts: T
}

/** By the `id` of the draft. */
export type Notes<T = Readonly<Record<string, string>>> = {
  /** The browser keeps nothing for this page, so after a reload nobody knows what went out. */
  isOff: boolean
  all: () => Readonly<Record<string, Note<T>>>
  put: (id: string, note: Note<T>) => void
  drop: (id: string) => void
}

/** Whoever keeps notes has a place of its own: each reads all that it finds there as its own. */
const places = { issues: 'nonlinear.new.sent', projects: 'nonlinear.project.sent', brain: 'nonlinear.brain.sent' } as const
type Of = keyof typeof places

/** Nothing of the owner's is kept in the browser, and this is no exception: the words are a draft
    on the server. These are notes of one window about its own requests, which mean nothing to any
    other, and are worth nothing once it is closed. */
export const notesOfThisWindow = <T = Readonly<Record<string, string>>>(of: Of = 'issues'): Notes<T> => {
  try {
    // eslint-disable-next-line no-restricted-properties -- see above
    return notesIn<T>(globalThis.sessionStorage, of)
  } catch {
    return notesIn<T>(undefined, of)
  }
}

/** A note with another description in what went out, if that files an issue. */
function withDescription<T>(note: Note<T>, make: (now: string) => string): Note<T> {
  const { op } = note
  if (typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object' || !('file_issue' in op.owner)) return note
  const { file_issue: what } = op.owner
  return { ...note, op: { owner: { file_issue: { ...what, issue: { ...what.issue, description: make(what.issue.description) } } } } }
}
/** The description among what was written. */
const written = (texts: unknown): string => {
  const { description } = texts as { description?: unknown }
  return typeof description === 'string' ? description : ''
}

/** `box`: `sessionStorage`, which lasts as long as the window. Without one, or if it is full,
    nothing is remembered, and a likely copy is all that is left to tell. The Mac app always has one.

    A description can have two million letters, and WebKit keeps 2.6 million for a page if one of
    them isn't Latin. So it stands in a note once, and `texts` has it. */
export function notesIn<T = Readonly<Record<string, string>>>(box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined, of: Of = 'issues'): Notes<T> {
  const PLACE = places[of]
  const all = (): Record<string, Note<T>> => {
    try {
      const notes = JSON.parse(box?.getItem(PLACE) ?? '{}') as Record<string, Note<T>>
      return Object.fromEntries(Object.entries(notes).map(([id, note]) => [id, withDescription(note, (now) => (now === '' ? written(note.texts) : now))]))
    } catch {
      return {}
    }
  }
  const keep = (notes: Record<string, Note<T>>) => {
    try {
      if (Object.keys(notes).length === 0) box?.removeItem(PLACE)
      else {
        const short = Object.entries(notes).map(([id, note]) => [id, withDescription(note, (now) => (now === written(note.texts) ? '' : now))])
        box?.setItem(PLACE, JSON.stringify(Object.fromEntries(short)))
      }
    } catch {
      // It goes out all the same.
    }
  }
  const isOff = () => {
    try {
      box?.setItem(`${PLACE}.try`, 'x')
      box?.removeItem(`${PLACE}.try`)
      return box === undefined
    } catch {
      return true
    }
  }
  return {
    isOff: isOff(),
    all,
    put: (id, note) => { keep({ ...all(), [id]: note }) },
    drop: (id) => {
      const { [id]: gone, ...others } = all()
      if (gone) keep(others)
    },
  }
}
