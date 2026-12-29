import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Lasting, useClock, When } from '../../parts/ago.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Title } from '../../parts/title.tsx'
import { statusOf } from '../issues/words.tsx'
import type { Known } from '../issues/view.ts'
import type { LiveIssue } from './made-of.ts'
import { calledIn, stateOf } from './words.ts'

export interface IssuesHere {
  /** An issue as it is now. Nothing if the window doesn't know it, or not yet. */
  issueOf: (id: string) => LiveIssue | undefined
  hrefOf: (id: string) => string
  known: Known
}

/** So long, in milliseconds, what it said counts as said now. */
const LATELY = 10 * 60_000

/** The issues that it speaks of, as they are now, so that a wrong sentence is seen. `said`: when
    it said that. */
export function Live({ ids, said, issueOf, hrefOf, known }: IssuesHere & { ids: readonly string[]; said: number }) {
  const isOld = useClock((now) => now - said > LATELY)
  const list = useNextLine()
  const rows = ids.flatMap((id) => issueOf(id) ?? [])
  if (rows.length === 0) return null
  return (
    <li className="lead-live">
      <ul ref={list} aria-label="How it is now">
        {rows.map((row) => {
          const { words, since, color } = stateOf(row, statusOf(row, known))
          return (
            <li key={row.id} data-key={row.id}>
              <span className="lead-live-mark"><StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={16} silent /></span>
              <Leads className="lead-live-link" href={hrefOf(row.id)}>
                <strong><Title>{row.title}</Title></strong>
                <span className="lead-live-more">
                  <span>{calledIn(row)}</span>
                  <span data-loud={color !== 'mut' || undefined} style={{ color: `var(--${color})` }}>
                    {words}
                    {since !== null && <>{words === 'Quiet for' ? ' ' : ', '}<Lasting since={since} /></>}
                  </span>
                </span>
              </Leads>
            </li>
          )
        })}
      </ul>
      {isOld && (
        <p className="lead-old">
          <Icon name="away" size={15} />
          <span>Said at <When at={said} form="time" />. {rows.length === 1 ? 'The line above shows how it is now.' : 'The lines above show how they are now.'}</span>
        </p>
      )}
    </li>
  )
}
