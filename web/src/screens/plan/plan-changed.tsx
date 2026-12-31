import { diffWords } from 'diff'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Bar, Sheet, SheetHead } from './frame.tsx'
import type { GoalView, PlanChange, RunningPiece } from './made-of.ts'
import { Long } from './offer.tsx'
import { Pieces } from './pieces.tsx'
import { Besides, Held, RunButtons, type RunButtonsProps } from './plan-runs.tsx'
import { LOOK } from './plan-waits.tsx'
import { doesIt, nameOf, type Everybody } from './who.tsx'
import { atTime, farInWords, groupsOf, stepsOf, type LeadName } from './words.ts'

export const LEAVE = 'leave the changes'

interface PlanChangedProps extends Omit<RunButtonsProps, 'goal'>, Everybody {
  goal: GoalView
  /** When the orchestrator changed its plan. */
  at: number
  changes: readonly PlanChange[]
  /** The steps that are as they were. They go on meanwhile. */
  same: readonly RunningPiece[]
  lead: LeadName
  face: string | null
  /** None of the changes counts, and the plan stays the one that the owner said yes to. */
  onLeave: () => void
  /** Brings up the window of the Mac in which the yes is given. */
  onLook: () => void
  onTalk: () => void
}

/** What is different from the plan that the owner said yes to, each change with its reason. That plan
    goes on meanwhile, so "Pause" and "Stop everything" stand where they do on its own page. */
export function PlanChanged({ goal, pieces, at, changes, same, lead, face, crew, ownerName, saving, off, onPause, onGoOn, onStop, onLeave, onLook, onTalk }: PlanChangedProps) {
  const list = useNextLine()
  const time = useClock((now) => atTime(at, now))
  const count = changes.length
  const isHeld = goal.state === 'paused' || goal.state === 'stopped'
  const isLeaving = saving[LEAVE]?.isSaving ?? false
  const isLooking = saving[LOOK]?.isSaving ?? false
  return (
    <Sheet
      bar={
        <Bar
          no={
            <>
              <Refused what="It didn’t open.">{saving[LOOK]?.refused}</Refused>
              <Refused what="Nothing was changed.">{saving[LEAVE]?.refused}</Refused>
            </>
          }
          actions={
            <>
              <Button isPending={isLeaving} isDisabled={isLooking} off={off} onPress={onLeave}>Keep approved plan</Button>
              <Button look="primary" icon="list" isPending={isLooking} isDisabled={isLeaving} off={off} onPress={onLook}>Review and start</Button>
            </>
          }
        >
          <p><strong>{count === 1 ? 'This change needs your approval.' : `These ${String(count)} changes need your approval.`}</strong></p>
          <p>{isHeld ? 'Until then, the plan you approved stays in effect.' : `Your approved plan continues without ${count === 1 ? 'this change' : 'these changes'}.`}</p>
        </Bar>
      }
    >
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{`${lead.start}’s plan, changed ${time}`}</Words>} title={goal.text}>
        <span className="lead-top-acts"><RunButtons {...{ goal, pieces, saving, off, onPause, onGoOn, onStop }} /></span>
      </SheetHead>
      <Held {...{ goal, saving }} />
      <section className="lead-changes">
        <h3>Changed since approval <small>{`${String(count)} ${count === 1 ? 'change' : 'changes'}`}</small></h3>
        <ul ref={list} aria-label="Changed since approval">
          {changes.map((change) => <Change key={change.key} {...{ change, crew, lead, face }} />)}
        </ul>
      </section>
      {same.length > 0 && goal.state !== 'stopped' && (
        <div className="lead-fold">
          <Button look="plain" off="Comes later">
            <Icon name="chevron" size={13} color="mut" />
            <span>{`${stepsOf(same.length)} as before`} <small>{farInWords(same)}</small></span>
          </Button>
        </div>
      )}
      <Pieces groups={goal.state === 'stopped' ? groupsOf(pieces, 'stopped') : []} goal={goal.state} all={pieces} {...{ crew, ownerName }}>
        <Besides {...{ goal, crew, ownerName }} />
      </Pieces>
    </Sheet>
  )
}

function Change({ change: { key, title, why, what }, crew, lead, face }: { change: PlanChange; crew: Everybody['crew']; lead: LeadName; face: string | null }) {
  const [kind, inside]: [string, ReactNode] =
    'new_step' in what
      ? ['New step', <NewStep key="in" what={what.new_step} crew={crew} />]
      : 'who' in what
        ? ['Somebody else', <WasNow key="in" was={doesIt(what.who.was, crew)} now={<><strong><Words>{nameOf(what.who.now, crew)}</Words></strong> {what.who.now === 'owner' ? 'do' : 'does'} it</>} />]
        : ['“Done means”', <WasNow key="in" was={what.done_means.was} now={<Added was={what.done_means.was} now={what.done_means.now} />} />]
  return (
    <li data-key={key} className="lead-change">
      <span className="lead-change-kind">{kind}</span>
      <div>
        <h4><Words>{title}</Words></h4>
        {inside}
        {why.trim() !== '' && (
          <p className="lead-card-why">
            <Portrait name={lead.start} face={face} size={20} />
            <span><Long>{why.trim()}</Long></span>
          </p>
        )}
      </div>
    </li>
  )
}

function NewStep({ what: { who, checked_by: by, done_means: means }, crew }: { what: Extract<PlanChange['what'], { new_step: unknown }>['new_step']; crew: Everybody['crew'] }) {
  const checks = by === null ? '' : `, and ${by === 'owner' ? 'you check' : `${nameOf(by, crew)} checks`} it`
  return (
    <>
      <p><Words>{`${doesIt(who, crew)}${checks}.`}</Words></p>
      {means.length > 0 && <p><Words>{`Proven when: ${means.join('; ')}`}</Words></p>}
    </>
  )
}

function WasNow({ was, now }: { was: string; now: ReactNode }) {
  return (
    <dl>
      <dt>Was</dt>
      <dd><Words>{was}</Words></dd>
      <dt>Now</dt>
      <dd>{now}</dd>
    </dl>
  )
}

/** So long a text takes no time to compare. A longer one shows without what is new in it. */
const COMPARED = 2000

/** The new words of a line stand out. */
function Added({ was, now }: { was: string; now: string }) {
  if (was.length + now.length > COMPARED) return <Words>{now}</Words>
  return diffWords(was, now).flatMap(({ value, added, removed }, i) => (removed ? [] : added ? <strong key={i}><Words>{value}</Words></strong> : <Words key={i}>{value}</Words>))
}
