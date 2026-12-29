import { StatusMark } from '../../icons/marks.tsx'
import { Words } from '../../parts/long-words.tsx'
import './refused.css'

interface RefusedProps {
  /** What it means for what was asked, in our words: "It didn’t work, and nothing was changed."
      Without it only the server's words stand there. */
  what?: string
  /** Why, and what to do, in the server's words. */
  children: string
}

/** A no, right where the yes was asked for. What somebody chose or wrote there stays. */
export function Refused({ what, children }: RefusedProps) {
  return (
    <p className="refused-box" role="alert">
      <StatusMark kind="stuck" silent />
      <span>
        {what !== undefined && <><strong><Words>{what}</Words></strong>{' '}</>}
        <Words>{children}</Words>
      </span>
    </p>
  )
}
