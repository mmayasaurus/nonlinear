import { useEffect, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import { nearest, whoName } from '../../store/who-checks.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { NewProject as NewProjectOf } from '../../wire/NewProject.ts'
import { ProjectRoom } from '../rooms/live.tsx'
import { ProjectBrain } from '../brain/live.tsx'
import { NewProjectCanvas, ProjectCanvases } from '../canvas/live.tsx'
import { useToday } from '../brain/today.ts'
import { ProjectPages, useDocs } from '../docs/live.tsx'
import { ProjectFolders } from '../folders/live.tsx'
import { ProjectIssues } from '../issues/screen.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { useNotedEdit, useNotedField } from '../shell/noted.ts'
import { useWords } from '../shell/router.tsx'
import { Setting } from '../settings/section.tsx'
import { teamSettingsHref } from '../settings/table.ts'
import type { ScreenProps } from '../shell/screen.ts'
import { addEach, useAdding } from './adding.ts'
import { ProjectNew } from './new.tsx'
import { LivePlan } from './plan.tsx'
import { ProjectPlace, TrashingProject } from './place.tsx'
import { ProjectPermission } from '../preferences/permissions.tsx'
import { ContextDefaults, LongChat } from '../chats/context.tsx'
import { ProjectSettings } from './settings.tsx'

// A project, with what the store has: its pages, its settings, and making one.

/** The pages of a project. */
export function Project(props: ScreenProps) {
  const { project, page } = props
  if (!project) return null
  if (page === 'pages') return <PagesOfProject project={project} />
  if (page === 'canvases') return <ProjectPlace project={project} page="canvases" action={<NewProjectCanvas project={project} />}><ProjectCanvases project={project} /></ProjectPlace>
  if (page === 'room') return <ProjectRoom project={project} />
  if (page === 'issues') return <ProjectIssues {...props} />
  if (page === 'brain') return <ProjectPlace project={project} page="brain"><ProjectBrain project={project} /></ProjectPlace>
  return <ProjectPlace project={project} page="plan"><LivePlan project={project} /></ProjectPlace>
}

function PagesOfProject({ project }: { project: ProjectView }) {
  const docs = useDocs(project.id)
  return (
    <ProjectPlace project={project} page="pages" isQuiet={docs.pages?.length === 0 && !docs.files?.length}>
      <ProjectFolders project={project.id} />
      <ProjectPages project={project.id} docs={docs} />
    </ProjectPlace>
  )
}

/** What holds for the work of a project. It is set with the team's other reviews. */
function ProjectReviews({ project }: { project: ProjectView }) {
  const team = useBasics().teams.find(({ prefix }) => prefix === project.team)
  if (!team) return <Setting name="Who checks an agent’s work" hint="Choose a team for this project first." />
  const from = (own: boolean) => own ? ', set for this project' : `, from ${team.name}`
  const line = nearest(team.who_checks, { project: project.id, type: null })
  const rules = team.reviewers?.rules ?? []
  const own = rules.find((one) => one.project === project.id)
  const first = own ?? rules.find((one) => one.project === null)
  const href = teamSettingsHref(team.prefix, 'reviews', { project: String(project.id), setting: 'team-review-first' })
  return <>
    <Setting name="Who checks an agent’s work" hint={`${whoName(line.who)}${from(line.from === 'project')}`} />
    <Setting name="Review before pull requests" hint={`${first?.on ? 'On' : 'Off'}${from(own !== undefined)}`}>
      <Button href={href}>Open team reviews</Button>
    </Setting>
  </>
}

export function SettingsOfProject({ project }: ScreenProps) {
  const edit = useNotedEdit()
  const { crew, labels } = useBasics()
  const off = useNotNow()
  const today = useToday()
  const [isAsking, setAsking] = useState(false)
  if (!project) return null
  return (
    <>
      <ProjectSettings
        permission={<ProjectPermission project={project} />}
        contextSettings={<ContextDefaults project={project.id} />}
        longChat={<LongChat level={{ project: project.id }} />}
        reviews={<ProjectReviews project={project} />}
        {...{ project, crew, today, off, useUnsaved }}
        useField={useNotedField}
        edit={edit}
        labels={labels.filter(({ team }) => team === null || team === project.team)}
        onTrash={() => {
          setAsking(true)
        }}
      />
      {isAsking && <TrashingProject project={project} onClose={() => { setAsking(false) }} />}
    </>
  )
}

/** Over whatever screen was there. */
export function NewProject({ close }: ScreenProps) {
  const isGone = useRef(false)
  useEffect(() => {
    isGone.current = false
    return () => {
      isGone.current = true
    }
  }, [])
  const store = useStore()
  const { crew, teams, projects } = useBasics()
  const adding = useAdding()
  const off = useNotNow()
  const [asked] = useWords('team')
  const shown = useTeamShown()
  const team = asked === '' ? shown : teams.find(({ prefix }) => prefix.toLowerCase() === asked.toLowerCase())?.prefix
  const hasTeams = useIsBuilt()('/teams/new')
  if (team === undefined) {
    const hasAny = teams.length > 0
    return (
      <Dialog
        title="Add a project"
        isOpen
        onClose={close}
        width={480}
        actions={
          <>
            <Button onPress={close}>Close</Button>
            {!hasAny && hasTeams && <Button look="primary" href="/teams/new">Add a team</Button>}
          </>
        }
      >
        <p>
          {hasAny
            ? <>There is no team called <Words>{asked}</Words>. Whatever you wrote is still among your drafts.</>
            : 'Every project needs a team. Add your first team to continue.'}
        </p>
      </Dialog>
    )
  }
  // Not what the window has: that can be from before the answer.
  const isThere = async (id: number) => (await store.call({ window: 'basics' })).projects.some((one) => one.id === id)
  const has = projects.filter((one) => one.team === team).map(({ name }) => name)
  const onAddEach = async (all: readonly NewProjectOf[]) => {
    let added: number
    try {
      added = await addEach(store, team, all)
    } catch (why) {
      // The small window says it, if it is still there. The list stays among the drafts, because
      // this goes on being a no.
      if (isGone.current) toast({ text: 'Not all projects were added.', note: `${why instanceof Error ? why.message : String(why)} The list is still in “Add a project”.`, wrong: true, stays: true })
      throw why
    }
    toast({ text: added === 0 ? 'All of them were there already.' : `${String(added)} ${added === 1 ? 'project was' : 'projects were'} added.` })
  }
  return <ProjectNew {...{ team, crew, off, useSend, useUnsaved, useDrafts }} isOpen onClose={close} isThere={isThere} has={has} onAddEach={onAddEach} adding={adding} />
}
