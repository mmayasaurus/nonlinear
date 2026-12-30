import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Lasting, useClock, when } from '../../parts/ago.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { Stop } from './does.tsx'
import type { GoalView, RunningPiece } from './made-of.ts'
import { FaceOf, nameOf, type Everybody } from './who.tsx'
import { atTime, newsOf, runInWords, tryOf, type RunGroup } from './words.ts'

/** Whether a line is the first and the last one of its group. */
type Ends = readonly [boolean, boolean]
const ends = ([isFirst, isLast]: Ends) => ({ 'data-first': isFirst || undefined, 'data-last': isLast || undefined })

export function GroupHead({ title, sub = '' }: { title: string; sub?: string }) {
  return <li className="lead-group"><h3><Words>{title}</Words> <small>{sub}</small></h3></li>
}

interface PiecesProps extends Everybody {
  groups: readonly RunGroup[]
  goal: GoalView['state']
  /** All pieces of the plan, for what VoiceOver hears when one of them changes. */
  all: readonly RunningPiece[]
  /** More groups below these, as lines of the same list. */
  children?: ReactNode
}

/** Pieces of a plan that runs, in one list for all groups. So a piece that goes to another group
    stays the same line, and keeps the focus. */
export function Pieces({ groups, goal, all, children, ...everybody }: PiecesProps) {
  const list = useNextLine()
  const news = useNews(all, goal)
  return (
    <>
      <p className="unseen" role="status">{news}</p>
      <ul ref={list} className="lead-flat" aria-label="The plan">
        {groups.flatMap(({ key, title, sub, pieces }) => [
          <GroupHead key={`group ${key}`} {...{ title, sub }} />,
          ...pieces.map((piece, at) => <Piece key={piece.issue} {...{ piece, goal }} {...everybody} at={[at === 0, at === pieces.length - 1]} />),
        ])}
        {children}
      </ul>
    </>
  )
}

function Piece({ piece, goal, at: place, crew, ownerName }: Everybody & { piece: RunningPiece; goal: GoalView['state']; at: Ends }) {
  const { issue, title, status_kind: kind, who, state, model, tries, note, href } = piece
  const { words, since, until, at, color, icon } = runInWords(state, goal)
  const time = useClock((now) => (until != null ? atTime(until, now).replace(/^at /, '') : at != null ? (when(at, now, 'on') === 'today' ? atTime(at, now) : when(at, now, 'on')) : ''))
  const doing = typeof state === 'object' && 'stopped' in state && state.stopped.doing !== null ? `was ${state.stopped.doing}` : null
  return (
    <li data-key={issue} className="lead-piece" {...ends(place)}>
      <span className="lead-piece-mark"><StatusMark kind={typeof state === 'object' && 'stuck' in state ? 'stuck' : kind} size={19} silent /></span>
      <Leads className="lead-piece-words" href={href}>
        <strong><Title>{title}</Title></strong>
        <span className="lead-piece-sub"><Words>{[issue, tryOf(tries), note, doing].filter(Boolean).join(', ')}</Words></span>
      </Leads>
      <span className="lead-piece-does">
        <FaceOf {...{ who, crew, ownerName }} size={26} />
        <span>
          <strong><Words>{nameOf(who, crew)}</Words></strong>
          <span className="lead-piece-sub"><Words>{model}</Words></span>
        </span>
      </span>
      <span className="lead-piece-state" data-loud={color !== 'mut' || undefined} style={{ color: `var(--${color})` }}>
        {icon === 'stopped' ? <Stop isQuiet size={9} /> : icon && <Icon name={icon} size={15} />}
        <span>
          <Words>{words}</Words>
          {since != null && <>, <Lasting since={since} /></>}
          {time !== '' && ` ${time}`}
        </span>
      </span>
    </li>
  )
}

/** A line of the same list that is no piece of the plan. */
export function Other({ id, at, mark, title, sub, children }: { id: string; at: Ends; mark: ReactNode; title: string; sub: string; children?: ReactNode }) {
  return (
    <li data-key={id} className="lead-piece" {...ends(at)}>
      <span className="lead-other-mark">{mark}</span>
      <div className="lead-piece-words">
        <strong><Words>{title}</Words></strong>
        <p><Words>{sub}</Words></p>
      </div>
      {children}
    </li>
  )
}

/** What VoiceOver hears when something has changed: one sentence for each piece. */
function useNews(pieces: readonly RunningPiece[], goal: GoalView['state']): string {
  const [was, setWas] = useState(pieces)
  const [news, setNews] = useState('')
  if (was !== pieces) {
    setWas(pieces)
    const now = newsOf(was, pieces, goal)
    if (now !== '') setNews(now)
  }
  return news
}
