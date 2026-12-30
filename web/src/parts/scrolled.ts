import { afterPress, isPressing, lineOf, WHEELED } from './press.ts'

/** So many pictures after a change a list has measured its new lines, and stands still. */
const CHANGES = 6
/** So many after the focus came to a line, React Aria has scrolled there. */
const LEADS = 4

/** Where a line stands in what scrolls it, in pixels from the top of all that is in there. */
interface Stands {
  box: Element
  /** How far that was scrolled then. */
  at: number
  top: number
  bottom: number
}

/** What scrolls this line up and down: its list, or something further out. Nothing where the
    page isn't scrolled at all, but moved in some other way, as on the map. */
export function scrollerOf(line: Element | null | undefined): Element | null {
  for (let one = line?.parentElement; one; one = one.parentElement) {
    const { overflowY } = getComputedStyle(one)
    if (overflowY === 'clip') return null
    if ((overflowY === 'auto' || overflowY === 'scroll') && one.scrollHeight > one.clientHeight) return one
  }
  return document.scrollingElement
}

/** Scrolls there by itself. Nothing moves under a press, so while something is held down it waits. */
export function bringIntoSight(one: Element) {
  if (isPressing()) afterPress(one, () => { if (one.isConnected) bringIntoSight(one) })
  else one.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

const isOut = ({ box, at, top, bottom }: Stands) => bottom <= at || top >= at + box.clientHeight

/** Whether somebody has scrolled away from a line. Their own scrolling always wins: a list never
    goes back to that line by itself then.

    The browser says only with the next picture that something was scrolled, and an agent's change
    can come before that. So this notes how far it was scrolled when the page looked last. If it is
    another number now, and the page didn't do it, it was somebody's hand: the wheel, a finger, the
    scrollbar, a key, or a drag along the edge.
 */
export function watchScrolling() {
  /** The element of the line, and which line that was: a list uses it again for another one. */
  let line: { one: Element; key: string | null } | undefined
  let stood: Stands | null = null
  let isAway = false
  /** When a hand scrolled last what scrolls the line. */
  let scrolled = -Infinity
  /** So many pictures long a change of the lines can still move things. */
  let changing = 0
  /** So many pictures long the page still scrolls to where the focus came. */
  let leading = 0
  let picture = 0
  const count = () => {
    cancelAnimationFrame(picture)
    picture = requestAnimationFrame(() => {
      changing = Math.max(0, changing - 1)
      leading = Math.max(0, leading - 1)
      if (changing + leading > 0) count()
    })
  }

  const isMoving = () => performance.now() - scrolled < WHEELED
  const measure = (): Stands | null => {
    if (!line?.one.isConnected || lineOf(line.one) !== line.key) return null
    const { one } = line
    const box = scrollerOf(one)
    if (!box) return null
    const its = one.getBoundingClientRect()
    // What scrolls the page as a whole moves with it. Its window begins at 0.
    const from = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top
    const top = its.top - from + box.scrollTop
    return { box, at: box.scrollTop, top, bottom: top + its.height }
  }
  /** After the page itself has scrolled, or the line stands in another place. */
  const note = () => {
    stood = measure() ?? (stood && { ...stood, at: stood.box.scrollTop })
  }
  /** Says whether somebody has scrolled since the page looked last. */
  const look = (): boolean => {
    if (!stood?.box.isConnected) return false
    const before = stood
    const { box } = before
    if (box.scrollTop === before.at) return false
    note()
    // A key led to the line, and the list goes along.
    if (leading > 0 && !isMoving()) return false
    // The browser scrolls by itself, too. If the list got shorter, it has to go up to the new end,
    // and a picture later the end can be further down again, when the heights of the lines are known.
    const end = box.scrollHeight - box.clientHeight
    const isShorter = stood.at >= end - 1 || (changing > 0 && before.at > end - box.clientHeight && !isMoving())
    if (stood.at < before.at && isShorter) return false
    // And if something came or went above, it keeps in place what is in sight.
    if (changing > 0 && !isMoving() && Math.abs(stood.top - stood.at - (before.top - before.at)) < 2) return false
    isAway = isOut(stood)
    return true
  }
  return {
    /** This is the line from now on. */
    on: (one: Element) => {
      line = { one, key: lineOf(one) }
    },
    note,
    /** The lines have changed. */
    changed: () => {
      changing = CHANGES
      count()
    },
    look,
    isAway: () => isAway,
    /** They go away from it while its place can't be told, or leave it where a change has put it. */
    goAway: () => {
      isAway = true
    },
    end: () => {
      cancelAnimationFrame(picture)
      changing = leading = 0
    },
    /** The focus went to another line, or somebody asked for this one. */
    begin: () => {
      isAway = false
      scrolled = -Infinity
      leading = LEADS
      count()
      note()
    },
    /** Whether nothing of the line shows. */
    isOut: (): boolean => {
      const now = measure()
      return now !== null && isOut(now)
    },
    /** Whether a hand moves it right now. */
    isMoving,
    /** The wheel or a finger begins to scroll it. The browser does that a moment later. */
    byHand: () => {
      scrolled = performance.now()
    },
    /** Whether this event is about what scrolls the line, or about something in there. */
    isAbout: ({ target }: Event) =>
      stood !== null && (target === document ? stood.box === document.scrollingElement : target instanceof Node && stood.box.contains(target)),
    /** The browser says that something was scrolled. Its own words come late, so this looks anew. */
    onScroll: () => {
      if (look()) scrolled = performance.now()
    },
    /** Gives back a function that undoes what a library scrolls meanwhile. */
    hold: () => {
      const before = stood
      return () => {
        if (before?.box.isConnected && before.box.scrollTop !== before.at) before.box.scrollTop = before.at
      }
    },
  }
}
