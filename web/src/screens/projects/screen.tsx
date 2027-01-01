import { useMemo } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { useAnswer, useBasics } from '../../store/hooks.tsx'
import { useViewPref } from '../issues/kept-view.ts'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { useChoice, useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { LiveProjectActions } from './live-actions.tsx'
import { Projects } from './projects.tsx'
import { grouping, viewFrom } from './view.ts'

export function LiveProjects() {
  const { teams, projects, crew, copy } = useBasics()
  // One answer for the whole list, including issues finished long ago.
  const { answer, problem } = useAnswer('roadmap', { anyIssue: true, parts: ['projects', 'teams', 'names', 'trash'] })
  const planned = useMemo(() => new Map(answer?.planned.map((one) => [one.project.id, one])), [answer])
  const [own, keep] = useViewPref('view.projects', viewFrom)
  const [group, setGroup] = useChoice('group', own.group, grouping.map(({ id }) => id))
  const view = useMemo(() => ({ ...own, group }), [own, group])
  const [search, onSearch] = useKept('search', '')
  const today = useClock(dayAt)
  const isBuilt = useIsBuilt()
  const go = useGo()
  const canAdd = isBuilt('/projects/new') && !(typeof copy === 'object' && 'backup' in copy)
  const team = teams.find(({ id }) => id === view.team)
  const newHref = team ? `/projects/new?team=${team.prefix}` : '/projects/new'
  return <Projects {...{ teams, projects, crew, planned, problem, today, search, onSearch }}
    view={view} onView={(next) => {
      keep(next)
      if (next.group !== group) setGroup(next.group)
    }}
    Actions={LiveProjectActions}
    onOpen={(project) => { go.to(addressOf('/project/:project/:page?', { project })) }}
    newHref={canAdd ? newHref : undefined} roadmapHref={isBuilt('/roadmap') ? '/roadmap' : undefined} />
}
