import { activeMain } from './panes/active.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefCallback, type RefObject } from 'react'
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { hasLeftPage, isWrittenIn, keepBack, lineOf, MOVES, PAUSE, restKeys, type Anchor } from './hanging.ts'
import { afterPress, isPressing as isHoldingDown, wasPressedOn } from './press.ts'
import { scrollerOf, watchScrolling } from './scrolled.ts'
import { changedByOthers, isUnseen, type Came, type Change, type ShownLines } from './seen.ts'

export type { ShownLines }

interface LinesProps {
  /** What stands around the lists. */
  around: RefObject<HTMLElement | null>
  /** All lists, and only what can be seen in them: nothing that is folded or filtered away.
      Whether it has to be scrolled to doesn't matter. */
  shown: readonly ShownLines[]
  /** Whether whoever sits here took this line away, and not an agent. */
  isOwn: (key: string) => boolean
  /** Which part of a line takes the focus that comes back to it: in a table the cell of the
      column that somebody is in. Without it, the cell in the column that had the focus,
      or where there are no columns the line itself. */
  takes?: ((line: HTMLElement) => HTMLElement) | undefined
  /** The other lists of this one, by their ids, the nearest first: for the focus, if a line goes
      and none is left in its list. What came into that list in the same moment comes before them. Without it they come in the order in which they stand. */
  nearest?: (list: string) => readonly string[]
}

/** So many pictures long it looks for a line that isn't drawn yet. */
const TRIES = 40
/** After so many a list knows how high all lines are that it has just drawn. */
const SETTLES = 4
/** Keys that are no part of a word or of a way through a list: a lost one of these makes
    nothing rest. */
const ALONE = ['Escape', 'Tab', 'Shift', 'Meta', 'Control', 'Alt', 'CapsLock']
/** What hangs on a line: a menu, a small window, a question. */
const HANGS = '.pop, [role=dialog], [role=alertdialog]'
/** What React Aria calls a list whose lines have parts, a tree of such lines, and a plain list. */
const LIST = '[role=grid], [role=treegrid], [role=listbox]'
/** Nothing has the focus, or only the page as a whole. */
function isNowhere(): boolean {
  const has = document.activeElement
  return !has || has === document.body || has.tagName === 'MAIN'
}

/** The list itself has the focus, and none of its lines. */
export const isWholeList = (at: EventTarget | null) => at instanceof Element && at.getAttribute('role') === 'listbox'

/** For every list of React Aria that stands on a page: `<GridList {...lettersAreShortcuts}>`. A
    letter without ⌘ is a shortcut of the window, such as C for a new issue. By itself such a list
    goes to the next line that begins with that letter, and nobody else hears the key. A `ListBox`
    takes this too, but its types and its documentation don't say so: `tests/letters.spec.ts`
    finds out if it stops. In what hangs on the page, a menu for example, letters are the list's
    own, because no shortcut counts there. */
export const lettersAreShortcuts = { disallowTypeAhead: true } as const

/** In an autocomplete the field keeps the focus. React Aria sends a focus event to the
    marked line too. `list` names the search by its words and filters, and `keys` are the lines
    that it shows now. `isAnswered`: they are what was found for these words, and not only what
    is left of the search before.

    The rule is that of `useLines`: Enter waits if the mark came to a line right after somebody
    else changed the lines, whether by an arrow or by itself. What changes later doesn't
    matter here, because the mark stays on its line. If that goes, the mark comes anew. And the
    first answer to one's own words is no change by somebody else.

    A search that isn't one of React Aria and marks its lines itself calls `cameTo` with each line that
    a key leads to, and with `null` once there is no mark. */
export function useVirtualLines(list: string, keys: readonly string[], isAnswered: boolean) {
  const marked = useRef<Came | null>(null)
  const shown = useRef({ list, keys, isAnswered })
  /** When the lines of this search changed, wherever the mark was then. */
  const changes = useRef<Change[]>([])
  const look = () => {
    const before = shown.current
    if (before.keys === keys && before.list === list) return
    shown.current = { list, keys, isAnswered }
    // Other words are another search, and whoever typed them knows that.
    if (before.list !== list) changes.current = []
    else if (before.isAnswered && changedByOthers([{ id: list, keys: before.keys }], [{ id: list, keys }], () => false).length > 0) {
      const at = performance.now()
      changes.current = [...changes.current.filter((one) => at - one.at < 2 * PAUSE), { at, lists: [list] }]
    }
  }
  useLayoutEffect(look)
  const comeTo = (key: string) => {
    // The mark can move before the effect above has run.
    look()
    if (!keys.includes(key)) return
    const before = marked.current
    if (before?.key === key && before.to === list) return
    const at = performance.now()
    // The old line went away, so the mark passed to its neighbor by itself.
    if (before?.to === list && !keys.includes(before.key)) changes.current.push({ at, lists: [list] })
    marked.current = { key, at, from: before?.to ?? null, to: list }
  }
  return {
    cameTo: (key: string | null) => {
      if (key === null) marked.current = null
      else comeTo(key)
    },
    onFocusCapture: ({ target }: ReactFocusEvent) => {
      const key = lineOf(target)
      if (key !== null) comeTo(key)
    },
    onKeyDownCapture: (event: ReactKeyboardEvent) => {
      const { target, nativeEvent } = event
      const line = marked.current
      if (nativeEvent.key !== 'Enter' || line?.to !== list) return
      const inField = target instanceof HTMLInputElement && (target.type === 'search' || target.getAttribute('aria-autocomplete') === 'list')
      // Tab leads to the list as a whole, and there Enter means the marked line, too.
      if (!inField && !(target instanceof Element && (lineOf(target) === line.key || isWholeList(target)))) return
      const before = changes.current.filter(({ at }) => at <= line.at)
      if (!isUnseen(performance.now(), line, before, [list])) return
      keepBack(nativeEvent)
      // React made its own event of it before, and doesn't look again. Without this whoever goes
      // by React's one, and what lies further in, would still do what the key says.
      if (!nativeEvent.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
    },
  }
}

/** For the lists of a screen, one or several beside each other, whose lines agents move while
    somebody uses the keyboard in them. React Aria gives the focus to the neighbor when a line
    goes, also if it only went to another list, and the next key would change that neighbor.

    With this a line that goes to another list keeps the focus. If it goes for good, the next
    one gets it.

    And it holds back a key that does something on a line that nobody can have seen yet: one
    that the focus came to a moment ago, in whatever way, while somebody else changed the
    lists just before or since. `isUnseen` is that rule, and it is asked at one place, when a
    key is pressed.

    `line` and `returnTo` are for what hangs on the line that had the focus, as its `anchor`,
    and for the focus after it: that finds the line wherever it is by then, or the next one. */
export function useLines({ around, shown, isOwn, takes: given, nearest }: LinesProps) {
  /** The line that somebody works on, in which list it is, and what comes after it if it goes.
      `had` is where it had the focus: the element, and the list. */
  const at = useRef<{
    key: string
    list: string
    next: readonly string[]
    hasFocus: boolean
    had: { list: string; box: Element | null; one: EventTarget | null }
    /** It left its list while somebody may still have been working on it: what hangs on it
        had the focus, or the focus was on its way back from there. */
    hasLeft?: boolean
    /** Somebody else took it away while whoever worked on it was somewhere else on the screen. */
    isGone?: boolean
  } | null>(null)
  const now = useRef(shown)
  const frame = useRef(0)
  /** Where the focus is on its way to: the first of these that shows. */
  const wanted = useRef<readonly string[] | null>(null)
  /** What had the focus last. If that hung on something and is gone, the focus is on its
      way back. */
  const came = useRef<Element | null>(null)
  /** When the focus came to the line that has it now, and between which lists. It stays as
      it is while that line keeps the focus or gets it back: a card that an agent moves, or
      the way back from a menu. */
  const seen = useRef<Came | null>(null)
  /** Which lists somebody else changed in the last moments, and when. */
  const changes = useRef<Change[]>([])
  /** Somebody holds the pointer down. A line that gets the focus by that was seen. */
  const isPressing = useRef(false)
  /** Tab was the last key, and it was pressed on a line. */
  const isLeaving = useRef(false)
  /** This gives the focus itself right now. Nobody went to that line. */
  const isGiving = useRef(false)
  /** Whether somebody has scrolled away from the line that has the focus, or had it last. */
  const [scrolling] = useState(watchScrolling)

  const drawn = () => [...(around.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])]
  /** The list that a line has left draws it for a moment longer. That one isn't meant. */
  const find = (key: string) => {
    const its = at.current
    const old = its?.key === key && its.list !== its.had.list ? its.had.box : null
    return drawn().find((one) => one.dataset['key'] === key && !old?.contains(one))
  }
  /** Scrolls to it, or near it. It may take a few times until it is drawn. */
  const bring = (key: string) => {
    const its = find(key)
    if (its) takes(its).scrollIntoView({ block: 'nearest', inline: 'nearest' })
    else {
      const list = listOf(now.current, key)
      scrollNear(key, list?.keys ?? [], drawn())
      // Its whole list can be too far away to be drawn.
      if (list) around.current?.querySelector(`[data-column="${CSS.escape(list.id)}"][data-far]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    scrolling.note()
  }
  const line: Anchor = {
    get current() {
      return at.current ? (find(at.current.key) ?? null) : null
    },
    bring: () => {
      const key = at.current?.key
      if (key === undefined || !listOf(now.current, key)) return false
      // Nothing moves under a press. It comes after that, if it is still about this line.
      if (isHoldingDown()) afterPress(around, () => { if (at.current?.key === key) line.bring?.() })
      else bring(key)
      return true
    },
  }

  /** Nothing may scroll by itself: somebody has scrolled away, or holds something down. */
  const isStill = () => scrolling.isAway() || isHoldingDown()
  /** Gives the focus. The browser would scroll there by itself, too. */
  const focusOnly = (one: HTMLElement) => {
    isGiving.current = true
    one.focus({ preventScroll: isStill() })
    isGiving.current = false
  }
  /** What the list says, or in a table the cell of the row in the same column as before. */
  const takes = (one: HTMLElement) => {
    if (given) return given(one)
    const column = at.current?.had.one instanceof Element ? at.current.had.one.closest<HTMLElement>('[data-column-index]')?.dataset['columnIndex'] : undefined
    return column === undefined ? one : ([...one.querySelectorAll<HTMLElement>('[data-column-index]')].find((cell) => cell.dataset['columnIndex'] === column) ?? one)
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
      scrolling.look()
      if (!around.current || !isNowhere()) {
        // The list went away, or somebody went somewhere else meanwhile.
        leave()
        return
      }
      const key = keys.find((one) => listOf(now.current, one))
      const line = key === undefined ? undefined : find(key)
      if (line) {
        wanted.current = null
        // Before the note of the old element goes: that says in which column somebody is.
        const target = takes(line)
        // It can be the element that had the focus before, with another line in it by now. This
        // time that line is meant. Or `onFocus` would give it back here, and the page would go
        // round like that for good.
        if (at.current && at.current.key !== key) at.current.had.one = null
        focusOnly(target)
        if (!isStill()) target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        else if (key !== undefined && !scrolling.isAway()) afterPress(around, () => { if (at.current?.key === key) bring(key) })
        scrolling.note()
      } else if (key !== undefined && isHoldingDown() && !scrolling.isAway()) {
        // It has to be scrolled to, and that waits until nothing is held down any more.
        frame.current = requestAnimationFrame(look)
      } else if (++tries > TRIES || (tries > 3 && now.current.every((list) => list.keys.length === 0))) {
        // An empty list stays empty. A folded one that is just being opened has its lines by now.
        leave()
        const page = around.current.closest<HTMLElement>('main, [role=dialog], [role=alertdialog]') ?? activeMain()
        page?.focus({ preventScroll: true })
      } else {
        // The list needs a picture or two until it knows how high its lines are. Whoever has
        // scrolled away stays there: then the line has the focus only if it is drawn by itself.
        if (key !== undefined && tries % 3 === 2 && !scrolling.isAway()) bring(key)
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
  /** As long as the line is being kept in sight: whether to scroll to it. */
  const settling = useRef<(() => boolean) | null>(null)
  const letGo = () => {
    cancelAnimationFrame(sight.current)
    settling.current = null
    afterPress(sight, undefined)
  }
  /** Keeps the line in sight that has the focus. The list scrolls to where it must be by a
      guess, and lines that turn out to be higher push it out again. Whoever scrolls away
      meanwhile isn't taken back, and nothing moves while something is held down: then this
      looks again after that. */
  const stayInSight = (isMeant: () => boolean = () => true) => {
    letGo()
    settling.current = isMeant
    let left = SETTLES
    const look = () => {
      const isByHand = scrolling.look() || scrolling.isMoving()
      if (isByHand && scrolling.isOut()) scrolling.goAway()
      if (!at.current || lineOf(document.activeElement) !== at.current.key || isByHand || scrolling.isAway()) {
        settling.current = null
      } else if (isHoldingDown()) {
        afterPress(sight, () => { stayInSight(isMeant) })
      } else {
        if (isMeant()) bring(at.current.key)
        else scrolling.note()
        if (--left > 0) sight.current = requestAnimationFrame(look)
        else settling.current = null
      }
    }
    sight.current = requestAnimationFrame(look)
  }

  const onFocus = useEffectEvent(({ target, relatedTarget }: Pick<FocusEvent, 'target' | 'relatedTarget'>) => {
    const [line, key] = [at.current, lineOf(target as Element)]
    const isSameElement = line?.hasFocus === true && line.had.one === target && line.key !== key
    // An arrow led there, and React Aria took the element of the line before for it. Only the
    // line that it means itself has this `tabindex`. If the line before has left its list, React
    // Aria means the neighbor by itself, and nobody went there.
    const isLed = isSameElement && (target as HTMLElement).tabIndex === 0 && listOf(shown, line.key)?.id === line.list
    // A list that Tab leaves as a whole is left by way of the last thing in it that Tab stops
    // at: React Aria puts the focus there for a moment, and the browser goes on from there.
    // That is a button in some other line, and nobody went to that line.
    if (isLeaving.current && key !== line?.key && (target as Element).closest('[data-key]') !== target) return
    // The same element, and another line in it: that was React Aria, and nobody else. It
    // happens when the line goes far away in its own list, and isn't drawn any more.
    if (isSameElement && !isLed) {
      queueMicrotask(giveAgain)
      return
    }
    // The list that a line has left draws it for a moment longer, and the focus that comes
    // back can land on that element. It goes at the next picture, and its list would hand
    // the focus to the neighbor then. So the line gets the focus where it is now.
    if (line && line.key === key && line.list !== line.had.list && line.had.box?.contains(target as Node)) {
      queueMicrotask(giveAgain)
      return
    }
    const list = key === null ? undefined : listOf(shown, key)
    if (key !== null && list) {
      if (line?.hasLeft && line.key !== key) {
        // It comes to another line than the one that somebody worked on, and they didn't go
        // there. If that one only went to another list, it gets the focus where it is now.
        // The note stays until it has it: in a long list it isn't drawn at once, and the
        // list that it left can hand the focus on once more meanwhile.
        if (listOf(shown, line.key)) {
          queueMicrotask(giveAgain)
          return
        }
        // If it was taken away, the focus stays.
        line.hasLeft = false
      }
      // If the list itself handed focus to a neighbor before `onShown` ran because the line went
      // away by somebody else's hand, rest the keys at once.
      if (line?.hasFocus && line.key !== key && !listOf(shown, line.key) && !isOwn(line.key)) restKeys()
      // It comes to another line than the one that had it, from a line or from outside.
      if (seen.current?.key !== key) {
        const left = relatedTarget instanceof Element && around.current?.contains(relatedTarget) ? lineOf(relatedTarget) : null
        const from = isLed ? line.list : left === null ? undefined : listOf(shown, left)?.id
        seen.current = { key, at: isPressing.current ? -Infinity : performance.now(), from: from ?? null, to: list.id }
        // The line that somebody left went while they were in a search, a bar or a menu. They
        // can't have seen that, however long ago it was. So for them it goes now.
        if (line?.isGone) changes.current.push({ at: performance.now(), lists: [line.list] })
      }
      scrolling.look()
      const isAway = scrolling.isAway()
      const box = (target as Element).closest(LIST)
      // A line can have left already, and its old list still draws it. That box stays the one of the
      // old list: a line that comes right back would be looked for everywhere but there.
      const had = { list: box !== null && box === line?.had.box ? line.had.list : list.id, box, one: target }
      at.current = { key, list: list.id, next: after(shown, key, nearest), hasFocus: true, had }
      // React puts the lines into their order, and the one with the focus loses it by that and has
      // it back in the same moment. Nobody went there, and whoever is scrolling away goes on.
      if (line?.hasFocus && line.key === key && line.had.one === target) return
      const its = (target as Element).closest('[data-key]')
      // Whoever goes to another line or cell, or presses this one, sees it. If only the focus comes back,
      // whoever had scrolled away stays there.
      const isWithin = relatedTarget instanceof Element && relatedTarget !== target && lineOf(relatedTarget) === key
      const isBack = isGiving.current || (line?.key === key && !isWithin)
      if (its) scrolling.on(its)
      if (!isAway || !isBack || !scrolling.isOut()) scrolling.begin()
      if (isAway && isBack) {
        // React Aria scrolls to a line that the focus comes back to, right after this.
        queueMicrotask(scrolling.hold())
        return
      }
      // A line that was pressed stays where it is, also if its list cuts it. But the focus can also
      // come back from a menu to a line that an agent has moved far away meanwhile.
      stayInSight(() => its?.hasAttribute('data-focus-visible') === true || scrolling.isOut())
    } else if (line) {
      line.hasFocus = false
    }
  })
  /** React Aria draws another line in the element that has the focus. The browser tells nobody of
      that, and this would go on with the line before. */
  const onOtherLine = useEffectEvent(() => {
    const has = document.activeElement
    if (has && at.current?.hasFocus && at.current.had.one === has && lineOf(has) !== at.current.key) onFocus({ target: has, relatedTarget: null })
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
    // The hand moves something: what this wanted to scroll there doesn't count any more.
    const onHand = (event: Event) => {
      if (!scrolling.isAbout(event)) return
      letGo()
      scrolling.byHand()
    }
    const onScroll = (event: Event) => {
      if (!scrolling.isIn(event.target)) return
      // While the focus is on its way, no line shows, and `give` looks by itself.
      if (wanted.current) return
      scrolling.onScroll()
    }
    const lines = new MutationObserver(onOtherLine)
    if (box) lines.observe(box, { subtree: true, attributeFilter: ['data-key'] })
    box?.addEventListener('focusin', onFocus)
    box?.addEventListener('focusout', onBlur)
    for (const kind of ['wheel', 'touchmove']) box?.addEventListener(kind, onHand, { passive: true })
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    // While the focus is on its way, nothing has it, and a key is lost: on its way to a
    // line, or back from a menu that somebody has just closed, which takes a picture or two.
    // What comes after that key was meant to follow it: the rest of a word, or Enter after an
    // arrow. So all of it is lost. Keys with ⌘ are no part of this, as for all keys that
    // rest, and neither are Esc, Tab and keys that are only held: nothing follows from
    // them. When nothing has the focus for another reason, as after the page opens, a key
    // is for the whole window, and nothing rests.
    const onKey = (event: KeyboardEvent) => {
      const { key, metaKey, ctrlKey, altKey } = event
      // A press can end without telling, as with a menu of the system. A key ends it for sure.
      isPressing.current = false
      const isBack = came.current !== null && !came.current.isConnected && came.current.closest(HANGS) !== null
      if ((wanted.current || isBack) && isNowhere() && !metaKey && !ctrlKey && !ALONE.includes(key)) restKeys()
      // The one place where a key on a line is held back because nobody can have seen that
      // line yet.
      const has = box?.contains(document.activeElement) ? lineOf(document.activeElement) : null
      const list = has === null ? undefined : listOf(now.current, has)
      isLeaving.current = key === 'Tab' && !event.shiftKey && has !== null
      if (has === null || !list) return
      // A key that only leads along the lines goes through there too, and the pause begins
      // again with it. So a run of arrows without a pause stays one run.
      if (isUnseen(performance.now(), seen.current, changes.current, now.current.map(({ id }) => id))) keepBack(event)
      // Such a key means the line that stands where it leads. So with it the focus comes
      // anew, also if it leads nowhere now and the same line keeps it. Inside a text input the
      // arrows move the caret, not the row.
      if (MOVES.includes(key) && !metaKey && !ctrlKey && !altKey && !isWrittenIn(document.activeElement, key)) {
        seen.current = { key: has, at: performance.now(), from: list.id, to: list.id }
      }
    }
    window.addEventListener('keydown', onKey, true)
    // The note that a line left its list is only for the way back. Whoever presses something,
    // or has the focus on something else by now, went there by themselves, and isn't taken
    // back to a line.
    const forget = () => {
      if (at.current) at.current.hasLeft = false
    }
    const onPress = ({ type }: PointerEvent) => {
      isPressing.current = type === 'pointerdown'
      if (isPressing.current) forget()
    }
    const onElsewhere = ({ target }: FocusEvent) => {
      if (!(target instanceof Element)) return
      came.current = target
      if (!target.closest(`[data-key], ${HANGS}`)) forget()
    }
    for (const press of ['pointerdown', 'pointerup', 'pointercancel'] as const) window.addEventListener(press, onPress, true)
    window.addEventListener('focusin', onElsewhere, true)
    return () => {
      for (const press of ['pointerdown', 'pointerup', 'pointercancel'] as const) window.removeEventListener(press, onPress, true)
      window.removeEventListener('focusin', onElsewhere, true)
      box?.removeEventListener('focusin', onFocus)
      box?.removeEventListener('focusout', onBlur)
      for (const kind of ['wheel', 'touchmove']) box?.removeEventListener(kind, onHand)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('keydown', onKey, true)
      lines.disconnect()
      letGo()
      scrolling.end()
      afterPress(around, undefined)
    }
  }, [around, scrolling])

  const onShown = useEffectEvent(() => {
    // The browser hasn't said it yet if they have scrolled in this very moment.
    scrolling.look()
    // Agents can work for hours beside somebody who presses no key, so what is old goes here.
    // A change counts for a pause before the focus comes, and that counts for a pause.
    changes.current = changes.current.filter(({ at }) => performance.now() - at < 2 * PAUSE)
    const lists = changedByOthers(now.current, shown, isOwn)
    if (lists.length > 0) changes.current.push({ at: performance.now(), lists })
    now.current = shown
    scrolling.changed()
    const line = at.current
    const list = line ? listOf(shown, line.key) : undefined
    // Somebody may still be working on it without it having the focus: in a menu that hangs
    // on it, or they have just closed that one. The focus comes back to a line then, and
    // nobody may be asked to which: a list of React Aria takes the focus that comes back for
    // the line that had it last, and hands it to the next one by itself if that line has left
    // the list meanwhile. So it is noted here that it left, and `onFocus` looks at that.
    // Where a screen says what is near, a line that came in the same list in the same moment is the
    // nearest: the one issue that is left when "4 more" goes.
    if (line && !list && nearest) {
      const its = shown.find(({ id }) => id === line.list)?.keys ?? []
      const left = line.next.filter((key) => its.includes(key))
      line.next = [...left, ...its.filter((key) => !left.includes(key)), ...line.next.filter((key) => !its.includes(key))]
    }
    const isMeant = line !== null && !line.hasFocus && (isNowhere() || document.activeElement?.closest(HANGS) != null)
    if (line && list) {
      at.current = { ...line, list: list.id, next: after(shown, line.key, nearest), hasLeft: line.hasLeft === true || (isMeant && list.id !== line.list), isGone: false }
    }
    if (line && !list && !isOwn(line.key)) {
      // Nobody pressed anything for that. What is typed in this moment was for the line that
      // went, wherever the focus is by the next key: on the neighbor, or in a field.
      if (line.hasFocus) restKeys()
      else line.isGone = true
      if (!line.hasFocus && isMeant) line.hasLeft = true
    }
    if (wanted.current) {
      give(wanted.current)
      return
    }
    if (line?.hasFocus && list?.id === line.list) {
      // It stays the same element, but others can have pushed it out of sight. If the focus has come
      // to it only now, all of it has to show.
      if (lists.length > 0 && !scrolling.isAway()) stayInSight(settling.current ?? scrolling.isOut)
      return
    }
    if (!line?.hasFocus) return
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
    scrolling.look()
    const keys = [line.key, ...line.next]
    const first = keys.find((key) => listOf(now.current, key))
    const its = first === undefined ? undefined : find(first)
    // A list of React Aria doesn't let the focus come back to a line that it is told. It
    // gives it to the one that had it last in that list, or to none. So this does it.
    const to = its && takes(its)
    if (to) focusOnly(to)
    // It isn't drawn yet, or it is far down. The page itself has the focus until then.
    else give(keys)
    return to ?? null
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
    /** For what somebody does here that leads to a line. It can also come only by that.
        It is meant as the line that stands there, as the first hit of a search is. So the
        focus comes anew, also to the line that had it last. */
    focusOn: (key: string) => {
      seen.current = null
      scrolling.begin()
      takeTo([key])
    },
  }
}

function listOf(shown: readonly ShownLines[], key: string): ShownLines | undefined {
  return shown.find(({ keys }) => keys.includes(key))
}

/** Which lines come after this one if it goes: those below it, those above it, and then what
    the other lists have. */
function after(shown: readonly ShownLines[], key: string, nearest?: LinesProps['nearest']): string[] {
  const mine = listOf(shown, key)
  if (!mine) return []
  const i = mine.keys.indexOf(key)
  const others = nearest ? nearest(mine.id).flatMap((id) => shown.filter((list) => list.id === id)) : shown
  return [...mine.keys.slice(i + 1), ...mine.keys.slice(0, i).reverse(), ...others.flatMap((list) => (list === mine ? [] : list.keys))]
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
  const scroller = scrollerOf(nearest?.one)
  if (!nearest || !scroller) return
  const height = mine.reduce((sum, { box }) => sum + box.height, 0) / mine.length
  const view = scroller.getBoundingClientRect()
  scroller.scrollTop += nearest.box.top - view.top + (to - nearest.i) * height - view.height / 2
}

/** For a plain list, such as a `<ul>`, of which lines go while the focus is in one of them: a
    file that was stopped, an agent that came back, a draft that was thrown away. Without this
    the focus is nowhere then, and the next key does nothing or belongs to the page.

    The focus goes to the next line, else to the one before, else to the list, and never to a
    button in a line: Enter twice would press two of them. If the list goes with its last
    line, it is the page, or the dialog that the list stands in. If the line went because whoever
    sits here pressed something in it, that is all. If it went by itself, the keys rest.

    It gives back the `ref` for the list: `<ul ref={useNextLine()}>`. Each line says which one
    it is: `<li key={id} data-key={id}>`. `isOwn` is for a screen that knows better who took a
    line away. For lists of React Aria, and lines that go from one list to another, there is
    `useLines`. */
export function useNextLine(isOwn?: (key: string) => boolean): RefCallback<HTMLElement> {
  const given = useRef(isOwn)
  useLayoutEffect(() => {
    given.current = isOwn
  })
  const isMine = (key: string) => given.current?.(key) ?? wasPressedOn(key)
  // One and the same for as long as the list is there, or it would begin anew with each letter.
  const [watch] = useState(() => (box: HTMLElement | null) => {
    if (!box) return
    // The last way out. A list in a dialog has no page around it: there it is the dialog.
    const page = box.closest<HTMLElement>('main, [role=dialog], [role=alertdialog]')
    /** The line that somebody is in, and those that come after it if it goes. */
    let at: { key: string; next: readonly string[] } | null = null
    const scrolling = watchScrolling()
    /** This gives the focus itself right now. Nobody went to that line. */
    let isGiving = false
    const lines = () => [...box.querySelectorAll<HTMLElement>('[data-key]')].filter((one) => one.isConnected)
    const find = (key: string) => lines().find((one) => one.dataset['key'] === key)
    const look = () => {
      const has = document.activeElement
      const key = has && box.contains(has) ? lineOf(has) : null
      if (key === null) return
      const keys = lines().map((one) => one.dataset['key'] ?? '')
      const i = keys.indexOf(key)
      const isOther = at?.key !== key
      at = { key, next: [...keys.slice(i + 1), ...keys.slice(0, i).reverse()] }
      const its = find(key)
      if (its) scrolling.on(its)
      // Whoever had scrolled away is still away then.
      if (isOther && !isGiving) scrolling.begin()
      else scrolling.note()
    }
    const give = (to: HTMLElement | null | undefined) => {
      if (!to) return
      // A line isn't something to press. It only has the focus until the next key.
      if (to.tabIndex < 0 && !to.hasAttribute('tabindex')) to.tabIndex = -1
      // Whoever has scrolled away stays there, and nothing moves while something is held down.
      scrolling.look()
      const show = () => {
        if (document.activeElement === to && !scrolling.isAway() && !scrolling.isMoving()) to.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        scrolling.note()
      }
      isGiving = true
      to.focus({ preventScroll: true })
      isGiving = false
      if (isHoldingDown()) afterPress(box, show)
      else show()
    }
    const onScroll = ({ target }: Event) => { if (scrolling.isIn(target)) scrolling.onScroll() }
    const onFocusOut = ({ target, relatedTarget }: FocusEvent) => {
      if (relatedTarget instanceof Node) {
        if (!box.contains(relatedTarget)) at = null
        return
      }
      // Nothing has it. Either the line is going right now, or somebody is in another app,
      // and the line keeps it. Or somebody pressed on an empty place, and left.
      queueMicrotask(() => {
        if (target instanceof Element && target.isConnected && target !== document.activeElement) at = null
      })
    }
    // React Aria keeps some `focusout` to itself during a press, such as one on a button whose menu is
    // still fading. Without this the line would be remembered long after the focus has left it.
    // `<main>` can have it only for a moment, until the next line gets it here.
    const onElsewhere = ({ target }: FocusEvent) => {
      if (target instanceof Node && !box.contains(target) && !isNowhere()) at = null
    }
    const goOn = () => {
      if (!at) return
      scrolling.look()
      if (find(at.key)) {
        look()
        return
      }
      const { key, next } = at
      at = null
      if (!isNowhere()) return
      if (!isMine(key) && !hasLeftPage()) restKeys()
      give(next.map(find).find((one) => one !== undefined) ?? (box.isConnected ? box : page))
    }
    const changes = new MutationObserver(goOn)
    changes.observe(box, { childList: true, subtree: true })
    box.addEventListener('focusin', look)
    box.addEventListener('focusout', onFocusOut)
    window.addEventListener('focusin', onElsewhere, true)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      changes.disconnect()
      window.removeEventListener('scroll', onScroll, true)
      afterPress(box, undefined)
      scrolling.end()
      box.removeEventListener('focusin', look)
      box.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('focusin', onElsewhere, true)
      // The whole list goes, with its last line. It is still on the page at this moment.
      queueMicrotask(() => {
        if (!box.isConnected) goOn()
      })
    }
  })
  return watch
}
