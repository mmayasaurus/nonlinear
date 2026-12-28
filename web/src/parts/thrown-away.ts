import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Draft, Drafting } from './drafts.ts'
import { toast } from './toast.tsx'

interface Throwing extends Pick<Drafting, 'drafts' | 'throwAway'> {
  /** Writes a text back. `from`: what stood in its place when it was written, for whoever
      keeps that. */
  write: (name: string, text: string, from: string) => void
  /** What goes between two texts that come back to one place. Usually an empty line. A title
      is one line, so a space goes there. */
  between?: (name: string) => string
}

/** What was thrown away since the message about it came up, and what takes that message away. */
interface Thrown {
  texts: readonly { name: string; draft: Draft }[]
  close?: () => void
}

/** Throws a draft away, by its name, and says so with one Undo. Once for each page, however
    many buttons throw something away there: a page that has buttons of its own for that gives
    this to its `YouWereWriting` too, as `drop`.

    These words are nowhere else. So all that is thrown away while the message is there is one
    message with one Undo, and nothing pushes it out. Several messages would cover the page,
    and push each other out. The Undo never writes over newer words: both stay. */
export function useThrowAway(writing: Throwing): (name: string) => void {
  /** The drafts as they are when the Undo is pressed, which is later than when it was drawn. */
  const now = useRef(writing)
  useLayoutEffect(() => {
    now.current = writing
  })
  const thrown = useRef<Thrown>({ texts: [] })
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
    // the oldest words first, and each name is written once: a second writing wouldn't see
    // the first one.
    const { drafts, write, between } = now.current
    for (const name of new Set(texts.map((one) => one.name))) {
      const [first, ...others] = texts.filter((one) => one.name === name).map(({ draft }) => draft)
      if (!first) continue
      const since = drafts[name]?.text ?? ''
      const all = [first, ...others].map(({ text }) => text)
      write(name, [...all, ...(since.trim() === '' ? [] : [since])].join(between?.(name) ?? '\n\n'), first.from)
    }
  }
  const [drop] = useState(() => (name: string) => {
    const draft = now.current.drafts[name]
    now.current.throwAway(name)
    if (!draft || draft.text.trim() === '') return
    const { texts: before, close } = thrown.current
    const texts = [...before, { name, draft }]
    const mine: Thrown = { texts }
    // Before the old message goes, which would begin anew otherwise.
    thrown.current = mine
    close?.()
    mine.close = toast({
      text: texts.length === 1 ? 'Your words were thrown away' : `${String(texts.length)} texts were thrown away`,
      action: {
        name: 'Undo that',
        icon: 'undo',
        onPress: () => {
          undo(texts)
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (thrown.current === mine) thrown.current = { texts: [] }
      },
    })
  })
  return drop
}
