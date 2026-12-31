import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Leads } from '../../parts/link.tsx'
import { Title } from '../../parts/title.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import { many } from './words.ts'

/** The issues behind a number, and what they have in common. */
export interface Behind {
  issues: string[]
  title: string
  isOpen: boolean
}

interface IssuesBehindProps {
  behind: Behind | null
  issueHref: (id: string) => string
  onClose: () => void
}

/** The server gives so many rows by their IDs at once. */
const MOST = 1_000

/** The issues behind a number that was pressed. */
export function IssuesBehind({ behind, issueHref, onClose }: IssuesBehindProps) {
  if (!behind) return null
  return (
    <Dialog title={behind.title} isOpen={behind.isOpen} onClose={onClose} close="Close">
      <Rows ids={behind.issues} issueHref={issueHref} />
    </Dialog>
  )
}

function Rows({ ids, issueHref }: { ids: string[]; issueHref: (id: string) => string }) {
  const [more, showMore] = useState(false)
  const these = ids.slice(0, MOST)
  const { answer, problem } = useAnswer({ window: { rows: { these } } }, { issues: these })
  if (!answer) return <p className="behind-says" role="status">{problem ?? 'Fetching them…'}</p>
  // By the IDs that they have now: one can have gone to another team since it was counted.
  const { rows, gone: { length: gone } } = answer
  return (
    <>
      <ul className="behind">
        {rows.map(({ id, title, status_kind }) => {
          const href = issueHref(id)
          const line = (
            <>
              <StatusMark kind={status_kind} size={16} />
              <span className="behind-id">{id}</span>
              <Title>{title}</Title>
            </>
          )
          // Without a page of the issue it is only a line.
          return <li key={id}>{href === '' ? <span className="behind-issue">{line}</span> : <Leads href={href} className="behind-issue">{line}</Leads>}</li>
        })}
      </ul>
      {gone > 0 && <p className="behind-says">{many(gone, 'issue')} {gone === 1 ? 'isn’t' : 'aren’t'} here any more.</p>}
      {ids.length > MOST && (more
        ? <Rows ids={ids.slice(MOST)} issueHref={issueHref} />
        : <Button onPress={() => { showMore(true) }}>Show {Math.min(MOST, ids.length - MOST).toLocaleString('en-US')} more</Button>)}
    </>
  )
}
