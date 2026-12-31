import { useRef, type ReactNode } from 'react'
import { AnyWords } from './any-words.tsx'
import { CopyError } from './copy-button.tsx'
import './refused.css'

interface RefusedProps {
  /** What didn't happen, as a short sentence: "Not made." */
  what?: string
  /** Something was written, and still stands in its field. */
  isKept?: boolean
  /** Why the server said no, in its own words. Nothing as long as it didn't. */
  children: ReactNode
}

/** That the server didn't take something, and why. It stands where the thing was sent from.
    Without words it takes no room, but it is there: VoiceOver only reads words that come
    into something that it knows already. */
export function Refused({ what = 'Not sent.', isKept = false, children }: RefusedProps) {
  const words = useRef<HTMLSpanElement>(null)
  return (
    <p className="refused" data-empty={children === undefined || undefined} role={children === undefined ? 'presentation' : undefined}>
      <span ref={words} role="status">
        {children !== undefined && <><strong>{what}</strong> <AnyWords>{children}</AnyWords>{isKept && ' What you wrote is still here.'}</>}
      </span>
      {children !== undefined && <> <CopyError message={() => words.current?.textContent ?? ''} /></>}
    </p>
  )
}
