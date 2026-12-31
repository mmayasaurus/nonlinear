import { createContext, use, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { useLocale } from 'react-aria-components/I18nProvider'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { useMove } from 'react-aria/useMove'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { later, weekBegins } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Color } from '../../theme/palettes.ts'
import type { Change } from '../../wire/Change.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { Begins } from '../calendar/by-day.ts'
import { markOf } from '../calendar/day.tsx'
import type { PlannedRow } from '../calendar/moves.ts'
import { Turner } from '../calendar/turner.tsx'
import { NoMatches, useViewSearch, ViewSearch, type SearchHere } from '../issues/view-search.tsx'
import { leavingHere, useRowMenu, type RowActions } from '../issues/row-menu.tsx'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { DisplayMenu } from '../issues/display.tsx'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { finishes } from '../issues/flags.ts'
import { useOwnChanges } from '../issues/own-changes.ts'
import { useRows, type Changing } from '../issues/rows.ts'
import type { Known, View } from '../issues/view.ts'
import { Face, issues as counted, rowSaid, statusOf, whoName } from '../issues/words.tsx'
import '../issues/issues.css'
import { barChanged, bars, isUpsideDown, movable, NO_PROJECT, outside, projectKey, shifted, shiftedSpan, spanOf, spanSaid, unfolded, whyNot, type Bar, type Span, type Which } from './bars.ts'
import { barColors, colorOf, ISSUE, over, PALE, PART } from './looks.ts'
import { cutsIn, headingsIn, leftOf, middleAt, monthsSaid, numbersIn, PIXELS, railMiddleAt, railMiddleBy, railOf, turned, type Rail, type RailBounds, type Scale, type Zoom } from './scale.ts'
import { UndatedMenu } from './undated.tsx'
import './timeline.css'

export interface TimelineProps extends RowActions, SearchHere {
  known: Known
  /** Like "2026-12-26". */
  today: string
  showsProject?: boolean | undefined
  /** Why nothing can be changed now. */
  off?: string | undefined
  /** Every change goes out here, all that belong together in one step. */
  onEdit: (edits: Edit[]) => void
  /** All that the place has, with their beginnings if there are any. The view decides which of
      them show. */
  rows: readonly PlannedRow[]
  /** In the order in which they stand here. */
  projects: readonly ProjectView[]
  view: View
  onView: (view: View) => void
  usual: View
  /** "Kept for this project" */
  kept: string
  /** The other ways to look at the same issues, at the left of the bar. */
  ways?: ReactNode
  saveView?: ReactNode
  begins?: Begins | undefined
  /** How much time shows at once. Without these two it is forgotten when the screen goes. */
  zoom?: Zoom | undefined
  onZoom?: ((zoom: Zoom) => void) | undefined
  /** The projects whose issues are folded away. Without these two it is forgotten when the
      screen goes. */
  folded?: readonly number[] | undefined
  onFolded?: ((folded: number[]) => void) | undefined
  /** Whether to show the "N without dates" row under each project. Defaults to true. */
  showUndated?: boolean | undefined
  onShowUndated?: ((isOn: boolean) => void) | undefined
  onOpen: (id: string) => void
  /** Somebody wants to give a project its dates, while nothing here has any. */
  onDates?: ((project: number) => void) | undefined
  /** Instead of the lines, if the place has no project and no issue: an `Empty`. */
  empty: ReactNode
}

/** In pixels, as timeline.css has them. */
const ROW = 37
/** With less room than this for the days, what stands beside a bar is shorter. */
const NARROW = 480
/** Less than this of a project's bar at the right edge says nothing. */
const SLIVER = 40
/** A bar that is shorter than this can only be taken as a whole. By the keyboard its end moves too. */
const GRASP = 10
const zooms = [{ id: 'week', name: 'Week' }, { id: 'month', name: 'Month' }, { id: 'quarter', name: 'Quarter' }] as const
/** A drag of less than this is a press. */
const PRESS = 6

/** What the lines have in common. It comes to them past the list, so that turning the page
    draws only those in sight, and the list doesn't begin anew. */
interface Around {
  scale: Scale
  isNarrow: boolean
  known: Known
  today: string
  off: string | undefined
  /** How much of a project is done, from 0 to 1. */
  done: ReadonlyMap<number | null, number>
  isFolded: (project: ProjectView | null) => boolean
  onOpen: (id: string) => void
  onReveal: (day: string, edge: 'left' | 'right') => void
  onSetDates: (row: PlannedRow, project: ProjectView | null, count: number, anchor: Element | null) => void
  returnTo: () => HTMLElement | null
  onMoved: (before: PlannedRow | ProjectView, days: number, which: Which) => void
  /** The bar left the page while the pointer still held it. */
  onLostHold: (before: PlannedRow | ProjectView) => void
}
const Shared = createContext<Around | null>(null)
function useShared(): Around {
  const shared = use(Shared)
  if (!shared) throw new Error('A line of the timeline stands in a <Timeline>.')
  return shared
}

/** Projects and their issues as bars, from their beginning to their end. */
export function Timeline(props: TimelineProps) {
  const { rows, projects, view, onView, usual, kept, ways, known, today, showsProject, off, onOpen, empty } = props
  const { locale } = useLocale()
  const begins = props.begins ?? weekBegins(locale)
  const place = useRef<HTMLDivElement>(null)
  const { ref: daysBox, width } = useWidth()
  /** Before anybody turns the page it goes by today, also after midnight. */
  const [middle, setMiddle] = useState<string | null>(null)
  const [ownZoom, setOwnZoom] = useState<Zoom>('month')
  const zoom = props.zoom ?? ownZoom
  const scale = useMemo((): Scale => ({ middle: middle ?? middleAt(today, zoom, width), width, pixels: PIXELS[zoom] }), [middle, today, width, zoom])
  const setZoom = (next: Zoom) => {
    // The day in the middle stays where it is.
    setMiddle(scale.middle)
    ;(props.onZoom ?? setOwnZoom)(next)
  }

  // ---------- What shows ----------

  const [ownFolded, setOwnFolded] = useState<readonly number[]>([])
  const folded = props.folded ?? ownFolded
  const [ownShowUndated, setOwnShowUndated] = useState(true)
  const showUndated = props.showUndated ?? ownShowUndated
  const setShowUndated = (isOn: boolean) => {
    asked.current.showUndated = isOn
    ;(props.onShowUndated ?? setOwnShowUndated)(isOn)
  }
  const { groups, matches, inPlace, count, control, note, word, noHits } = useViewSearch(props)
  const noResults = rows.length > 0 && matches.length === 0 && (noHits !== null || view.filter.length > 0 || view.snoozed === 'only')
  const all = useMemo(() => bars(groups, projects, today), [groups, projects, today])
  /** Somebody saw a bar once: from then on the days stay, also if the last date goes. */
  const [isBegun, setIsBegun] = useState(false)
  const hasDates = useMemo(() => isBegun || [...projects, ...rows].some((one) => spanOf(one, today).to !== null), [isBegun, projects, rows, today])
  if (!isBegun && hasDates) setIsBegun(true)
  // Whoever searches wants to see what was found, also if none of it has a day, and also if those
  // without dates don't show otherwise.
  const isNone = !isBegun && !hasDates && word === ''
  const lines = useMemo(
    () => (isNone || noResults ? [] : unfolded(all, folded).filter((bar) => showUndated || word !== '' || bar.kind !== 'loose')),
    [isNone, noResults, all, folded, showUndated, word],
  )
  // All of its issues count, also those that the view leaves out.
  const done = useMemo(() => {
    const counts = new Map<number | null, [number, number]>()
    for (const { project, status_kind } of rows) {
      const [is, of] = counts.get(project) ?? [0, 0]
      counts.set(project, [is + (finishes(status_kind) ? 1 : 0), of + 1])
    }
    return new Map([...counts].map(([project, [is, of]]) => [project, is / of]))
  }, [rows])
  const shown = useMemo(() => lines.flatMap((bar) => (bar.kind === 'issue' ? [bar.row] : [])), [lines])

  // ---------- Whose doing it was ----------

  const own = useOwnChanges(rows)
  const asked = useRef<{ view?: View; folded?: readonly number[]; showUndated?: boolean }>({})
  const setView = (next: View) => {
    asked.current.view = next
    onView(next)
  }
  const setFolded = (next: number[]) => {
    asked.current.folded = next
    ;(props.onFolded ?? setOwnFolded)(next)
  }
  /** Whether all that changed since the last picture was changed here. An agent's change always
      brings new rows. */
  const wasHere = useRef(false)
  const was = useRef({ rows, projects, known, today, view, folded, showUndated })
  useLayoutEffect(() => {
    const before = was.current
    wasHere.current =
      rows === before.rows && projects === before.projects && known === before.known && today === before.today &&
      (view === before.view || view === asked.current.view) && (folded === before.folded || folded === asked.current.folded) &&
      (showUndated === before.showUndated || showUndated === asked.current.showUndated)
    was.current = { rows, projects, known, today, view, folded, showUndated }
  })
  const isOwn = (key: string) => wasHere.current || own.isOwnChange(key)
  const inLines = useMemo(() => [{ id: 'timeline', keys: lines.map(({ id }) => id) }], [lines])
  const { line, returnTo, focusOn } = useLines({ around: place, shown: inLines, isOwn })

  // ---------- Moving ----------

  const [said, setSaid] = useState({ text: '', at: 0 })
  const visible = useMemo(() => new Set(shown.map(({ id }) => id)), [shown])
  const send = (edits: Edit[]) => {
    own.noteSent(edits)
    props.onEdit(edits)
  }
  const whyCantMove = (before: PlannedRow | ProjectView): { text: string; wrong?: boolean } | null => {
    if (off !== undefined) return { text: off }
    const isIssue = 'title' in before
    const now = isIssue ? rows.find(({ id }) => id === before.id) : projects.find(({ id }) => id === before.id)
    const why = barChanged(before, now, isIssue ? visible : undefined)
    return why === null ? null : { text: why, wrong: true }
  }
  const whyNow = useRef<typeof whyCantMove | null>(null)
  useLayoutEffect(() => {
    whyNow.current = whyCantMove
    return () => { whyNow.current = null }
  })
  /** Said at once. The release may come up over something else, and then nobody here hears it. */
  const onLostHold = (before: PlannedRow | ProjectView) => {
    const problem = whyNow.current?.(before)
    if (problem) toast(problem)
  }
  const move = (before: PlannedRow | ProjectView, days: number, which: Which) => {
    const isIssue = 'title' in before
    const problem = whyCantMove(before)
    if (problem) {
      toast(problem)
      return
    }
    const edit = shifted(before, days, which, today)
    if (!edit) {
      const stopped = whyNot(before, days, which, today)
      if (stopped !== null) setSaid(({ at }) => ({ text: stopped, at: at + 1 }))
      return
    }
    send([edit])
    const to = Object.fromEntries(edit.changes.map(({ field, to }) => [field, to]))
    const moved = { ...before, ...to }
    const words = `${isIssue ? before.id : before.name}: ${planSaid(moved, today)}.`
    const out = isIssue ? 0 : outside(moved, rows.filter(({ project }) => project === before.id), today)
    const outSaid = out === 0 ? '' : `${counted(out)} ${out === 1 ? 'falls' : 'fall'} outside the dates for ${'name' in before ? before.name : ''}.`
    setSaid(({ at }) => ({ text: [words, outSaid].filter(Boolean).join(' '), at: at + 1 }))
    if (outSaid !== '') toast({ text: outSaid })
  }
  /** ⌥ and an arrow move by a day, with ⇧ only the end. */
  const onMoveKey = (event: KeyboardEvent): boolean => {
    const { target, key, altKey, shiftKey, metaKey, ctrlKey } = event
    if (!altKey || metaKey || ctrlKey || (key !== 'ArrowLeft' && key !== 'ArrowRight') || !(target instanceof HTMLElement)) return false
    const bar = lines.find(({ id }) => id === target.dataset['key'])
    if (!bar) return false
    // Else WebKit goes to another page with it.
    event.preventDefault()
    event.stopPropagation()
    const what = bar.kind === 'issue' ? bar.row : bar.kind === 'project' ? bar.project : null
    const which = shiftKey ? 'end' : 'all'
    if (off !== undefined) toast({ text: off })
    else if (what) move(what, key === 'ArrowRight' ? 1 : -1, which)
    return true
  }

  // ---------- Horizontal panning (wheel + scrollbar) ----------

  const wheelPx = useRef(0)
  const panByWheel = useEffectEvent((event: WheelEvent) => {
    if (lines.length === 0 || event.defaultPrevented) return
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || event.deltaX === 0) return
    event.preventDefault()
    wheelPx.current += event.deltaX
    const step = Math.trunc(wheelPx.current / scale.pixels)
    if (step === 0) return
    wheelPx.current -= step * scale.pixels
    setMiddle(later(scale.middle, { days: step }))
  })
  useEffect(() => {
    const box = place.current
    if (!box) return
    box.addEventListener('wheel', panByWheel, { passive: false })
    return () => { box.removeEventListener('wheel', panByWheel) }
  }, [])
  useEffect(() => {
    wheelPx.current = 0
  }, [zoom])

  const allSpans = useMemo(() => all.flatMap((bar) => (bar.kind === 'loose' ? [] : [bar.span])), [all])
  const [railHold, setRailHold] = useState<RailBounds | null>(null)
  const rail = useMemo(() => railOf(allSpans, today, scale, zoom, railHold ?? undefined), [allSpans, today, scale, zoom, railHold])
  const onReveal = (day: string, edge: 'left' | 'right') => {
    const quarter = Math.max(1, Math.floor((scale.width / scale.pixels) * 0.25))
    setMiddle(later(day, { days: edge === 'right' ? quarter : -quarter }))
  }

  // ---------- Setting dates on an undated issue ----------

  const [datingId, setDatingId] = useState<string | null>(null)
  const datingAnchor = useRef<Element | null>(null)
  const datingRow = datingId ? rows.find(({ id }) => id === datingId) : undefined
  if (datingId && !datingRow) setDatingId(null)
  const onSetDates = (row: PlannedRow, project: ProjectView | null, looseCount: number, anchor: Element | null) => {
    // If this is the last undated issue of the project, anchor to the project row so the picker stays put after the first date is chosen.
    const projectLine = place.current?.querySelector(`.timeline-line[data-key="${projectKey(project?.id ?? null)}"]`) ?? null
    datingAnchor.current = looseCount > 1 && anchor ? anchor : (projectLine ?? anchor ?? line.current)
    setDatingId(row.id)
  }
  const onPickRange = (row: PlannedRow, { from, to }: { from: string | null; to: string | null }) => {
    const start: Change[] = from !== (row.starts_on ?? null) ? [{ field: 'starts_on', from: row.starts_on ?? null, to: from }] : []
    const due: Change[] = to !== row.due_on ? [{ field: 'due_on', from: row.due_on, to }] : []
    const changes = [...due, ...start]
    if (changes.length === 0) return
    send([{ what: { issue: row.id }, changes }])
    const words = `${row.id}: ${planSaid({ starts_on: from, due_on: to }, today)}.`
    setSaid(({ at }) => ({ text: words, at: at + 1 }))
  }

  // ---------- The keys of the other screens ----------

  const [open, setOpen] = useState<{ what: Changing; on: string } | null>(null)
  const single = open ? shown.find(({ id }) => id === open.on) : undefined
  if (open && !single) setOpen(null)
  const fold = (id: number) => {
    setFolded(folded.includes(id) ? folded.filter((one) => one !== id) : [...folded, id])
  }
  const focusFirst = () => {
    if (shown[0]) {
      focusOn(shown[0].id)
      return
    }
    // No bar shows. The first one may be in a folded project: open just that one. If no hit has a
    // day, go to the first line that counts those without dates: Enter shows them.
    const at = (kind: Bar['kind']) => all.findIndex((bar) => bar.kind === kind)
    const hit = at('issue') < 0 ? at('loose') : at('issue')
    const bar = all[hit]
    if (!bar) return
    const above = all.slice(0, hit).findLast((one) => one.kind === 'project')
    const project = above?.project?.id ?? NO_PROJECT
    if (folded.includes(project)) fold(project)
    focusOn(bar.id)
  }
  const menu = useRowMenu({ ...props, ...leavingHere(props, own.noteTrashed), shown, line, returnTo })
  const { around, list } = useRows({
    known, today, off, show: view.show, onEdit: send, onOpen, returnTo,
    groups: [{ id: 'timeline', of: { by: 'nothing' }, rows: shown }],
    chosen: NOTHING,
    onChoose: () => undefined,
    onChange: (what, row) => { if (what !== 'snooze') setOpen({ what, on: row.id }) },
  })
  const filtering = { view, onView: setView, rows, known, today, showsProject, canSnooze: props.snoozing !== undefined }
  let instead = empty
  if (noResults) instead = noHits ?? <NoMatches onShowAll={() => { setView({ ...view, filter: [], snoozed: 'hide' }) }} />
  else if (isNone && all.length > 0) instead = <NoBars projects={projects} off={off} onDates={props.onDates} />
  const shared: Around = { scale, isNarrow: width < NARROW, known, today, off, done, isFolded: (project) => folded.includes(project?.id ?? NO_PROJECT), onOpen, onReveal, onSetDates, returnTo, onMoved: move, onLostHold }
  const railCount = projects.length > 0 ? `${String(projects.length)} ${projects.length === 1 ? 'project' : 'projects'}` : counted(shown.length)
  return (
    <ClaimQuestion {...{ rows, shown, known, returnTo, off }} onEdit={send}>
      <div className="issues timeline" {...menu.events}>
        <div className="issues-bar">
          {ways}
          <span className="issues-bar-end">
            {control && <ViewSearch {...control} onFirst={focusFirst} />}
            <FilterMenu {...filtering} />
            <DisplayMenu
              {...{ view, onView: setView, usual, kept, known, showsProject }}
              without={['groups', 'show']}
              sortLabel="Sort issues by"
              after={
                <div className="issue-display-part timeline-display-switch">
                  <Switch label="Show “without dates” count" isSelected={showUndated} onChange={setShowUndated} />
                </div>
              }
              onReset={() => { setShowUndated(true) }}
            />
          </span>
        </div>
        <FilterBar {...filtering} saveView={props.saveView} found={count} of={inPlace} />
        {note}
        {lines.length > 0 && (
          <Turner name={monthsSaid(scale)} step={zoom} onTurn={(by) => { setMiddle(turned(scale.middle, zoom, by)) }} onToday={() => { setMiddle(null) }}>
            <span className="calendar-zoom"><Segments label="Date range" choices={zooms} value={zoom} onChange={setZoom} /></span>
            <span className="timeline-hint">Drag a bar to move it, or scroll sideways for earlier and later dates.</span>
          </Turner>
        )}
        <div
          className="timeline-place issues-place"
          ref={place}
          {...around}
          onKeyDownCapture={(event) => {
            if (!onMoveKey(event)) around.onKeyDownCapture(event)
          }}
        >
          {lines.length === 0 ? <div className="issues-empty">{instead}</div> : (
            <>
              <Days {...{ scale, zoom, today, begins }} />
              <div className="timeline-lines">
                <Shared value={shared}>
                  <Virtualizer layout={ListLayout} layoutOptions={{ rowSize: ROW }}>
                    <GridList
                      {...list}
                      selectionMode="none"
                      {...lettersAreShortcuts}
                      aria-label="Timeline"
                      className="timeline-list"
                      items={lines}
                      dependencies={[known, today, folded]}
                      keyboardNavigationBehavior="tab"
                      onAction={(key) => {
                        const bar = lines.find(({ id }) => id === key)
                        if (bar?.kind === 'issue') onOpen(bar.id)
                        else if (bar?.kind === 'project') fold(bar.project?.id ?? NO_PROJECT)
                        // The line does what its button does, so that Enter does something on each line.
                        else if (bar?.kind === 'loose') document.activeElement?.closest('.timeline-line')?.querySelector('button')?.click()
                      }}
                    >
                      {(bar) => (
                        <GridListItem
                          id={bar.id}
                          textValue={barSaid(bar, known, today, folded.includes(bar.kind === 'project' ? (bar.project?.id ?? NO_PROJECT) : -1))}
                          className="timeline-line"
                          data-kind={bar.kind}
                          {...(bar.kind === 'issue' && { 'data-issue': bar.id })}
                        >
                          <Line bar={bar} />
                        </GridListItem>
                      )}
                    </GridList>
                  </Virtualizer>
                </Shared>
              </div>
              <ScrollRail
                count={railCount}
                rail={rail}
                scale={scale}
                zoom={zoom}
                onMiddle={setMiddle}
                onHold={setRailHold}
              />
            </>
          )}
          {/* What shows the days is as wide as this, whether or not there is a line. */}
          <div className="timeline-width" ref={daysBox} aria-hidden="true" />
        </div>
        <p className="unseen" role="status"><span key={said.at}>{said.text}</span></p>
        {menu.menu}
        {open && single && (
          <ChangeMenu what={open.what} rows={[single]} {...{ known, off, returnTo }} anchor={line} isOpen onOpenChange={() => { setOpen(null) }} />
        )}
        {datingRow && (
          <DayRange
            label={`Dates for ${datingRow.id}`}
            from={datingRow.starts_on ?? null}
            to={datingRow.due_on}
            today={today}
            anchor={datingAnchor}
            returnTo={returnTo}
            isOpen
            onOpenChange={(isOpen) => { if (!isOpen) setDatingId(null) }}
            onChange={(range) => { onPickRange(datingRow, range) }}
          />
        )}
      </div>
    </ClaimQuestion>
  )
}

const NOTHING: ReadonlySet<string> = new Set()

/** There are projects or issues, and none has a day. */
function NoBars({ projects, off, onDates }: Pick<TimelineProps, 'projects' | 'off' | 'onDates'>) {
  const [first] = projects
  const actions = first && onDates && (projects.length === 1
    ? <Button off={off} onPress={() => { onDates(first.id) }}>Set project dates…</Button>
    : <Menu label="Choose a project" width={320} search={projects.length > 8 ? 'Find a project' : undefined}
        button={<Button off={off}>Set project dates…</Button>}>
        {projects.map(({ id, name, color }) => (
          <MenuItem key={id} text={name} icon={<ProjectMark color={color} />} off={off} onAction={() => { onDates(id) }}>{name}</MenuItem>
        ))}
      </Menu>)
  return (
    <div className="calendar-none" ref={useGoesAway<HTMLDivElement>()}>
      <Empty title="No dates yet" icon="timeline" actions={actions}>
        Set dates for a project or issue to see it on the timeline.
      </Empty>
    </div>
  )
}

// ---------- In words ----------

/** "January 14 to 18", "due January 4", "from December 14, without an end" */
function planSaid({ starts_on, due_on }: Pick<PlannedRow, 'starts_on' | 'due_on'>, today: string): string {
  const day = (on: string) => dayInWords(on, today, 'plain')
  if (starts_on !== null && due_on !== null) return spanSaid(starts_on, due_on, today)
  if (due_on !== null) return `due ${day(due_on)}`
  return starts_on !== null ? `from ${day(starts_on)}, without an end` : 'without dates'
}

function lateSaid(late: number): string {
  return `${String(late)} ${late === 1 ? 'day' : 'days'} late`
}

/** The days of a bar, for whoever can't see it. A beginning that somebody planned and one that
    happened are said differently. */
function spanInWords({ from, to, begin, end }: Span, today: string): string {
  if (to === null) return 'without dates'
  const day = (on: string) => dayInWords(on, today, 'plain')
  const until = end === 'open' ? 'without an end' : `${end === 'due' ? 'due' : 'finished'} ${day(to)}`
  if (from === null) return until
  if (begin === 'began') return `began ${day(from)}, ${until}`
  return end === 'open' ? `from ${day(from)}, ${until}` : spanSaid(from, to, today)
}

/** Both dates are there, and they can't be right. */
function upsideDownSaid({ starts_on, due_on }: PlannedRow | ProjectView, today: string): string {
  return `due ${dayInWords(due_on ?? '', today, 'plain')}, before it starts on ${dayInWords(starts_on ?? '', today, 'plain')}`
}

/** What VoiceOver says of a whole line. */
function barSaid(bar: Bar, known: Known, today: string, isFolded: boolean): string {
  if (bar.kind === 'loose') return `${counted(bar.rows.length)} without dates`
  const late = bar.late > 0 && lateSaid(bar.late)
  const what = bar.kind === 'issue' ? bar.row : bar.project
  const span = what && isUpsideDown(what) ? upsideDownSaid(what, today) : spanInWords(bar.span, today)
  if (bar.kind === 'issue') return [rowSaid(bar.row, known, today), span, late].filter(Boolean).join(', ')
  const lateOnes = isFolded && bar.lateOnes > 0 && `${String(bar.lateOnes)} of them late`
  return [bar.project?.name ?? 'No project', span, late, counted(bar.count), lateOnes, isFolded ? 'folded' : 'open'].filter(Boolean).join(', ')
}

// ---------- One line ----------

function Line({ bar }: { bar: Bar }) {
  const { known, off, isFolded, onOpen, onSetDates, returnTo } = useShared()
  if (bar.kind === 'loose') {
    return (
      <span className="timeline-name">
        <Icon name="calendar" size={16} color="mut" />
        <UndatedMenu
          project={bar.project}
          rows={bar.rows}
          known={known}
          off={off}
          returnTo={returnTo}
          onOpen={onOpen}
          onSetDates={(row, anchor) => { onSetDates(row, bar.project, bar.rows.length, anchor) }}
        />
      </span>
    )
  }
  const { project } = bar.kind === 'project' ? bar : { project: null }
  return (
    <>
      <span className="timeline-days"><Drawn key={bar.id} bar={bar} /></span>
      <span className="timeline-name">
        {bar.kind === 'project' ? (
          <>
            <span className="timeline-fold" data-open={!isFolded(project) || undefined}><Icon name="chevron" size={14} color="mut" /></span>
            <ProjectMark color={project?.color} size={18} />
            <strong><Words>{project?.name ?? 'No project'}</Words></strong>
          </>
        ) : (
          <>
            <StatusMark kind={markOf(bar.row)} name={statusOf(bar.row, known)} size={16} />
            <Title lines={1}>{bar.row.title}</Title>
          </>
        )}
      </span>
    </>
  )
}

function Drawn({ bar }: { bar: Extract<Bar, { kind: 'project' | 'issue' }> }) {
  const { scale, today, off, done, onOpen, onReveal, onMoved, onLostHold } = useShared()
  const what = bar.kind === 'issue' ? bar.row : bar.project
  const can = movable(bar.span)
  /** How far it is dragged now, and what it was like when that began. */
  const [held, setHeld] = useState<{ which: Which; pixels: number } | null>(null)
  const days = held ? Math.round(held.pixels / scale.pixels) : 0
  /** The press that is on now, or was right now, is a drag, of the bar or of its end. So it opens
      nothing. It is forgotten when the drag is over, however it ended. */
  const isDrag = useRef(false)
  const noteDrag = (is: boolean) => { isDrag.current = is }
  const whole = useHolding('all', what, setHeld, onMoved, onLostHold, scale, noteDrag)
  const end = useHolding('end', what, setHeld, onMoved, onLostHold, scale, noteDrag)
  const onPressed = () => {
    if (bar.kind === 'issue' && !isDrag.current) onOpen(bar.id)
  }
  const span = held ? shiftedSpan(bar.span, days, held.which, today) : bar.span
  const { from, to } = span
  if (to === null || !what) return null
  const right = leftOf(later(to, { days: 1 }), scale)
  const isMark = from === null
  const left = isMark ? leftOf(to, scale) : leftOf(from, scale)
  const isProject = bar.kind === 'project'
  // Ended before the first day shown: offer a jump pill on the left edge.
  if (!held && right <= 0 && bar.late === 0) {
    const day = dayInWords(to, today, 'plain')
    const endedLabel = isProject
      ? bar.project?.state === 'completed' ? `Finished ${day}` : bar.project?.state === 'canceled' ? `Canceled ${day}` : `Ended ${day}`
      : isMark && !finishes(bar.row.status_kind) ? `Due ${day}` : `Ended ${day}`
    return (
      <Pressed
        className="timeline-behind"
        onPress={() => { onReveal(to, 'left') }}
      >
        <span className="timeline-turn" aria-hidden="true"><Icon name="chevron" size={12} /></span>
        {endedLabel}
      </Pressed>
    )
  }
  const color: Color = bar.kind === 'issue' ? (colorOf[markOf(bar.row)] ?? 'mut') : (barColors.find((one) => one === bar.project?.color) ?? 'mut')
  const part = bar.kind === 'project' ? (done.get(bar.project?.id ?? null) ?? 0) : 0
  const isHeld = off === undefined
  const late = held ? 0 : bar.late
  const now = leftOf(today, scale) + scale.pixels / 2
  const isPastRight = isProject ? left > scale.width - SLIVER : (isMark ? left + scale.pixels / 2 >= scale.width : left >= scale.width)
  if (!held && isPastRight) {
    const day = dayInWords(from ?? to, today, 'plain')
    const aheadLabel = from === null ? (isProject ? `Until ${day}` : `Due ${day}`) : `From ${day}`
    return (
      <Pressed
        className="timeline-ahead"
        onPress={() => { onReveal(from ?? to, 'right') }}
      >
        {aheadLabel}
        <Icon name="chevron" size={12} />
      </Pressed>
    )
  }
  // It goes on past the right edge, so its words stand on it.
  const isCut = !isMark && right > scale.width
  const said = held ? <span className="timeline-words">{isMark ? `Due ${dayInWords(to, today, 'plain')}` : spanSaid(from, to, today)}</span> : <Beside bar={bar} part={part} isInside={isCut} />
  const behind = late > 0 && now > right ? now + 9 : isMark ? left + scale.pixels / 2 + 15 : right + 9
  return (
    <>
      {isMark ? (
        // Only a mark: nobody knows when it begins.
        <span
          className="timeline-mark"
          data-can={(isHeld && can.all) || undefined}
          style={{ left: left + scale.pixels / 2 - 6, borderColor: `var(--${color})` }}
          {...(isHeld && can.all && whole)}
          onClick={onPressed}
        />
      ) : (
        <span
          className="timeline-bar"
          data-kind={bar.kind}
          data-begin={span.begin}
          data-end={span.end}
          data-cut={isCut || undefined}
          data-can={(isHeld && can.all) || undefined}
          data-held={held !== null || undefined}
          style={{ left, width: right - left, borderColor: `var(--${color})`, background: over(color, isProject || span.begin === 'began' ? PALE : ISSUE) }}
          {...(isHeld && can.all && whole)}
          onClick={onPressed}
        >
          {part > 0 && <span className="timeline-part" style={{ width: `${String(part * 100)}%`, background: over(color, PART) }} />}
          {isHeld && can.end && right - left >= GRASP && <span className="timeline-end" style={{ width: Math.min(12, (right - left) / 2 + 5) }} {...end} />}
        </span>
      )}
      {late > 0 && now > right && <span className="timeline-late" style={{ left: right, width: now - right }} />}
      {isCut ? (
        <span className="timeline-inside" style={{ left: Math.max(left, 0) + 12, maxWidth: scale.width - Math.max(left, 0) - 18 }}>{said}</span>
      ) : (
        <span className="timeline-beside" data-late={late > 0 || undefined} style={{ left: behind, maxWidth: Math.max(0, scale.width - behind) }}>
          {said}
        </span>
      )}
    </>
  )
}

/** Holds a bar, or its end, with the pointer. Esc lets go of it, and it stays where it was. The keys
    that move it are the line's own: ⌥ and the arrows. */
function useHolding(
  which: Which,
  what: PlannedRow | ProjectView | null,
  setHeld: (held: { which: Which; pixels: number } | null) => void,
  onMoved: Around['onMoved'],
  onLostHold: Around['onLostHold'],
  scale: Scale,
  noteDrag: (isDrag: boolean) => void,
) {
  /** `isLetGo`: the pointer is still down, but nothing is held any more. */
  const state = useRef<{ before: PlannedRow | ProjectView | null; pixels: number; isLetGo: boolean }>({ before: null, pixels: 0, isLetGo: false })
  const listening = useRef<AbortController>(null)
  const lost = useEffectEvent(() => {
    const { before, pixels, isLetGo } = state.current
    if (before && !isLetGo && Math.abs(pixels) >= PRESS) onLostHold(before)
  })
  useEffect(() => () => {
    listening.current?.abort()
    lost()
  }, [])
  const letGo = () => {
    state.current.isLetGo = true
    noteDrag(true)
    setHeld(null)
  }
  const { moveProps } = useMove({
    onMoveStart: () => {
      state.current = { before: what, pixels: 0, isLetGo: false }
      listening.current?.abort()
      listening.current = new AbortController()
      const first = { capture: true, signal: listening.current.signal }
      window.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || state.current.isLetGo) return
        // It is only for this, and closes nothing else.
        event.preventDefault()
        event.stopPropagation()
        letGo()
      }, first)
      // The system took the pointer away. Nobody has put it down there.
      window.addEventListener('pointercancel', letGo, first)
    },
    onMove: ({ deltaX, pointerType }) => {
      if (pointerType === 'keyboard' || state.current.isLetGo) return
      state.current.pixels += deltaX
      const { pixels } = state.current
      const isDrag = Math.abs(pixels) >= PRESS
      noteDrag(isDrag)
      // Less is a press: nothing moves then, so nothing looks as if it did.
      setHeld(isDrag ? { which, pixels } : null)
    },
    onMoveEnd: () => {
      listening.current?.abort()
      setHeld(null)
      // The browser sends the press in the same turn, right after the pointer was let go.
      setTimeout(() => { noteDrag(false) })
      const { before, pixels, isLetGo } = state.current
      state.current.before = null
      if (before && !isLetGo && Math.abs(pixels) >= PRESS) onMoved(before, Math.round(pixels / scale.pixels), which)
    },
  })
  return moveProps
}

const short = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** What stands behind a bar, or on it if it goes on past the edge. */
function Beside({ bar, part, isInside }: BesideProps) {
  const shared = useShared()
  const words = besideSaid({ bar, part, isInside }, shared)
  if (words === null) return null
  const who = typeof words === 'object' && 'crew' in words ? words : null
  return (
    <>
      {who && <Face name={who.crew} known={shared.known} size={18} />}
      <span className="timeline-words">{who ? who.words : (words as ReactNode)}</span>
    </>
  )
}

interface BesideProps {
  bar: Extract<Bar, { kind: 'project' | 'issue' }>
  part: number
  isInside: boolean
}

/** The words, or those of a crew member with a face before them. */
function besideSaid({ bar, part, isInside }: BesideProps, { known, today, isNarrow, isFolded }: Around): string | ReactElement | { crew: string; words: string } | null {
  const { span: { from, to, begin, end }, late } = bar
  if (to === null) return null
  const what = bar.kind === 'issue' ? bar.row : bar.project
  if (what && isUpsideDown(what)) {
    const start = dayInWords(what.starts_on ?? '', today, 'plain')
    return late > 0 ? `${lateSaid(late)}, and due before it starts on ${start}` : `Due ${dayInWords(to, today, 'plain')}, before it starts on ${start}`
  }
  if (late > 0) return lateSaid(late)
  const day = dayInWords(to, today, 'plain')
  if (bar.kind === 'project') {
    const state = bar.project?.state
    const over = state === 'completed' ? 'finished' : state === 'canceled' ? 'canceled' : null
    // The year stays where it has to be said.
    const until = end === 'open' ? 'no end date' : `until ${isNarrow && !isInside && !day.includes(',') ? short.format(Date.parse(`${to}T12:00Z`)) : day}`
    const words = over ?? [until, part > 0 && part < 1 && `${String(Math.floor(part * 100))}% done`].filter(Boolean).join(', ')
    // While it is folded nobody sees which of its issues are late.
    if (bar.lateOnes === 0 || !isFolded(bar.project)) return `${words.charAt(0).toUpperCase()}${words.slice(1)}`
    return <><strong className="timeline-late-ones">{counted(bar.lateOnes)} {bar.lateOnes === 1 ? 'is' : 'are'} late</strong>, {words}</>
  }
  const { claim, status_kind } = bar.row
  const isWaiting = ['triage', 'backlog', 'todo'].includes(status_kind)
  if (finishes(status_kind)) return statusOf(bar.row, known)
  if (from === null) return `Due ${day}${isWaiting && !isNarrow ? ', not started' : ''}`
  if (isInside && end === 'due') {
    const until = `until ${day}`
    return claim ? { crew: claim.crew, words: `${whoName(claim.crew)}, ${until}` } : `Unclaimed, ${until}`
  }
  const began = begin === 'began' ? `, began ${dayInWords(from, today, 'plain')}` : ''
  return claim ? { crew: claim.crew, words: `${whoName(claim.crew)}${began}` } : `Unclaimed${began}`
}

// ---------- Horizontal scrollbar ----------

interface ScrollRailProps {
  count: string
  rail: Rail
  scale: Scale
  zoom: Zoom
  onMiddle: (day: string) => void
  onHold: (bounds: RailBounds | null) => void
}

/** Foot bar of the timeline: project count on the left, horizontal date scrollbar on the right. */
function ScrollRail({ count, rail, scale, zoom, onMiddle, onHold }: ScrollRailProps) {
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; startX: number; startMiddle: string; width: number; rail: Rail } | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const onTrackDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('.timeline-rail-thumb'))) return
    const rect = bar.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const ratio = (event.clientX - rect.left) / rect.width
    onMiddle(railMiddleAt(rail, ratio))
  }

  const onThumbDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const rect = bar.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startMiddle: scale.middle, width: rect.width, rail }
    onHold({ start: rail.start, end: rail.end })
    setIsDragging(true)
  }

  const onThumbMove = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current
    if (!held || held.pointerId !== event.pointerId) return
    onMiddle(railMiddleBy(held.rail, held.startMiddle, event.clientX - held.startX, held.width))
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    onHold(null)
    setIsDragging(false)
  }

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const dayStep = zoom === 'week' ? 2 : 7
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onMiddle(later(scale.middle, { days: -dayStep }))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      onMiddle(later(scale.middle, { days: dayStep }))
    } else if (event.key === 'PageUp') {
      event.preventDefault()
      onMiddle(turned(scale.middle, zoom, -1))
    } else if (event.key === 'PageDown') {
      event.preventDefault()
      onMiddle(turned(scale.middle, zoom, 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      onMiddle(rail.minMiddle)
    } else if (event.key === 'End') {
      event.preventDefault()
      onMiddle(rail.maxMiddle)
    }
  }

  return (
    <div className="timeline-rail">
      <span className="timeline-rail-count">{count}</span>
      <div className="timeline-rail-track">
        <span className="timeline-rail-edge" aria-hidden="true">{rail.startLabel}</span>
        <div ref={bar} className="timeline-rail-bar" onPointerDown={onTrackDown}>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Timeline dates"
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={rail.travel}
            aria-valuenow={rail.offset}
            aria-valuetext={monthsSaid(scale)}
            className="timeline-rail-thumb"
            data-held={isDragging || undefined}
            style={{ left: `${String(rail.left * 100)}%`, width: `${String(rail.size * 100)}%` }}
            onPointerDown={onThumbDown}
            onPointerMove={onThumbMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKey}
          />
        </div>
        <span className="timeline-rail-edge" aria-hidden="true">{rail.endLabel}</span>
      </div>
    </div>
  )
}

// ---------- The days ----------

/** The months and the days above the lines, and the lines down from them. */
function Days({ scale, zoom, today, begins }: { scale: Scale; zoom: Zoom; today: string; begins: Begins }) {
  const now = leftOf(today, scale) + scale.pixels / 2
  const isIn = now >= 0 && now <= scale.width
  const number = (day: string) => Number(day.slice(8))
  /** Today stands above its line, and a number under it couldn't be read. */
  const isUnder = (day: string, left: number) => isIn && (zoom === 'week' ? day === today : left > now - 34 && left < now + 14)
  return (
    <>
      <div className="timeline-head" aria-hidden="true">
        <span className="timeline-head-days">
          {headingsIn(scale, zoom, begins).map(({ day, words, left }) => <strong key={day} style={{ left: left + 5 }}>{words}</strong>)}
          {numbersIn(scale, zoom, begins).map((day) => {
            const left = leftOf(day, scale) + (zoom === 'week' ? 8 : 5)
            return isUnder(day, left) ? null : <span key={day} style={{ left }}>{number(day)}</span>
          })}
          {isIn && <span className="timeline-now" style={{ left: now }}>{number(today)}</span>}
        </span>
      </div>
      <div className="timeline-rules" aria-hidden="true">
        {cutsIn(scale, zoom, begins).map((day) => <span key={day} style={{ left: leftOf(day, scale) }} />)}
        {isIn && <span className="timeline-now-line" style={{ left: now - 1 }} />}
      </div>
    </>
  )
}

/** How wide the days are. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(860)
  const measured = useEffectEvent(setWidth)
  // Before the first picture. What watches it tells only after that, and all bars would jump.
  useLayoutEffect(() => {
    if (ref.current) measured(ref.current.getBoundingClientRect().width)
  }, [])
  useEffect(() => {
    if (!ref.current) return
    const watching = new ResizeObserver(([one]) => {
      if (one) measured(one.contentRect.width)
    })
    watching.observe(ref.current)
    return () => {
      watching.disconnect()
    }
  }, [])
  return { ref, width }
}
