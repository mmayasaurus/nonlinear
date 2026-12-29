import type { Op } from '../../wire/Op.ts'
import type { Texts } from './kept.ts'

// What went out to be filed, until there is an answer. The store knows it for as long as the page
// is there. If the page is loaded anew in the middle, only this still knows under which number it
// went: with that the server never files it twice. It goes with the window, and not with the app's
// data, because nobody else can have sent it.

export interface Note {
  /** The number of the request. The server gives the same one its first answer again. */
  request: string
  /** Exactly what went out. The same request can't say another thing the next time. */
  op: Op
  /** What was written then. */
  texts: Texts
}

/** By the `id` of the draft. */
export type Notes = {
  /** The browser keeps nothing for this page, so after a reload nobody knows what went out. */
  isOff: boolean
  all: () => Readonly<Record<string, Note>>
  put: (id: string, note: Note) => void
  drop: (id: string) => void
}

const PLACE = 'nonlinear.new.sent'

/** Nothing of the owner's is kept in the browser, and this is no exception: the words are a draft
    on the server. These are notes of one window about its own requests, which mean nothing to any
    other, and are worth nothing once it is closed. */
export const notesOfThisWindow = (): Notes => {
  try {
    // eslint-disable-next-line no-restricted-properties -- see above
    return notesIn(globalThis.sessionStorage)
  } catch {
    return notesIn(undefined)
  }
}

/** A note with another description in what went out. */
function withDescription(note: Note, make: (now: string) => string): Note {
  const { op } = note
  if (typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object' || !('file_issue' in op.owner)) return note
  const { file_issue: what } = op.owner
  return { ...note, op: { owner: { file_issue: { ...what, issue: { ...what.issue, description: make(what.issue.description) } } } } }
}

/** `box`: `sessionStorage`, which lasts as long as the window. Without one nothing is remembered,
    and a likely copy is all that is left to tell. The Mac app always has one.

    A description can have two million letters, and WebKit keeps 2.6 million for a page if one of
    them isn't Latin. So it stands in a note once, and `texts` has it. */
export function notesIn(box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined): Notes {
  const all = (): Record<string, Note> => {
    try {
      const notes = JSON.parse(box?.getItem(PLACE) ?? '{}') as Record<string, Note>
      return Object.fromEntries(Object.entries(notes).map(([id, note]) => [id, withDescription(note, (now) => (now === '' ? note.texts.description : now))]))
    } catch {
      return {}
    }
  }
  const keep = (notes: Record<string, Note>) => {
    try {
      if (Object.keys(notes).length === 0) box?.removeItem(PLACE)
      else {
        const short = Object.entries(notes).map(([id, note]) => [id, withDescription(note, (now) => (now === note.texts.description ? '' : now))])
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
