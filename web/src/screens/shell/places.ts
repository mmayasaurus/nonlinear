import type { Address } from './router.tsx'

// What the window remembers of each entry of its history, so that whoever goes back is where
// they were: how far each list was scrolled, and what had the focus. A screen can keep more
// with `useKept`. It is kept as long as the window is open, and nowhere else.

export interface Place {
  /** How far each thing with a `data-place` was scrolled, by that name, and how far it was from
      its end (`rest`). */
  scrolled: Map<string, { top: number; left: number; rest: number }>
  /** What had the focus: the `data-key` of a line, and the `data-place` that it was in. */
  focus?: { place: string | undefined; key: string } | undefined
  /** This window has shown it already. After a reload, and in a new tab, it hasn't. */
  isSeen?: boolean
  /** What a screen keeps by itself, by name. */
  own: Map<string, unknown>
  /** The window is bringing the lists back to where they were. A list that is still too short is
      cut to what there is meanwhile, and that is no place that somebody chose. */
  isBroughtBack?: boolean
}

/** So many entries are remembered. Nobody goes back further than that and misses it. */
const MOST = 200

const all = new Map<string, Place>()

/** Closing what stood over a screen reveals the same entry. Back to a different entry
    brings its place back, even if only the choices in the address changed. */
export function staysHere(was: Pick<Address, 'path' | 'entry'>, below: Pick<Address, 'path' | 'entry'>, came: Address['came']) {
  return was.path === below.path && (came !== 'back' || was.entry === below.entry)
}

/** The place of an entry of the history, by the name that the router gives it. */
export function placeOf(entry: string): Place {
  let place = all.get(entry)
  if (!place) {
    place = { scrolled: new Map(), own: new Map() }
    all.set(entry, place)
    // The oldest goes first: a `Map` keeps the order in which they came.
    for (const old of all.keys()) {
      if (all.size <= MOST) break
      all.delete(old)
    }
  }
  return place
}

/** An entry got another name: an address that was put in the place of another, such as after a
    choice of a view. What was remembered goes along. */
export function moveOn(from: string, to: string) {
  const place = all.get(from)
  if (!place || from === to) return
  all.delete(from)
  all.set(to, place)
}

/** What the window knows a thing in the page by, if it should get the focus again. */
export function nameOfFocus(at: Element, within: Element): Place['focus'] {
  const line = at.closest('[data-key]')
  const key = line instanceof HTMLElement && within.contains(line) ? line.dataset['key'] : undefined
  if (key === undefined) return undefined
  const box = line?.closest('[data-place]')
  return { place: box instanceof HTMLElement && within.contains(box) ? box.dataset['place'] : undefined, key }
}

/** Finds it again. */
export function findFocus(focus: NonNullable<Place['focus']>, within: Element): HTMLElement | undefined {
  const box = focus.place === undefined ? within : within.querySelector(`[data-place="${CSS.escape(focus.place)}"]`)
  const found = box?.querySelector(`[data-key="${CSS.escape(focus.key)}"]`)
  if (!(found instanceof HTMLElement)) return undefined
  // Many lines can't have the focus themselves, only the link or the buttons in them.
  if (found.hasAttribute('tabindex')) return found
  return found.querySelector<HTMLElement>('a[href], button:not(:disabled), [tabindex]') ?? found
}
