import type { ReactNode } from 'react'
import { Heading } from 'react-aria-components/Dialog'
import { AnyWords } from './any-words.tsx'
import { Words } from './long-words.tsx'
import { Popup, type Hung } from './popup.tsx'
import './field-ask.css'

type FieldAskProps = Hung & {
  /** The question in a few words, such as "What shows that it works?". */
  title: string
  /** What it is about, below the title: the words of a line, for example. */
  about?: string
  /** The field to answer it in, and what goes with it. */
  children: ReactNode
  /** The answers, as `Button`s. They are given what closes the window. "Cancel" only closes
      it: what was written stays a draft, and whoever opens the window says so. */
  answers: (close: () => void) => ReactNode
  /** In pixels. */
  width?: number
}

/** A question with a field: a small window that hangs on what it is about, with something to
    write in and its answers below. Like `Ask`, but whoever opens it writes first. So the
    field has the focus, and with words in it the window stays when its line goes out of
    sight, as every `Popup` with a `Field` does. */
export function FieldAsk({ title, about, children, answers, ...hung }: FieldAskProps) {
  return (
    <Popup {...hung} label={title}>
      {(close) => (
        <div className="ask">
          <Heading className="ask-title" level={3}>
            <Words>{title}</Words>
            {about && (
              <span className="ask-about">
                <Words>{about}</Words>
              </span>
            )}
          </Heading>
          <div className="field-ask">
            <AnyWords>{children}</AnyWords>
          </div>
          <div className="ask-answers">
            <AnyWords inRow>{answers(close)}</AnyWords>
          </div>
        </div>
      )}
    </Popup>
  )
}
