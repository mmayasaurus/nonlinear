import { StatusMark } from '../../icons/marks.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Leads } from '../../parts/link.tsx'
import { Title } from '../../parts/title.tsx'
import { useAnswer, useLast } from '../../store/hooks.tsx'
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
  const these = ids.slice(0, MOST)
  const { answer: now, problem } = useAnswer({ window: { rows: { these } } }, { issues: these })
  // More of them can arrive while somebody reads. The list stays until the longer one is there.
  const answer = useLast(now)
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
      {ids.length > MOST && <p className="behind-says">These are the first {MOST.toLocaleString('en-US')} of {ids.length.toLocaleString('en-US')}.</p>}
      {gone > 0 && <p className="behind-says">{many(gone, 'issue')} {gone === 1 ? 'isn’t' : 'aren’t'} here any more.</p>}
    </>
  )
}
