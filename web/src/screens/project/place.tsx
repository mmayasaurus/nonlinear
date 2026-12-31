import { useState, type ReactNode } from 'react'
import { useBasics, useNotNow, useRows } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { Ask } from '../plan/panel.tsx'
import { useNewIssues } from '../new/live.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { isAt, useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { PuttingInTrash } from '../trash/putting.tsx'
import { ProjectScreen } from './top.tsx'

// The button at the head and the one in an empty list begin in the same place.
export function useNewIssueIn(project?: ProjectView) {
  const go = useGo()
  const newIssues = useNewIssues()
  return () => {
    if (project) newIssues.opens(null, { team: project.team, project: project.id })
    go.to('/new')
  }
}

/** A page of a project below its head, which is the same on all of them. */
export function ProjectPlace({ project, page, action, extra, children }: { project: ProjectView; page: 'plan' | 'issues' | 'brain' | 'room' | 'pages' | 'canvases'; action?: ReactNode; extra?: ReactNode; children: ReactNode }) {
  const isBuilt = useIsBuilt()
  const onNew = useNewIssueIn(project)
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
      issuesHref={addressOf(of, { project: project.id, page: 'issues' })}
      planHref={addressOf(of, { project: project.id })}
      pagesHref={addressOf(of, { project: project.id, page: 'pages' })}
      roomHref={addressOf(of, { project: project.id, page: 'room' })}
      brainHref={addressOf(of, { project: project.id, page: 'brain' })}
      canvasesHref={addressOf(of, { project: project.id, page: 'canvases' })}
      settingsHref={isBuilt('/project/:project/settings') ? addressOf('/project/:project/settings', { project: project.id }) : undefined}
      onTrash={() => {
        setAsking(true)
      }}
      crew={here}
      action={action}
      onNew={isBuilt('/new') ? onNew : undefined}
      off={off}
      extra={<><Ask project={project.id} />{extra}</>}
    >
      {children}
      {isAsking && <TrashingProject project={project} onClose={() => { setAsking(false) }} />}
    </ProjectScreen>
  )
}

/** Asks before a project goes into the trash. Put it on the page only while that is open. */
export function TrashingProject({ project, onClose }: { project: ProjectView; onClose: () => void }) {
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
