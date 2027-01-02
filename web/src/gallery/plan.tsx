import { useEffect, useEffectEvent, useState } from 'react'
import { I18nProvider } from 'react-aria-components/I18nProvider'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Calendar } from '../screens/calendar/calendar.tsx'
import { Timeline } from '../screens/timeline/timeline.tsx'
import type { PlannedRow } from '../screens/calendar/moves.ts'
import { finishes } from '../screens/issues/flags.ts'
import { usualView, type Known, type View } from '../screens/issues/view.ts'
import { useLook } from '../theme/look.ts'
import type { Edit } from '../wire/Edit.ts'
import type { ProjectView } from '../wire/ProjectView.ts'
import { asked, howMany } from './asked.ts'
import { useEditsOfOthers } from './issues.tsx'
import { known as usuallyKnown, manyPlanned, planned, projects as someProjects, today, undated } from './plan-samples.ts'
import './issues.css'

/** What the tests read here and give to the screen, as `window.plan`. */
interface Tests {
  /** What the screen sent, one entry for each time. */
  sent: Edit[][]
  opened: string[]
  trashed: string[][]
  rows: readonly PlannedRow[]
  projects: readonly ProjectView[]
  give: (given: Partial<Given>) => void
}
interface Given {
  rows: readonly PlannedRow[]
  projects: readonly ProjectView[]
  view: Partial<View>
  off: string | null
}

/** As the server would change it, for the gallery only. */
function changed(row: PlannedRow, edits: readonly Edit[]): PlannedRow {
  return edits.filter(({ what }) => 'issue' in what && what.issue === row.id).flatMap(({ changes }) => changes).reduce<PlannedRow>((now, { field, to }) => {
    if (field !== 'status') return { ...now, [field]: to }
    const kind = usuallyKnown.teams[0]?.statuses.find(({ id }) => id === to)?.kind ?? 'todo'
    return { ...now, status: Number(to), status_kind: kind, finished_at: kind === 'done' ? new Date(2026, 11, 26, 12).getTime() : null, claim: kind === 'done' ? null : now.claim }
  }, row)
}

/** How much of each project is done. In the app the server says it. */
function shares(rows: readonly PlannedRow[]): Map<number, number> {
  const ids = new Set(rows.flatMap(({ project }) => project ?? []))
  return new Map([...ids].map((id) => {
    const its = rows.filter(({ project }) => project === id)
    return [id, its.filter(({ status_kind }) => finishes(status_kind)).length / its.length]
  }))
}

function changedProject(project: ProjectView, edits: readonly Edit[]): ProjectView {
  return edits.filter(({ what }) => 'project' in what && what.project === project.id).flatMap(({ changes }) => changes)
    .reduce<ProjectView>((now, { field, to }) => ({ ...now, [field]: to }), project)
}

/** The calendar as big as the window: `gallery.html?only=calendar`. `rows=5000` has so many
    issues, `region=en-AT` a week that begins on Monday, and `finished=none` shows nothing that is
    finished. `project=1` is the place of one project, `zoom=week` begins with a week, and with `undated`
    nothing has a date. With `off` the server is away, and with
    `slow` nothing answers, so what is changed by hand is only sent. The tests make changes of
    agents with the event `gallery-edit`. */
export function PlanCalendar() {
  return <Plan what="calendar" />
}

/** The timeline in the same way: `gallery.html?only=timeline`. */
export function PlanTimeline() {
  return <Plan what="timeline" />
}

function Plan({ what }: { what: 'calendar' | 'timeline' }) {
  const from = new URLSearchParams(window.location.search)
  useLook(asked())
  const count = howMany(from.get('rows'))
  const only = Number(from.get('project'))
  const [rows, setRows] = useState<readonly PlannedRow[]>(() => (from.has('empty') ? [] : from.has('undated') ? undated : count > 0 ? manyPlanned(count) : planned))
  const [projects, setProjects] = useState<readonly ProjectView[]>(() => someProjects.filter(({ id }) => (only > 0 ? id === only : what === 'timeline' || id <= 2)).map((one) => (from.has('undated') ? { ...one, starts_on: null, due_on: null } : one)))
  const [view, setView] = useState<View>({ ...usualView, finished: from.get('finished') === 'none' ? 'none' : 'all' })
  const [off, setOff] = useState<string | null>(from.has('off') ? 'Unavailable while Nonlinear isn’t responding' : null)
  const [zoom, setZoom] = useState(from.get('zoom') ?? 'month')
  const [folded, setFolded] = useState<readonly number[]>(what === 'timeline' ? [4, 5] : [])
  const known: Known = { ...usuallyKnown, projects: usuallyKnown.projects.map((one) => projects.find(({ id }) => id === one.id) ?? one) }
  const tests = useForTests(rows, projects, (given) => {
    if (given.rows) setRows(given.rows)
    if (given.projects) setProjects(given.projects)
    if (given.view) setView((now) => ({ ...now, ...given.view }))
    if (given.off !== undefined) setOff(given.off)
  })
  useEditsOfOthers((edits) => {
    setRows((now) => now.map((row) => changed(row, edits)))
    setProjects((now) => now.map((one) => changedProject(one, edits)))
  })
  const say = (text: string) => {
    toast({ text })
  }
  const shared = {
    kept: 'Kept for this project',
    rows, projects, known, today, view, onView: setView, usual: usualView, showsProject: true,
    ...(off !== null && { off }),
    empty: <Empty title="There is nothing here yet" icon="calendar" />,
    onOpen: (id: string) => {
      tests.opened.push(id)
      say(`This would open ${id}`)
    },
    onEdit: (edits: Edit[]) => {
      tests.sent.push(edits)
      if (from.has('slow')) return
      setRows((now) => now.map((row) => changed(row, edits)))
      setProjects((now) => now.map((one) => changedProject(one, edits)))
    },
  }
  return (
    <I18nProvider locale={from.get('region') ?? 'en-US'}>
      <LinksProvider openLink={() => undefined} issue={() => undefined}>
        <main className="gallery-issues" tabIndex={-1}>
          <h1 className="unseen">Gallery: {what}</h1>
          {what === 'calendar' ? (
            <Calendar
              {...shared}
              zoom={zoom === 'week' ? 'week' : 'month'}
              onZoom={setZoom}
              onTrash={(ids) => {
                tests.trashed.push(ids)
                setRows((now) => now.filter(({ id }) => !ids.includes(id)))
              }}
            />
          ) : (
            <Timeline
              {...shared}
              done={shares(rows)}
              zoom={zoom === 'week' || zoom === 'quarter' ? zoom : 'month'}
              onZoom={setZoom}
              folded={folded}
              onFolded={setFolded}
              onDates={() => { say('This would ask for a project and its dates') }}
            />
          )}
        </main>
        <Toasts />
      </LinksProvider>
    </I18nProvider>
  )
}

function useForTests(rows: readonly PlannedRow[], projects: readonly ProjectView[], onGiven: (given: Partial<Given>) => void): Tests {
  const give = useEffectEvent(onGiven)
  const [tests] = useState<Tests>(() => ({ sent: [], opened: [], trashed: [], rows, projects, give: () => undefined }))
  useEffect(() => {
    Object.assign(window, { plan: Object.assign(tests, { rows, projects, give: (given: Partial<Given>) => { give(given) } }) })
  }, [tests, rows, projects])
  return tests
}
