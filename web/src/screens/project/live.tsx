import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import { ProjectBrain } from '../brain/live.tsx'
import { useToday } from '../brain/today.ts'
import { ProjectIssues } from '../issues/screen.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { useNotedEdit, useNotedField } from '../shell/noted.ts'
import { useWords } from '../shell/router.tsx'
import type { ScreenProps } from '../shell/screen.ts'
import { ProjectNew } from './new.tsx'
import { ProjectPlace, TrashingProject } from './place.tsx'
import { ProjectSettings } from './settings.tsx'

// A project, with what the store has: its pages, its settings, and making one.

/** The pages of a project. */
export function Project(props: ScreenProps) {
  const { project, page } = props
  if (!project) return null
  if (page !== 'brain') return <ProjectIssues {...props} />
  return <ProjectPlace project={project} page="brain"><ProjectBrain project={project} /></ProjectPlace>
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
  const store = useStore()
  const { crew, teams } = useBasics()
  const off = useNotNow()
  const [asked] = useWords('team')
  const shown = useTeamShown()
  const team = asked === '' ? shown : teams.find(({ prefix }) => prefix.toLowerCase() === asked.toLowerCase())?.prefix
  const hasTeams = useIsBuilt()('/teams/new')
  if (team === undefined) {
    const hasAny = teams.length > 0
    return (
      <Dialog
        title="Make a project"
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
            : 'There is no team yet, and every project belongs to one. Add a team first.'}
        </p>
      </Dialog>
    )
  }
  // Not what the window has: that can be from before the answer.
  const isThere = async (id: number) => (await store.call({ window: 'basics' })).projects.some((one) => one.id === id)
  return <ProjectNew {...{ team, crew, off, useSend, useUnsaved, useDrafts }} isOpen onClose={close} isThere={isThere} />
}
