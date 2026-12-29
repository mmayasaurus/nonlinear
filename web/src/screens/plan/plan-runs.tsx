import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Lasting, useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { LeadSaving } from './changed.tsx'
import { Sheet, SheetHead } from './frame.tsx'
import type { GoalView, RunningPiece } from './made-of.ts'
import { groupsOf, leadsInWords, newsOf, runInWords, tryOf, type LeadName } from './words.ts'

/** Where the answer to each of these is told, in `saving`. */
export const PAUSE = 'pause'
export const STOP = 'stop all'

interface RunButtonsProps {
  state: GoalView['state']
  saving: LeadSaving
  off: string | undefined
  /** What runs may finish its piece, and nothing new starts. */
  onPause: () => void
  /** Ends every run at once. It asks nothing first, because each second counts. */
  onStop: () => void
}

/** "Pause" and "Stop all agents". They stand in the same place, whatever else shows. */
export function RunButtons({ state, saving, off, onPause, onStop }: RunButtonsProps) {
  const isOver = state === 'stopped' ? 'Everything is stopped already' : state === 'finished' ? 'Nobody works on it any more' : undefined
  return (
    <>
      <Button icon="pause" isPending={saving[PAUSE]?.isSaving ?? false} off={off ?? isOver ?? (state === 'paused' ? 'It is paused already' : undefined)} onPress={onPause}>Pause</Button>
      <Button icon={<span className="lead-stop" />} isPending={saving[STOP]?.isSaving ?? false} off={off ?? isOver} onPress={onStop}>Stop all agents</Button>
    </>
  )
}

interface PlanRunsProps extends RunButtonsProps {
  goal: GoalView
  pieces: readonly RunningPiece[]
  /** When it was started. */
  since: number
  lead: LeadName
  face: string | null
  crew: readonly CrewView[]
  /** Puts the beginning of a message into the line of the chat, and leads there. */
  onWrite: (words: string) => void
  onTalk: () => void
}

/** A plan while it is worked on: who does what now, what comes next, and what is proven. */
export function PlanRuns(props: Omit<PlanRunsProps, 'state'>) {
  return <One key={props.goal.id} {...props} />
}

function One({ goal, pieces, since, lead, face, crew, saving, off, onPause, onStop, onWrite, onTalk }: Omit<PlanRunsProps, 'state'>) {
  // One list for all groups. So a piece that goes to another one stays the same line, and keeps
  // the focus.
  const list = useNextLine()
  const news = useNews(pieces)
  const proven = pieces.filter(({ state }) => typeof state === 'object' && 'proven' in state).length
  const began = useClock((now) => sinceInWords(since, now))
  return (
    <Sheet>
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{leadsInWords(lead, goal.state)}</Words>} title={goal.text}>
        <span className="lead-top-acts">
          <Button icon="write" onPress={() => { onWrite('Change the plan: ') }}>Change it</Button>
          <RunButtons state={goal.state} {...{ saving, off, onPause, onStop }} />
        </span>
      </SheetHead>
      <div className="lead-far">
        <span className="lead-far-bar" aria-hidden="true">
          {pieces.map(({ issue }, i) => <span key={issue} data-done={i < proven || undefined} />)}
        </span>
        <span>{`${String(proven)} of ${String(pieces.length)} proven, since ${began}`}</span>
      </div>
      <Refused what="Not paused.">{saving[PAUSE]?.refused}</Refused>
      <Refused what="Not stopped.">{saving[STOP]?.refused}</Refused>
      <p className="unseen" role="status">{news}</p>
      <ul ref={list} className="lead-flat" aria-label="The plan">
        {groupsOf(pieces, goal.state).flatMap(({ title: group, sub, pieces: its }) => [
          <li key={`group ${group}`} className="lead-group"><h3>{group} <small>{sub}</small></h3></li>,
          ...its.map((piece, at) => (
            <Piece key={piece.issue} piece={piece} who={crew.find(({ id }) => id === piece.who)} ends={[at === 0, at === its.length - 1]} />
          )),
        ])}
      </ul>
    </Sheet>
  )
}

/** "1:05 PM" today, and "yesterday" or "Tuesday" after that. */
function sinceInWords(at: number, now: number): string {
  return when(at, now, 'on') === 'today' ? when(at, now, 'time') : when(at, now, 'on')
}

function Piece({ piece, who, ends: [isFirst, isLast] }: { piece: RunningPiece; who: CrewView | undefined; ends: readonly [boolean, boolean] }) {
  const { issue, title, status_kind: kind, state, model, tries, note, href } = piece
  const { words, since, until, at, color, icon } = runInWords(state)
  const time = useClock((now) => (until != null ? when(until, now, 'near') : at != null ? (when(at, now, 'on') === 'today' ? `at ${when(at, now, 'time')}` : when(at, now, 'on')) : ''))
  const name = who?.name ?? 'Somebody'
  return (
    <li data-key={issue} className="lead-piece" data-first={isFirst || undefined} data-last={isLast || undefined}>
      <span className="lead-piece-mark"><StatusMark kind={typeof state === 'object' && 'stuck' in state ? 'stuck' : kind} size={19} silent /></span>
      <Leads className="lead-piece-words" href={href}>
        <strong><Title>{title}</Title></strong>
        <span className="lead-piece-sub"><Words>{[issue, tryOf(tries), note].filter(Boolean).join(', ')}</Words></span>
      </Leads>
      <span className="lead-piece-does">
        <Portrait name={name} face={who?.portrait} size={26} silent />
        <span>
          <strong><Words>{name}</Words></strong>
          <span className="lead-piece-sub"><Words>{model}</Words></span>
        </span>
      </span>
      <span className="lead-piece-state" data-loud={color !== 'mut' || undefined} style={{ color: `var(--${color})` }}>
        {icon && <Icon name={icon} size={15} />}
        <span>
          <Words>{words}</Words>
          {since != null && <>, <Lasting since={since} /></>}
          {time !== '' && ` ${time}`}
        </span>
      </span>
    </li>
  )
}

/** What VoiceOver hears when something has changed: one sentence for each piece. */
function useNews(pieces: readonly RunningPiece[]): string {
  const [was, setWas] = useState(pieces)
  const [news, setNews] = useState('')
  if (was !== pieces) {
    setWas(pieces)
    const now = newsOf(was, pieces)
    if (now !== '') setNews(now)
  }
  return news
}
