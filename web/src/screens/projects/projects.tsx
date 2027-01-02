import { useLayoutEffect, useMemo, useRef, type ComponentType, type ReactNode } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { priorities, priorityName, PriorityMark, ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { number } from '../../parts/number.ts'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { PlannedProject } from '../../wire/PlannedProject.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { marksIn } from '../issues/search.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import { Quiet, Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { HealthWord, Progress } from '../planning/pieces.tsx'
import { healthName, isOver } from '../planning/words.ts'
import { states } from '../project/settings.tsx'
import { counted } from '../said/said.ts'
import { useProjectActions, type ActionProps } from './actions.tsx'
import { any, arrange, grouping, sorting, stateName, type View } from './view.ts'
import '../issues/issues.css'
import './projects.css'

interface ProjectsProps {
  projects: readonly ProjectView[]
  teams: readonly Pick<TeamView, 'id' | 'prefix' | 'name'>[]
  crew: readonly CrewView[]
  planned: ReadonlyMap<number, Pick<PlannedProject, 'all' | 'done' | 'said'>>
  problem?: string | undefined
  today: string
  view: View
  onView: (view: View) => void
  search: string
  onSearch: (words: string) => void
  Actions: ComponentType<ActionProps>
  onOpen: (id: number) => void
  newHref?: string | undefined
  roadmapHref?: string | undefined
}

export function Projects(props: ProjectsProps) {
  const { projects, teams, view, onView, search, onSearch, Actions, onOpen, newHref, roadmapHref, problem } = props
  const team = teams.find(({ id }) => id === view.team)
  const { shown, hidden, counts } = useMemo(() => arrange(projects, view, team?.prefix, search), [projects, view, team, search])
  const list = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const lines = useMemo(() => [{ id: 'projects', keys: shown.map(({ id }) => String(id)) }], [shown])
  const choice = JSON.stringify([view, search])
  const before = useRef(choice)
  const { returnTo } = useLines({ around: list, shown: lines, isOwn: () => before.current !== choice })
  useLayoutEffect(() => { before.current = choice }, [choice])
  const actions = useProjectActions(shown, Actions, returnTo)
  const clear = () => {
    onSearch('')
    onView({ ...view, ...any })
    field.current?.focus()
  }
  const reveal = () => {
    onView({ ...view, hide: false })
    field.current?.focus()
  }
  const hiddenText = `${counted(hidden, 'completed or canceled project')} hidden`
  return (
    <Screen title="Projects" sub={counted(projects.length, 'project')} right={<>
      {roadmapHref && <Button look="quiet" icon="goal" href={roadmapHref}>Roadmap</Button>}
      {newHref && <Button look="primary" icon="plus" href={newHref}>Add a project</Button>}
    </>}>
      <Problem>{problem}</Problem>
      {projects.length > 0 && <>
        <div className="projects-tools">
          <Field label="Search projects" hideLabel placeholder="Search projects" icon="search" look="medium"
            inputRef={field} value={search} onChange={onSearch}
            end={search && <IconButton icon="close" label="Clear search" size={26} onPress={() => { onSearch(''); field.current?.focus() }} />} />
          <Filters {...{ teams, view, onView }} />
          <Display {...{ view, onView }} />
        </div>
        {hidden > 0 && <WhileHere className="projects-hidden">
          <span role="status">{hiddenText}</span>
          <Button look="text" size="small" onPress={reveal}>Show hidden</Button>
        </WhileHere>}
      </>}
      {/* There from the start: what guards the keys listens on it, also when the first project comes. */}
      <div ref={list} className="projects-list" {...actions.events}>
        {projects.length === 0 ? <Quiet><Empty title="No projects yet" icon="folder">
          {newHref && 'Choose “Add a project” to enter a name or paste a list.'}
        </Empty></Quiet> : shown.length === 0 ? (
          <Quiet>{hidden === 0
            ? <Empty title="No matching projects" icon="search" actions={<Button onPress={clear}>Clear search and filters</Button>} />
            : <Empty title="All matching projects are hidden" icon="folder" />}</Quiet>
        ) : <>
          <div className="projects-head projects-columns" aria-hidden="true">
            <span>Project</span><span>Team</span><span>State</span><span>Health</span>
            <span>Done</span><span>Priority</span><span>Lead</span><span>Start date</span><span>End date</span>
          </div>
          <GridList aria-label="Projects" className="projects-grid" data-place="projects" {...lettersAreShortcuts}
            onAction={(key) => { onOpen(Number(key)) }}>
            {shown.flatMap((project, index) => {
              const { state } = project
              const row = projectRow(project, props, actions.more(project))
              if (view.group === 'none' || shown[index - 1]?.state === state) return [row]
              const label = stateName(state)
              return [
                <GridListItem key={state} id={state} isDisabled className="issue-group" textValue={label}>
                  <span className="issue-group-title">{label}</span>
                  <span className="issue-group-count">{counts.get(state)}</span>
                </GridListItem>, row,
              ]
            })}
          </GridList>
        </>}
      </div>
      {actions.menu}
    </Screen>
  )
}

function projectRow(project: ProjectView, { teams, planned, crew, today, search, problem }: ProjectsProps, more: ReactNode) {
  const { id, name, team, state, lead, priority, color, starts_on, due_on } = project
  const plan = planned.get(id)
  const person = lead && crew.find((one) => one.name === lead)
  const teamName = teams.find((one) => one.prefix === team)?.name ?? team
  const start = starts_on && dayInWords(starts_on, today, 'short')
  const end = due_on && dayInWords(due_on, today, 'short')
  const done = !plan ? (problem ? 'Unavailable' : 'Counting…') : plan.all === 0 ? 'No issues' : `${number(plan.done)} of ${number(plan.all)}`
  const said = [
    name, teamName, stateName(state), plan?.said && healthName(plan.said.health),
    plan?.all ? `Issues done, ${done}` : done, priorityName(priority), lead && `Lead ${whoName(lead)}`,
    start && `Start ${start}`, end && `End ${end}`,
  ].filter(Boolean).join(', ')
  return <GridListItem key={id} id={String(id)} textValue={said} className="issue-row projects-columns" data-project-id={id}>
    <span className="projects-name"><ProjectMark color={color} size={18} /><Title lines={1} found={marksIn(name, search)}>{name}</Title></span>
    <span className="projects-team"><Title lines={1}>{teamName}</Title></span>
    <span className="projects-state">{stateName(state)}</span>
    <span className="projects-health">{plan?.said && <HealthWord health={plan.said.health} />}</span>
    <span className="projects-done">
      {plan && plan.all > 0 && <Progress done={plan.done} all={plan.all} />}
      <span>{done}</span>
    </span>
    <span className="projects-priority" title={priorityName(priority)}><PriorityMark level={priority} /></span>
    <span className="projects-lead">{lead && <>
      {person && <Portrait name={lead} face={person.portrait} size={20} />}
      {lead === OWNER && <Portrait name={whoName(OWNER)} owner size={20} />}
      <Title lines={1}>{whoName(lead)}</Title>
    </>}</span>
    <span className="projects-start">{start && <><span>Start </span>{start}</>}</span>
    <span className="projects-end">{end && <><span>End </span>{end}</>}</span>
    {more}
  </GridListItem>
}

function Filters({ teams, view, onView }: Pick<ProjectsProps, 'teams' | 'view' | 'onView'>) {
  const count = Number(!!view.state) + Number(!!view.team) + Number(view.priority !== any.priority)
  return <Popup label="Filter projects" button={<Button look="quiet" size="snug" icon="filter">{count ? `Filter (${String(count)})` : 'Filter'}</Button>}>
    <div className="issue-display projects-options">
      <div className="issue-display-line"><span aria-hidden="true">State</span>
        <Picker label="State" none="All states" caret value={view.state} choices={[{ id: any.state, name: 'All states' }, ...states]}
          onChange={(state) => { onView({ ...view, state, hide: view.hide && !isOver({ project: { state } }) }) }} />
      </div>
      <div className="issue-display-line"><span aria-hidden="true">Team</span>
        <Picker label="Team" none="All teams" caret value={view.team} choices={[{ id: any.team, name: 'All teams' }, ...teams]}
          onChange={(team) => { onView({ ...view, team }) }} />
      </div>
      <div className="issue-display-line"><span aria-hidden="true">Priority</span>
        <Picker label="Priority" none="All priorities" caret value={view.priority}
          choices={[{ id: any.priority, name: 'All priorities' }, ...priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} silent /> }))]}
          onChange={(priority) => { onView({ ...view, priority }) }} />
      </div>
      <div className="issue-display-part"><Button look="text" onPress={() => { onView({ ...view, ...any }) }}>Clear filters</Button></div>
    </div>
  </Popup>
}

function Display({ view, onView }: Pick<ProjectsProps, 'view' | 'onView'>) {
  return <Popup label="Display" button={<Button look="quiet" size="snug" icon="display">Display</Button>}>
    <div className="issue-display projects-options">
      <div className="issue-display-line"><span aria-hidden="true">Group by</span>
        <Picker label="Group by" none="None" caret choices={grouping} value={view.group} onChange={(group) => { onView({ ...view, group }) }} />
      </div>
      <div className="issue-display-line"><span aria-hidden="true">Sort by</span>
        <Picker label="Sort by" none="Name" caret choices={sorting} value={view.sort} onChange={(sort) => { onView({ ...view, sort }) }} />
      </div>
      <div className="issue-display-part">
        <Switch label="Hide completed and canceled projects" isSelected={view.hide} onChange={(hide) => { onView({ ...view, hide }) }} />
      </div>
    </div>
  </Popup>
}
