import { useRef, useState } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Opened, Quote } from '../panes/panes.tsx'
import { Answers } from './answers.tsx'
import { Filed, filedBy } from './filed.tsx'
import type { InTriage, Need, TriageAnswer } from './made-of.ts'
import { Picks } from './picks.tsx'
import { missing } from './sort.ts'
import { Suggestions } from './suggestions.tsx'
import type { TriageProps } from './triage.tsx'

export interface ShownProps extends TriageProps {
  issue: InTriage
  /** Why the server said no to the last answer. */
  refused: string | undefined
  /** Where the focus goes when this goes away. */
  returnTo: ReturnTo
  /** `then` comes once the server has it. */
  onAnswer: (answer: TriageAnswer, then?: () => void) => void
}

/** What can be picked right here if a team needs it. The rest is on the page of the issue. */
const pickedHere: readonly Need[] = ['type', 'project', 'priority']

/** The issue that is open. Where it is used it has a `key`: nothing is carried over to
    another one. */
export function Shown(props: ShownProps) {
  const { issue, known, row, hrefOf, settings, onAnswer } = props
  const { id, outside, found_at: at, created_by: by } = issue
  const who = filedBy(issue)
  const text = useRef<HTMLDivElement>(null)
  const lacks = missing(issue, settings.needs)
  /** Somebody wanted to take it, and it isn't all there yet. */
  const [isLacking, setLacking] = useState(false)
  const take = (to: string) => {
    if (lacks.length === 0) {
      onAnswer({ take: { to } })
      return
    }
    setLacking(true)
    const first = lacks.find((need) => pickedHere.includes(need))
    const where = first === undefined ? '.opened-who a' : `[data-need="${first}"] button`
    text.current?.closest('.opened')?.querySelector<HTMLElement>(where)?.focus()
  }
  const isStillAt = !outside && at !== null && row(at)?.claim?.crew === by
  return (
    <Opened
      face={<span className="opened-face"><Filed issue={issue} crew={known.crew} size={52} /></span>}
      who={<Words>{`${who} ${outside ? 'sent' : by === 'owner' ? 'filed' : 'found'} this`}</Words>}
      about={<TextLink href={hrefOf(id)}><Words>{at === null ? id : `${id}, while at work on ${at}`}</Words></TextLink>}
      foot={<Answers {...props} lacks={isLacking ? lacks : []} onTake={take} />}
    >
      <div ref={text} className="opened-main">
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
      <Picks {...props} />
      <Suggestions {...props} />
      {isStillAt && <p className="opened-note"><Words>{`${who} goes on with ${at} in the meantime.`}</Words></p>}
    </Opened>
  )
}
