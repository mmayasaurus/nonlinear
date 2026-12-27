import { useLayoutEffect, useRef } from 'react'
import { AnyWords } from './any-words.tsx'
import { Button } from './button.tsx'
import type { Draft, Drafting } from './drafts.ts'
import { useNextLine } from './lines.ts'
import { Words } from './long-words.tsx'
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
  const lost = Object.entries(drafts).flatMap(([name, draft]) => {
    const where = gone(name, draft)
    return where && draft.text.trim() !== '' ? [{ name, draft, where }] : []
  })
  if (lost.length === 0) return null
  const copy = (text: string) => {
    onCopy(text).then(
      () => toast({ text: 'Copied', icon: 'check' }),
      () => toast({ text: 'It couldn’t be copied', note: 'Mark the words with the pointer, and press ⌘C.', wrong: true }),
    )
  }
  const drop = (name: string, draft: Draft) => {
    throwAway(name)
    toast({
      text: 'Your words were thrown away',
      action: {
        name: 'Undo that',
        icon: 'undo',
        onPress: () => {
          // Something may have been written under the same name since: a question that is open
          // again has the name it had. Both stay, the older words first.
          const since = now.current[name]?.text ?? ''
          write(name, since.trim() === '' ? draft.text : `${draft.text}\n\n${since}`)
        },
      },
    })
  }
  return (
    <section className="were-writing" aria-label="You were writing">
      <h2>You were writing</h2>
      <ul ref={list}>
        {lost.map(({ name, draft, where }) => (
          <li key={name} data-key={name} aria-label={`You were writing ${where}`}>
            <p className="were-writing-where">
              <AnyWords>{where}</AnyWords>
            </p>
            <p className="were-writing-words">
              <Words>{draft.text}</Words>
            </p>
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
    </section>
  )
}
