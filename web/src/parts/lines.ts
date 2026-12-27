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
/** After so many a list knows how high all lines are that it has just drawn. */
const SETTLES = 4
/** What hangs on a line: a menu, a small window, a question. */
const HANGS = '.pop, [role=dialog], [role=alertdialog]'
/** Nothing has the focus, or only the page as a whole. */
function isNowhere(): boolean {
  const has = document.activeElement
  return !has || has === document.body || has.tagName === 'MAIN'
}
/** Keys that are pressed alone, or that the keys at rest let through. */
const ALONE = ['Escape', 'Tab', 'Shift', 'Meta', 'Control', 'Alt', 'CapsLock']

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
    /** Somebody else took it away while what hangs on it had the focus, or while the focus
        was on its way back from there. */
    isTaken?: boolean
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
    /** Nobody works on the line any more. What agents do with it doesn't matter then. Or
        somebody went to another line meanwhile, and works on that one. */
    const leave = () => {
      wanted.current = null
      if (at.current && lineOf(document.activeElement) !== at.current.key) at.current.hasFocus = false
    }
    const look = () => {
      if (!isNowhere()) {
        // Somebody went somewhere else meanwhile.
        leave()
        return
      }
      const key = keys.find((one) => listOf(now.current, one))
      const line = key === undefined ? undefined : find(key)
      if (line) {
        wanted.current = null
        line.focus()
        line.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      } else if (++tries > TRIES) {
        leave()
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
  const giveAgain = () => {
    if (at.current) takeTo([at.current.key, ...at.current.next])
  }
  const sight = useRef(0)
  /** Keeps the line in sight that has the focus. The list scrolls to where it must be by a
      guess, and lines that turn out to be higher push it out again. Whoever scrolls away
      meanwhile isn't taken back. */
  const stayInSight = (isMeant: () => boolean = () => true) => {
    cancelAnimationFrame(sight.current)
    let left = SETTLES
    const look = () => {
      if (at.current && lineOf(document.activeElement) === at.current.key && isMeant()) bring(at.current.key)
      if (--left > 0) sight.current = requestAnimationFrame(look)
    }
    sight.current = requestAnimationFrame(look)
  }

  const onFocus = useEffectEvent(({ target }: FocusEvent) => {
    const [line, key] = [at.current, lineOf(target as Element)]
    // The same element, and another line in it: that was React Aria, and nobody else. It
    // happens when the line goes far away in its own list, and isn't drawn any more.
    if (line?.hasFocus && line.had.one === target && line.key !== key) {
      queueMicrotask(giveAgain)
      return
    }
    const list = key === null ? undefined : listOf(shown, key)
    if (key !== null && list) {
      // It comes to another line than the one that somebody worked on, because that one was
      // taken away. What they type may still be for it.
      if (line?.isTaken && line.key !== key) restKeys()
      const had = { list: list.id, box: (target as Element).closest('[role=grid]'), one: target }
      at.current = { key, list: list.id, next: after(shown, key), hasFocus: true, had }
      // Nothing may move under the pointer while somebody presses.
      stayInSight(() => (target as Element).closest('[data-key]')?.hasAttribute('data-focus-visible') === true)
    } else if (line) {
      line.hasFocus = false
    }
  })
  const onBlur = useEffectEvent(({ target, relatedTarget }: FocusEvent) => {
    const line = at.current
    if (!line || wanted.current) return
    if (relatedTarget instanceof Element) {
      // Also if what hangs on the line has it now: that asks `returnTo` when it goes.
      line.hasFocus = false
      return
    }
    // Nothing has it. Either the line is going right now, or somebody is in another app, and
    // the line keeps it until they are back. Or somebody pressed on an empty place: then it
    // isn't called back.
    queueMicrotask(() => {
      const one = target as Element
      if (one.isConnected && one !== document.activeElement && lineOf(one) === line.key) line.hasFocus = false
    })
  })
  useEffect(() => {
    const box = around.current
    const letGo = () => {
      cancelAnimationFrame(sight.current)
    }
    box?.addEventListener('focusin', onFocus)
    box?.addEventListener('focusout', onBlur)
    box?.addEventListener('wheel', letGo, { passive: true })
    // While the focus is on its way, nothing has it, and a key is lost. What comes after that
    // key was meant to follow it: the rest of a word, or Enter after an arrow. So all of it
    // is lost. Esc, Tab and keys with ⌘ are no part of that, as for all keys that rest.
    const onKey = ({ key, metaKey, ctrlKey }: KeyboardEvent) => {
      if (wanted.current && isNowhere() && !metaKey && !ctrlKey && !ALONE.includes(key)) restKeys()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      box?.removeEventListener('focusin', onFocus)
      box?.removeEventListener('focusout', onBlur)
      box?.removeEventListener('wheel', letGo)
      window.removeEventListener('keydown', onKey, true)
      letGo()
    }
  }, [around])

  const onShown = useEffectEvent(() => {
    now.current = shown
    const line = at.current
    const list = line ? listOf(shown, line.key) : undefined
    if (line && list) at.current = { ...line, list: list.id, next: after(shown, line.key), isTaken: false }
    if (line && !list && !isOwn(line.key)) {
      if (line.hasFocus) restKeys()
      // Somebody may still be working on it: in a menu that hangs on it, or they have just
      // closed that one. The focus comes back to a line then, and nobody may be asked to
      // which: a list of React Aria takes the focus that comes back for the line that had it
      // last, and hands it to the next one by itself if that line has gone meanwhile.
      else if (isNowhere() || document.activeElement?.closest(HANGS)) line.isTaken = true
    }
    if (wanted.current) {
      give(wanted.current)
      return
    }
    if (!line?.hasFocus || list?.id === line.list) return
    // What hangs on it closes by itself, and asks `returnTo`.
    const has = document.activeElement
    if (has === document.body || around.current?.contains(has)) giveAgain()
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
    /** To call when what is around the lists takes some of their room. */
    stayInSight: () => {
      stayInSight()
    },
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
