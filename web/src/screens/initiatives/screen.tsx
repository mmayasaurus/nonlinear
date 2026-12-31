import { useState } from 'react'
import { dayInWords, useClock } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { savedForm } from '../../store/ops.ts'
import { same } from '../../store/shown.ts'
import { showThere, useKeptView } from '../issues/kept-view.ts'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { useAnswer, useBasics, useDrafts, useLast, useNotNow, useRows, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Initiative } from '../../wire/Initiative.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { Roadmap as Data } from '../../wire/Roadmap.ts'
import { useFinished, useWithFinished, withFinished } from '../issues/finished.ts'
import { IssuesBehind } from '../usage/behind.tsx'
import { isCanceled } from '../planning/words.ts'
import { usualView } from '../issues/view.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { useStillSays } from '../panes/still-says.ts'
import type { Initiative as Goal, PlannedProject } from '../planning/made-of.ts'
import { Ways } from '../planning/pieces.tsx'
import { statusesBehind } from '../project/behind.ts'
import { plannedOf } from '../project/from-server.ts'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { useNotedEdit, useSaidEdit } from '../shell/noted.ts'
import { useChoice, useGo, useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { PuttingInTrash } from '../trash/putting.tsx'
import { LiveTimeline } from '../timeline/live.tsx'
import { roadmap } from './arrange.ts'
import { everyWay, Roadmap, roadmapCounts } from './roadmap.tsx'
import { initiativeWords } from './words.ts'

const projectHref = (project: number) => addressOf('/project/:project/:page?', { project })
const empty: Initiative = { id: 0, parent: null, name: '', goal: '', projects: [] }

export function LiveRoadmap() {
  const store = useStore()
  const { answer, problem } = useAnswer('roadmap', { anyIssue: true, parts: ['projects', 'teams', 'names', 'trash'] })
  const { projects: known, teams } = useBasics()
  const today = useClock(dayAt)
  const [way, onWay] = useChoice('road', 'list', ['list', 'timeline'])
  const [show, setShow] = useState<number>()
  const [selected, select] = useWords('initiative')
  /** Goes on after its form has closed: the Undo of words that were thrown away there goes with it. */
  const last = useLast(selected || undefined)
  const [folded, fold] = useKept<number[]>('folded', [])
  const go = useGo()
  const off = useNotNow()
  const projectsLink = useIsBuilt()('/projects') && <Button look="quiet" icon="list" href="/projects">Projects</Button>
  if (!answer) return <Screen title="Roadmap" right={projectsLink}>{problem ? <Problem>{problem}</Problem> : <p role="status">Loading projects…</p>}</Screen>
  const planned = new Map(answer.planned.map((one) => [one.project.id, plannedOf(one)]))
  const listed = new Set(answer.projects.map(({ id }) => id))
  const visible = known.filter(({ id }) => listed.has(id))
  const projects: PlannedProject[] = visible.flatMap((project) => {
    const its = planned.get(project.id)
    return its ? [{ ...its, project }] : []
  })
  const assigned = new Set(answer.initiatives.flatMap((one) => one.projects))
  const others = visible.filter(({ id }) => !assigned.has(id)).map(({ id }) => id)
  const goals: Goal[] = [...answer.initiatives, ...(others.length ? [{ ...empty, name: 'Projects without an initiative', projects: others }] : [])]
    .map((goal, position) => ({ ...goal, color: 'acc', state: 'planned', priority: 0, labels: [], due_on: null, due_by: 'day', position, said: null }))
  const line = show === undefined ? undefined : roadmap(goals, projects, new Set()).find((one) => !one.project && one.goal.id === show)
  const open = (id: number) => { select(String(id)) }
  return <>
    {problem && <Problem>{problem}</Problem>}
    {way === 'list' ? <Roadmap projectsLink={projectsLink} initiatives={goals} projects={projects} today={today} folded={new Set(folded)} off={off}
      onFold={(id, closed) => { fold(closed ? [...folded, id] : folded.filter((one) => one !== id)) }}
      ways={['list', 'timeline']} onWay={onWay} projectHref={projectHref} onNew={() => { open(0) }} onEdit={open}
      dates={({ project }) => <Dates project={project} today={today} />}
      onShow={(of) => {
        const its = 'project' in of && visible.find(({ id }) => id === of.project)
        // All that the number counts, those that were finished long ago too.
        if (its) showThere(`project-${String(its.id)}`, { ...usualView, filter: statusesBehind('all', its, teams), finished: 'all', snoozed: 'show' }, store.whichData())
        if ('project' in of) go.to(addressOf('/project/:project/:page?', { project: of.project, page: 'issues' }))
        if ('initiative' in of) setShow(of.initiative)
      }} /> : <Screen title="Roadmap" right={<>{projectsLink}<Button off={off} icon="plus" onPress={() => { open(0) }}>New initiative</Button></>} sub={roadmapCounts(goals, projects)}>
      <Ways label="Roadmap view" ways={everyWay} way={way} onWay={onWay} />
      <DatesAcross projects={visible} today={today} />
    </Screen>}
    {line && <GoalIssues name={line.goal.name} projects={line.projects} close={() => { setShow(undefined) }} />}
    {last !== undefined && <OneGoal key={last} id={last} isOpen={selected === last} data={answer} close={() => { select('') }} />}
  </>
}

const isChoice = (field: string) => field === 'parent' || field === 'projects'

/** What is written about one initiative: its form, or the words that are left if it has gone. */
function OneGoal({ id, isOpen, data, close }: { id: string; isOpen: boolean; data: Data; close: () => void }) {
  const writing = useDrafts(`initiative-${id}`)
  const stillOpen = useStillSays(String(isOpen))
  const drop = useThrowAway({
    ...writing,
    between: () => ' ',
    placeAgain: (field) => (isChoice(field) ? field : null),
    write: (field, text, from) => {
      // Two texts can stand together. Of two choices the newer one stays.
      if (!isChoice(field)) writing.write(field, text, from)
      else if (!writing.drafts[field]) writing.write(field, text, from, 'choice')
    },
  })
  if (!isOpen) return null
  const from = id === '0' ? empty : data.initiatives.find((one) => String(one.id) === id)
  if (from) return <EditGoal writing={writing} drop={drop} from={from} data={data} close={() => { if (stillOpen()) close() }} />
  const text = initiativeWords(writing.drafts, data)
  if (!text.trim()) return null
  return <Dialog isOpen title="This initiative is in Trash or was removed" onClose={close}
    actions={<Button href="/drafts">Open Drafts</Button>}>
    <YouWereWriting {...writing} drafts={{ initiative: { from: '', text } }} gone={() => 'Changes to this initiative'}
      drop={() => { drop(Object.keys(writing.drafts)) }} />
  </Dialog>
}

function GoalIssues({ name, projects, close }: { name: string; projects: readonly PlannedProject[]; close: () => void }) {
  const ids = new Set(projects.filter((one) => !isCanceled(one)).map(({ project }) => project.id))
  const finished = useFinished(true)
  const rows = withFinished(useRows(), finished, () => true)
  const issues = rows.filter((row) => row.project !== null && ids.has(row.project) && !['duplicate', 'canceled'].includes(row.status_kind))
    .map(({ id }) => id)
  return <IssuesBehind finished={finished} behind={{ title: name, issues, isOpen: true }} issueHref={(issue) => addressOf('/issue/:issue', { issue })} onClose={close} />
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
  const rows = useWithFinished(useRows(), true, () => true)
  const [view, onView] = useKeptView('roadmap', usualView)
  const off = useNotNow()
  const edit = useSaidEdit()
  const go = useGo()
  return <LiveTimeline place="roadmap" projects={projects} known={known} today={today} off={off} rows={rows.filter((row) => row.project !== null)}
    view={view} onView={onView} usual={usualView} kept="Roadmap" showsProject
    onEdit={(edits) => { void edit(edits).catch(() => { /* NotSaved */ }) }}
    onOpen={(issue) => { go.to(addressOf('/issue/:issue', { issue })) }}
    empty={<Empty title="No projects yet" icon="goal">Add a project to see it here.</Empty>} />
}

function EditGoal({ from, data, close, writing, drop }: { writing: ReturnType<typeof useDrafts>; drop: ReturnType<typeof useThrowAway>; from: Initiative; data: Data; close: () => void }) {
  const off = useNotNow()
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  const [compare, setCompare] = useState(false)
  const name = writing.drafts['name']?.text ?? from.name
  const goal = writing.drafts['goal']?.text ?? from.goal
  const [trashing, trash] = useState(false)
  const previous = writing.drafts['parent']
  const chosen = writing.drafts['projects']
  const wanted = previous ? Number(previous.text) : from.parent ?? 0
  const parent = wanted && wanted !== from.parent && !data.initiatives.some(({ id }) => id === wanted) ? from.parent ?? 0 : wanted
  // The server keeps existing links in Trash. Only send choices that can still be seen and changed.
  const selected = chosen ? chosen.text.split(' ').map(Number).filter((id) => id > 0) : from.projects
  const projects = selected.filter((id) => data.projects.some((p) => p.id === id))
  // Keep the original values for a draft resumed after another window saved.
  const before = {
    id: from.id,
    name: writing.drafts['name']?.from ?? from.name,
    goal: writing.drafts['goal']?.from ?? from.goal,
    parent: previous ? Number(previous.from) || null : from.parent,
    projects: chosen ? chosen.from.split(' ').map(Number).filter((id) => id > 0) : from.projects,
  }
  const to = { id: from.id, name, goal, parent: parent || null, projects: [...projects].sort((a, b) => a - b) }
  const op = { owner: { save_initiative: { from: from.id ? from : null, to } } }
  const saving = savedForm(op)?.thing
  const isBusy = useUnsaved().some((one) => !one.needsYou && savedForm(one.op)?.thing === saving) || sending.isSaving
  const isUnchanged = useStillSays(JSON.stringify(to))
  const differs = (value: Initiative) => value.name !== from.name || value.goal !== from.goal ||
    value.parent !== from.parent || !same(value.projects, from.projects)
  const conflict = !!from.id && differs(before) && differs(to)
  const describe = (version: Initiative) => [
    version.name, version.goal,
    `Parent initiative: ${data.initiatives.find((item) => item.id === version.parent)?.name ?? 'None'}`,
    `Projects: ${data.projects.filter((p) => version.projects.includes(p.id)).map((p) => p.name).join(', ') || 'None'}`,
  ].join('\n')
  const save = () => {
    if (isBusy) return
    setCompare(false)
    sending.send(op, (events) => {
      const canClose = isUnchanged()
      writing.putAway('name', name, name.trim())
      writing.putAway('goal', goal)
      if (previous) writing.putAway('parent', previous.text, String(parent))
      if (chosen) writing.putAway('projects', chosen.text, to.projects.join(' '))
      if (events) undoing.changed('Initiative saved.', events, [])
      if (canClose) close()
    })
  }
  if (trashing) return <PuttingInTrash what={{ kind: 'initiative', id: String(from.id) }} name={from.name}
    onClose={() => { trash(false) }} onGone={close} />
  return <Dialog title={from.id ? 'Edit initiative' : 'New initiative'} isOpen onClose={close}
    actions={<><Button onPress={close}>Cancel</Button><Button look="primary" off={off} isPending={isBusy} isDisabled={!name.trim()} onPress={conflict ? () => { setCompare(true) } : save}>{conflict ? 'Review changes…' : 'Save initiative'}</Button></>}>
    {wanted !== parent && <p role="status">The parent you chose is no longer available. Check “Parent initiative” before saving.</p>}
    {selected.length !== projects.length && <p role="status">Some projects you chose are no longer available. Only the projects shown here can be added.</p>}
    {conflict && <p role="status">This initiative changed while you were editing. Review both versions before saving.</p>}
    {conflict && <BothValues title="Review changes to this initiative" isOpen={compare} onClose={() => { setCompare(false) }}
      texts={[
        { title: 'Saved version', face: null, note: 'On the roadmap', text: describe(from), press: 'Keep current', onPress: () => {
          drop(Object.keys(writing.drafts))
          sending.forget()
          setCompare(false)
        } },
        { title: 'Your version', face: null, note: 'Not saved yet', text: describe(to), press: 'Use mine', onPress: save, off },
      ]} />}
    <Field label="Name" value={name} onChange={(text) => { writing.write('name', text, from.name); sending.changed() }} off={off} />
    <Field label="Goal" value={goal} onChange={(text) => { writing.write('goal', text, from.goal); sending.changed() }} off={off} />
    <Picker label="Parent initiative" showLabel none="None" value={parent} off={off}
      choices={[{ id: 0, name: 'None' }, ...data.initiatives.filter(({ id }) => id !== from.id).map(({ id, name }) => ({ id, name }))]}
      onChange={(id) => { writing.write('parent', String(id), String(from.parent ?? 0), 'choice'); sending.changed() }} />
    {data.projects.length > 0 && <Picker several label="Projects" showLabel look="field" none="None" search="Find a project"
      off={off} value={projects} choices={data.projects.map(({ id, name }) => ({ id, name }))}
      onChange={(next) => {
        writing.write('projects', next.join(' '), from.projects.join(' '), 'choice')
        sending.changed()
      }} />}
    {from.id !== 0 && <Button off={off} isDisabled={isBusy} onPress={() => { trash(true) }}>Move to Trash…</Button>}
    <Refused what="Initiative not saved." isKept>{sending.refused}</Refused>
  </Dialog>
}
