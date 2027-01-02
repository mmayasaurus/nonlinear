import { SETTINGS } from '../settings/table.ts'
import { Notifications } from '../yours/bell.tsx'
import { useState, type ReactNode } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { useBasics, useNotNow, useRows } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { copyLater } from '../copying.ts'
import { rulesPageOf } from '../house-rules/live.tsx'
import { Ask } from '../plan/panel.tsx'
import { useNewBelongsTo, useNewIssues } from '../new/live.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { entryNow, isAt, useAddress, useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { PuttingInTrash } from '../trash/putting.tsx'
import { ProjectScreen } from './top.tsx'

// The button at the head and the one in an empty list begin in the same place.
function useNewIssueIn(project: ProjectView) {
  const go = useGo()
  const newIssues = useNewIssues()
  return () => {
    newIssues.opens(null, { team: project.team, project: project.id })
    go.to('/new')
  }
}

/** A project link always opens the plan, whichever tab the owner copied it from. */
export function useProjectLinks(project: ProjectView) {
  const isBuilt = useIsBuilt()
  const onNew = useNewIssueIn(project)
  const off = useNotNow()
  const planHref = addressOf('/project/:project/:page?', { project: project.id })
  return {
    planHref, off,
    onNew: isBuilt('/new') ? onNew : undefined,
    settingsHref: isBuilt('/project/:project/settings') ? addressOf('/project/:project/settings', { project: project.id }) : undefined,
    rulesHref: isBuilt(SETTINGS, 'rules') ? rulesPageOf('for', `project-${String(project.id)}`) : undefined,
    onCopy: () => { copyLater('the project link', Promise.resolve(planHref)) },
  }
}

/** A page of a project below its head, which is the same on all of them. */
export function ProjectPlace({ project, page, action, extra, isQuiet = false, children }: { project: ProjectView; page: 'plan' | 'issues' | 'brain' | 'room' | 'pages' | 'canvases'; action?: ReactNode; extra?: ReactNode; isQuiet?: boolean; children: ReactNode }) {
  const links = useProjectLinks(project)
  useNewBelongsTo({ team: project.team, project: project.id })
  const { crew } = useBasics()
  const rows = useRows(project.partner_teams?.length ? {} : { team: project.team })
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
      bell={<Notifications key={project.id} what={{ project: project.id }} name={project.name} />}
      isQuiet={isQuiet}
      issuesHref={addressOf(of, { project: project.id, page: 'issues' })}
      {...links}
      pagesHref={addressOf(of, { project: project.id, page: 'pages' })}
      roomHref={addressOf(of, { project: project.id, page: 'room' })}
      brainHref={addressOf(of, { project: project.id, page: 'brain' })}
      canvasesHref={addressOf(of, { project: project.id, page: 'canvases' })}
      onTrash={() => {
        setAsking(true)
      }}
      crew={here}
      action={action}
      extra={<><Ask project={project.id} />{extra}</>}
    >
      {children}
      {isAsking && <TrashingProject project={project} onClose={() => { setAsking(false) }} />}
    </ProjectScreen>
  )
}

/** Asks before a project goes into the trash. Put it on the page only while that is open. */
export function TrashingProject({ project, onClose, returnTo }: { project: ProjectView; onClose: () => void; returnTo?: ReturnTo }) {
  const go = useGo()
  const { entry } = useAddress()
  return (
    <PuttingInTrash
      what={{ kind: 'project', id: String(project.id) }}
      name={project.name}
      {...(returnTo && { returnTo })}
      onClose={onClose}
      onGone={() => {
        // Whoever has gone somewhere else by then stays there.
        if (entryNow() === entry && isAt(`/project/${String(project.id)}`)) go.to('/', { instead: true })
      }}
    />
  )
}
