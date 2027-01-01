import { findFocus, placeOf } from './places.ts'

/** For so many pictures the window tries, or for so many milliseconds if that is over sooner. A
    long list draws its lines only as it is scrolled, so it takes a few pictures until everything
    is where it was. On a very busy computer those come slowly, so it gets the least of them in
    any case. */
const TRIES = 60
const TRIED = 1_000
const LEAST = 10
/** For so many pages it looks further up in a list that got shorter. */
const PAGES = 10

/** Whoever comes back is where they were: every list as far down as it was, and the focus on
    what they had opened.

    If a list is still too short after those tries, its lines may come later or in pieces. So
    its place is kept, and it goes there once it is long enough. Until then nothing moves, and
    the focus is on the line if that is there already, or else on the screen. As soon as
    somebody scrolls, types or presses in the screen, the place is given up.

    Gives back what ends it. */
export function bringBack(frame: HTMLElement, entry: string, focusPage = true): () => void {
  const place = placeOf(entry)
  const { scrolled } = place
  const focus = focusPage ? place.focus : undefined
  place.isBroughtBack = true
  let tries = 0
  let began = performance.now()
  let next = 0
  let isLate = false
  let couldReach = false
  let hasFocus = focus === undefined
  /** For so many looks in a row everything was in its place. */
  let still = 0
  /** While it looks further up in a list: puts that back to where it stood. */
  let putBack: (() => void) | undefined

  const lists = () =>
    [...scrolled].map(([name, { top, left }]) => {
      const box = frame.querySelector(`[data-place="${CSS.escape(name)}"]`)
      return {
        isThere: box !== null && Math.abs(box.scrollTop - top) <= 1 && Math.abs(box.scrollLeft - left) <= 1,
        isLongEnough: box !== null && box.scrollHeight - box.clientHeight >= top - 1 && box.scrollWidth - box.clientWidth >= left - 1,
        go: () => box?.scrollTo(left, top),
      }
    })
  const boxOfFocus = () => (focus?.place === undefined ? null : frame.querySelector(`[data-place="${CSS.escape(focus.place)}"]`))
  /** The list with the line stands where it stood, or at its end if it is too short for that. */
  const isAsFar = () => {
    const box = boxOfFocus()
    const kept = scrolled.get(focus?.place ?? '')
    return box !== null && Math.abs(box.scrollTop - Math.min(kept?.top ?? 0, box.scrollHeight - box.clientHeight)) <= 1
  }
  const lineNow = () => focus && findFocus(focus, frame)
  /** Something in the screen has the focus, and not only the screen as a whole. */
  const isTaken = () => document.activeElement !== frame && frame.contains(document.activeElement)

  const stop = () => {
    place.isBroughtBack = false
    cancelAnimationFrame(next)
    watching.disconnect()
    for (const name of ['pointerdown', 'keydown', 'wheel'] as const) window.removeEventListener(name, giveUp, true)
  }
  const giveUp = (event: Event) => {
    // With ⌘ nobody types: that leads elsewhere, or belongs to the Mac.
    if (event instanceof KeyboardEvent && event.metaKey) return
    const { target } = event
    if (target !== document.body && !(target instanceof Node && frame.contains(target))) return
    stop()
    putBack?.()
    if (focusPage && document.activeElement === document.body) frame.focus()
  }

  const beginAnew = () => {
    tries = 0
    began = performance.now()
  }
  const attempt = () => {
    // A field may have taken the first press while a virtual list was still loading.
    if (!hasFocus && isTaken()) {
      stop()
      return
    }
    const all = lists()
    const isThere = all.every((one) => one.isThere)
    const canReach = all.every((one) => one.isLongEnough)
    for (const one of all) if (!one.isThere) one.go()
    if (canReach && !couldReach) beginAnew()
    couldReach = canReach
    // Only once the lists are where they were, and have heard of it: a list that gets the focus
    // in a line brings that line into sight, by where it believes it is.
    if ((isThere || isAsFar()) && !hasFocus) {
      const line = lineNow()
      // Later somebody can be elsewhere in the window, and stays there.
      if (line && (!isLate || document.activeElement === frame || document.activeElement === document.body)) line.focus({ preventScroll: true })
      hasFocus = line !== undefined
    }
    if (focusPage && isThere && focus === undefined && !frame.contains(document.activeElement)) frame.focus()
    still = isThere && hasFocus ? still + 1 : 0
    tries += 1
    const isOver = tries >= TRIES || (tries >= LEAST && performance.now() - began >= TRIED)
    if (still >= 2) stop()
    else if (!isOver) next = requestAnimationFrame(attempt)
    else settle(canReach, isThere)
  }

  /** It isn't as it was: a list is too short, or the line isn't there. */
  const settle = (canReach: boolean, isThere: boolean) => {
    const then = () => {
      isLate = true
      // A list that has the length and doesn't go there all the same never will.
      if (canReach && !isThere) stop()
      else watching.observe(frame, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] })
    }
    if (isLate) then()
    else {
      const box = boxOfFocus()
      const stood = box?.scrollTop ?? 0
      const kept = scrolled.get(focus?.place ?? '')
      // A list that got shorter stands at its end now. A line that was in sight is above that by
      // no more than the list was from its end before.
      seek(box, stood, !canReach && kept && kept.top - stood > 1 ? kept.rest : 0, PAGES, then)
    }
  }

  /** Gives the focus to the line although its list doesn't stand where it stood. If others made
      the list shorter, the line can be further up now, by `up` pixels at most, and a long list
      draws it only there. If it isn't found, the list stays where it is, and the focus is on the
      screen. */
  const seek = (box: Element | null, stood: number, up: number, pages: number, then: () => void) => {
    putBack = undefined
    const line = hasFocus || isTaken() ? undefined : lineNow()
    if (line) {
      line.focus()
      hasFocus = true
    } else if (!hasFocus && !isTaken() && box && box.scrollTop > 0 && up > 0 && pages > 0) {
      putBack = () => {
        box.scrollTop = stood
      }
      const step = Math.min(up, box.clientHeight * 0.9)
      box.scrollTop -= step
      // It hears of that and draws its lines, one picture after the other.
      next = requestAnimationFrame(() => {
        next = requestAnimationFrame(() => {
          seek(box, stood, up - step, pages - 1, then)
        })
      })
      return
    } else {
      if (box) box.scrollTop = stood
      // The line got the focus while the list went to its end, and can be above that now.
      if (hasFocus && up > 0) lineNow()?.scrollIntoView({ block: 'nearest' })
      if (focusPage && !frame.contains(document.activeElement)) frame.focus()
    }
    then()
  }

  /** More of the screen is there. */
  const look = () => {
    const all = lists()
    if (!all.every((one) => one.isLongEnough) || (all.every((one) => one.isThere) && lineNow() === undefined)) return
    watching.disconnect()
    beginAnew()
    still = 0
    attempt()
  }
  const watching = new MutationObserver(() => {
    cancelAnimationFrame(next)
    next = requestAnimationFrame(look)
  })

  for (const name of ['pointerdown', 'keydown', 'wheel'] as const) window.addEventListener(name, giveUp, true)
  attempt()
  return stop
}
