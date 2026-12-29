import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { LeadSaving } from './changed.tsx'
import { Stop } from './does.tsx'
import { Sheet, SheetHead, Tell } from './frame.tsx'
import type { AskedToStop, GoalView, RunningPiece, StoppedView } from './made-of.ts'
import { GroupHead, Other, Pieces } from './pieces.tsx'
import { FaceOf, nameOf, type Everybody } from './who.tsx'
import { atTime, groupsOf, isProven, isStillAtWork, leadsInWords, provenOf, type LeadName } from './words.ts'

/** Where the answer to each of these is told, in `saving`. */
export const PAUSE = 'pause'
export const GO_ON = 'go on'
export const STOP = 'stop everything'

export interface RunButtonsProps {
  goal: Pick<GoalView, 'state' | 'stopped'>
  /** Those that somebody may work on. */
  pieces: readonly RunningPiece[]
  saving: LeadSaving
  off: string | undefined
  /** What runs may finish its piece, and nothing new starts. */
  onPause: () => void
  /** Brings up the window of the Mac in which the owner goes on. This page starts nobody. */
  onGoOn: () => void
  /** Ends every run at once, and asks those that the owner opened by hand to stop. It asks nothing
      first, because each second counts. */
  onStop: () => void
}

/** So long, in milliseconds, a press can be the second half of the one before. */
const A_MOMENT = 400

/** "Pause" and "Stop everything". They stand in the same place, whatever else shows. While
    nothing starts, "Pause" is "Go on…". */
export function RunButtons({ goal: { state, stopped }, pieces, saving, off, onPause, onGoOn, onStop }: RunButtonsProps) {
  const isHeld = state === 'paused' || state === 'stopped'
  // "Pause" means the opposite then, and the second half of a double press isn't for that. Only that
  // button rests, and not all keys: "Stop everything" beside it counts at any moment, once.
  const turned = useRef({ state, at: -Infinity })
  useLayoutEffect(() => {
    if (turned.current.state !== state) turned.current = { state, at: performance.now() }
  })
  const isTooSoon = () => performance.now() - turned.current.at < A_MOMENT
  // A run may not be ended yet, and whoever was only asked may still work. Both can be asked again.
  const hasStopped = state === 'stopped' && !pieces.some(isStillAtWork) && (stopped?.not_ours.every((one) => one.has_stopped) ?? true)
  const isOver = state === 'finished' ? 'Nobody works on it any more' : undefined
  return (
    <>
      <Button
        icon={isHeld ? 'start' : 'pause'}
        look={isHeld ? 'primary' : 'secondary'}
        isPending={saving[isHeld ? GO_ON : PAUSE]?.isSaving ?? false}
        off={off ?? isOver}
        onPress={() => {
          if (isTooSoon()) return
          if (isHeld) onGoOn()
          else onPause()
        }}
      >
        {isHeld ? 'Go on…' : 'Pause'}
      </Button>
      <Button icon={<Stop />} isPending={saving[STOP]?.isSaving ?? false} off={off ?? isOver ?? (hasStopped ? 'Everything is stopped already' : undefined)} onPress={() => { if (state !== 'stopped' || !isTooSoon()) onStop() }}>Stop everything</Button>
    </>
  )
}

interface PlanRunsProps extends Omit<RunButtonsProps, 'goal'>, Everybody {
  goal: GoalView
  /** When it was started. */
  since: number
  lead: LeadName
  face: string | null
  /** As that of `PlanWaits`. */
  onWrite: (words: string) => void
  onTalk: () => void
}

/** A plan while it is worked on: who does what now, what comes next, and what is proven. Or why
    nothing goes on: the owner paused it, or stopped everything. */
export function PlanRuns(props: PlanRunsProps) {
  return <One key={props.goal.id} {...props} />
}

function One({ goal, pieces, since, lead, face, crew, ownerName, saving, off, onPause, onGoOn, onStop, onWrite, onTalk }: PlanRunsProps) {
  const { state } = goal
  const everybody = { crew, ownerName }
  const proven = pieces.filter(isProven).length
  const began = useClock((now) => (when(since, now, 'on') === 'today' ? when(since, now, 'time') : when(since, now, 'on')))
  return (
    <Sheet>
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{leadsInWords(lead, state)}</Words>} title={goal.text}>
        <span className="lead-top-acts">
          <Button icon="write" onPress={() => { onWrite('Change the plan: ') }}>Change it</Button>
          <RunButtons {...{ goal, pieces, saving, off, onPause, onGoOn, onStop }} />
        </span>
      </SheetHead>
      <div className="lead-far">
        <span className="lead-far-bar" aria-hidden="true">
          {pieces.map(({ issue }, i) => <span key={issue} data-done={i < proven || undefined} />)}
        </span>
        <span>{`${provenOf(pieces)}, since ${began}`}</span>
      </div>
      <Held {...{ goal, saving }} />
      <Pieces groups={groupsOf(pieces, state)} goal={state} all={pieces} {...everybody}>
        <Besides goal={goal} {...everybody} />
      </Pieces>
    </Sheet>
  )
}

/** What came of "Pause", "Go on…" and "Stop everything": why one didn't work, and why nothing goes on. */
export function Held({ goal, saving }: Pick<PlanRunsProps, 'goal' | 'saving'>) {
  return (
    <>
      <Refused what="Not paused.">{saving[PAUSE]?.refused}</Refused>
      <Refused what="It didn’t open.">{saving[GO_ON]?.refused}</Refused>
      <Refused what="Not stopped.">{saving[STOP]?.refused}</Refused>
      <WhyHeld goal={goal} />
    </>
  )
}

function WhyHeld({ goal: { state, paused_at: pausedAt, stopped } }: { goal: GoalView }) {
  const at = state === 'paused' ? pausedAt : state === 'stopped' ? stopped?.at : null
  const time = useClock((now) => (at == null ? '' : ` ${atTime(at, now)}`))
  if (state === 'paused') {
    return (
      <Tell mark={<Icon name="pause" size={22} color="acc" />}>
        <strong>{`You paused this${time}.`}</strong> Whoever works now finishes their step. <span>Nothing new starts, and nothing is merged.</span>
      </Tell>
    )
  }
  if (state === 'stopped') {
    return (
      <Tell mark={<Stop size={16} />}>
        <strong>{`You stopped everything${time}.`}</strong> Nothing starts until you say so, also when the Mac starts again.
      </Tell>
    )
  }
  return <Tell />
}

/** What a stop couldn't end: what GitHub had already, and whoever the owner opened by hand. */
export function Besides({ goal: { state, stopped }, ...everybody }: Everybody & { goal: GoalView }) {
  return state === 'stopped' && stopped && <NotEnded stopped={stopped} {...everybody} />
}

function NotEnded({ stopped: { sent_already: sent, not_ours: asked }, crew, ownerName }: Everybody & { stopped: StoppedView }) {
  const times = useClock((now) => sent.map(({ at }) => atTime(at, now)).join('\n')).split('\n')
  return (
    <>
      {sent.length > 0 && <GroupHead title="Was on its way already" />}
      {sent.map(({ pull, issue }, i) => (
        <Other
          key={`pull ${String(pull)}`}
          id={`pull ${String(pull)}`}
          at={[i === 0, i === sent.length - 1]}
          mark={<Icon name="pr" size={19} color="check" />}
          title={`Pull request ${String(pull)}${issue === null ? '' : `, for ${issue},`} was merged ${times[i] ?? ''}`}
          sub="GitHub had it already, so it couldn’t be called back."
        />
      ))}
      {asked.length > 0 && <GroupHead title="Asked to stop, because you opened them yourself" />}
      {asked.map((one, i) => {
        const id = `asked ${String(one.crew)} ${one.issue ?? ''}`
        return (
          <Other
            key={id}
            id={id}
            at={[i === 0, i === asked.length - 1]}
            mark={<FaceOf who={one.crew} {...{ crew, ownerName }} size={26} />}
            title={`${nameOf(one.crew, crew)}${one.issue === null ? '' : `, on ${one.issue}`}`}
            sub={one.heard_at === null && !one.has_stopped ? `Close it in ${one.where} if it can’t wait.` : `In ${one.where}.`}
          >
            <Heard asked={one} />
          </Other>
        )
      })}
    </>
  )
}

/** How far the request has come. VoiceOver hears when that changes. */
function Heard({ asked: { heard_at: at, has_stopped: hasStopped } }: { asked: AskedToStop }) {
  const time = useClock((now) => (at === null ? '' : atTime(at, now)))
  const isWaiting = at === null && !hasStopped
  return (
    <span className="lead-piece-state lead-heard-it" data-loud={isWaiting || undefined} role="status" style={{ color: `var(--${isWaiting ? 'prog' : 'mut'})` }}>
      {hasStopped ? <Stop isQuiet size={9} /> : <Icon name={isWaiting ? 'away' : 'check'} size={15} />}
      <span>{hasStopped ? 'Stopped' : isWaiting ? 'Hasn’t heard it yet' : `Heard it ${time}`}</span>
    </span>
  )
}
