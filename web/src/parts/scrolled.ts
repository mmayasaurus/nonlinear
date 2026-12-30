import { afterPress, isPressing, lineOf, WHEELED } from './press.ts'

/** So many pictures after a change a list has measured its new lines, and stands still. */
const CHANGES = 6
/** So many after the focus came to a line, React Aria has scrolled there. */
const LEADS = 4

/** Where a line stands in one thing that scrolls it, in pixels from the corner of all that is in
    there, and how far that was scrolled then. */
interface Stands {
  box: Element
  x: number
  y: number
  left: number
  right: number
  top: number
  bottom: number
}

const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll'

/** Everything that scrolls this line, from the inside out: its list, the board, the page. What is
    moved in some other way, as the map is, doesn't count, and nothing around it. */
function scrollersOf(line: Element | null | undefined): Element[] {
  const all: Element[] = []
  for (let one = line?.parentElement; one; one = one.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(one)
    if (overflowY === 'clip') return all
    // A list that fits now can start scrolling when the window gets smaller.
    if (one.clientWidth > 0 && one.clientHeight > 0 && (scrolls(overflowY) || scrolls(overflowX))) all.push(one)
  }
  const page = document.scrollingElement
  return page && !all.includes(page) ? [...all, page] : all
}

/** What scrolls this line up and down. */
export const scrollerOf = (line: Element | null | undefined): Element | undefined =>
  scrollersOf(line).find((one) => one.scrollHeight > one.clientHeight)

/** Scrolls there by itself. Nothing moves under a press, so while something is held down it waits. */
export function bringIntoSight(one: Element) {
  if (isPressing()) afterPress(one, () => { if (one.isConnected) bringIntoSight(one) })
  else one.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

const isOutOf = ({ box, x, y, left, right, top, bottom }: Stands) =>
  bottom <= y || top >= y + box.clientHeight || right <= x || left >= x + box.clientWidth
/** It has to show in all of them. */
const isOut = (all: readonly Stands[]) => all.some(isOutOf)

/** Whether somebody has scrolled away from a line. Their own scrolling always wins: a list never
    goes back to that line by itself then.

    The browser says only with the next picture that something was scrolled, and an agent's change
    can come before that. So this notes how far it was scrolled when the page looked last. If it is
    another number now, and the page didn't do it, it was somebody's hand: the wheel, a finger, the
    scrollbar, a key, or a drag along the edge. */
const say = (what: string, more: unknown = '') => { const it = (window as unknown as { trace?: string[] }).trace; it?.push(`${performance.now().toFixed(1)} ${what} ${JSON.stringify(more)}`) }
export function watchScrolling() {
  /** The element of the line, and which line that was: a list uses it again for another one. */
  let line: { one: Element; key: string | null } | undefined
  let stood: readonly Stands[] = []
  let isAway = false
  /** When a hand scrolled last what scrolls the line. */
  let scrolled = -Infinity
  /** So many pictures long a change of the lines can still move things. */
  let changing = 0
  /** Since the changes began, the list has gone up from its end by itself. It does that once, and
      whatever goes on is a hand. */
  let hasGoneUp = false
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
  /** Nothing, if the line isn't drawn now. */
  const measure = (): Stands[] | null => {
    if (!line?.one.isConnected || lineOf(line.one) !== line.key) return null
    const its = line.one.getBoundingClientRect()
    return scrollersOf(line.one).map((box) => {
      const { scrollLeft: x, scrollTop: y } = box
      // What scrolls the page as a whole moves with it. Its window begins at 0.
      const from = box === document.scrollingElement ? { left: 0, top: 0 } : box.getBoundingClientRect()
      const [left, top] = [its.left - from.left + x, its.top - from.top + y]
      return { box, x, y, left, right: left + its.width, top, bottom: top + its.height }
    })
  }
  /** After the page itself has scrolled, or the line stands in another place. */
  const note = () => {
    stood = measure() ?? stood.map((one) => ({ ...one, x: one.box.scrollLeft, y: one.box.scrollTop }))
  }
  /** Whether it was the browser that scrolled this, and nobody's hand. */
  const isByItself = (before: Stands): boolean => {
    const { box } = before
    const { scrollLeft: x, scrollTop: y } = box
    const now = stood.find((one) => one.box === box)
    // A key led to the line, and the list goes along. That never takes it out of sight, as long as
    // the lines stay as they are.
    const wasTakenOut = changing === 0 && now !== undefined && isOutOf(now) && !isOutOf(before)
    if (leading > 0 && !isMoving() && !wasTakenOut) return true
    if (x !== before.x) return false
    // If the list got shorter, it has to go up to the new end, and a picture later the end can be
    // further down again, when the heights of the lines are known.
    const end = box.scrollHeight - box.clientHeight
    if (y < before.y && y >= end - 1) return true
    if (y < before.y && changing > 0 && y > end - box.clientHeight && now !== undefined && !isOutOf(now) && !isMoving() && !hasGoneUp) {
      hasGoneUp = true
      return true
    }
    // And if something came or went above, it keeps in place what is in sight.
    return changing > 0 && !isMoving() && now !== undefined && Math.abs(now.top - now.y - (before.top - before.y)) < 2
  }
  /** Says whether somebody has scrolled since the page looked last. */
  const look = (): boolean => {
    const moved = stood.filter(({ box, x, y }) => box.isConnected && (box.scrollLeft !== x || box.scrollTop !== y))
    if (moved.length === 0) return false
    note()
    say('look', { moved: moved.map((one) => [one.y, one.box.scrollTop, isOutOf(one)]), now: stood.map((one) => [one.y, one.top, isOutOf(one)]), changing, leading, isMoving: isMoving(), byItself: moved.map(isByItself), has: measure() !== null })
    if (moved.every(isByItself)) return false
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
      say('changed', changing)
      // Agents can go on changing it for as long as somebody scrolls.
      if (changing === 0) hasGoneUp = false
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
      say('begin')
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
    /** Whether the wheel or a finger moves the line with this: in its own list, or sideways. */
    isAbout: (event: Event) => {
      const { target } = event
      const isSideways = event instanceof WheelEvent && Math.abs(event.deltaX) > Math.abs(event.deltaY)
      if (!(target instanceof Node)) return false
      if (isSideways) return stood.some(({ box }) => box.contains(target))
      return stood.find(({ box }) => box.scrollHeight > box.clientHeight)?.box.contains(target) ?? false
    },
    /** Whether this is what scrolls the line. */
    isIn: (target: EventTarget | null) => stood.some(({ box }) => box === (target === document ? document.scrollingElement : target)),
    /** The browser says that something was scrolled. Its own words come late, so this looks anew. */
    onScroll: () => {
      if (look()) scrolled = performance.now()
    },
    /** Gives back a function that undoes what a library scrolls meanwhile. */
    hold: () => {
      const before = stood
      return () => {
        for (const { box, x, y } of before) {
          if (box.scrollLeft !== x) box.scrollLeft = x
          if (box.scrollTop !== y) box.scrollTop = y
        }
      }
    },
  }
}
