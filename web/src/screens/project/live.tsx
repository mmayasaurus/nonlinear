import { useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useBasics, useDrafts, useField, useNotNow, useRows, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { ProjectBrain } from '../brain/live.tsx'
import { useToday } from '../brain/today.ts'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { isAt, useGo } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { PuttingInTrash } from '../trash/putting.tsx'
import { ProjectNew } from './new.tsx'
import { ProjectSettings } from './settings.tsx'
import { ProjectScreen } from './top.tsx'

// A project, with what the store has: its page with its head, its settings, and making one.

/** A page of a project below its head, which is the same on all of them. */
export function ProjectPlace({ project, page, children }: { project: ProjectView; page: 'issues' | 'brain'; children: ReactNode }) {
  const isBuilt = useIsBuilt()
  const go = useGo()
  const off = useNotNow()
  const { crew } = useBasics()
  const rows = useRows({ team: project.team })
  const [isAsking, setAsking] = useState(false)
  // Who works in it now, and first who leads it.
  const working = new Set(rows.flatMap(({ project: of, claim }) => (of === project.id && claim ? [claim.crew] : [])))
  const isLead = ({ name }: { name: string }) => name === project.lead
  const here = crew.filter((one) => working.has(one.name) || isLead(one)).sort((one, other) => Number(isLead(other)) - Number(isLead(one)))
  const of = '/project/:project/:page?'
  return (
    <ProjectScreen
      project={project}
      tab={page}
      issuesHref={addressOf(of, { project: project.id })}
      brainHref={addressOf(of, { project: project.id, page: 'brain' })}
      settingsHref={isBuilt('/project/:project/settings') ? addressOf('/project/:project/settings', { project: project.id }) : undefined}
      onTrash={() => {
        setAsking(true)
      }}
      crew={here}
      onNew={isBuilt('/new') ? () => { go.to('/new') } : undefined}
      off={off}
    >
      {children}
      {isAsking && <Trashing project={project} onClose={() => { setAsking(false) }} />}
    </ProjectScreen>
  )
}

function Trashing({ project, onClose }: { project: ProjectView; onClose: () => void }) {
  const go = useGo()
  return (
    <PuttingInTrash
      what={{ kind: 'project', id: String(project.id) }}
      name={project.name}
      onClose={onClose}
      onGone={() => {
        // Whoever has gone somewhere else by then stays there.
        if (isAt(`/project/${String(project.id)}`)) go.to('/', { instead: true })
      }}
    />
  )
}

/** The pages of a project. */
export function Project({ project, page }: ScreenProps) {
  if (!project) return null
  return page === 'brain' ? <ProjectPlace project={project} page="brain"><ProjectBrain project={project} /></ProjectPlace> : null
}

export function SettingsOfProject({ project }: ScreenProps) {
  const store = useStore()
  const { crew, labels } = useBasics()
  const off = useNotNow()
  const today = useToday()
  const [isAsking, setAsking] = useState(false)
  if (!project) return null
  return (
    <>
      <ProjectSettings
        {...{ project, crew, today, off, useField, useUnsaved }}
        edit={store.edit}
        labels={labels.filter(({ team }) => team === null || team === project.team)}
        onTrash={() => {
          setAsking(true)
        }}
      />
      {isAsking && <Trashing project={project} onClose={() => { setAsking(false) }} />}
    </>
  )
}

/** Over whatever screen was there. */
export function NewProject({ close }: ScreenProps) {
  const { crew } = useBasics()
  const off = useNotNow()
  const team = useTeamShown()
  const hasTeams = useIsBuilt()('/teams/new')
  if (team === undefined) {
    return (
      <Dialog
        title="Make a project"
        isOpen
        onClose={close}
        width={480}
        actions={
          <>
            <Button onPress={close}>Close</Button>
            {hasTeams && <Button look="primary" href="/teams/new">Add a team</Button>}
          </>
        }
      >
        <p>There is no team yet, and every project belongs to one. Add a team first.</p>
      </Dialog>
    )
  }
  return <ProjectNew {...{ team, crew, off, useSend, useUnsaved, useDrafts }} isOpen onClose={close} />
}
