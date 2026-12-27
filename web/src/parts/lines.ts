import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import { lineOf, restKeys, type Anchor } from './hanging.ts'

/** The lines of one list as they show now, by their keys and in their order. */
export interface ShownLines {
  /** Stays the same: which column it is, for example. */
  id: string
  keys: readonly string[]
}

interface LinesProps {
  /** What stands around the lists. */
  around: RefObject<HTMLElement | null>
  /** All lists, and only what can be seen in them: nothing that is folded or filtered away.
      Whether it has to be scrolled to doesn't matter. */
  shown: readonly ShownLines[]
  /** Whether whoever sits here took this line away, and not an agent. */
  isOwn: (key: string) => boolean
}

/** So many pictures long it looks for a line that isn't drawn yet. */
const TRIES = 40
/** And so many whether the line that has the focus is still there after a change. */
const WATCH = 5

/** For the lists of a screen, one or several beside each other, whose lines agents move while
    somebody uses the keyboard in them. React Aria gives the focus to the neighbor when a line
    goes, also if it only went to another list, and the next key would change that neighbor.

    With this a line that goes to another list keeps the focus. If it goes for good, the next
    one gets it, and the keys rest, unless it was taken away here.

    `line` and `returnTo` are for what hangs on the line that had the focus, as its `anchor`,
    and for the focus after it: that finds the line wherever it is by then, or the next one. */
export function useLines({ around, shown, isOwn }: LinesProps) {
  /** The line that somebody works on, in which list it is, and what comes after it if it goes.
      `had` is where it had the focus: the element, and the list. */
  const at = useRef<{
    key: string
    list: string
    next: readonly string[]
    hasFocus: boolean
    had: { list: string; box: Element | null; one: EventTarget | null }
  } | null>(null)
  const now = useRef(shown)
  const frame = useRef(0)
  /** Where the focus is on its way to: the first of these that shows. */
  const wanted = useRef<readonly string[] | null>(null)

  const drawn = () => [...(around.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])]
  /** The list that a line has left draws it for a moment longer. That one isn't meant. */
  const find = (key: string) => {
    const its = at.current
    const old = its?.key === key && its.list !== its.had.list ? its.had.box : null
    return drawn().find((one) => one.dataset['key'] === key && !old?.contains(one))
  }
  /** Scrolls to it, or near it. It may take a few times until it is drawn. */
  const bring = (key: string): boolean => {
    const list = listOf(now.current, key)
    const its = find(key)
    if (its) its.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    else if (list) scrollNear(key, list.keys, drawn())
    return list !== undefined
  }
  const line: Anchor = {
    get current() {
      return at.current ? (find(at.current.key) ?? null) : null
    },
    bring: () => at.current !== null && bring(at.current.key),
  }

  /** Gives the focus to the first of these that shows, as soon as it is drawn. */
  const give = (keys: readonly string[]) => {
    cancelAnimationFrame(frame.current)
    wanted.current = keys
    let tries = 0
    const look = () => {
      const has = document.activeElement
      // Somebody went somewhere else meanwhile.
      if (has && has !== document.body && has.tagName !== 'MAIN') {
        wanted.current = null
        return
      }
      const key = keys.find((one) => listOf(now.current, one))
      const line = key === undefined ? undefined : find(key)
      if (line) {
        wanted.current = null
        line.focus()
        line.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      } else if (++tries > TRIES) {
        wanted.current = null
        document.querySelector('main')?.focus()
      } else {
        // The list needs a picture or two until it knows how high its lines are.
        if (key !== undefined && tries % 3 === 2) bring(key)
        frame.current = requestAnimationFrame(look)
      }
    }
    look()
  }

  /** Away from what has the focus now, before React Aria gives it to the neighbor. VoiceOver
      would read that one out, too. */
  const takeTo = (keys: readonly string[]) => {
    wanted.current = keys
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    give(keys)
  }
  /** The focus isn't on the line any more, and nobody took it away: the element of the line
      went, or it shows another line now. */
  const isLost = () => {
    const [line, has] = [at.current, document.activeElement]
    if (!line?.hasFocus || lineOf(has) === line.key) return false
    return has === null || has === document.body || around.current?.contains(has) === true
  }
  const giveAgain = () => {
    if (at.current) takeTo([at.current.key, ...at.current.next])
  }
  /** Far away in the same list it is drawn anew as well, and that comes a picture later. */
  const watch = (left: number) => {
    if (isLost()) giveAgain()
    else if (left > 0) frame.current = requestAnimationFrame(() => { watch(left - 1) })
  }

  const onFocus = useEffectEvent(({ target }: FocusEvent) => {
    const [line, key] = [at.current, lineOf(target as Element)]
    // The same element, and another line in it: that was React Aria, and nobody else.
    if (line?.hasFocus && line.had.one === target && line.key !== key) {
      queueMicrotask(giveAgain)
      return
    }
    const list = key === null ? undefined : listOf(shown, key)
    if (key !== null && list) {
      const had = { list: list.id, box: (target as Element).closest('[role=grid]'), one: target }
      at.current = { key, list: list.id, next: after(shown, key), hasFocus: true, had }
    } else if (line) {
      line.hasFocus = false
    }
  })
  const onBlur = useEffectEvent(({ target, relatedTarget }: FocusEvent) => {
    const line = at.current
    if (!line || wanted.current) return
    if (relatedTarget instanceof Element) {
      // What hangs on the line has the focus now. That is still work on this line.
      line.hasFocus = relatedTarget.closest('.pop') !== null
      return
    }
    // Nothing has it. Either the line is going right now, or somebody pressed on an empty
    // place, and then it isn't called back.
    queueMicrotask(() => {
      if ((target as Element).isConnected && lineOf(target as Element) === line.key) line.hasFocus = false
    })
  })
  useEffect(() => {
    const box = around.current
    box?.addEventListener('focusin', onFocus)
    box?.addEventListener('focusout', onBlur)
    return () => {
      box?.removeEventListener('focusin', onFocus)
      box?.removeEventListener('focusout', onBlur)
    }
  }, [around])

  const onShown = useEffectEvent(() => {
    now.current = shown
    const line = at.current
    const list = line ? listOf(shown, line.key) : undefined
    if (line && list) at.current = { ...line, list: list.id, next: after(shown, line.key) }
    if (wanted.current) {
      give(wanted.current)
      return
    }
    if (!line) return
    const isElsewhere = list?.id !== line.list
    if (!line.hasFocus) return
    if (!list && !isOwn(line.key)) restKeys()
    // What hangs on it closes by itself, and asks `returnTo`.
    const has = document.activeElement
    if (has !== document.body && !around.current?.contains(has)) return
    if (isElsewhere) giveAgain()
    else watch(WATCH)
  })
  // Before anything else can take the focus, or a key is pressed.
  useLayoutEffect(() => {
    onShown()
    return () => {
      cancelAnimationFrame(frame.current)
    }
  }, [shown])

  const returnTo = (): HTMLElement | null => {
    const line = at.current
    if (!line) return null
    const keys = [line.key, ...line.next]
    const first = keys.find((key) => listOf(now.current, key))
    const its = first === undefined ? undefined : find(first)
    // A list of React Aria doesn't let the focus come back to a line that it is told. It
    // gives it to the one that had it last in that list, or to none. So this does it.
    if (its) its.focus()
    // It isn't drawn yet, or it is far down. The page itself has the focus until then.
    else give(keys)
    return its ?? null
  }
  return {
    line,
    returnTo,
    /** For something of the screen that goes, and has the focus: it goes back to the line. To
        call while it is still there. `other` is for when nobody has been on a line yet. */
    focusBack: (other?: () => void) => {
      queueMicrotask(at.current ? returnTo : (other ?? returnTo))
    },
    /** For what somebody does here that leads to a line. It can also come only by that. */
    focusOn: (key: string) => {
      takeTo([key])
    },
  }
}

function listOf(shown: readonly ShownLines[], key: string): ShownLines | undefined {
  return shown.find(({ keys }) => keys.includes(key))
}

/** Which lines come after this one if it goes: those below it, those above it, and then what
    the other lists have. */
function after(shown: readonly ShownLines[], key: string): string[] {
  const mine = listOf(shown, key)
  if (!mine) return []
  const i = mine.keys.indexOf(key)
  return [...mine.keys.slice(i + 1), ...mine.keys.slice(0, i).reverse(), ...shown.flatMap((list) => (list === mine ? [] : list.keys))]
}

/** Scrolls the list to about where the line must be, going by those that are drawn. After a
    few times it is there. */
function scrollNear(key: string, keys: readonly string[], drawn: readonly HTMLElement[]) {
  const to = keys.indexOf(key)
  const mine = drawn.flatMap((one) => {
    const i = keys.indexOf(one.dataset['key'] ?? '')
    return i < 0 ? [] : [{ one, i, box: one.getBoundingClientRect() }]
  })
  const [nearest] = [...mine].sort((a, b) => Math.abs(a.i - to) - Math.abs(b.i - to))
  const scroller = nearest?.one.closest('[role=grid]')
  if (!nearest || !scroller) return
  const height = mine.reduce((sum, { box }) => sum + box.height, 0) / mine.length
  const view = scroller.getBoundingClientRect()
  scroller.scrollTop += nearest.box.top - view.top + (to - nearest.i) * height - view.height / 2
}
