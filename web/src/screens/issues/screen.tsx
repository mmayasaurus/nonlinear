import { activeMain, activeScreen, usePaneActive } from '../../parts/panes/active.ts'
import { Notifications } from '../yours/bell.tsx'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { capsFor, issueViews } from '../../keys.ts'
import { Keys } from '../../parts/keys.tsx'
import { ViewActions, useSavedViews } from '../yours/saved-views.tsx'
import type { SavedView } from '../../wire/SavedView.ts'
import { Segments } from '../../parts/segments.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { MenuItem } from '../../parts/actions/offer.tsx'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { LiveCalendar } from '../calendar/live.tsx'
import { copyLater } from '../copying.ts'
import { useWorkBeside } from '../crew/live-crew.tsx'
import { searchFor } from '../find/leads.ts'
import { LiveMap } from '../map/live.tsx'
import { useNewAt, useNewBelongsTo, useNewHere } from '../new/live.tsx'
import { Screen } from '../panes/panes.tsx'
import { PauseAbove } from '../crew/live-pause.tsx'
import { ProjectPlace } from '../project/place.tsx'
import { useIsBuilt, useKept, useScreenKeys } from '../shell/around.ts'
import { useSaidEdit } from '../shell/noted.ts'
import { useGo, useWords } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { aboutOf } from '../panes/store.ts'
import { useFields } from '../yours/live-fields.tsx'
import { useSnoozing } from '../yours/live-snooze.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { LiveTable, tableFrom, TeamTable, useTableChoice } from '../table/live.tsx'
import { useIssueActions } from './live-actions.tsx'
import { LiveTimeline } from '../timeline/live.tsx'
import { arrange, rowsBySnooze, withHidden } from './arrange.ts'
import { filtersOn } from './filter.tsx'
import { useWithFinished } from './finished.ts'
import { Issues, type IssuesProps } from './issues.tsx'
import { useKeptView, useViewPref, viewFrom } from './kept-view.ts'
import { LiveFlagWhy } from './live-why.tsx'
import { LiveLook } from './look-inside.tsx'
import { PullList } from './pull-list.tsx'
import { search } from './search.ts'
import { usualView, type View } from './view.ts'
import { isOfTeam } from './of-team.ts'

// "All issues" of a team, and the issues of a project, with what the store has.

export function TeamIssues({ team }: ScreenProps) {
  const onNew = useNewHere()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const canAdd = isBuilt('/new')
  const hasHistory = isBuilt('/history')
  const hasTrash = isBuilt('/trash')
  if (!team) return null
  const right = canAdd && <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>
  const menu = (hasHistory || hasTrash) && <>
    {hasHistory && <MenuItem icon="away" href="/history">History</MenuItem>}
    {hasTrash && <MenuItem icon="trash" href="/trash">Trash</MenuItem>}
  </>
  return (
    <Screen title="All issues" right={right} menu={menu}>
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

/** A cycle has an end. Those finished long ago belong to it as the others do. */
const usualCycle: View = { ...usualView, finished: 'all' }

interface PlaceProps {
  /** What its view is kept under. */
  place: string
  label: string
  kept: string
  team?: TeamView | undefined
  project?: ProjectView | undefined
  cycle?: number
  include?: ReadonlySet<string>
  renderIssues?: (props: IssuesProps) => import('react').ReactNode
  saved?: SavedView
}

export function SavedIssues({ words }: ScreenProps) {
  const { answer, problem } = useSavedViews()
  const { teams, projects, labels } = useBasics()
  const isBuilt = useIsBuilt()
  const off = useNotNow()
  const saved = answer?.find(({ id }) => String(id) === words['view'])
  const project = projects.find(({ id }) => id === saved?.project)
  const team = teams.find((one) => one.id === saved?.team)
  const onNew = useNewHere()
  const trash = isBuilt('/trash') && <Button href="/trash">Open Trash</Button>
  if (!saved) return <Screen title="Saved view"><p>{problem ?? (answer ? 'This saved view is unavailable. If it’s in Trash, restore it and try again.' : 'Opening view…')}</p>{answer && !problem && trash}</Screen>
  if ((saved.team !== null && !team) || (saved.project !== null && !project)) {
    return <Screen title={saved.name}><p>This team or project is unavailable. Check Trash.</p>{trash}</Screen>
  }
  const missing = viewFrom(saved.view).filter.some(({ by, any }) => by === 'label' && any.some((id) => id !== null && !labels.some((one) => one.id === id)))
  return (
    <Screen title={saved.name} sub={missing ? 'A label in this view is unavailable. Check Trash or change the filter.' : undefined}
      right={<><Notifications key={saved.id} what={{ view: saved.id }} name={saved.name} />
        {isBuilt('/new') && <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>}</>}>
      <Place key={saved.id} saved={saved} place={`saved-${String(saved.id)}`} label={saved.name} kept="Save to update this view" team={team} project={project} />
    </Screen>
  )
}

export function Place({ place, label, kept, team, project, cycle, saved, include, renderIssues }: PlaceProps) {
  const store = useStore()
  const basics = useBasics()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const onNew = useNewHere()
  // A cycle says it itself.
  useNewBelongsTo(renderIssues ? undefined : project ? { team: project.team, project: project.id } : team && { team: team.prefix })
  const undoing = useUndoing()
  /** What the page begins with, and goes back to with "Reset display". */
  const ofSaved = useMemo(() => saved && viewFrom(saved.view), [saved])
  const usual = ofSaved ?? (renderIssues ? usualCycle : usualView)
  const [chosenView, onView] = useKeptView(place, usual, saved?.view)
  const [pulls, showPulls] = useWords('pulls', 'review')
  const view = renderIssues && !['list', 'board'].includes(chosenView.layout) ? { ...chosenView, layout: 'list' as const } : chosenView
  const { fields } = useFields(team?.prefix)
  const snoozing = useSnoozing()
  const choice = useTableChoice(place, saved?.table)
  const [saving, setSaving] = useState(false)
  const work = useWorkBeside()
  const [open, onOpenColumns] = useKept<Readonly<Record<string, boolean>>>('columns', {})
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
  const linked = !saved && cycle === undefined && !renderIssues && typeof basics.copy === 'string' && known.teams.some((one) => one.repos.length) ? team : undefined
  const showingPulls = !!linked && (pulls === 'list' || pulls === 'queue')
  const folds = useViewPref<string[]>(`list.folded.${place}`, (value) => Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [])
  const adding = useNewAt(known.teams, project?.team ?? team?.prefix, project?.id, cycle)
  // Those of a shared project aren’t held back by its own team: Plan counts them all, too.
  const [prefix, of] = [project?.partner_teams?.length ? undefined : team?.prefix, project?.id]
  const isHere = useCallback((row: IssueRow) => (prefix === undefined || row.team === prefix) && (of === undefined || row.project === of) && (!include || include.has(row.id)), [prefix, of, include])
  // A chain on the map can go through issues of any team.
  const map = view.layout === 'map'
  const all = useRows(prefix === undefined || map ? {} : { team: prefix })
  const current = useMemo(() => (of === undefined && !include && !map ? all : all.filter(isHere)), [all, of, include, isHere, map])
  const rows = useWithFinished(current, view.layout !== 'map' && view.finished === 'all', isHere)
  const here = useMemo(() => project ? [project] : known.projects, [project, known])

  /** What was refused is said by the window, with the server's own words. */
  const said = (text: string, ids: readonly string[]) => (events: readonly number[] = []) => { undoing.changed(text, events, ids) }
  const onEdit = useSaidEdit()
  const { actions, moving } = useIssueActions(map ? all : rows)
  const searchHere = useState<string | null>(null)
  const active = usePaneActive()
  const focusAfterSwitch = useRef<'segment' | 'main' | 'pulls' | null>(null)
  const switcher = '.issues-bar > .segments-medium'
  const changeView = (layout: typeof view.layout) => {
    if (layout === view.layout && !showingPulls) return
    focusAfterSwitch.current = activeScreen().querySelector(':focus')?.closest(switcher) ? 'segment' : 'main'
    if (layout === view.layout) { showPulls(''); return }
    onView({ ...view, layout })
  }
  useLayoutEffect(() => {
    if (!focusAfterSwitch.current) return
    // The layout and the pull request list have separate choices in the address.
    if (showingPulls && focusAfterSwitch.current !== 'pulls') { showPulls(''); return }
    if (!active) { focusAfterSwitch.current = null; return }
    const main = activeMain()
    const selected = focusAfterSwitch.current === 'pulls' ? main?.querySelector<HTMLElement>('.issues-bar > [data-pulls]')
      : focusAfterSwitch.current === 'segment' && main?.querySelector<HTMLElement>(`${switcher} .segment[data-selected]`)
    focusAfterSwitch.current = null
    ;(selected || main)?.focus({ preventScroll: true })
  }, [view.layout, showingPulls, showPulls, active])
  useScreenKeys(
    () => (activeScreen().querySelector(':focus')?.closest('[data-issue]') ? 'list' : 'views'),
    (does) => {
      if (does === 'save-view') {
        if (showingPulls) return false
        setSaving(true)
        return true
      }
      const next = issueViews.find(({ key }) => key === does)
      if (!next || (renderIssues && !['list', 'board'].includes(next.id))) return false
      changeView(next.id)
      return true
    },
  )
  const viewActions = !renderIssues && <ViewActions place={team && !saved && !project ? aboutOf({ team: team.prefix }) : place} {...{ view, saved, saving, setSaving }} team={team?.id ?? null} project={project?.id ?? null} table={choice[0]}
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
      <Segments label="How to look at the issues" size="medium" choices={renderIssues ? issueViews.filter(({ id }) => id === 'list' || id === 'board') : issueViews} value={showingPulls ? null : view.layout} onChange={changeView} />
      {linked && <Button icon="pr" data-pulls="" aria-pressed={showingPulls} onPress={() => {
        focusAfterSwitch.current = 'pulls'
        showPulls(showingPulls ? '' : 'list')
      }}>Pull requests</Button>}
      {!showingPulls && !byFilters && viewActions}
    </>
  )
  const props: IssuesProps = {
    snoozing,
    ...work, label, kept, rows, known, today, view, onView, open, onOpenColumns, onEdit, ...actions, off, ways, searchHere,
    saveView: byFilters && viewActions,
    usual,
    showsProject: project === undefined,
    looks: LiveLook,
    why: (row, kind) => <LiveFlagWhy row={row} kind={kind} today={today} />,
    onOpen: (id) => { go.to(addressOf('/issue/:issue', { issue: id })) },
    onPlace: (to) => {
      const moved = view.layout === 'board' ? `${to.id} has another place in its column.` : `${to.id} moved in the list.`
      const answer = store.place(to, said(to.from === to.status ? moved : `The status of ${to.id} was changed.`, [to.id]))
      undoing.sent(answer)
      return answer
    },
    onSearchEverything: isBuilt('/search') ? (typed) => { go.to(searchFor(typed)) } : undefined,
    folds, ...adding,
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
    if (linked && showingPulls) return <PullList key={place} team={linked.prefix} project={project?.id ?? null}
      queue={pulls === 'queue'} onQueue={() => { showPulls(pulls === 'queue' ? 'list' : 'queue') }} {...{ ways, known }} />
    switch (view.layout) {
      case 'table': return team && !project && !saved
        ? <TeamTable key={team.prefix} {...props} team={team} choice={choice} place={place} />
        : <LiveTable {...props} choice={choice} place={place} usualTable={saved && tableFrom(saved.table)} />
      case 'calendar': return <LiveCalendar {...props} place={place} projects={here} onNewDay={adding.onNewDay} />
      case 'timeline': return <LiveTimeline {...props} place={place} projects={here} />
      case 'map': return <LiveMap {...props} all={all} place={place} />
      default: return <Issues {...props} />
    }
  }
  return (
    <>
      {!renderIssues && <PauseAbove team={team?.prefix} project={of} />}
      {show()}
      {moving}
    </>
  )
}
