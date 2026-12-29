import { useState, type ReactElement, type ReactNode } from 'react'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { dayAt } from '../../parts/days.ts'
import { Leads } from '../../parts/link.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Opens } from '../../parts/numbers.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import { useGoesOn } from '../panes/goes-on.ts'
import { Course, TableButton, WhenFinished } from '../planning/course.tsx'
import type { Flow, Milestone, NoPace, Pace, PlannedProject, ProjectUpdate } from '../planning/made-of.ts'
import { Counting, HealthWord, Progress, Ways, type OnShow, type OnShowIssues, type Way } from '../planning/pieces.tsx'
import { dueWords, isFinished, range, stepWords } from '../planning/words.ts'
import { states } from './settings.tsx'
import './overview.css'

export type PlanWay = 'overview' | 'goal' | 'updates'
const everyWay: readonly Way<PlanWay>[] = [
  { id: 'overview', name: 'Overview', icon: 'stats' },
  { id: 'goal', name: 'Goal', icon: 'goal' },
  { id: 'updates', name: 'Updates', icon: 'text' },
]

export interface OverviewProps {
  planned: PlannedProject
  /** The other projects of its team. */
  others: readonly PlannedProject[]
  crew: readonly CrewView[]
  /** Nothing while the numbers come. */
  course: { flow: Flow; pace: Pace | NoPace } | null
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
  onDay: (which: 'starts_on' | 'due_on', to: string | null, from: string | null) => Promise<unknown>
  onWaitsFor: (project: number, on: boolean) => Promise<unknown>
  off?: string | undefined
}

/** The first view of a project's `Plan`: its steps, how the work goes, and the latest update. */
export function Overview(props: OverviewProps) {
  // Another project begins anew.
  return <Inside key={props.planned.project.id} {...props} />
}

function Inside(props: OverviewProps) {
  const { planned: { project, steps }, course, update, ways, onWay, onShow, onShowIssues, onAddStep, onWriteUpdate, off } = props
  const [asTable, setAsTable] = useState(false)
  const finished = steps.filter(isFinished).length
  /** The present step is the first one that isn't finished. */
  const here = steps.find((step) => !isFinished(step))?.id
  const lines = useNextLine()
  return (
    <>
      <Ways label="Ways to look at the plan" ways={everyWay.filter(({ id }) => id === 'overview' || ways.includes(id))} way="overview" onWay={onWay} />
      <div className="overview" data-alone={ways.every((way) => way === 'overview') || undefined}>
        <div className="overview-main">
          {project.goal !== '' && <p className="overview-goal"><Words>{project.goal}</Words></p>}
          <section aria-label="Steps">
            <div className="course-head">
              <h2>Steps</h2>
              {steps.length > 0 && <span className="plan-quiet">{finished} of {steps.length} finished</span>}
              <Button look="quiet" size="small" icon="plus" off={off} onPress={onAddStep}>Add a step</Button>
            </div>
            {steps.length === 0
              ? <p className="plan-quiet">No steps yet. A step is a part of the project that can be finished by itself.</p>
              : <ol className="steps" ref={lines}>{steps.map((step) => <Step key={step.id} step={step} isHere={step.id === here} onShow={onShow} off={off} />)}</ol>}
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
                <WhenFinished pace={course.pace} />
                <Course label="Issues, week by week" flow={course.flow} asTable={asTable} height={288} onPick={(day, which) => { onShow({ project: project.id }, which, day) }} off={off} />
              </>
            )}
          </section>
        </div>
        <aside aria-label="About the project" className="overview-side">
          <Update update={update} crew={props.crew} onShowIssues={onShowIssues} onWrite={onWriteUpdate} off={off} />
          <About {...props} />
        </aside>
      </div>
    </>
  )
}

function Step({ step, isHere, onShow, off }: { step: Milestone; isHere: boolean; onShow: OnShow; off: string | undefined }) {
  const today = useClock(dayAt)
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
            <span className="plan-whole"><Opens label={`${String(done)} of ${String(all)} done in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{done} of {all}</strong> done</Opens>{begun > 0 && ','}</span>
            {begun > 0 && <> <Opens label={`${String(begun)} begun in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{begun} begun</Opens></>}
          </>
        )}
      </div>
    </li>
  )
}

interface UpdateProps {
  update: ProjectUpdate | null
  crew: readonly CrewView[]
  onShowIssues: OnShowIssues
  onWrite: () => void
  off: string | undefined
}

/** The three parts never mix: what somebody said about it, the words, and what was counted. */
function Update({ update, crew, onShowIssues, onWrite, off }: UpdateProps) {
  return (
    <section aria-label="Latest update" className="update">
      <div className="update-head"><h2>Latest update</h2>{update && <span className="plan-quiet"><When at={update.at} form="day" /></span>}</div>
      {update
        ? <Said update={update} {...{ crew, onShowIssues }} />
        : <p className="plan-quiet">No update yet. One says in a few words how it is going, beside what Nonlinear counted.</p>}
      {/* One button for both, so that it keeps the focus. */}
      <Button off={off} onPress={onWrite}>{update ? 'Write the next one…' : 'Write the first one…'}</Button>
    </section>
  )
}

function Said({ update, crew, onShowIssues }: Omit<UpdateProps, 'update' | 'onWrite' | 'off'> & { update: ProjectUpdate }) {
  const today = useClock(dayAt)
  const { health, text, facts, drafted_by, published_by } = update
  const isOwn = drafted_by === published_by
  const who = isOwn ? `Written by ${inside(drafted_by)}` : `Written by ${inside(drafted_by)}, published by ${inside(published_by)}`
  const counted: [string[], string, boolean][] = [
    [facts.done, 'done', true], [facts.added, 'added', true], [facts.canceled, 'canceled', false],
    [facts.sent_back, 'sent back', false], [facts.stuck, 'stuck', false], [facts.waits_for_owner, 'waiting on you', false],
  ]
  const days = range(dayAt(facts.from), dayAt(facts.to), today)
  return (
    <>
      <p><HealthWord health={health} large /></p>
      <div className="update-text"><Markdown text={text} /></div>
      <p className="update-who plan-quiet">
        <Portrait name={whoName(drafted_by)} face={crew.find(({ name }) => name === drafted_by)?.portrait} owner={drafted_by === OWNER} size={20} silent />
        <span><Words>{who}</Words></span>
      </p>
      <div className="update-counted">
        <h3>Counted by Nonlinear, {days}</h3>
        <ul>
          {counted.filter(([issues, , always]) => always || issues.length > 0).map(([issues, what]) => (
            <li key={what}>
              {issues.length === 0 ? <><strong>0</strong> {what}</> : (
                <Opens label={`${String(issues.length)} ${what}, ${days}: show the issues`} onPress={() => { onShowIssues(issues, `${what.charAt(0).toUpperCase()}${what.slice(1)}, ${days}`) }}><strong>{issues.length}</strong> {what}</Opens>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

/** Inside a sentence the owner is "you". */
const inside = (name: string) => (name === OWNER ? 'you' : name)

/** Something that is chosen here and saved at once. `now` is what counts, also while it is on its
    way. The change says what stood there when its choices opened. */
function useChoice<V>(shown: V, isSame?: (a: V, b: V) => boolean) {
  const { now, sent } = useGoesOn(shown, isSame)
  const [seen, setSeen] = useState<{ value: V } | null>(null)
  return {
    now,
    onOpenChange: (isOpen: boolean) => { setSeen(isOpen ? { value: now } : null) },
    choose: (to: V, send: (from: V) => Promise<unknown>) => {
      if ((isSame ?? Object.is)(to, now)) return
      const over = sent(to)
      send(seen ? seen.value : now).then(over, over)
    },
  }
}

const sameList = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((one) => b.includes(one))
const NOBODY = ' nobody'

function About({ planned: { project, due_by, waits_for }, others, crew, projectHref, onState, onLead, onDay, onWaitsFor, off }: OverviewProps) {
  const today = useClock(dayAt)
  const state = useChoice(project.state)
  const lead = useChoice(project.lead)
  const starts = useChoice(project.starts_on)
  const due = useChoice(project.due_on)
  const waits = useChoice<readonly number[]>(waits_for, sameList)
  const list = useNextLine()
  const waiting = others.filter((one) => one.waits_for.includes(project.id))
  /** Its choices open beside the column, so that its lines stay in sight. */
  const side = 'left top'
  const day = (label: string, which: 'starts_on' | 'due_on', choice: typeof due, words: string) => (
    <DayPick
      label={label}
      value={choice.now}
      side={side}
      onOpenChange={choice.onOpenChange}
      onChange={(to) => { choice.choose(to, (from) => onDay(which, to, from)) }}
      button={<Button look="plain" size="small" off={off}><span className="unseen">{label}: </span>{words}</Button>}
    />
  )
  const plain = (on: string | null) => (on === null ? 'No date' : dueWords(on, 'day', today))
  return (
    <dl className="project-facts">
      <Fact name="State">
        <Picker label="State" look="plain" none={project.state} side={side} off={off} choices={states} value={states.find(({ id }) => id === state.now)?.id ?? null}
          onOpenChange={state.onOpenChange} onChange={(to) => { state.choose(to, (from) => onState(to, from)) }} />
      </Fact>
      <Fact name="Lead">
        <Picker label="Lead" look="plain" none={lead.now ?? 'Nobody'} side={side} off={off} search={crew.length > 8 ? 'Find somebody' : undefined}
          choices={[
            { id: NOBODY, name: 'Nobody', icon: 'nobody' },
            ...crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={20} silent /> })),
          ]}
          // Whoever has left isn't among the choices any more, and still leads it.
          value={lead.now === null ? NOBODY : crew.some(({ name }) => name === lead.now) ? lead.now : null}
          onOpenChange={lead.onOpenChange}
          onChange={(name) => {
            const to = name === NOBODY ? null : name
            lead.choose(to, (from) => onLead(to, from))
          }} />
      </Fact>
      <Fact name="From">{day('From', 'starts_on', starts, plain(starts.now))}</Fact>
      {/* A day that was picked here is just that day, until the server says more. */}
      <Fact name="To">{day('To', 'due_on', due, due.now === null || due.now !== project.due_on ? plain(due.now) : dueWords(due.now, due_by, today))}</Fact>
      <Fact name="Waits for">
        <Picker several label="Waits for" look="plain" none="No other project" side={side} off={off} search={others.length > 8 ? 'Find a project' : undefined}
          choices={others.map((one) => {
            const isCircle = one.waits_for.includes(project.id)
            return { id: one.project.id, name: one.project.name, icon: <ProjectMark color={one.project.color} />, ...(isCircle && { isDisabled: true, note: 'It waits for this one' }) }
          })}
          value={waits.now}
          onOpenChange={waits.onOpenChange}
          onChange={(to) => {
            const changed = [...to.filter((id) => !waits.now.includes(id)), ...waits.now.filter((id) => !to.includes(id))]
            waits.choose(to, () => Promise.all(changed.map((id) => onWaitsFor(id, to.includes(id)))))
          }} />
      </Fact>
      <Fact name="Waits for this">
        {waiting.length === 0 ? <span className="project-facts-none">No other project</span> : (
          <ul ref={list}>
            {waiting.map(({ project: { id, name, color } }) => (
              <li key={id} data-key={id}><Leads href={projectHref(id)} className="project-facts-other"><ProjectMark color={color} /><Title lines={1}>{name}</Title></Leads></li>
            ))}
          </ul>
        )}
      </Fact>
    </dl>
  )
}

function Fact({ name, children }: { name: string; children: ReactElement | ReactNode }) {
  return <div><dt>{name}</dt><dd>{children}</dd></div>
}
