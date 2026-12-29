import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { Leads } from '../../parts/link.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Title } from '../../parts/title.tsx'
import { useGoesToItsLine } from '../../parts/to-its-line.ts'
import { Screen } from '../panes/panes.tsx'
import type { DueBy, HealthSaid, Initiative, PlannedProject, Scope } from '../planning/made-of.ts'
import { HealthWord, Progress, SaidBy, Ways, type OnShow, type Way } from '../planning/pieces.tsx'
import { dueWords, isFinished, withHealth } from '../planning/words.ts'
import { Explained } from '../usage/explained.tsx'
import { roadmap, summed, type RoadLine } from './arrange.ts'
import './roadmap.css'

export type RoadWay = 'list' | 'timeline'
const everyWay: readonly Way<RoadWay>[] = [
  { id: 'list', name: 'List', icon: 'list' },
  { id: 'timeline', name: 'Timeline', icon: 'timeline' },
]

export interface RoadmapProps {
  initiatives: readonly Initiative[]
  /** Every project that belongs to one of them, and those that these wait for. */
  projects: readonly PlannedProject[]
  /** The initiatives of which only the first line shows. */
  folded: ReadonlySet<number>
  onFold: (initiative: number, isFolded: boolean) => void
  /** The ways to look at it that are there. The list always is. */
  ways: readonly RoadWay[]
  onWay: (way: RoadWay) => void
  projectHref: (id: number) => string
  onShow: OnShow
  /** Opens what a new one is written in. */
  onNew: () => void
  off?: string | undefined
}

const many = (count: number, what: string) => `${count.toLocaleString('en-US')} ${what}${count === 1 ? '' : 's'}`

/** The big goals, the smaller ones below them, and the projects that lead there. */
export function Roadmap({ initiatives, projects, folded, onFold, ways, onWay, projectHref, onShow, onNew, off }: RoadmapProps) {
  const list = useNextLine()
  const lines = roadmap(initiatives, projects, folded)
  const inOne = new Set(initiatives.flatMap((one) => one.projects))
  const count = projects.filter(({ project }) => inOne.has(project.id)).length
  const make = <Button icon="plus" off={off} onPress={onNew}>New initiative</Button>
  return (
    <Screen title="Roadmap" sub={initiatives.length > 0 && `${many(initiatives.length, 'initiative')}, ${many(count, 'project')}`} right={make}>
      {initiatives.length === 0 ? (
        <div className="roadmap-empty">
          <Empty title="No initiative yet" icon="goal">An initiative is a goal that is bigger than one project. It holds the projects that lead there.</Empty>
        </div>
      ) : (
        <>
          <Ways label="Ways to look at the roadmap" ways={everyWay.filter(({ id }) => id === 'list' || ways.includes(id))} way="list" onWay={onWay} />
          <div className="roadmap">
            <div className="road-heads road-columns">
              <span>
                Initiative{' '}
                <Explained what="What an initiative is">
                  <p><strong>An initiative</strong> is a goal that is bigger than one project. It holds projects, and smaller goals below it. A project can be part of two.</p>
                </Explained>
              </span>
              <span>How it is going</span>
              <span>Done</span>
              <span>Until</span>
            </div>
            <ul ref={list} aria-label="Roadmap">
              {lines.map((line) => line.project
                ? <ProjectLine key={line.key} line={line} project={line.project} {...{ projects, projectHref, onShow, off }} />
                : <GoalLine key={line.key} {...{ line, onFold, onShow, off }} />)}
            </ul>
          </div>
        </>
      )}
    </Screen>
  )
}

interface LineProps {
  line: RoadLine
  kind: 'goal' | 'project'
  lead: ReactNode
  name: string
  /** Its name as it stands there: a link, if it leads somewhere. */
  named: ReactNode
  sub: string
  going: ReactNode
  much: { all: number; done: number }
  due: { on: string | null; by: DueBy }
  of: Scope
  onShow: OnShow
  off: string | undefined
}

function Line({ line: { key, deep }, kind, lead, name, named, sub, going, much: { all, done }, due, of, onShow, off }: LineProps) {
  const today = useClock(dayAt)
  return (
    <li data-key={key} data-kind={kind} aria-level={deep + 1} className="road-line road-columns" style={{ '--deep': deep } as CSSProperties}>
      <div className="road-what">
        {lead}
        <div>
          <div className="road-name">{named}</div>
          {sub !== '' && <div className="plan-quiet"><Title lines={2}>{sub}</Title></div>}
        </div>
      </div>
      <div>{going}</div>
      <div className="road-much">
        <Progress done={done} all={all} />
        <span className="road-count">
          {all === 0 ? <span className="plan-quiet">No issues</span> : <Opens label={`${String(done)} of ${String(all)} done in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}>{done} of {all}</Opens>}
        </span>
      </div>
      <div>{due.on !== null && <><span className="unseen">Until: </span>{dueWords(due.on, due.by, today)}</>}</div>
    </li>
  )
}

const finished = <span className="road-finished"><StatusMark kind="done" size={16} silent />Finished</span>

function Going({ said }: { said: HealthSaid | null }) {
  return said ? <span className="road-said"><HealthWord health={said.health} /><SaidBy said={said} /></span> : <span className="road-none">No update yet</span>
}

function GoalLine({ line, onFold, onShow, off }: Pick<RoadmapProps, 'onFold' | 'onShow' | 'off'> & { line: RoadLine }) {
  const { goal, projects, isOpen, hasMore, deep } = line
  const { id, name, said, state, due_on, due_by } = goal
  // What was said about its projects stands beside what somebody said about it, and never takes its place.
  const counted = projects.length > 1 ? withHealth(projects) : ''
  const has = `${goal.goal}${goal.goal === '' ? '' : ' · '}${many(projects.length, 'project')}`
  return (
    <Line
      line={line}
      kind="goal"
      name={name}
      named={<Title>{name}</Title>}
      lead={
        <>
          <span className="road-fold" data-open={isOpen || undefined}>
            {hasMore && <Fold name={name} isOpen={isOpen} onFold={() => { onFold(id, isOpen) }} />}
          </span>
          <Icon name="goal" size={deep === 0 ? 20 : 18} color="acc" />
        </>
      }
      sub={isOpen || !hasMore ? goal.goal : has}
      going={<>{state === 'done' ? finished : <Going said={said} />}{counted !== '' && <span className="road-counted plan-quiet">{counted}</span>}</>}
      much={summed(projects)}
      due={{ on: due_on, by: due_by }}
      of={{ initiative: id }}
      {...{ onShow, off }}
    />
  )
}

function Fold({ name, isOpen, onFold }: { name: string; isOpen: boolean; onFold: () => void }) {
  const button = useGoesToItsLine<HTMLButtonElement>()
  return <IconButton ref={button} icon="chevron" iconSize={13} size={26} again label={`What belongs to ${name}`} aria-expanded={isOpen} onPress={onFold} />
}

/** Whom it waits for, or else at which step it is. */
function whereItIs({ steps, waits_for }: PlannedProject, projects: readonly PlannedProject[]): string {
  const waits = projects.filter(({ project }) => waits_for.includes(project.id) && project.state !== 'completed').map(({ project }) => project.name)
  const [first] = waits
  if (first !== undefined) return `Waits for ${first}${waits.length > 1 ? ` and ${String(waits.length - 1)} more` : ''}`
  if (steps.length === 0) return ''
  const at = steps.findIndex((step) => !isFinished(step))
  return at < 0 ? `All ${many(steps.length, 'step')} finished` : `Step ${String(at + 1)} of ${String(steps.length)}: ${steps[at]?.name ?? ''}`
}

function ProjectLine({ line, project: planned, projects, projectHref, onShow, off }: Pick<RoadmapProps, 'projects' | 'projectHref' | 'onShow' | 'off'> & { line: RoadLine; project: PlannedProject }) {
  const { project: { id, name, color, state, due_on }, due_by, all, done, said } = planned
  return (
    <Line
      line={line}
      kind="project"
      name={name}
      named={<Leads href={projectHref(id)} className="road-project"><Title>{name}</Title></Leads>}
      lead={<ProjectMark color={color} size={18} />}
      sub={whereItIs(planned, projects)}
      going={state === 'completed' ? finished : <Going said={said} />}
      much={{ all, done }}
      due={{ on: due_on, by: due_by }}
      of={{ project: id }}
      {...{ onShow, off }}
    />
  )
}
