import { useRef, useState } from 'react'
import { AnyWords } from './any-words.tsx'
import { Button } from './button.tsx'
import { copyHere } from './copy.ts'
import type { Draft, Drafting } from './drafts.ts'
import { useGoesAway, type ReturnTo } from './hanging.ts'
import { useNextLine } from './lines.ts'
import { Words } from './long-words.tsx'
import { runsOf } from './markdown.tsx'
import { useThrowAway } from './thrown-away.ts'
import { toast } from './toast.tsx'
import './you-were-writing.css'

interface YouWereWritingProps extends Pick<Drafting, 'drafts' | 'throwAway'> {
  /** Puts a draft back on Undo, with the `from` it kept. */
  write: (name: string, text: string, from: string) => void
  /** Says of each draft, by its name, where it was written, if that place isn't on the page
      any more: "in a line of Done means that was taken away since". Nothing for a draft whose
      place is still there. The words go on from "You were writing". */
  gone: (name: string, draft: Draft) => string | null | undefined
  /** Puts a text where ⌘V finds it. Without it, the page does that itself. */
  onCopy?: (text: string) => Promise<void>
  /** For a page that has buttons of its own to throw words away: what its `useThrowAway` gave.
      Then there is one message with one Undo for the whole page. */
  drop?: (name: string) => void
  /** A draft in another window may still be in use. */
  canDrop?: (name: string) => boolean
}

/** So many show at first. Each can be 240 pixels high, and the page is for other things too. */
const FIRST = 5

/** The one place for words whose own place has gone: the line was taken away, the question
    was answered by somebody else, the check is over. A draft is only ever shown by its own
    field, so without this nobody could read such words again, or copy them.

    Give it all drafts of what the page is about, as `useDrafts` has them. It shows nothing
    while every draft still has its place. */
export function YouWereWriting({ drafts, write, throwAway, gone, onCopy = copyHere, drop: given, canDrop }: YouWereWritingProps) {
  const list = useNextLine()
  const own = useThrowAway({ drafts, write, throwAway })
  const drop = given ?? own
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
              {canDrop?.(name) !== false && <Button
                size="small"
                look="quiet"
                onPress={() => {
                  drop(name)
                }}
              >
                Throw mine away
              </Button>}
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
