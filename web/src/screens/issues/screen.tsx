import { useCallback, useMemo, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { nameOfChange } from '../../store/named.ts'
import { hadOf } from '../../store/ops.ts'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { copyLater } from '../copying.ts'
import { Screen } from '../panes/panes.tsx'
import { ProjectScreen } from '../project/top.tsx'
import { counted } from '../said/said.ts'
import { useIsBuilt, useKept, useScreenKeys } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { useWithFinished } from './finished.ts'
import { Issues } from './issues.tsx'
import { useKeptView } from './kept-view.ts'
import { usualView } from './view.ts'

// "All issues" of a team, and the issues of a project, with what the store has.

export function TeamIssues({ team }: ScreenProps) {
  const go = useGo()
  const off = useNotNow()
  const canAdd = useIsBuilt()('/new')
  if (!team) return null
  const right = canAdd && <Button look="primary" icon="plus" off={off} onPress={() => { go.to('/new') }}>New issue</Button>
  return (
    <Screen title="All issues" right={right}>
      <Place place={`team-${String(team.id)}`} label={`Issues of ${team.name}`} kept="Kept for this team" team={team} />
    </Screen>
  )
}

export function ProjectIssues({ project, team }: ScreenProps) {
  const isBuilt = useIsBuilt()
  const go = useGo()
  const off = useNotNow()
  const { crew } = useBasics()
  const rows = useRows({ team: project?.team ?? '' })
  if (!project || !team) return null
  const at = { project: project.id }
  // Who works in it now, and first who leads it.
  const working = new Set(rows.flatMap(({ project: of, claim }) => (of === project.id && claim ? [claim.crew] : [])))
  const isLead = ({ name }: { name: string }) => name === project.lead
  const here = crew.filter((one) => working.has(one.name) || isLead(one)).sort((one, other) => Number(isLead(other)) - Number(isLead(one)))
  return (
    <ProjectScreen
      project={project}
      tab="issues"
      issuesHref={addressOf('/project/:project/:page?', at)}
      settingsHref={isBuilt('/project/:project/settings') ? addressOf('/project/:project/settings', at) : undefined}
      crew={here}
      onNew={isBuilt('/new') ? () => { go.to('/new') } : undefined}
      off={off}
    >
      <Place place={`project-${String(project.id)}`} label={`Issues of ${project.name}`} kept="Kept for this project" team={team} project={project} />
    </ProjectScreen>
  )
}

interface PlaceProps {
  /** What its view is kept under. */
  place: string
  label: string
  kept: string
  team: TeamView
  project?: ProjectView
}

function Place({ place, label, kept, team, project }: PlaceProps) {
  const store = useStore()
  const basics = useBasics()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const [view, onView] = useKeptView(place)
  const [open, onOpenColumns] = useKept<Readonly<Record<string, boolean>>>('columns', {})
  /** The issues that are about to go to another team, by their IDs. */
  const [moving, setMoving] = useState<readonly string[]>([])
  const today = useClock(dayAt)

  const { projects, labels, crew } = basics
  const known = useMemo(
    () => ({
      teams: [team],
      projects: projects.filter((one) => one.team === team.prefix),
      labels: labels.filter((one) => one.team === null || one.team === team.prefix),
      crew,
    }),
    [team, projects, labels, crew],
  )
  const [prefix, of] = [team.prefix, project?.id]
  const isHere = useCallback((row: IssueRow) => row.team === prefix && (of === undefined || row.project === of), [prefix, of])
  const all = useRows({ team: prefix })
  const current = useMemo(() => (of === undefined ? all : all.filter(isHere)), [all, of, isHere])
  const rows = useWithFinished(current, view.finished === 'all', isHere)

  /** What was refused is said by the window, with the server's own words. */
  const said = (answer: Promise<readonly number[]>, text: string, ids: readonly string[]) => {
    answer.then(
      (events) => {
        undoing.changed(text, events, ids)
      },
      () => undefined,
    )
    undoing.sent(answer)
    return answer
  }
  const onEdit = (edits: Edit[]) => said(store.edit(edits), `${nameOfChange({ edit: edits }, basics)} was changed.`, edits.flatMap(({ what }) => ('issue' in what ? [what.issue] : [])))
  const onTrash = (ids: string[]) => {
    const has = new Map(rows.map(({ id, claim }) => [id, hadOf(claim)]))
    // With whoever the question named: if somebody else has one of them by now, nothing goes.
    const answer = store.call({ owner: { trash: ids.map((id) => ({ kind: 'issue', id, held_by: has.get(id) ?? null })) } })
    said(answer, ids.length === 1 ? `${ids[0] ?? ''} is in the trash.` : `${counted(ids.length, 'issue')} are in the trash.`, ids).catch(() => undefined)
  }
  useScreenKeys(
    () => (document.activeElement?.matches('[data-issue]') === true ? 'list' : 'page'),
    (does) => {
      if (does === 'undo') return undoing.undoLast()
      if (does !== 'up' && does !== 'down') return false
      // J and K go where the arrows go. The arrows themselves are the list's own.
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: does === 'up' ? 'ArrowUp' : 'ArrowDown', bubbles: true, cancelable: true }))
      return true
    },
  )
  const toMove = rows.filter(({ id }) => moving.includes(id))
  return (
    <>
      <Issues
        {...{ label, kept, rows, known, today, view, onView, open, onOpenColumns, onEdit, onTrash, off }}
        usual={usualView}
        showsProject={project === undefined}
        onOpen={(id) => {
          go.to(addressOf('/issue/:issue', { issue: id }))
        }}
        onPlace={(to) => said(store.place(to), to.from === to.status ? `${to.id} has another place in its column.` : `The status of ${to.id} was changed.`, [to.id])}
        onMove={basics.teams.length > 1 ? setMoving : undefined}
        onCopy={(ids) => {
          const text = Promise.all(ids.map((id) => store.call({ window: { as_text: { id } } }))).then((each) => each.join('\n\n---\n\n'))
          copyLater(ids.length === 1 ? (ids[0] ?? '') : counted(ids.length, 'issue'), text)
        }}
        empty={
          <Empty
            title="Nothing here yet"
            icon="list"
            actions={isBuilt('/new') && <Button look="primary" icon="plus" off={off} onPress={() => { go.to('/new') }}>New issue</Button>}
          >
            Write down one thing that needs doing. You or an agent can pick it up.
          </Empty>
        }
      />
      {toMove.length > 0 && <MovingTeam rows={toMove} onClose={() => { setMoving([]) }} />}
    </>
  )
}
