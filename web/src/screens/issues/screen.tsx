import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { capsFor, issueViews } from '../../keys.ts'
import { Keys } from '../../parts/keys.tsx'
import { ViewActions, useSavedViews } from '../yours/saved-views.tsx'
import type { SavedView } from '../../wire/SavedView.ts'
import { Segments } from '../../parts/segments.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { hadOf } from '../../store/ops.ts'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { LiveCalendar } from '../calendar/live.tsx'
import { copyLater } from '../copying.ts'
import { useWorkBeside } from '../crew/live-crew.tsx'
import { searchFor } from '../find/leads.ts'
import { LiveMap } from '../map/live.tsx'
import { useNewIssues } from '../new/live.tsx'
import { Screen } from '../panes/panes.tsx'
import { PauseAbove } from '../crew/live-pause.tsx'
import { ProjectPlace, useNewIssueIn } from '../project/place.tsx'
import { counted } from '../said/said.ts'
import { useIsBuilt, useKept, useScreenKeys } from '../shell/around.ts'
import { useSaidEdit } from '../shell/noted.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { aboutOf } from '../panes/store.ts'
import { useFields } from '../yours/live-fields.tsx'
import { useSnoozing } from '../yours/live-snooze.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { LiveTable, tableFrom, TeamTable, useTableChoice } from '../table/live.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { LiveTimeline } from '../timeline/live.tsx'
import { arrange, rowsBySnooze, withHidden } from './arrange.ts'
import { filtersOn } from './filter.tsx'
import { useWithFinished } from './finished.ts'
import { Issues, type IssuesProps } from './issues.tsx'
import { useKeptView, viewFrom } from './kept-view.ts'
import { LiveFlagWhy } from './live-why.tsx'
import { LiveLook } from './look-inside.tsx'
import { search } from './search.ts'
import { usualView } from './view.ts'
import { isOfTeam } from './of-team.ts'

// "All issues" of a team, and the issues of a project, with what the store has.

export function TeamIssues({ team }: ScreenProps) {
  const go = useGo()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const canAdd = isBuilt('/new')
  const hasHistory = isBuilt('/history')
  const hasTrash = isBuilt('/trash')
  if (!team) return null
  const right = (canAdd || hasHistory || hasTrash) && (
    <>
      {canAdd && <Button look="primary" icon="plus" off={off} onPress={() => { go.to('/new') }}>New issue</Button>}
      {(hasHistory || hasTrash) && (
        <Menu label="All issues" width={190} button={<IconButton icon="more" label="More" size={32} iconSize={18} />}>
          {hasHistory && <MenuItem icon="away" href="/history">History</MenuItem>}
          {hasTrash && <MenuItem icon="trash" href="/trash">Trash</MenuItem>}
        </Menu>
      )}
    </>
  )
  return (
    <Screen title="All issues" right={right}>
      <Place place={`team-${String(team.id)}`} label={`Issues of ${team.name}`} kept="Kept for this team" team={team} />
    </Screen>
  )
}

export function ProjectIssues({ project, team }: ScreenProps) {
  if (!project || !team) return null
  return (
    <ProjectPlace project={project} page="issues">
      <Place place={`project-${String(project.id)}`} label={`Issues of ${project.name}`} kept="Kept for this project" team={team} project={project} />
    </ProjectPlace>
  )
}

interface PlaceProps {
  /** What its view is kept under. */
  place: string
  label: string
  kept: string
  team?: TeamView | undefined
  project?: ProjectView | undefined
  include?: ReadonlySet<string>
  renderIssues?: (props: IssuesProps) => import('react').ReactNode
  saved?: SavedView
}

function useNewHere(project?: ProjectView, team?: TeamView) {
  const onNew = useNewIssueIn(project)
  const drafts = useNewIssues()
  return () => {
    if (!project && team) drafts.opens(null, { team: team.prefix, project: null })
    onNew()
  }
}

export function SavedIssues({ words }: ScreenProps) {
  const { answer, problem } = useSavedViews()
  const { teams, projects, labels } = useBasics()
  const isBuilt = useIsBuilt()
  const off = useNotNow()
  const saved = answer?.find(({ id }) => String(id) === words['view'])
  const project = projects.find(({ id }) => id === saved?.project)
  const team = teams.find((one) => one.id === saved?.team)
  const onNew = useNewHere(project, team)
  const trash = isBuilt('/trash') && <Button href="/trash">Open Trash</Button>
  if (!saved) return <Screen title="Saved view"><p>{problem ?? (answer ? 'This view is unavailable. Check Trash.' : 'Opening view…')}</p>{answer && !problem && trash}</Screen>
  if ((saved.team !== null && !team) || (saved.project !== null && !project)) {
    return <Screen title={saved.name}><p>This team or project is unavailable. Check Trash.</p>{trash}</Screen>
  }
  const missing = viewFrom(saved.view).filter.some(({ by, any }) => by === 'label' && any.some((id) => id !== null && !labels.some((one) => one.id === id)))
  return (
    <Screen title={saved.name} sub={missing ? 'A label in this view is unavailable. Check Trash or change the filter.' : undefined}
      right={isBuilt('/new') && <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>}>
      <Place key={saved.id} saved={saved} place={`saved-${String(saved.id)}`} label={saved.name} kept="Save to update this view" team={team} project={project} />
    </Screen>
  )
}

export function Place({ place, label, kept, team, project, saved, include, renderIssues }: PlaceProps) {
  const store = useStore()
  const basics = useBasics()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const onNew = useNewHere(project, saved ? team : undefined)
  const undoing = useUndoing()
  const [chosenView, onView] = useKeptView(place, renderIssues ? { ...usualView, finished: 'all' } : usualView, saved?.view)
  const view = renderIssues && !['list', 'board'].includes(chosenView.layout) ? { ...chosenView, layout: 'list' as const } : chosenView
  const { fields } = useFields(team?.prefix)
  const snoozing = useSnoozing()
  const choice = useTableChoice(place, saved?.table)
  const [saving, setSaving] = useState(false)
  const work = useWorkBeside()
  const [open, onOpenColumns] = useKept<Readonly<Record<string, boolean>>>('columns', {})
  /** The issues that are about to go to another team, by their IDs. */
  const [moving, setMoving] = useState<readonly string[]>([])
  const today = useClock(dayAt)

  const { teams, projects, labels, crew } = basics
  const known = useMemo(() => {
    if (!team) return { fields, teams, projects, labels, crew }
    // The issues of a shared project come from several teams, each with its own statuses and labels.
    const here = teams.filter(({ prefix }) => (project ? isOfTeam(project, prefix) : prefix === team.prefix))
    return {
      fields, teams: here,
      projects: projects.filter((one) => here.some(({ prefix }) => isOfTeam(one, prefix))),
      labels: labels.filter((one) => one.team === null || here.some(({ prefix }) => prefix === one.team)),
      crew,
    }
  }, [fields, team, project, teams, projects, labels, crew])
  // Those of a shared project aren’t held back by its own team: Plan counts them all, too.
  const [prefix, of] = [project?.partner_teams?.length ? undefined : team?.prefix, project?.id]
  const isHere = useCallback((row: IssueRow) => (prefix === undefined || row.team === prefix) && (of === undefined || row.project === of) && (!include || include.has(row.id)), [prefix, of, include])
  const all = useRows(prefix === undefined ? {} : { team: prefix })
  const current = useMemo(() => (of === undefined && !include ? all : all.filter(isHere)), [all, of, include, isHere])
  const rows = useWithFinished(current, view.layout !== 'map' && view.finished === 'all', isHere)
  const here = useMemo(() => project ? [project] : known.projects, [project, known])

  /** What was refused is said by the window, with the server's own words. */
  const said = (text: string, ids: readonly string[]) => (events: readonly number[] = []) => { undoing.changed(text, events, ids) }
  const onEdit = useSaidEdit()
  const onTrash = (ids: string[]) => {
    const has = new Map(rows.map(({ id, claim }) => [id, hadOf(claim)]))
    // With whoever the question named: if somebody else has one of them by now, nothing goes.
    const then = said(`Moved ${ids.length === 1 ? ids[0] ?? '' : counted(ids.length, 'issue')} to Trash.`, ids)
    undoing.sent(store.send({ owner: { trash: ids.map((id) => ({ kind: 'issue', id, held_by: has.get(id) ?? null })) } }, then).answer)
  }
  const searchHere = useState<string | null>(null)
  const focusAfterSwitch = useRef<'segment' | 'main' | null>(null)
  const switcher = '.issues-bar > .segments-medium'
  const changeView = (layout: typeof view.layout) => {
    if (layout === view.layout) return
    focusAfterSwitch.current = document.activeElement?.closest(switcher) ? 'segment' : 'main'
    onView({ ...view, layout })
  }
  useLayoutEffect(() => {
    if (!focusAfterSwitch.current) return
    const main = document.querySelector('main')
    const selected = focusAfterSwitch.current === 'segment' && main?.querySelector<HTMLElement>(`${switcher} .segment[data-selected]`)
    focusAfterSwitch.current = null
    ;(selected || main)?.focus({ preventScroll: true })
  }, [view.layout])
  useScreenKeys(
    () => (document.activeElement?.closest('[data-issue]') ? 'list' : 'views'),
    (does) => {
      if (does === 'save-view') {
        setSaving(true)
        return true
      }
      // As the button beside it does: the new issue belongs to this project.
      if (does === 'new' && (project || saved) && isBuilt('/new')) {
        onNew()
        return true
      }
      const next = issueViews.find(({ key }) => key === does)
      if (!next || (renderIssues && !['list', 'board'].includes(next.id))) return false
      changeView(next.id)
      return true
    },
  )
  const actions = !renderIssues && <ViewActions place={team && !saved && !project ? aboutOf({ team: team.prefix }) : place} {...{ view, saved, saving, setSaving }} team={team?.id ?? null} project={project?.id ?? null} table={choice[0]}
    reload={(next) => {
      onView(viewFrom(next.view))
      choice[1](tableFrom(next.table))
    }}
    copy={() => {
      const hits = search(rowsBySnooze(rows, view.snoozed, snoozing.of), searchHere[0] ?? '')
      const groups = arrange(hits, view, today, withHidden(known, (column) => open[column] === true))
      const list = groups.flatMap((group) => group.rows.map((row) => `- ${row.id} ${row.title}`))
      copyLater(label, Promise.resolve(list.join('\n')))
    }} />
  const byFilters = !saved && filtersOn(view, true) !== null
  const ways = (
    <>
      <Segments label="How to look at the issues" size="medium" choices={renderIssues ? issueViews.filter(({ id }) => id === 'list' || id === 'board') : issueViews} value={view.layout} onChange={changeView} />
      {!byFilters && actions}
    </>
  )
  const toMove = rows.filter(({ id }) => moving.includes(id))
  const props: IssuesProps = {
    snoozing,
    ...work, label, kept, rows, known, today, view, onView, open, onOpenColumns, onEdit, onTrash, off, ways, searchHere,
    saveView: byFilters && actions,
    usual: usualView,
    showsProject: project === undefined,
    looks: LiveLook,
    why: (row, kind) => <LiveFlagWhy row={row} kind={kind} today={today} />,
    onOpen: (id) => { go.to(addressOf('/issue/:issue', { issue: id })) },
    onPlace: (to) => {
      const answer = store.place(to, said(to.from === to.status ? `${to.id} has another place in its column.` : `The status of ${to.id} was changed.`, [to.id]))
      undoing.sent(answer)
      return answer
    },
    onMove: basics.teams.length > 1 ? setMoving : undefined,
    onCopy: (ids) => {
      const text = Promise.all(ids.map((id) => store.call({ window: { as_text: { id } } }))).then((each) => each.join('\n\n---\n\n'))
      copyLater(ids.length === 1 ? (ids[0] ?? '') : counted(ids.length, 'issue'), text)
    },
    onSearchEverything: isBuilt('/search') ? (typed) => { go.to(searchFor(typed)) } : undefined,
    onNew: isBuilt('/new') ? onNew : undefined,
    empty: (
      <Empty
        title="Nothing here yet"
        icon="list"
        actions={isBuilt('/new') && (
          <>
            <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>
            <span className="issue-board-empty-hint">or <Keys press={capsFor('new')} /></span>
          </>
        )}
      >
        Write down one thing that needs doing. You or an agent can pick it up.
      </Empty>
    ),
  }
  const show = () => {
    if (renderIssues) return renderIssues(props)
    switch (view.layout) {
      case 'table': return team && !project && !saved
        ? <TeamTable key={team.prefix} {...props} team={team} choice={choice} place={place} />
        : <LiveTable {...props} choice={choice} place={place} />
      case 'calendar': return <LiveCalendar {...props} place={place} projects={here} />
      case 'timeline': return <LiveTimeline {...props} place={place} projects={here} />
      case 'map': return <LiveMap {...props} place={place} />
      default: return <Issues {...props} />
    }
  }
  return (
    <>
      {!renderIssues && <PauseAbove team={team?.prefix} project={of} />}
      {show()}
      {toMove.length > 0 && <MovingTeam rows={toMove} onClose={() => { setMoving([]) }} />}
    </>
  )
}
