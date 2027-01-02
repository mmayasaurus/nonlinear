import { useRef, useState, type RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { Problem } from '../panes/sending.tsx'
import type { Writing } from '../panes/store.ts'
import { Course, TableButton, WhenFinished } from '../planning/course.tsx'
import { SayAfter } from '../planning/say-after.tsx'
import type { Facts, Flow, NoPace, Pace, PlannedProject, ProjectUpdate, UpdateDraft } from '../planning/made-of.ts'
import { Counting, Progress, SMALL, type OnShow, type OnShowIssues } from '../planning/pieces.tsx'
import { dueWords } from '../planning/words.ts'
import { MoreOptions } from '../team/step.tsx'
import { useNarrow } from '../usage/narrow.ts'
import { About } from './about.tsx'
import { Goal } from './goal.tsx'
import { DraftWaits, Update, UpdateInShort, type OnVersions } from './latest.tsx'
import { Milestones, type MilestonesProps } from './milestones.tsx'
import { OnTheTimeline, WaitsNote } from './waits.tsx'
import { overlaps, waitsFor } from './overlap.ts'
import type { WrittenUpdate } from './updates.tsx'
import { PlanWays, type PlanWay } from './ways.tsx'
import './overview.css'

export type ProjectDays = Pick<PlannedProject['project'], 'starts_on' | 'due_on'>

export interface OverviewProps {
  planned: PlannedProject
  /** The other projects of its team, and those of another team that it waits for or that wait for it. */
  others: readonly PlannedProject[]
  /** The picker also offers projects on other teams with no link yet. */
  projects?: readonly PlannedProject['project'][]
  crew: readonly CrewView[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  /** `null` while the numbers come. `needs` is the choice of weeks that `pace` was worked out for: as
      long as that isn't `sayAfter`, no day is named. Without it nobody counts from day to day, and only how it
      stands now shows. */
  course?: { flow: Flow; pace: Pace | NoPace; needs: number | null } | null | undefined
  /** Why the numbers of the weeks couldn't be loaded just now. Those that are there are the last ones. */
  noCourse?: string | undefined
  /** So many whole weeks it takes before a day is named. `null`: never. */
  sayAfter: number | null
  onSayAfter: (weeks: number | null) => void
  /** The last one that is out. */
  update: ProjectUpdate | null
  /** An update that waits to be published, with what was counted since the last one. */
  waiting?: { draft: UpdateDraft; since: Facts } | null | undefined
  onPublish: (update: WrittenUpdate) => Promise<unknown>
  /** An update was sent before somebody looked at something else and came back. */
  isUpdateOnItsWay?: boolean
  /** What it is for, as it is written here. */
  goal: Writing
  isGoalSaving: boolean
  /** The drafts of this project: a milestone, and the next update. */
  writing: Drafting
  updateFields?: readonly string[]
  onVersions?: OnVersions
  /** The views of `Plan` that are there. The overview always is. */
  ways: readonly PlanWay[]
  onWay: (way: PlanWay) => void
  projectHref: (id: number) => string
  onShow: OnShow
  onShowIssues: OnShowIssues
  onNewIssue?: MilestonesProps['onNewIssue']
  onSaveMilestone: MilestonesProps['onSave']
  onMoveMilestone: MilestonesProps['onMove']
  onTrashMilestone: MilestonesProps['onTrash']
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
  /** Move both dates together, optionally with the named projects that depend on this one. */
  onShift: (days: number, also?: readonly PlannedProject['project'][]) => Promise<unknown>
  /** The timeline of all projects. Without it there is no link to it. */
  timelineHref?: string | undefined
  roomHref?: string | undefined
  off?: string | undefined
}

/** The first view of a project's `Plan`: what it is for, its milestones, how the work goes, and the latest update. */
export function Overview(props: OverviewProps) {
  // Another project begins anew.
  return <Inside key={props.planned.project.id} {...props} />
}

function Inside(props: OverviewProps) {
  const { planned, others, today, update, ways, onWay, onShow, onShowIssues, onWriteUpdate, onShift, onWaitsFor, timelineHref, off } = props
  const { project, steps } = planned
  const isPlanned = project.state === 'planned'
  const [isNarrow, watch] = useNarrow(SMALL)
  const whole = useRef<HTMLElement>(null)
  const list = useRef<HTMLElement>(null)
  // Every warning moves the same dates. Wait for one change before offering another.
  const [shifting, setShifting] = useState(false)
  const shift: OverviewProps['onShift'] = async (...args) => {
    setShifting(true)
    try {
      await onShift(...args)
    } finally {
      setShifting(false)
    }
  }
  const early = overlaps(planned, others)
  const following = others.filter((one) => one.waits_for.includes(project.id) && one.project.state === 'planned' && one.project.starts_on !== null).map((one) => one.project)
  const waits = waitsFor(planned, others).map((one) => one.project.name)
  return (
    <>
      <PlanWays way="overview" ways={ways} onWay={onWay} />
      <div ref={watch} className="overview" data-alone={ways.every((way) => way === 'overview') || undefined}>
        <div className="overview-main">
          {early.map((one) => <WaitsNote key={one.other.project.id} onShift={shift} {...{ planned, today, shifting, onWaitsFor, off, following }} overlap={one} returnTo={() => list.current} />)}
          <Goal goal={project.goal} outside={planned.outside === true} writing={props.goal} isSaving={props.isGoalSaving} off={off} />
          {early.map((one) => <OnTheTimeline key={one.other.project.id} {...{ planned, today, timelineHref }} overlap={one} returnTo={() => list.current} />)}
          {isNarrow && (props.waiting ?? update) && <UpdateInShort update={update} draft={props.waiting?.draft} whole={whole} />}
          <section ref={list} tabIndex={-1} aria-label="Milestones">
            <Milestones ref={list} onNewIssue={props.onNewIssue} milestones={steps} onSave={props.onSaveMilestone} onMove={props.onMoveMilestone} onTrash={props.onTrashMilestone} {...{ today, onShow, off }} writing={props.writing} />
            {(isPlanned || project.state === 'started') && waits.length > 0 && (
              <p className="overview-agents plan-quiet">
                This project depends on <Words>{listed(waits)}</Words>. Agents see its issues last in each group, urgent and non-urgent. They can still claim them.
              </p>
            )}
          </section>
          {props.course === undefined
            ? <><InAll planned={planned} onShow={onShow} off={off} /><Problem>{props.noCourse && `Couldn’t load weekly progress. ${props.noCourse}`}</Problem></>
            : !isPlanned && <WeekByWeek {...props} course={props.course} isNarrow={isNarrow} steps={list} />}
        </div>
        <aside aria-label="About the project" className="overview-side">
          {props.waiting
            ? <DraftWaits ref={whole} {...props.waiting} {...{ planned, today, onShowIssues, off }} lastDay={update} crew={props.crew} isBegun={(props.updateFields ?? ['update', 'update health']).some((name) => props.writing.drafts[name] !== undefined)} onPublish={props.onPublish} isOnItsWay={props.isUpdateOnItsWay === true} onWrite={onWriteUpdate} roomHref={props.roomHref} />
            : <Update ref={whole} today={today} update={update} isPlanned={isPlanned} crew={props.crew} onShowIssues={onShowIssues} onVersions={props.onVersions} onWrite={onWriteUpdate} off={off} />}
          <About {...props} />
        </aside>
      </div>
    </>
  )
}

/** How far all of it is, by its issues: also those that are in no milestone. */
function InAll({ planned: { project: { id, name }, all, begun, done }, onShow, off }: Pick<OverviewProps, 'planned' | 'onShow' | 'off'>) {
  const of = { project: id }
  return (
    <section aria-label="Issue totals">
      <div className="course-head"><h2>Issues</h2></div>
      {all === 0 ? <p className="plan-quiet">Add an issue to start tracking progress.</p> : (
        <div className="in-all">
          <Progress done={done} all={all} />
          <p>
            <span className="plan-whole"><Opens label={`${number(done)} of ${number(all)} done in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{number(done)} of {number(all)}</strong> done</Opens>{begun > 0 && ','}</span>
            {begun > 0 && <> <Opens label={`${number(begun)} begun in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{number(begun)} begun</Opens></>}
          </p>
        </div>
      )}
    </section>
  )
}

/** The graph, when it is finished if it goes on like this, and what can be set or opened there. */
function WeekByWeek({ planned: { project, due_by }, today, course, noCourse, sayAfter, onSayAfter, onShow, onShowIssues, isNarrow, steps, off }: OverviewProps & { course: NonNullable<OverviewProps['course']> | null; isNarrow: boolean; steps: RefObject<HTMLElement | null> }) {
  const week = useRef<HTMLElement>(null)
  const back = () => week.current ?? steps.current
  const [asTable, setAsTable] = useState(false)
  const points = course?.flow.points ?? []
  const until = project.due_on && project.due_on > today ? project.due_on : undefined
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
      <Problem>{noCourse && `Couldn’t update these numbers. ${noCourse}`}</Problem>
      {!course ? <Counting off={off} /> : !hasIssues ? (
        <p className="plan-quiet">Add an issue to see weekly progress here.</p>
      ) : (
        <>
          {sayAfter !== null && (isOld ? <Counting off={off} /> : <WhenFinished pace={course.pace} today={today} first={points[0]?.day ?? today} needs={sayAfter} all={all} />)}
          {until && <p className="plan-quiet">End date <strong>{dueWords(until, due_by, today)}</strong></p>}
          <Course label="Issues, week by week" until={until} today={today} flow={course.flow} asTable={asTable} height={isNarrow ? 104 : 288} onPick={(day, which) => { onShow({ project: project.id }, which, day) }} off={off} />
          {added.length > 0 && (
            <WhileHere className="course-more" returnTo={back}><Button onPress={() => { onShowIssues(added, 'Issues added during this period') }}>{added.length === 1 ? 'Show added issue' : `Show ${number(added.length)} added issues`}</Button></WhileHere>
          )}
          {/* Opening “More options” here didn't take it away. */}
          <WhileHere className="course-more" returnTo={back} isOwn={() => false}>{(returnTo) => (
            <MoreOptions count={1} about="Set when to show a finish date estimate."><SayAfter returnTo={returnTo} value={sayAfter} off={off} onChange={onSayAfter} /></MoreOptions>
          )}</WhileHere>
        </>
      )}
    </section>
  )
}
