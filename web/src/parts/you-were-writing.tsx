import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnyWords } from './any-words.tsx'
import { Button } from './button.tsx'
import type { Draft, Drafting } from './drafts.ts'
import { useGoesAway, type ReturnTo } from './hanging.ts'
import { useNextLine } from './lines.ts'
import { Words } from './long-words.tsx'
import { runsOf } from './markdown.tsx'
import { toast } from './toast.tsx'
import './you-were-writing.css'

interface YouWereWritingProps extends Pick<Drafting, 'drafts' | 'write' | 'throwAway'> {
  /** Says of each draft, by its name, where it was written, if that place isn't on the page
      any more: "in a line of Done means that was taken away since". Nothing for a draft whose
      place is still there. The words go on from "You were writing". */
  gone: (name: string, draft: Draft) => string | null | undefined
  /** Puts a text where ⌘V finds it. Without it, the page does that itself. */
  onCopy?: (text: string) => Promise<void>
}

/** So many show at first. Each can be 240 pixels high, and the page is for other things too. */
const FIRST = 5

/** What was thrown away since the message about it came up, and what takes that message away. */
interface Thrown {
  texts: readonly { name: string; text: string }[]
  close?: () => void
}

// `async`, so that it is also a no if the page may not do that at all.
const copyHere = async (text: string) => {
  await navigator.clipboard.writeText(text)
}

/** The one place for words whose own place has gone: the line was taken away, the question
    was answered by somebody else, the check is over. A draft is only ever shown by its own
    field, so without this nobody could read such words again, or copy them.

    Give it all drafts of what the page is about, as `useDrafts` has them. It shows nothing
    while every draft still has its place. */
export function YouWereWriting({ drafts, write, throwAway, gone, onCopy = copyHere }: YouWereWritingProps) {
  const list = useNextLine()
  /** The drafts as they are when an Undo is pressed, which is later than when it was drawn. */
  const now = useRef(drafts)
  useLayoutEffect(() => {
    now.current = drafts
  })
  const thrown = useRef<Thrown>({ texts: [] })
  // The Undo goes with the page. From somewhere else nobody can see what it would write over:
  // the drafts as this part saw them last may be old by then.
  useEffect(() => {
    const last = thrown
    return () => {
      last.current.close?.()
    }
  }, [])
  const lost = Object.entries(drafts).flatMap(([name, draft]) => {
    const where = gone(name, draft)
    return where && draft.text.trim() !== '' ? [{ name, draft, where }] : []
  })
  const [isAll, setAll] = useState(false)
  const here = useRef<HTMLElement>(null)
  if (lost.length === 0) return null
  const shown = isAll ? lost : lost.slice(0, FIRST)
  const copy = (text: string) => {
    onCopy(text).then(
      () => toast({ text: 'Copied', icon: 'check' }),
      () => toast({ text: 'It couldn’t be copied', note: 'Mark the words with the pointer, and press ⌘C.', wrong: true }),
    )
  }
  const drop = (name: string, draft: Draft) => {
    throwAway(name)
    // One message for all that was thrown away while it is there, with one Undo: several
    // messages would cover the page, and push each other out.
    const { texts: before, close } = thrown.current
    const texts = [...before, { name, text: draft.text }]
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
          // A name comes back: a question that is open again has the name it had. So several
          // of these texts can have one name, and something may stand under it by now. All of
          // it stays, the oldest words first, and each name is written once: a second
          // writing wouldn't see the first one.
          for (const name of new Set(texts.map((one) => one.name))) {
            const thrown = texts.filter((one) => one.name === name).map(({ text }) => text)
            const since = now.current[name]?.text ?? ''
            write(name, [...thrown, ...(since.trim() === '' ? [] : [since])].join('\n\n'))
          }
        },
      },
      // These words are nowhere else. So nothing pushes this out, and there is only ever
      // one of it.
      onlyWayBack: true,
      onGone: () => {
        if (thrown.current === mine) thrown.current = { texts: [] }
      },
    })
  }
  return (
    <section ref={here} className="were-writing" aria-label="You were writing">
      <h2>You were writing</h2>
      <ul ref={list}>
        {shown.map(({ name, draft, where }) => (
          <li key={name} data-key={name} tabIndex={-1} aria-label={`You were writing ${where}`}>
            <p className="were-writing-where">
              <AnyWords>{where}</AnyWords>
            </p>
            <div className="were-writing-words">
              {draft.text.split('\n').map((line, i) => (
                // Each line runs the way it was written: Hebrew from the right, and the
                // English line below it from the left. A line is never moved, so its place
                // is its key.
                <div key={i} dir={runsOf(line)}>
                  {line === '' ? <br /> : <Words>{line}</Words>}
                </div>
              ))}
            </div>
            <div className="were-writing-acts">
              <Button
                size="small"
                onPress={() => {
                  copy(draft.text)
                }}
              >
                Copy it
              </Button>
              <Button
                size="small"
                look="quiet"
                onPress={() => {
                  drop(name, draft)
                }}
              >
                Throw mine away
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {shown.length < lost.length && (
        <More
          count={lost.length - shown.length}
          onPress={() => {
            setAll(true)
          }}
          // The button goes, and the first one that came has the focus.
          returnTo={() => here.current?.querySelector<HTMLElement>(`li:nth-child(${String(FIRST + 1)})`)}
        />
      )}
    </section>
  )
}

function More({ count, onPress, returnTo }: { count: number; onPress: () => void; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box} className="were-writing-acts">
      <Button size="small" look="quiet" onPress={onPress}>
        {`Show ${String(count)} more`}
      </Button>
    </div>
  )
}
