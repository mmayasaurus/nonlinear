import { useState } from 'react'
import { dayInWords, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useRows, useSend } from '../../store/hooks.tsx'
import type { Initiative } from '../../wire/Initiative.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { Roadmap as Data } from '../../wire/Roadmap.ts'
import { useWithFinished } from '../issues/finished.ts'
import { IssuesBehind } from '../usage/behind.tsx'
import { isCanceled } from '../planning/words.ts'
import { usualView } from '../issues/view.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import type { Initiative as Goal, PlannedProject } from '../planning/made-of.ts'
import { Ways } from '../planning/pieces.tsx'
import { useKept } from '../shell/around.ts'
import { useNotedEdit } from '../shell/noted.ts'
import { useChoice, useGo, useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { PuttingInTrash } from '../trash/putting.tsx'
import { LiveTimeline } from '../timeline/live.tsx'
import { roadmap } from './arrange.ts'
import { everyWay, Roadmap } from './roadmap.tsx'

const projectHref = (project: number) => addressOf('/project/:project/:page?', { project })
const empty: Initiative = { id: 0, parent: null, name: '', goal: '', projects: [] }

export function LiveRoadmap() {
  const { answer, problem } = useAnswer('roadmap', { anyIssue: true, parts: ['projects', 'teams', 'trash'] })
  const { projects: known } = useBasics()
  const today = useClock(dayAt)
  const [way, onWay] = useChoice('road', 'list', ['list', 'timeline'])
  const [show, setShow] = useState<number>()
  const [selected, select] = useWords('initiative')
  const [folded, fold] = useKept<number[]>('folded', [])
  const go = useGo()
  const off = useNotNow()
  if (!answer) return <Screen title="Roadmap">{problem ? <Problem>{problem}</Problem> : <p role="status">Loading projects…</p>}</Screen>
  const counts = new Map(answer.counts.map(([id, all, begun, done]) => [id, { all, begun, done }]))
  const listed = new Set(answer.projects.map(({ id }) => id))
  const visible = known.filter(({ id }) => listed.has(id))
  const projects: PlannedProject[] = visible.map((project) => ({
    project, due_by: 'day', steps: [], waits_for: [], said: null, ...(counts.get(project.id) ?? { all: 0, begun: 0, done: 0 }),
  }))
  const assigned = new Set(answer.initiatives.flatMap((one) => one.projects))
  const others = visible.filter(({ id }) => !assigned.has(id)).map(({ id }) => id)
  const goals: Goal[] = [...answer.initiatives, ...(others.length ? [{ ...empty, name: 'Projects without an initiative', projects: others }] : [])]
    .map((goal, position) => ({ ...goal, color: 'acc', state: 'planned', priority: 0, labels: [], due_on: null, due_by: 'day', position, said: null }))
  const line = show === undefined ? undefined : roadmap(goals, projects, new Set()).find((one) => !one.project && one.goal.id === show)
  const editing = selected === '0' ? empty : answer.initiatives.find((one) => String(one.id) === selected)
  const open = (id: number) => { select(String(id)) }
  return <>
    {problem && <Problem>{problem}</Problem>}
    {way === 'list' ? <Roadmap initiatives={goals} projects={projects} today={today} folded={new Set(folded)} off={off}
      onFold={(id, closed) => { fold(closed ? [...folded, id] : folded.filter((one) => one !== id)) }}
      ways={['list', 'timeline']} onWay={onWay} projectHref={projectHref} onNew={() => { open(0) }} onEdit={open}
      dates={({ project }) => <Dates project={project} today={today} />}
      onShow={(of) => {
        if ('project' in of) go.to(addressOf('/project/:project/:page?', { project: of.project, page: 'issues' }))
        if ('initiative' in of) setShow(of.initiative)
      }} /> : <Screen title="Roadmap" right={<Button off={off} icon="plus" onPress={() => { open(0) }}>New initiative</Button>}>
      <Ways label="Roadmap view" ways={everyWay} way={way} onWay={onWay} />
      <DatesAcross projects={visible} today={today} />
    </Screen>}
    {line && <GoalIssues name={line.goal.name} projects={line.projects} close={() => { setShow(undefined) }} />}
    {editing && <EditGoal key={editing.id} from={editing} data={answer} close={() => { select('') }} />}
  </>
}

function GoalIssues({ name, projects, close }: { name: string; projects: readonly PlannedProject[]; close: () => void }) {
  const ids = new Set(projects.filter((one) => !isCanceled(one)).map(({ project }) => project.id))
  const rows = useWithFinished(useRows(), true, () => true)
  const issues = rows.filter((row) => row.project !== null && ids.has(row.project) && !['duplicate', 'canceled'].includes(row.status_kind))
    .map(({ id }) => id)
  return <IssuesBehind behind={{ title: name, issues, isOpen: true }} issueHref={(issue) => addressOf('/issue/:issue', { issue })} onClose={close} />
}

function Dates({ project, today }: { project: ProjectView; today: string }) {
  const edit = useNotedEdit()
  const off = useNotNow()
  const { starts_on, due_on } = project
  return <DayRange label={`Dates for ${project.name}`} from={starts_on} to={due_on} today={today} side="left top"
    button={<Button look="plain" off={off}>{due_on ? dayInWords(due_on, today, 'plain') : 'Set dates…'}</Button>}
    onChange={({ from, to }) => {
      void edit([{ what: { project: project.id }, changes: [
        { field: 'starts_on', from: starts_on, to: from }, { field: 'due_on', from: due_on, to },
      ] }]).catch(() => { /* NotSaved */ })
    }} />
}

function DatesAcross({ projects, today }: { projects: ProjectView[]; today: string }) {
  const known = useBasics()
  const rows = useRows({})
  const [view, onView] = useState(usualView)
  const off = useNotNow()
  const edit = useNotedEdit()
  const go = useGo()
  return <LiveTimeline place="roadmap" projects={projects} known={known} today={today} off={off} rows={rows.filter((row) => row.project !== null)}
    view={view} onView={onView} usual={usualView} kept="Roadmap" showsProject
    onEdit={(edits) => { void edit(edits).catch(() => { /* NotSaved */ }) }}
    onOpen={(issue) => { go.to(addressOf('/issue/:issue', { issue })) }}
    empty={<Empty title="No projects yet" icon="goal">Add a project to see it here.</Empty>} />
}

function EditGoal({ from, data, close }: { from: Initiative; data: Data; close: () => void }) {
  const off = useNotNow()
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  const writing = useDrafts(`initiative-${String(from.id)}`)
  const name = writing.drafts['name']?.text ?? from.name
  const goal = writing.drafts['goal']?.text ?? from.goal
  const [trashing, trash] = useState(false)
  const previous = writing.drafts['parent']
  const chosen = writing.drafts['projects']
  const parent = previous ? Number(previous.text) : from.parent ?? 0
  const projects = chosen ? chosen.text.split(' ').map(Number).filter((id) => id > 0) : from.projects
  // Keep the original values for a draft resumed after another window saved.
  const before = {
    id: from.id,
    name: writing.drafts['name']?.from ?? from.name,
    goal: writing.drafts['goal']?.from ?? from.goal,
    parent: previous ? Number(previous.from) || null : from.parent,
    projects: chosen ? chosen.from.split(' ').map(Number).filter((id) => id > 0) : from.projects,
  }
  const save = () => {
    sending.send({ owner: { save_initiative: {
      from: from.id ? before : null, to: { id: from.id, name, goal, parent: parent || null, projects },
    } } }, (events) => {
      writing.putAway('name', name)
      writing.putAway('goal', goal)
      if (previous) writing.putAway('parent', previous.text)
      if (chosen) writing.putAway('projects', chosen.text)
      if (events) undoing.changed('Initiative saved.', events, [])
      close()
    })
  }
  if (trashing) return <PuttingInTrash what={{ kind: 'initiative', id: String(from.id) }} name={from.name}
    onClose={() => { trash(false) }} onGone={close} />
  return <Dialog title={from.id ? 'Edit initiative' : 'New initiative'} isOpen onClose={close}
    actions={<><Button onPress={close}>Cancel</Button><Button look="primary" off={off} isPending={sending.isSaving} isDisabled={!name.trim()} onPress={save}>Save initiative</Button></>}>
    <Field label="Name" value={name} onChange={(text) => { writing.write('name', text, from.name); sending.changed() }} off={off} />
    <Field label="Goal" value={goal} onChange={(text) => { writing.write('goal', text, from.goal); sending.changed() }} off={off} />
    <Picker label="Parent initiative" showLabel none="None" value={parent} off={off}
      choices={[{ id: 0, name: 'None' }, ...data.initiatives.filter(({ id }) => id !== from.id).map(({ id, name }) => ({ id, name }))]}
      onChange={(id) => { writing.write('parent', String(id), String(from.parent ?? 0), 'choice'); sending.changed() }} />
    {data.projects.length > 0 && <div role="group" aria-label="Projects">
      <h3>Projects</h3>
      {data.projects.map((p) => <Tick key={p.id} label={p.name} off={off} isSelected={projects.includes(p.id)}
        onChange={(on) => {
          const next = on ? [...projects, p.id] : projects.filter((id) => id !== p.id)
          writing.write('projects', next.join(' '), from.projects.join(' '), 'choice')
          sending.changed()
        }} />)}
    </div>}
    {from.id !== 0 && <Button off={off} isDisabled={sending.isSaving} onPress={() => { trash(true) }}>Move to Trash…</Button>}
    <Refused what="Initiative not saved." isKept>{sending.refused}</Refused>
  </Dialog>
}
