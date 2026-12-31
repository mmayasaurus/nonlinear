import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Draft, Drafting } from './drafts.ts'
import { toast } from './toast.tsx'

export interface Throwing extends Pick<Drafting, 'drafts' | 'throwAway'> {
  /** Writes a text back. `from`: what stood in its place when it was written, for whoever
      keeps that. */
  write: (name: string, text: string, from: string) => void
  /** What goes between two texts that come back to one place. Usually an empty line. A title
      is one line, so a space goes there. */
  between?: (name: string) => string
  /** Whether what stands there was sent, and has no answer yet. Then what comes back goes after
      it, like anything that is written on meanwhile: only the words that were sent go out of
      the field once they are saved, and they have to stand at its beginning for that. */
  isOnItsWay?: (name: string) => boolean
  /** For a name that holds one thing only, such as a new line of a list: the name that a text
      of it comes back to, which is a free one. `taken`: names that others came back to in the
      same Undo. `null`: texts of this name go together, with `between`. */
  placeAgain?: (name: string, taken: readonly string[]) => string | null
  /** Called right before the first throw-away of a new Undo, so a caller that keeps extra data for
      the active Undo can drop anything left from an earlier one that has gone. */
  onBegin?: () => void
}

/** What was thrown away since the message about it came up, and what takes that message away. */
interface Thrown {
  texts: readonly { name: string; draft: Draft }[]
  count: number
  close?: () => void
}

/** Throws a draft away, by its name or all the names of one form, with one Undo. Once for each page, however
    many buttons throw something away there: a page that has buttons of its own for that gives
    this to its `YouWereWriting` too, as `drop`.

    These words are nowhere else. So all that is thrown away while the message is there is one
    message with one Undo, and nothing pushes it out. Several messages would cover the page,
    and push each other out. The Undo never writes over newer words: both stay, together or,
    with `placeAgain`, each at a place of its own. */
export function useThrowAway(writing: Throwing): (names: string | readonly string[]) => void {
  /** The drafts as they are when the Undo is pressed, which is later than when it was drawn. */
  const now = useRef(writing)
  useLayoutEffect(() => {
    now.current = writing
  })
  const thrown = useRef<Thrown>({ texts: [], count: 0 })
  // The Undo goes with the page. From somewhere else nobody can see what it would write over:
  // the drafts as this page saw them last may be old by then.
  useEffect(() => {
    const last = thrown
    return () => {
      last.current.close?.()
    }
  }, [])
  const undo = (texts: Thrown['texts']) => {
    // A name comes back: a question that is open again has the name it had. So several of
    // these texts can have one name, and something may stand under it by now. All of it stays,
    // the oldest words first, unless newer ones are on their way. Each name is written once: a
    // second writing wouldn't see the first one.
    const { drafts, write, between, isOnItsWay, placeAgain } = now.current
    const taken: string[] = []
    const together: typeof texts[number][] = []
    for (const one of texts) {
      const place = placeAgain?.(one.name, taken) ?? null
      if (place === null) together.push(one)
      else {
        taken.push(place)
        write(place, one.draft.text, one.draft.from)
      }
    }
    for (const name of new Set(together.map((one) => one.name))) {
      const [first, ...others] = together.filter((one) => one.name === name).map(({ draft }) => draft)
      if (!first) continue
      const stands = drafts[name]
      const isGoing = isOnItsWay?.(name) ?? false
      // A field that says again what stood there before has no newer words. While another text
      // is on its way it has: that takes the other one back.
      const isNewer = stands && stands.text.trim() !== '' && (isGoing || stands.text.trim() !== stands.from.trim())
      const since = isNewer ? [stands.text] : []
      const old = [first, ...others].map(({ text }) => text)
      const all = (isGoing ? [...since, ...old] : [...old, ...since]).filter((text) => text.trim() !== '')
      write(name, all.join(between?.(name) ?? '\n\n'), first.from)
    }
  }
  const [drop] = useState(() => (names: string | readonly string[]) => {
    const { texts: before, count, close } = thrown.current
    if (count === 0) now.current.onBegin?.()
    const texts = [...before]
    for (const name of typeof names === 'string' ? [names] : names) {
      const draft = now.current.drafts[name]
      now.current.throwAway(name)
      // A field that was emptied is a change too. Only one that never had anything has nothing to give back.
      if (draft && (draft.text.trim() !== '' || draft.from.trim() !== '')) texts.push({ name, draft })
    }
    if (texts.length === before.length) return
    const mine: Thrown = { texts, count: count + 1 }
    // Before the old message goes, which would begin anew otherwise.
    thrown.current = mine
    close?.()
    mine.close = toast({
      text: mine.count === 1 ? 'Draft discarded' : `Discarded ${String(mine.count)} drafts`,
      action: {
        name: 'Undo',
        icon: 'undo',
        onPress: () => {
          undo(texts)
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (thrown.current === mine) thrown.current = { texts: [], count: 0 }
      },
    })
  })
  return drop
}
