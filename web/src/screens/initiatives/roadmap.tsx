import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Leads } from '../../parts/link.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Title } from '../../parts/title.tsx'
import { useGoesToItsLine } from '../../parts/to-its-line.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { Screen } from '../panes/panes.tsx'
import type { DueBy, HealthSaid, Initiative, PlannedProject, Scope } from '../planning/made-of.ts'
import { HealthWord, Progress, SaidBy, SMALL, Ways, type OnShow, type Way } from '../planning/pieces.tsx'
import { dueWords, isCanceled, isFinished, isOver, withHealth } from '../planning/words.ts'
import { waitsFor } from '../project/overlap.ts'
import { About } from '../said/about.tsx'
import { useNarrow } from '../usage/narrow.ts'
import { roadmap, summed, type RoadLine } from './arrange.ts'
import './roadmap.css'

export type RoadWay = 'list' | 'timeline'
export const everyWay: readonly Way<RoadWay>[] = [
  { id: 'list', name: 'List', icon: 'list' },
  { id: 'timeline', name: 'Timeline', icon: 'timeline' },
]

export interface RoadmapProps {
  initiatives: readonly Initiative[]
  /** Every project that belongs to one of them, and those that these wait for. */
  projects: readonly PlannedProject[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  /** The initiatives of which only the first line shows. */
  folded: ReadonlySet<number>
  onFold: (initiative: number, isFolded: boolean) => void
  /** The ways to look at it that are there. The list always is. */
  ways: readonly RoadWay[]
  onWay: (way: RoadWay) => void
  projectsLink?: ReactNode
  projectHref: (id: number) => string
  onShow: OnShow
  /** Opens what a new one is written in. */
  onEdit?: (id: number) => void
  dates?: (project: PlannedProject) => ReactNode
  onNew: () => void
  off?: string | undefined
}

const many = (count: number, what: string) => `${number(count)} ${what}${count === 1 ? '' : 's'}`

export function roadmapCounts(initiatives: readonly Initiative[], projects: readonly PlannedProject[]) {
  if (!initiatives.length) return null
  const inOne = new Set(initiatives.flatMap((one) => one.projects))
  const count = projects.filter((one) => inOne.has(one.project.id) && !isCanceled(one)).length
  return `${many(initiatives.filter(({ id }) => id !== 0).length, 'initiative')}, ${many(count, 'project')}`
}

/** The big goals, the smaller ones below them, and the projects that lead there. */
export function Roadmap({ initiatives, projects, today, folded, onFold, ways, onWay, projectsLink, projectHref, onShow, onNew, onEdit, dates, off }: RoadmapProps) {
  const list = useNextLine()
  const [isNarrow, watch] = useNarrow(SMALL)
  const lines = roadmap(initiatives, projects, folded)
  const make = <WhileHere><Button icon="plus" off={off} onPress={onNew}>New initiative</Button></WhileHere>
  return (
    <Screen title="Roadmap" sub={roadmapCounts(initiatives, projects)} right={<>{projectsLink}{initiatives.length > 0 && make}</>}>
      {initiatives.length === 0 ? (
        <WhileHere className="roadmap-empty">
          <Empty title="No initiatives yet" icon="goal" actions={<Button off={off} onPress={onNew}>New initiative</Button>}>
            Group projects that share a goal into an initiative.
          </Empty>
        </WhileHere>
      ) : (
        <>
          <Ways label="Roadmap view" ways={everyWay.filter(({ id }) => id === 'list' || ways.includes(id))} way="list" onWay={onWay} />
          <div ref={watch} className="roadmap">
            <WhileHere className="road-heads road-columns">
              <span>
                Initiative{' '}
                <About what="About initiatives">
                  An initiative groups projects and smaller initiatives under one goal. A project can belong to several initiatives.
                </About>
              </span>
              <span>Progress</span>
              <span>Done</span>
              <span>End date</span>
            </WhileHere>
            <ul ref={list} aria-label="Roadmap">
              {lines.map((line) => line.project
                ? <ProjectLine key={line.key} line={line} project={line.project} {...{ projects, today, isNarrow, projectHref, onShow, off, dates }} />
                : <GoalLine key={line.key} {...{ line, today, isNarrow, onFold, onShow, off, onEdit }} />)}
            </ul>
          </div>
        </>
      )}
    </Screen>
  )
}

interface EachLine extends Pick<RoadmapProps, 'today' | 'onShow' | 'off' | 'dates' | 'onEdit'> {
  line: RoadLine
  /** There is only room for what is most important. */
  isNarrow: boolean
}

interface LineProps extends Omit<EachLine, 'isNarrow'> {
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
}

function Line({ line: { key, deep, project }, dates, kind, lead, name, named, sub, going, much: { all, done }, due, of, today, onShow, off }: LineProps) {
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
          {all === 0 ? <span className="plan-quiet">No issues</span> : <Opens label={`${name}, ${number(done)} of ${number(all)} issues done. Show issues`} off={off} onPress={() => { onShow(of, 'all', null) }}>{number(done)} of {number(all)}</Opens>}
        </span>
      </div>
      <div>{project && dates ? dates(project) : due.on !== null && <><span className="unseen">End date </span>{dueWords(due.on, due.by, today)}</>}</div>
    </li>
  )
}

const finished = <span className="road-finished"><StatusMark kind="done" size={16} silent />Completed</span>

/** Nobody goes on with it now, so what somebody said about it before says nothing any more. */
const resting: Record<string, string> = { paused: 'Paused', canceled: 'Canceled' }

function Going({ said, isNarrow }: { said: HealthSaid | null; isNarrow: boolean }) {
  return said ? <span className="road-said"><HealthWord health={said.health} />{!isNarrow && <SaidBy said={said} />}</span> : <span className="road-none">No update shown</span>
}

function GoalLine({ line, isNarrow, onFold, onEdit, ...rest }: Pick<RoadmapProps, 'onFold'> & EachLine) {
  const { goal, isOpen, hasMore, deep } = line
  // One that was canceled still has its line, and counts nowhere.
  const projects = line.projects.filter((one) => !isCanceled(one))
  const { id, name, said, state, due_on, due_by } = goal
  // What was said about its projects stands beside what somebody said about it, and never takes its place.
  // An initiative that nobody said anything about misses nothing: only projects have updates so far.
  const counted = projects.length > 1 && !isNarrow ? withHealth(projects) : ''
  const has = `${goal.goal}${goal.goal === '' ? '' : ' · '}${many(projects.length, 'project')}`
  return (
    <Line
      line={line}
      kind="goal"
      name={name}
      named={onEdit && id !== 0 ? <Button look="plain" off={rest.off} onPress={() => { onEdit(id) }}><Title>{name}</Title></Button> : <Title>{name}</Title>}
      lead={
        <>
          <span className="road-fold" data-open={isOpen || undefined}>
            {hasMore && <Fold name={name} isOpen={isOpen} onFold={() => { onFold(id, isOpen) }} />}
          </span>
          <Icon name="goal" size={deep === 0 ? 20 : 18} color="acc" />
        </>
      }
      sub={isOpen || !hasMore || isNarrow ? goal.goal : has}
      going={<>{state === 'done' ? finished : said !== null && <Going said={said} isNarrow={isNarrow} />}{counted !== '' && <span className="road-counted plan-quiet">{counted}</span>}</>}
      much={summed(projects)}
      due={{ on: due_on, by: due_by }}
      of={{ initiative: id }}
      {...rest}
    />
  )
}

function Fold({ name, isOpen, onFold }: { name: string; isOpen: boolean; onFold: () => void }) {
  const button = useGoesToItsLine<HTMLButtonElement>()
  return <IconButton ref={button} icon="chevron" iconSize={13} size={26} again label={`Projects and goals in ${name}`} aria-expanded={isOpen} onPress={onFold} />
}

/** Whom it waits for, or else at which step it is. */
function whereItIs(planned: PlannedProject, projects: readonly PlannedProject[], isNarrow: boolean): string {
  const { steps, waits_for } = planned
  if (isCanceled(planned)) return ''
  const waits = isOver(planned) || waits_for.length === 0 ? [] : waitsFor(planned, projects)
  const [first] = waits
  if (first !== undefined) return `Depends on ${first.project.name}${waits.length > 1 ? ` and ${String(waits.length - 1)} more` : ''}`
  if (steps.length === 0) return ''
  const at = steps.findIndex((step) => !isFinished(step))
  if (at < 0) return `${many(steps.length, 'milestone')} complete`
  if (isOver(planned)) return ''
  return `Milestone ${String(at + 1)} of ${String(steps.length)}${isNarrow ? '' : `: ${steps[at]?.name ?? ''}`}`
}

function ProjectLine({ line, project: planned, projects, projectHref, isNarrow, ...rest }: Pick<RoadmapProps, 'projects' | 'projectHref'> & EachLine & { project: PlannedProject }) {
  const { project: { id, name, color, state, due_on }, due_by, all, done, said } = planned
  return (
    <Line
      line={line}
      kind="project"
      name={name}
      named={<Leads href={projectHref(id)} className="road-project"><Title>{name}</Title></Leads>}
      lead={<ProjectMark color={color} size={18} />}
      sub={whereItIs(planned, projects, isNarrow)}
      going={state === 'completed' ? finished : resting[state] === undefined ? <Going said={said} isNarrow={isNarrow} /> : <span className="road-over plan-quiet">{resting[state]}</span>}
      much={{ all, done }}
      due={{ on: due_on, by: due_by }}
      of={{ project: id }}
      {...rest}
    />
  )
}
