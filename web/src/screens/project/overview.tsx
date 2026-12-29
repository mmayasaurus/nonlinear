import { useRef, useState } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { Course, TableButton, WhenFinished } from '../planning/course.tsx'
import type { Flow, Milestone, NoPace, Pace, PlannedProject, ProjectUpdate } from '../planning/made-of.ts'
import { Counting, Progress, SMALL, Ways, type OnShow, type OnShowIssues, type Way } from '../planning/pieces.tsx'
import { isFinished, stepWords } from '../planning/words.ts'
import { useNarrow } from '../usage/narrow.ts'
import { About } from './about.tsx'
import { Update, UpdateInShort } from './latest.tsx'
import './overview.css'

export type PlanWay = 'overview' | 'goal' | 'updates'
const everyWay: readonly Way<PlanWay>[] = [
  { id: 'overview', name: 'Overview', icon: 'stats' },
  { id: 'goal', name: 'Goal', icon: 'goal' },
  { id: 'updates', name: 'Updates', icon: 'text' },
]

export type ProjectDays = Pick<PlannedProject['project'], 'starts_on' | 'due_on'>

export interface OverviewProps {
  planned: PlannedProject
  /** The other projects of its team. */
  others: readonly PlannedProject[]
  crew: readonly CrewView[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  /** Nothing while the numbers come. */
  course: { flow: Flow; pace: Pace | NoPace } | null
  /** So many whole weeks it takes before a day is named. `null`: never. */
  sayAfter: number | null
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
  off?: string | undefined
}

/** The first view of a project's `Plan`: its steps, how the work goes, and the latest update. */
export function Overview(props: OverviewProps) {
  // Another project begins anew.
  return <Inside key={props.planned.project.id} {...props} />
}

function Inside(props: OverviewProps) {
  const { planned: { project, steps }, today, course, sayAfter, update, ways, onWay, onShow, onShowIssues, onAddStep, onWriteUpdate, off } = props
  const [asTable, setAsTable] = useState(false)
  const finished = steps.filter(isFinished).length
  /** The present step is the first one that isn't finished. */
  const here = steps.find((step) => !isFinished(step))?.id
  const lines = useNextLine()
  const [isNarrow, watch] = useNarrow(SMALL)
  const whole = useRef<HTMLElement>(null)
  return (
    <>
      <Ways label="Ways to look at the plan" ways={everyWay.filter(({ id }) => id === 'overview' || ways.includes(id))} way="overview" onWay={onWay} />
      <div ref={watch} className="overview" data-alone={ways.every((way) => way === 'overview') || undefined}>
        <div className="overview-main">
          {project.goal !== '' && <p className="overview-goal"><Words>{project.goal}</Words></p>}
          {isNarrow && update && <UpdateInShort update={update} onRead={() => { whole.current?.focus() }} />}
          <section aria-label="Steps">
            <div className="course-head">
              <h2>Steps</h2>
              {steps.length > 0 && <span className="plan-quiet">{number(finished)} of {number(steps.length)} finished</span>}
              <Button look="quiet" size="small" icon="plus" off={off} onPress={onAddStep}>Add a step</Button>
            </div>
            {steps.length === 0
              ? <p className="plan-quiet">No steps yet. A step is a part of the project that can be finished by itself.</p>
              : <ol className="steps" ref={lines}>{steps.map((step) => <Step key={step.id} step={step} today={today} isHere={step.id === here} onShow={onShow} off={off} />)}</ol>}
          </section>
          <section aria-label="Issues, week by week">
            <div className="course-head">
              <h2>Issues, week by week</h2>
              {course && course.flow.points.length > 0 && <TableButton asTable={asTable} onChange={setAsTable} />}
            </div>
            {!course ? <Counting off={off} /> : course.flow.points.at(-1)?.all.issues === undefined || course.flow.points.every(({ all }) => all.issues === 0) ? (
              <p className="plan-quiet">Nothing is in this project yet. As soon as an issue is, it shows here week by week.</p>
            ) : (
              <>
                {sayAfter !== null && <WhenFinished pace={course.pace} today={today} first={course.flow.points[0]?.day ?? today} needs={sayAfter} all={course.flow.points.at(-1)?.all.issues ?? 0} />}
                <Course label="Issues, week by week" today={today} flow={course.flow} asTable={asTable} height={isNarrow ? 104 : 288} onPick={(day, which) => { onShow({ project: project.id }, which, day) }} off={off} />
              </>
            )}
          </section>
        </div>
        <aside aria-label="About the project" className="overview-side">
          <Update ref={whole} today={today} update={update} crew={props.crew} onShowIssues={onShowIssues} onWrite={onWriteUpdate} off={off} />
          <About {...props} />
        </aside>
      </div>
    </>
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
        {all === 0 ? <span className="plan-quiet">No issues yet</span> : (
          <>
            <span className="plan-whole"><Opens label={`${number(done)} of ${number(all)} done in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{number(done)} of {number(all)}</strong> done</Opens>{begun > 0 && ','}</span>
            {begun > 0 && <> <Opens label={`${number(begun)} begun in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{number(begun)} begun</Opens></>}
          </>
        )}
      </div>
    </li>
  )
}
