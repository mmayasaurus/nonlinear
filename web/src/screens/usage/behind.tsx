import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Leads } from '../../parts/link.tsx'
import { Title } from '../../parts/title.tsx'
import { number } from '../../parts/number.ts'
import { useLast, useWhichData } from '../../store/hooks.tsx'
import { AT_ONCE, useTheseRows } from '../history/titles.ts'
import { Goes } from '../issue/pieces.tsx'
import type { Finished } from '../issues/finished.ts'
import { many } from './words.ts'

/** The issues behind a number, and what they have in common. */
export interface Behind {
  issues: string[]
  title: string
  isOpen: boolean
}

interface IssuesBehindProps {
  behind: Behind | null
  finished?: Finished | undefined
  issueHref: (id: string) => string
  onClose: () => void
}

/** The issues behind a number that was pressed. */
export function IssuesBehind({ behind, issueHref, onClose, finished }: IssuesBehindProps) {
  if (!behind) return null
  return (
    <Dialog title={behind.title} isOpen={behind.isOpen} onClose={onClose} close="Close">
      <Rows issues={behind.issues} issueHref={issueHref} finished={finished} />
    </Dialog>
  )
}

function Rows({ issues, issueHref, finished }: Pick<IssuesBehindProps, 'issueHref' | 'finished'> & { issues: string[] }) {
  const [limit, show] = useState(AT_ONCE)
  const list = useRef<HTMLUListElement>(null)
  const data = String(useWhichData())
  // A new page boundary can leave a gap while the older issues load again.
  const isWhole = !finished || finished.pages.length === finished.begins.length
  // If the rest can't be loaded, what is there shows beside the reason.
  const ids = useLast(isWhole ? issues : undefined, data) ?? (finished?.problem === undefined ? undefined : issues)
  const { pages, isLoading, problem: reading } = useTheseRows(ids?.slice(0, limit) ?? [])
  const problem = finished?.problem ?? reading
  // Keep the button and its focus until the new links are there.
  const shown = useLast(isLoading || !ids ? undefined : pages, data)
  if (!ids || !shown || (shown.length === 0 && isLoading)) return <p className="behind-says" role="status">{problem ?? 'Fetching them…'}</p>
  const gone = shown.reduce((sum, page) => sum + page.gone.length, 0)
  const more = shown.length === 0 ? 0 : Math.min(AT_ONCE, ids.length - shown.length * AT_ONCE)
  const next = () => list.current?.querySelector<HTMLElement>(`[data-part="${String(shown.length)}"] a`) ?? list.current
  return (
    <>
      <ul ref={list} tabIndex={-1} className="behind">
        {shown.map(({ rows }, part) => rows.map(({ id, title, status_kind }) => {
          const href = issueHref(id)
          const line = (
            <>
              <StatusMark kind={status_kind} size={16} />
              <span className="behind-id">{id}</span>
              <Title>{title}</Title>
            </>
          )
          // Without a page of the issue it is only a line.
          return <li key={id} data-part={part}>{href === '' ? <span className="behind-issue">{line}</span> : <Leads href={href} className="behind-issue">{line}</Leads>}</li>
        }))}
      </ul>
      {gone > 0 && <p className="behind-says">{many(gone, 'issue')} {gone === 1 ? 'isn’t' : 'aren’t'} here any more.</p>}
      {problem && <p className="behind-says" role="status">{problem}</p>}
      {more > 0 && <Goes key={shown.length} returnTo={next}>
        <Button isPending={isLoading} onPress={() => { show(limit + AT_ONCE) }}>Show {number(more)} more</Button>
      </Goes>}
    </>
  )
}
