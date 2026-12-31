import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { daysTo, later } from '../../parts/days.ts'
import { useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Goes } from '../issue/pieces.tsx'
import type { PlannedProject } from '../planning/made-of.ts'
import { monthOf, whenIn } from '../planning/words.ts'
import { monthsIn, type Overlap } from './overlap.ts'
import type { OverviewProps } from './overview.tsx'
import './waits.css'

interface WaitsNoteProps {
  planned: PlannedProject
  overlap: Overlap
  today: string
  shifting?: boolean
  following?: readonly PlannedProject['project'][]
  onShift: OverviewProps['onShift']
  onWaitsFor: (project: number, on: boolean) => Promise<unknown>
  /** Where the focus goes once it is settled. */
  returnTo: () => HTMLElement | null
  off: string | undefined
}

/** It would begin before the one that it waits for ends. Both ways out stand beside it. */
export function WaitsNote({ planned: { project }, overlap: { other, starts, ends, days }, today, shifting = false, following = [], onShift, onWaitsFor, returnTo, off }: WaitsNoteProps) {
  const [going, setGoing] = useState<'move' | 'free' | 'all' | null>(null)
  const sentIt = useSentIt(going !== null)
  const box = useGoesAway<HTMLElement>(returnTo, sentIt.isOwn)
  const delay = useRef<HTMLButtonElement>(null)
  const send = (how: 'move' | 'free' | 'all', by: () => Promise<unknown>) => () => {
    if (going !== null || (shifting && how !== 'free')) return
    setGoing(how)
    sentIt.sent()
    const over = () => { setGoing(null) }
    Promise.resolve()
      .then(by)
      .then(() => {
        sentIt.taken()
        over()
      }, over)
  }
  const long = `${number(days)} ${days === 1 ? 'day' : 'days'}`
  return (
    <section ref={box} role="status" aria-label={`Overlapping project dates with ${other.project.name}`} className="waits-note">
      <Icon name="blocked" size={21} color="prog" />
      <div>
        <h2>This project starts {long} before <Words>{other.project.name}</Words> ends</h2>
        <p><Words>{project.name}</Words> waits for <Words>{other.project.name}</Words>. It starts on {dayInWords(starts, today, 'plain')}, but the other project ends {whenIn(ends, other.due_by, today)}.</p>
        <div className="waits-note-ways">
          <Button ref={delay} off={off} isDisabled={shifting && going !== 'move'} isPending={going === 'move'} onPress={send('move', () => onShift(days))}>Delay by {long}</Button>
          <Button off={off} isPending={going === 'free'} onPress={send('free', () => onWaitsFor(other.project.id, false))}>Remove dependency</Button>
          {following.length === 0 && <span className="plan-quiet">No other dates move.</span>}
        </div>
        {following.length > 0 && <div className="waits-note-ways">
          <Goes returnTo={() => delay.current} isOwn={() => false}>
            <Button data-key={following.map(({ id }) => id).join(',')} off={off} isDisabled={shifting && going !== 'all'} isPending={going === 'all'} onPress={send('all', () => onShift(days, following))}>Delay together by {long}</Button>
          </Goes>
          <span className="plan-quiet">Moves this project and <Words>{listed(following.map(({ name, team }) => `${name} (${team})`))}</Words>.</span>
        </div>}
      </div>
    </section>
  )
}

interface OnTheTimelineProps {
  returnTo: () => HTMLElement | null
  planned: PlannedProject
  overlap: Overlap
  today: string
  /** The whole timeline. Without it there is no link. */
  timelineHref: string | undefined
}

const percent = (part: number) => `${String(Math.round(part * 1e4) / 100)}%`

/** The two projects as bars below each other, and the days on which both would run. */
export function OnTheTimeline({ planned, overlap: { other, starts, ends, from, together }, today, timelineHref, returnTo }: OnTheTimelineProps) {
  const { project } = planned
  const first = starts < today ? starts : today
  const end = project.due_on ?? later(starts, { days: 60 })
  const last = later(end > ends ? end : ends, { days: 10 })
  const x = (day: string) => Math.max(0, Math.min(1, daysTo(day, first) / daysTo(last, first)))
  const begun = other.project.starts_on !== null && other.project.starts_on > first ? other.project.starts_on : first
  const long = `${number(together)} ${together === 1 ? 'day' : 'days'} of overlap`
  /** The band is only as long as both run. */
  const until = later(from, { days: together })
  /** Before its bar, if there is room for a name. */
  const isBefore = x(starts) > 0.24
  const months = monthsIn(first, last)
  const about = `${other.project.name} ends on ${dayInWords(ends, today, 'plain')}. ${project.name} starts on ${dayInWords(starts, today, 'plain')}${together > 0 ? `: ${long}` : ''}.`
  return (
    <section ref={useGoesAway<HTMLElement>(returnTo)} aria-label={`On the timeline with ${other.project.name}`}>
      <div className="course-head">
        <h2 aria-label={`On the timeline with ${other.project.name}`}>On the timeline</h2>
        {timelineHref !== undefined && <TextLink href={timelineHref} look="words">Open the timeline</TextLink>}
      </div>
      <div className="waits-time" role="img" aria-label={about}>
        <div className="waits-months">
          {/* One that begins right behind the one before has no room for its name. */}
          {months.filter((day, i) => i === 0 ? x(months[1] ?? last) > 0.09 : x(day) < 0.94).map((day) => <span key={day} style={{ left: percent(x(day)) }}>{monthOf(day)}</span>)}
        </div>
        <div className="waits-bars">
          {together > 0 && <span className="waits-both" style={{ left: percent(x(from)), width: percent(x(until) - x(from)) }} />}
          <div className="waits-line">
            <Bar color={other.project.color} from={x(begun)} to={x(ends)} done={other.all > 0 ? other.done / other.all : 0} />
            <span className="waits-name" style={{ left: `calc(${percent(x(begun))} + 12px)`, maxWidth: `calc(${percent(x(ends) - x(begun))} - 20px)` }}><ProjectMark color={other.project.color} /><Words>{other.project.name}</Words></span>
          </div>
          <div className="waits-line">
            <Bar color={project.color} from={x(starts)} to={x(end)} done={planned.all > 0 ? planned.done / planned.all : 0} />
            <span className="waits-name" style={isBefore ? { right: `calc(${percent(1 - x(starts))} + 12px)`, maxWidth: `calc(${percent(x(starts))} - 12px)` } : { left: `calc(${percent(x(starts))} + 12px)`, maxWidth: `calc(${percent(x(end) - x(starts))} - 20px)` }}><ProjectMark color={project.color} /><Words>{project.name}</Words></span>
          </div>
        </div>
        {/* A line of its own: beside a bar it would lie under the other one as soon as both end at about the same
            time. It begins where the band does, or ends where that ends if there is more room on that side. */}
        {together > 0 && <p className="waits-long" style={x(from) < 0.5 ? { paddingLeft: percent(x(from)) } : { paddingRight: percent(1 - x(until)), textAlign: 'right' }}>{long}</p>}
      </div>
    </section>
  )
}

function Bar({ color, from, to, done }: { color: string | null; from: number; to: number; done: number }) {
  return (
    <span className="waits-bar" data-color={color ?? 'mut'} style={{ left: percent(from), width: percent(to - from) }}>
      {done > 0 && <span style={{ width: percent(done) }} />}
    </span>
  )
}
