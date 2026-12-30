import { useRef, useState, type RefObject } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Title } from '../../parts/title.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { Goes } from '../goes.tsx'
import { Course, TableButton, WhenFinished } from '../planning/course.tsx'
import { SayAfter } from '../planning/say-after.tsx'
import type { Flow, Milestone, NoPace, Pace, PlannedProject, ProjectUpdate } from '../planning/made-of.ts'
import { Counting, Progress, SMALL, type OnShow, type OnShowIssues } from '../planning/pieces.tsx'
import { isFinished, stepWords } from '../planning/words.ts'
import { MoreOptions } from '../team/step.tsx'
import { useNarrow } from '../usage/narrow.ts'
import { About } from './about.tsx'
import { Update, UpdateInShort } from './latest.tsx'
import { OnTheTimeline, WaitsNote } from './waits.tsx'
import { overlap, waitsFor } from './overlap.ts'
import { PlanWays, type PlanWay } from './ways.tsx'
import './overview.css'

export type ProjectDays = Pick<PlannedProject['project'], 'starts_on' | 'due_on'>

export interface OverviewProps {
  planned: PlannedProject
  /** The other projects of its team. */
  others: readonly PlannedProject[]
  crew: readonly CrewView[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  /** Nothing while the numbers come. `needs` is the choice of weeks that `pace` was worked out for: as
      long as that isn't `sayAfter`, no day is named. */
  course: { flow: Flow; pace: Pace | NoPace; needs: number | null } | null
  /** So many whole weeks it takes before a day is named. `null`: never. */
  sayAfter: number | null
  onSayAfter: (weeks: number | null) => void
  /** The last one that is out. */
  update: ProjectUpdate | null
  /** The views of `Plan` that are there. The overview always is. */
  ways: readonly PlanWay[]
  onWay: (way: PlanWay) => void
  projectHref: (id: number) => string
  onShow: OnShow
  onShowIssues: OnShowIssues
  /** Opens what a new step is written in. */
  onAddStep: () => void
  /** Opens what the next update is written in. */
  onWriteUpdate: () => void
  /** Each of these gives back what ends when the server has answered, with a yes or a no. `from`
      is what stood there when the choices opened, so that the server can ask if somebody else
      changed it meanwhile. */
  onState: (to: string, from: string) => Promise<unknown>
  onLead: (to: string | null, from: string | null) => Promise<unknown>
  /** Both days in one change: a beginning after the end takes the end away. */
  onDays: (to: ProjectDays, from: ProjectDays) => Promise<unknown>
  onWaitsFor: (project: number, on: boolean) => Promise<unknown>
  /** Moves both days of this project by so many, and no other project. */
  onShift: (days: number) => Promise<unknown>
  /** The timeline of all projects. Without it there is no link to it. */
  timelineHref?: string | undefined
  off?: string | undefined
}

/** The first view of a project's `Plan`: its steps, how the work goes, and the latest update. */
export function Overview(props: OverviewProps) {
  // Another project begins anew.
  return <Inside key={props.planned.project.id} {...props} />
}

function Inside(props: OverviewProps) {
  const { planned, others, today, update, ways, onWay, onShow, onShowIssues, onAddStep, onWriteUpdate, onShift, onWaitsFor, timelineHref, off } = props
  const { project, steps } = planned
  /** Nothing has begun yet: no step is the present one, there is no graph, and nobody asks for an update. */
  const isPlanned = project.state === 'planned'
  /** The present step is the first one that isn't finished. */
  const here = isPlanned ? undefined : steps.find((step) => !isFinished(step))?.id
  const lines = useNextLine()
  const [isNarrow, watch] = useNarrow(SMALL)
  const whole = useRef<HTMLElement>(null)
  const list = useRef<HTMLElement>(null)
  const early = overlap(planned, others)
  const waits = waitsFor(planned, others).map((one) => one.project.name)
  return (
    <>
      <PlanWays way="overview" ways={ways} onWay={onWay} />
      <div ref={watch} className="overview" data-alone={ways.every((way) => way === 'overview') || undefined}>
        <div className="overview-main">
          {early && <WaitsNote key={early.other.project.id} {...{ planned, today, onShift, onWaitsFor, off }} overlap={early} returnTo={() => list.current} />}
          {project.goal !== '' && <p className="overview-goal"><Words>{project.goal}</Words></p>}
          {early && <OnTheTimeline {...{ planned, today, timelineHref }} overlap={early} returnTo={() => list.current} />}
          {isNarrow && update && <UpdateInShort update={update} whole={whole} />}
          <section ref={list} tabIndex={-1} aria-label="Steps">
            <div className="course-head">
              <h2>Steps</h2>
              {steps.length > 0 && <span className="plan-quiet">{number(steps.filter(isFinished).length)} of {number(steps.length)} finished</span>}
              {steps.length > 0 && <Goes to={list} className="step-add"><Button look="quiet" size="small" icon="plus" off={off} onPress={onAddStep}>Add a step</Button></Goes>}
            </div>
            {steps.length === 0
              ? (
                <Empty title="No steps yet" icon="list" actions={<Goes to={list}><Button off={off} onPress={onAddStep}>Add a step</Button></Goes>}>
                  Steps are the parts of a project that are finished one after the other. Your agents do the present one first.
                </Empty>
              )
              : <ol className="plan-steps" ref={lines}>{steps.map((step) => <Step key={step.id} step={step} today={today} isHere={step.id === here} onShow={onShow} off={off} />)}</ol>}
            {isPlanned && waits.length > 0 && (
              <p className="overview-agents plan-quiet">
                Until <Words>{listed(waits)}</Words> {waits.length === 1 ? 'is' : 'are'} finished, your agents get these issues last, and each of them says: “Waits for the {waits.length === 1 ? 'project' : 'projects'} <Words>{listed(waits)}</Words>.” Whoever wants to can begin on one all the same.
              </p>
            )}
          </section>
          {!isPlanned && <WeekByWeek {...props} isNarrow={isNarrow} steps={list} />}
        </div>
        <aside aria-label="About the project" className="overview-side">
          <Update ref={whole} today={today} update={update} isPlanned={isPlanned} crew={props.crew} onShowIssues={onShowIssues} onWrite={onWriteUpdate} off={off} />
          <About {...props} />
        </aside>
      </div>
    </>
  )
}

/** The graph, when it is finished if it goes on like this, and what can be set or opened there. */
function WeekByWeek({ planned: { project }, today, course, sayAfter, onSayAfter, onShow, onShowIssues, isNarrow, steps, off }: OverviewProps & { isNarrow: boolean; steps: RefObject<HTMLElement | null> }) {
  const week = useRef<HTMLElement>(null)
  const back = () => week.current ?? steps.current
  const [asTable, setAsTable] = useState(false)
  const points = course?.flow.points ?? []
  const all = points.at(-1)?.all.issues ?? 0
  /** On one of its days at least. Otherwise there is no graph, and no table either. */
  const hasIssues = points.some((point) => point.all.issues > 0)
  const pace = course?.pace
  /** The numbers are still those for another choice of weeks. New ones come. */
  const isOld = course !== null && course.needs !== sayAfter
  /** Those that came in the weeks in which more came than went. */
  const added = !isOld && typeof pace === 'object' && 'more_comes_than_goes' in pace && sayAfter !== null ? pace.more_comes_than_goes.added : []
  return (
    <section ref={week} tabIndex={-1} aria-label="Issues, week by week">
      <div className="course-head">
        <h2>Issues, week by week</h2>
        {hasIssues && <TableButton asTable={asTable} onChange={setAsTable} />}
      </div>
      {!course ? <Counting off={off} /> : !hasIssues ? (
        <p className="plan-quiet">Nothing is in this project yet. As soon as an issue is, it shows here week by week.</p>
      ) : (
        <>
          {sayAfter !== null && (isOld ? <Counting off={off} /> : <WhenFinished pace={course.pace} today={today} first={points[0]?.day ?? today} needs={sayAfter} all={all} />)}
          <Course label="Issues, week by week" today={today} flow={course.flow} asTable={asTable} height={isNarrow ? 104 : 288} onPick={(day, which) => { onShow({ project: project.id }, which, day) }} off={off} />
          {added.length > 0 && (
            <WhileHere className="course-more" returnTo={back}><Button onPress={() => { onShowIssues(added, 'Added in these weeks') }}>{added.length === 1 ? 'Show the one that was added' : `Show the ${number(added.length)} that were added`}</Button></WhileHere>
          )}
          {/* Opening “More options” here didn't take it away. */}
          <WhileHere className="course-more" returnTo={back} isOwn={() => false}>{(returnTo) => (
            <MoreOptions count={1} about="You don’t need this."><SayAfter returnTo={returnTo} value={sayAfter} off={off} onChange={onSayAfter} /></MoreOptions>
          )}</WhileHere>
        </>
      )}
    </section>
  )
}

function Step({ step, today, isHere, onShow, off }: { step: Milestone; today: string; isHere: boolean; onShow: OnShow; off: string | undefined }) {
  const { id, name, all, done, begun } = step
  const isDone = isFinished(step)
  const of = { milestone: id }
  return (
    <li className="step" data-key={id}>
      <StatusMark kind={isDone ? 'done' : isHere ? 'progress' : 'todo'} name={isDone ? 'Finished' : isHere ? 'The present step' : 'Not finished'} />
      <div className="step-words">
        <div className="step-name"><Title>{name}</Title>{isHere && <span className="step-now">Now</span>}</div>
        <div className="plan-quiet">{stepWords(step, today)}</div>
      </div>
      <Progress done={done} all={all} />
      <div className="step-count">
        {all === 0 ? <span className="plan-quiet">{isDone ? 'No issues any more' : 'No issues yet'}</span> : (
          <>
            <span className="plan-whole"><Opens label={`${number(done)} of ${number(all)} done in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{number(done)} of {number(all)}</strong> done</Opens>{begun > 0 && ','}</span>
            {begun > 0 && <> <Opens label={`${number(begun)} begun in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{number(begun)} begun</Opens></>}
          </>
        )}
      </div>
    </li>
  )
}
