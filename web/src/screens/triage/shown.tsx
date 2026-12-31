import { PageLinks } from '../docs/page-links.tsx'
import { Fragment } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { Change } from '../../wire/Change.ts'
import type { Edit } from '../../wire/Edit.ts'
import { Opened, Quote } from '../panes/panes.tsx'
import { useSmallWindow } from '../shell/sidebar.tsx'
import { Answers } from './answers.tsx'
import { Filed, filedBy, isFromElsewhere } from './filed.tsx'
import type { InTriage, TriageAnswer, TriageTeam } from './made-of.ts'
import { Picks } from './picks.tsx'
import { isSuggested, useSeen } from './seen.ts'
import { Suggestions } from './suggestions.tsx'
import type { OfTeams } from './triage.tsx'

export interface ShownProps extends Omit<OfTeams, 'onEdit'>, TriageTeam {
  issue: InTriage
  /** Why the server said no to the last answer. */
  refused: string | undefined
  /** Where the focus goes when this goes away. */
  returnTo: ReturnTo
  /** Whether the keys rest, because the last answer was given just now. */
  rests: () => boolean
  /** `then` comes once the server has it. `first`: what was missing. The answer goes out only
      after the server has taken that. `away`: for putting it away, what was seen of that. */
  onAnswer: (answer: TriageAnswer, then?: () => void, first?: Change[], away?: InTriage['away']) => void
  /** For what is picked. If the server says no, the window says it. */
  onEdit: (edits: Edit[]) => void
}

/** The issue that is open. Where it is used it has a `key`: nothing is carried over to
    another one. */
export function Shown(given: Omit<ShownProps, 'onEdit'> & Pick<OfTeams, 'onEdit'>) {
  const seen = useSeen(given.issue)
  const props: ShownProps = {
    ...given,
    onEdit: (edits) => {
      // It shows at once. If the server doesn't take it, what stands there wasn't seen after all.
      const undo = edits.flatMap(({ changes }) => changes.flatMap(({ field, to }) => (isSuggested(field) ? [seen.chose(field, to)] : [])))
      given.onEdit(edits).catch(() => {
        for (const back of undo) back()
      })
    },
  }
  const { issue, known, row, hrefOf } = props
  const { id, outside, found_at: at, created_by: by } = issue
  const who = filedBy(issue)
  // In the smallest window what it is set to stands further down, below the suggestions.
  const isSmall = useSmallWindow()
  const isTheirs = isFromElsewhere(issue)
  const isStillAt = !isTheirs && at !== null && row(at)?.claim?.crew === by
  const picks = <Fragment key="picks"><Picks {...props} /></Fragment>
  const ideas = <Fragment key="ideas"><Suggestions {...props} seen={seen} /></Fragment>
  return (
    <Opened
      face={<span className="opened-face"><Filed issue={issue} crew={known.crew} size={52} /></span>}
      who={<Words>{`${who} ${isTheirs ? 'sent' : by === 'owner' ? 'filed' : 'found'} this`}</Words>}
      about={<TextLink href={hrefOf(id)}><Words>{at === null ? id : `${id}, while at work on ${at}`}</Words></TextLink>}
      foot={<Answers {...props} />}
    >
      <div className="opened-main">
        <h2><Words>{issue.title}</Words></h2>
        {outside && <FromOutside />}
        {issue.description.trim() !== '' && <PageLinks source={{ issue: id }} text={issue.description}><Quote text={issue.description} outside={outside} /></PageLinks>}
      </div>
      {issue.done_means.length > 0 && (
        <section className="triage-means">
          <h3>Done means</h3>
          <ul>
            {issue.done_means.map((line) => (
              <li key={line.id}>
                <StatusMark kind={line.met_at === null ? 'todo' : 'done'} name={line.met_at === null ? 'Not marked as met yet' : 'Marked as met'} size={16} />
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
