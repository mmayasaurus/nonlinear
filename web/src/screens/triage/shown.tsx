import { Fragment } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Opened, Quote } from '../panes/panes.tsx'
import { useSmallWindow } from '../shell/sidebar.tsx'
import { Answers } from './answers.tsx'
import { Filed, filedBy } from './filed.tsx'
import type { InTriage, TriageAnswer } from './made-of.ts'
import { Picks } from './picks.tsx'
import { useSeen } from './seen.ts'
import { Suggestions } from './suggestions.tsx'
import type { TriageProps } from './triage.tsx'

export interface ShownProps extends TriageProps {
  issue: InTriage
  /** Why the server said no to the last answer. */
  refused: string | undefined
  /** Where the focus goes when this goes away. */
  returnTo: ReturnTo
  /** Whether the keys rest, because the last answer was given just now. */
  rests: () => boolean
  /** `then` comes once the server has it. */
  onAnswer: (answer: TriageAnswer, then?: () => void) => void
}

/** The issue that is open. Where it is used it has a `key`: nothing is carried over to
    another one. */
export function Shown(given: ShownProps) {
  const seen = useSeen(given.issue)
  const props: ShownProps = {
    ...given,
    onEdit: (edits) => {
      for (const { changes } of edits) for (const { field } of changes) seen.renew(field)
      given.onEdit(edits)
    },
  }
  const { issue, known, row, hrefOf } = props
  const { id, outside, found_at: at, created_by: by } = issue
  const who = filedBy(issue)
  // In the smallest window what it is set to stands further down, below the suggestions.
  const isSmall = useSmallWindow()
  const isStillAt = !outside && at !== null && row(at)?.claim?.crew === by
  const picks = <Fragment key="picks"><Picks {...props} /></Fragment>
  const ideas = <Fragment key="ideas"><Suggestions {...props} seen={seen} /></Fragment>
  return (
    <Opened
      face={<span className="opened-face"><Filed issue={issue} crew={known.crew} size={52} /></span>}
      who={<Words>{`${who} ${outside ? 'sent' : by === 'owner' ? 'filed' : 'found'} this`}</Words>}
      about={<TextLink href={hrefOf(id)}><Words>{at === null ? id : `${id}, while at work on ${at}`}</Words></TextLink>}
      foot={<Answers {...props} />}
    >
      <div className="opened-main">
        <h2><Words>{issue.title}</Words></h2>
        {outside && <FromOutside />}
        {issue.description.trim() !== '' && <Quote text={issue.description} outside={outside} />}
      </div>
      {issue.done_means.length > 0 && (
        <section className="triage-means">
          <h3>Done means</h3>
          <ul>
            {issue.done_means.map((line) => (
              <li key={line.id}>
                <StatusMark kind={line.met_at === null ? 'todo' : 'done'} name={line.met_at === null ? 'Not shown yet' : 'Shown'} size={16} />
                <span><Words>{line.text}</Words></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {isSmall ? [ideas, picks] : [picks, ideas]}
      {isStillAt && <p className="opened-note"><Words>{`${who} goes on with ${at} in the meantime.`}</Words></p>}
    </Opened>
  )
}
