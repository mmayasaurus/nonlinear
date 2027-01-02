import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { useLocale } from 'react-aria-components/I18nProvider'
import { ProjectMark, pickedColors } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useChosen } from '../../parts/chosen.ts'
import { DayPick } from '../../parts/day-pick.tsx'
import { daysTo, later, weekBegins } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type Anchor } from '../../parts/hanging.ts'
import { useLines } from '../../parts/lines.ts'
import { bringIntoSight } from '../../parts/scrolled.ts'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { addressOf } from '../shell/screen.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Ask } from '../../parts/popup.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useSelected } from '../command/selected.ts'
import { NoMatches, useViewSearch, ViewSearch, type SearchHere } from '../issues/view-search.tsx'
import { leavingHere, useRowMenu, type RowActions } from '../issues/row-menu.tsx'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { DisplayMenu } from '../issues/display.tsx'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { finishes, isOverdue } from '../issues/flags.ts'
import { useOwnChanges } from '../issues/own-changes.ts'
import type { RowsLook } from '../issues/row.tsx'
import { useRows, type Changing, type RowKey } from '../issues/rows.ts'
import { search } from '../issues/search.ts'
import { SeveralBar } from '../issues/several.tsx'
import type { View } from '../issues/view.ts'
import { issues as counted } from '../issues/words.tsx'
import { spanSaid } from '../timeline/bars.ts'
import '../issues/issues.css'
import { bandsIn, type Band } from './bands.ts'
import { byDay, monthShown, SHOWN, weekShown, type Begins, type CalendarZoom } from './by-day.ts'
import { Day, type Dragging, type NewOnDay } from './day.tsx'
import { idOfKey, isMoreKey, lateKey, moreKey } from './keys.ts'
import { changedMeanwhile, moveSaid, toDay, type Move, type PlannedRow } from './moves.ts'
import { FEW, Side, useLoose } from './side.tsx'
import { Turner } from './turner.tsx'
import { WeekDay, WeekHeads } from './week.tsx'
import './calendar.css'

export interface CalendarProps extends Pick<NewOnDay, 'onNewDay'>, RowActions, SearchHere, Omit<RowsLook, 'show' | 'words' | 'returnTo' | 'onWho' | 'whoIsOpen' | 'why'> {
  /** All that the place has, with their planned starts if there are any. The view decides which
      of them show. */
  rows: readonly PlannedRow[]
  /** The projects whose dates show as lines. */
  projects: readonly ProjectView[]
  view: View
  onView: (view: View) => void
  /** What this place shows as long as nobody changed it. */
  usual: View
  /** "Kept for this project" */
  kept: string
  /** The other ways to look at the same issues, at the left of the bar. */
  ways?: ReactNode
  saveView?: ReactNode
  /** The day that a week begins with. Without it, it is as in the Mac's region. */
  begins?: Begins | undefined
  onBegins?: ((begins: Begins | undefined) => void) | undefined
  /** Whether project span bars show across the weeks (default true). */
  showsProjectBars?: boolean | undefined
  onShowsProjectBars?: ((show: boolean) => void) | undefined
  /** A month at once, or a week. Without these two it is forgotten when the screen goes. */
  zoom?: CalendarZoom | undefined
  onZoom?: ((zoom: CalendarZoom) => void) | undefined
  onOpen: (id: string) => void
  /** They go into the trash, all at once. It was asked already. */
  onTrash: (ids: string[]) => void
  /** Instead of the month, if the place has no issue and no project with dates: an `Empty`. */
  empty: ReactNode
}

/** In pixels, as calendar.css has them: the line with the number of a day, a project's line, and
    an issue in one line and in two. */
const [HEAD, LANE, LOW, HIGH] = [28, 20, 22, 34]
/** More than this don't show on a day, however high it is. */
const MOST = 3
/** So many projects show over a week. The last line says how many more there are. */
const LANES = 4
/** Where the calendar has less room than this, a week leaves out what stands beside it. */
const NARROW = 900
/** Until it is measured. */
const USUAL = { width: 1194, height: (SHOWN / 7) * (HEAD + LANE + MOST * LOW) }
const zooms = [{ id: 'month', name: 'Month' }, { id: 'week', name: 'Week' }] as const
const weekDayShort: Record<Begins, string> = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' }

interface Held {
  /** As they were when somebody took them. */
  rows: readonly PlannedRow[]
  /** The one whose day decides. */
  held: PlannedRow
  /** Taken from what was chosen, rather than one issue by itself. */
  isChosen: boolean
}

/** Somebody picks a day for these, by the key D. */
interface Dating extends Held {
  /** The issue that had the focus, and the day that it stood on. */
  on: string
  day: string | null
}

/** The issues of a view on the days that they are due, with those that are late or have no date
    beside them. */
export function Calendar(props: CalendarProps) {
  const { rows, projects, view, onView, usual, kept, ways, known, today, showsProject, off, onOpen, onMove, onCopy, empty } = props
  const { locale } = useLocale()
  const macBegins = weekBegins(locale)
  const [ownBegins, setOwnBegins] = useState<Begins | undefined>(undefined)
  const chosenBegins = props.onBegins ? props.begins : (props.begins ?? ownBegins)
  const setBegins = props.onBegins ?? setOwnBegins
  const begins = chosenBegins ?? macBegins
  const [ownProjectBars, setOwnProjectBars] = useState(true)
  const showsProjectBars = props.showsProjectBars ?? ownProjectBars
  const setShowsProjectBars = props.onShowsProjectBars ?? setOwnProjectBars
  const place = useRef<HTMLDivElement>(null)
  const todayButton = useRef<HTMLButtonElement>(null)
  const besidesButton = useRef<HTMLButtonElement>(null)
  const weeksBox = useRef<HTMLDivElement>(null)
  const [ownZoom, setOwnZoom] = useState<CalendarZoom>('month')
  const zoom = props.zoom ?? ownZoom
  const isWeek = zoom === 'week'
  /** The month or the week with this day shows. Before anybody turns the page it goes by today,
      also after midnight. */
  const [turned, setTurned] = useState<string | null>(null)
  const at = turned ?? today
  const month = `${at.slice(0, 7)}-01`
  const turnTo = (day: string) => {
    const isNow = isWeek ? weekShown(day, begins) === weekShown(today, begins) : day.slice(0, 7) === today.slice(0, 7)
    setTurned(isNow ? null : day)
  }
  const { typed, setTyped, isAll, setIsAll } = useLoose()
  const isNarrow = useSize(place, true, USUAL).width < NARROW
  /** In a narrow window both Month and Week collapse Late/Without a date into an overlay drawer. */
  const [isSideOpen, setIsSideOpen] = useState(false)
  const isDrawer = isNarrow
  const hasSide = !isDrawer || isSideOpen
  /** Somebody saw the days once: from then on they stay, also if the last date goes. */
  const [isBegun, setIsBegun] = useState(false)
  const hasProjectDates = useMemo(() => projects.some(({ starts_on, due_on }) => (due_on ?? starts_on) !== null), [projects])
  const hasDates = useMemo(() => hasProjectDates || rows.some(({ due_on }) => due_on !== null), [hasProjectDates, rows])
  if (!isBegun && hasDates) setIsBegun(true)
  const isNothing = rows.length === 0 && !hasProjectDates
  const isEmpty = isNothing || (!isBegun && !hasDates)
  const { groups, matches: inView, inPlace, count, control, note, noHits } = useViewSearch(props)
  const noResults = rows.length > 0 && inView.length === 0 && (noHits !== null || view.filter.length > 0 || view.snoozed === 'only')
  const hasDays = !isEmpty && !noResults
  const height = Math.floor(useSize(weeksBox, hasDays && !isWeek, USUAL).height / (SHOWN / 7))

  // ---------- What shows ----------

  const from = isWeek ? weekShown(at, begins) : monthShown(month, begins)
  const shownProjects = useMemo(() => (showsProjectBars ? projects : []), [showsProjectBars, projects])
  const bands = useMemo(() => bandsIn(shownProjects, from, isWeek ? 1 : SHOWN / 7, today), [shownProjects, from, isWeek, today])
  const weeks = useMemo(
    () =>
      bands.map((its, i) => {
        // There the cards of a day scroll, so all of them are in.
        if (isWeek) {
          const lanes = Math.max(0, ...its.map(({ lane }) => lane + 1))
          return { bands: its, lanes: Math.min(lanes, LANES), isCut: lanes > LANES, room: 0, days: byDay(groups, from, 7) }
        }
        // What has no room for one issue and "2 more" shows fewer projects, and says so.
        const lanes = Math.max(0, ...its.map(({ lane }) => lane + 1))
        const fit = Math.max(1, Math.min(lanes, Math.floor((height - HEAD - 2 * LOW) / LANE)))
        const shown = lanes === 0 ? 0 : fit
        const room = height - HEAD - shown * LANE
        const most = Math.min(MOST, Math.max(1, Math.floor(room / LOW)))
        return { bands: its, lanes: shown, isCut: lanes > shown, room, days: byDay(groups, later(from, { days: i * 7 }), 7, most) }
      }),
    [bands, groups, from, isWeek, height],
  )
  const days = useMemo(() => weeks.flatMap((week) => week.days), [weeks])
  const late = useMemo(
    () => inView.filter((row) => isOverdue(row, today)).sort((one, other) => ((one.due_on ?? '') < (other.due_on ?? '') ? -1 : one.due_on === other.due_on ? 0 : 1)),
    [inView, today],
  )
  // Nobody plans what is finished.
  const loose = useMemo(() => inView.filter((row) => row.due_on === null && !finishes(row.status_kind)), [inView])
  const hits = useMemo(() => search(loose, typed), [loose, typed])
  const shownLoose = useMemo(() => (isAll || typed.trim() !== '' ? hits : hits.slice(0, FEW)), [hits, isAll, typed])
  const lines = useMemo(
    () => (isEmpty ? [] : [
      ...days.map(({ day, issues, more }) => ({ id: day, keys: [...issues.map(({ id }) => id), ...(more > 0 ? [moreKey(day)] : [])] })),
      ...(hasSide ? [{ id: 'late', keys: late.map(({ id }) => lateKey(id)) }, { id: 'loose', keys: shownLoose.map(({ id }) => id) }] : []),
    ]),
    [isEmpty, days, hasSide, late, shownLoose],
  )
  /** The same by the IDs of the issues: what is late counts once, and "2 more" isn't one. */
  const seen = useMemo(() => [{ id: 'all', keys: [...new Set(lines.flatMap(({ keys }) => keys.filter((key) => !isMoreKey(key)).map(idOfKey)))] }], [lines])
  /** From a day to the others: the nearest first, and of two the later one. */
  const nearest = (list: string) => {
    if (list === 'late' || list === 'loose') return lines.map(({ id }) => id)
    const far = (day: string) => Math.abs(daysTo(day, list)) - (day > list ? 0.5 : 0)
    return [...days.map(({ day }) => day).sort((one, other) => far(one) - far(other)), 'late', 'loose']
  }
  const inViewIds = useMemo(() => new Set(inView.map(({ id }) => id)), [inView])
  const shown = useMemo(() => {
    const ids = new Set(seen[0]?.keys)
    return inView.filter(({ id }) => ids.has(id))
  }, [seen, inView])
  const shownIds = useMemo(() => new Set(shown.map(({ id }) => id)), [shown])

  // ---------- Whose doing it was ----------

  const own = useOwnChanges(rows)
  const asked = useRef<View>(undefined)
  const setView = (next: View) => {
    asked.current = next
    onView(next)
  }
  /** Whether all that changed since the last picture was changed here: the month, the view or
      what is searched for. An agent's change always brings new rows. */
  const wasHere = useRef(false)
  const was = useRef({ rows, known, today, height, view })
  /** The rows before the last change of them. */
  const rowsBefore = useRef(rows)
  useLayoutEffect(() => {
    const before = was.current
    wasHere.current =
      rows === before.rows && known === before.known && today === before.today && height === before.height &&
      (view === before.view || view === asked.current)
    if (rows !== before.rows) rowsBefore.current = before.rows
    was.current = { rows, known, today, height, view }
  })
  /** "2 more" comes and goes with other issues. It is one's own doing if all of those were. */
  const isAllOwn = () => {
    const before = new Map(rowsBefore.current.map((row) => [row.id, row]))
    const changed = rows.filter((row) => before.get(row.id) !== row).map(({ id }) => id)
    const there = new Set(rows.map(({ id }) => id))
    return [...changed, ...[...before.keys()].filter((id) => !there.has(id))].every((id) => own.isOwnChange(id))
  }
  const isOwn = (key: string) => wasHere.current || (isMoreKey(key) ? isAllOwn() : own.isOwnChange(idOfKey(key)))
  const { line, returnTo, focusBack, focusOn, stayInSight } = useLines({ around: place, shown: lines, isOwn, nearest })
  const { chosen, choose } = useChosen({ shown: seen, isOwn })
  const picked = shown.filter(({ id }) => chosen.has(id))
  useSelected(picked.map(({ id }) => id), () => { choose(new Set()) })
  const wasChosen = useRef(false)
  useEffect(() => {
    // The bar takes some of the room.
    if (wasChosen.current) stayInSight()
    wasChosen.current = false
  })

  // ---------- Moving them ----------

  const [said, setSaid] = useState({ text: '', at: 0 })
  /** What is dragged now. It is forgotten when the drag ends, wherever that is. Only an issue that
      goes from the page meanwhile ends it early for React Aria, while the pointer still holds it.
      What is let go after that has to be named, so it is kept until the pointer or a key says that
      nothing is held any more. */
  const taken = useRef<Held>(null)
  const isByPointer = useRef(false)
  const letGo = useRef<AbortController>(null)
  useEffect(() => () => { letGo.current?.abort() }, [])
  const forget = () => {
    letGo.current?.abort()
    taken.current = null
    isByPointer.current = false
  }
  const [isDragging, setIsDragging] = useState(false)
  const [dating, setDating] = useState<Dating | null>(null)
  const [asking, setAsking] = useState<(Held & { move: Move }) | null>(null)
  const send = (edits: Edit[]) => {
    own.noteSent(edits)
    props.onEdit(edits)
  }
  const go = (edits: Edit[], move: Move) => {
    if (edits.length > 0) send(edits)
    if (edits.length > 0 || move.out.length > 0) setSaid(({ at }) => ({ text: moveSaid(move, today), at: at + 1 }))
    // Whoever can't see that nothing happened to some of them reads it.
    if (move.out.length > 0) toast({ text: moveSaid(move, today) })
  }
  /** Whether they are still as they were when somebody took them, and still in the view (and in
      the selection if they were taken from it). If not, it says why. */
  const isAsBefore = (what: Held) => {
    const why = changedMeanwhile(what.rows, rows, what.isChosen ? { inView: shownIds, chosen } : { inView: inViewIds })
    if (why !== null) toast({ text: why, wrong: true })
    return why === null
  }
  /** Says whether it asks something first. */
  const put = (what: Held, day: string | null): boolean => {
    if (off !== undefined) {
      toast({ text: off })
      return false
    }
    if (!isAsBefore(what)) return false
    const move = toDay(what.rows, what.held, day)
    if (move.early.length > 0) setAsking({ ...what, move })
    else go(move.edits, move)
    return move.early.length > 0
  }
  /** After an async drop resolves, check the latest rows, view, selection and connection state. */
  const putNow = useRef<typeof put | null>(null)
  useLayoutEffect(() => {
    putNow.current = put
    return () => { putNow.current = null }
  })
  const inPlaceOf = (what: string) => place.current?.querySelector(what) ?? null
  /** The button "2 more" of the day that an issue is behind, if it is behind one. */
  const moreOf = (id: string) => {
    if (lines.some(({ keys }) => keys.includes(id))) return null
    const due = rows.find((row) => row.id === id)?.due_on
    return due == null ? null : inPlaceOf(`[data-key="${moreKey(due)}"]`)
  }
  /** A drop or a search can move to another day. Wait for the new lines before focusing. */
  const [landed, setLanded] = useState<{ id: string; fromSearch?: boolean } | null>(null)
  const focusFirst = () => {
    const day = days.find((one) => one.issues.length > 0 || one.more > 0)
    const first = day
      ? day.issues[0] ?? byDay(groups, day.day, 1)[0]?.issues[0]
      : shownLoose[0] ?? inView.find((row) => row.due_on !== null)
    if (!first) return
    if (first.due_on === null) {
      setIsBegun(true)
      if (!hasSide) setIsSideOpen(true)
    } else if (!day) turnTo(first.due_on)
    setLanded({ id: first.id, fromSearch: true })
  }
  /** To the issue where it is now, or to "2 more" if it is behind that. Else to the next one. */
  const focusIssue = (id: string) => {
    const all = lines.flatMap(({ keys }) => keys)
    const due = rows.find((row) => row.id === id)?.due_on
    const key = all.find((one) => idOfKey(one) === id) ?? all.find((one) => due != null && one === moreKey(due))
    if (key === undefined) focusBack()
    else focusOn(key)
  }
  const focusLanded = useEffectEvent(() => {
    if (!landed) return
    if (!landed.fromSearch) {
      focusIssue(landed.id)
      return
    }
    // After turning the page, the day's first match can be behind “more”.
    const more = moreOf(landed.id)
    if (more instanceof HTMLButtonElement) {
      more.focus()
      more.click()
    } else focusOn(landed.id)
  })
  useEffect(() => {
    focusLanded()
  }, [landed])
  /** What the keyboard held when the drag ended and it came down nowhere. Somebody pressed Esc. Or
      its line went, and React Aria ended the drag by itself: then nobody would hear why, and
      nothing would have the focus. */
  const [unplaced, setUnplaced] = useState<Held | null>(null)
  const sayUnplaced = useEffectEvent(() => {
    if (!unplaced) return
    const { held } = unplaced
    if (isAsBefore(unplaced)) {
      if (lines.some(({ keys }) => keys.some((key) => idOfKey(key) === held.id))) return
      toast({ text: `${held.id} is no longer in this view. Nothing moved.` })
    }
    focusIssue(held.id)
  })
  useEffect(() => {
    sayUnplaced()
  }, [unplaced])
  /** All that are chosen, if this is one of them. Else this alone. */
  const together = (id: string): Held | null => {
    const held = rows.find((row) => row.id === id)
    if (!held) return null
    const isChosen = picked.some((one) => one.id === id)
    return { held, rows: isChosen ? rows.filter((row) => picked.some((one) => one.id === row.id)) : [held], isChosen }
  }
  const dragging: Dragging = {
    onTake: ([id]) => {
      letGo.current?.abort()
      taken.current = id === undefined ? null : together(id)
      setIsDragging(true)
    },
    onEnd: () => {
      setIsDragging(false)
      const { current } = taken
      if (!isByPointer.current || !current) {
        forget()
        if (current) setUnplaced(current)
        return
      }
      // While the system drags, the page hears of no pointer and no key.
      letGo.current = new AbortController()
      for (const over of ['pointermove', 'pointerdown', 'keydown']) window.addEventListener(over, forget, { capture: true, signal: letGo.current.signal })
    },
    countOf: ([id]) => (id === undefined ? 0 : (together(id)?.rows.length ?? 0)),
    isHeld: isDragging,
    off: off !== undefined,
  }
  const drop = (day: string | null, ids: Promise<string[]>) => {
    const { current } = taken
    forget()
    if (!current) return
    ids.then(
      (dropped) => {
        const apply = putNow.current
        // An issue of another window of Nonlinear can come down here too. That isn't what was taken.
        if (apply && dropped.includes(current.held.id) && !apply(current, day)) setLanded({ id: current.held.id })
      },
      () => {
        if (putNow.current) toast({ text: `${current.held.id} couldn’t be moved here. Try again.`, wrong: true })
      },
    )
  }
  const onDate = (event: KeyboardEvent) => {
    const { target, key, metaKey, ctrlKey, altKey, shiftKey } = event
    if (key.toLowerCase() !== 'd' || metaKey || ctrlKey || altKey || shiftKey || !(target instanceof HTMLElement)) return
    const { issue } = target.dataset
    if (issue === undefined) return
    event.preventDefault()
    if (off !== undefined) {
      toast({ text: off })
      return
    }
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    // While some are chosen, a key is for those.
    const [first] = picked
    const what = together(chosen.has(issue) || !first ? issue : first.id)
    setDating(what && { ...what, on: issue, day: what.held.due_on })
  }
  /** What the day picker hangs on. Somebody may have typed in it, so it stays as long as the issue
      is there at all, wherever an agent puts that: at its line, at "2 more", or at the day where it
      stood. */
  const seat = (): Element | null => {
    if (!dating || !rows.some(({ id }) => id === dating.held.id)) return null
    const its = line.current
    if (its instanceof HTMLElement && its.dataset['issue'] === dating.on) return its
    return inPlaceOf(`[data-issue="${CSS.escape(dating.on)}"]`) ?? moreOf(dating.on) ?? inPlaceOf(`[data-day="${dating.day ?? ''}"]`) ?? place.current
  }
  const seatBefore = useRef<Element>(null)
  const datingOn: Anchor = {
    get current() {
      return seat()
    },
    bring: () => {
      const now = seat()
      if (now && !line.bring?.() && now !== seatBefore.current) bringIntoSight(now)
      seatBefore.current = now
      return now !== null
    },
  }
  const afterDating = () => {
    const more = dating && moreOf(dating.on)
    if (!(more instanceof HTMLElement)) return returnTo()
    more.focus()
    return more
  }

  // ---------- What the keys of the other screens open ----------

  const [open, setOpen] = useState<{ what: Changing; on: string | null } | null>(null)
  const single = open?.on == null ? undefined : shown.find(({ id }) => id === open.on)
  // Its row is gone, or all that were chosen. The menu doesn't come back with them.
  if (open && (open.on === null ? picked.length === 0 : !single)) setOpen(null)
  const leaving = leavingHere(props, own.noteTrashed)
  const menu = useRowMenu({ ...props, ...leaving, shown, picked, line, returnTo, isDragging })
  const looks = {
    known, today, off, chosen, onOpen, onEdit: send, returnTo, show: view.show, showsProject,
    onChoose: (ids: ReadonlySet<string>) => {
      wasChosen.current = true
      choose(ids)
    },
    onChange: (what: RowKey, row: IssueRow) => {
      if (what !== 'snooze') setOpen({ what, on: picked.length > 0 ? null : row.id })
    },
  }
  const inDays = useMemo(() => days.map(({ day, issues }) => ({ id: day, of: { by: 'nothing' } as const, rows: issues })), [days])
  const { around, list } = useRows({ ...looks, groups: inDays }, true)

  // ---------- The way through the month ----------

  const [newDay, setNewDay] = useState<string>()
  const newStop = days.find(({ day }) => day === newDay)?.day ?? days.find(({ day }) => day >= today)?.day ?? days[0]?.day
  const adding = { onNewDay: props.onNewDay, off, newStop }
  const [stop, setStop] = useState<string | null>(null)
  const full = days.filter(({ issues, more }) => issues.length + more > 0)
  const stopDay = full.some(({ day }) => day === stop) ? stop : ((full.find(({ day }) => day >= today && (isWeek || day.startsWith(month.slice(0, 7)))) ?? full[0])?.day ?? null)
  const shownSaid = isWeek ? spanSaid(from, later(from, { days: 6 }), today) : monthName(month)
  const besides = late.length + loose.length
  const filtering = { view, onView: setView, rows, known, today, showsProject, canSnooze: props.snoozing !== undefined }
  const heldAt = asking?.held.id
  const asksOn = {
    get current() {
      return place.current?.querySelector(`[data-issue="${CSS.escape(heldAt ?? '')}"]`) ?? null
    },
  }
  return (
    <ClaimQuestion {...{ rows, shown, known, returnTo, off }} onEdit={send}>
      <div className="issues calendar" data-dragging={isDragging || undefined}>
        <div className="issues-bar">
          {ways}
          <span className="issues-bar-end">
            {control && <ViewSearch {...control} onFirst={focusFirst} />}
            <FilterMenu {...filtering} />
            <DisplayMenu
              {...{ view, onView: setView, usual, kept, known, showsProject }}
              without={['groups', 'show']}
              sortLabel="Sort within a day"
              before={
                <div className="calendar-display-week">
                  <span aria-hidden="true">Week begins on</span>
                  <Segments
                    label="Week begins on"
                    choices={[
                      { id: 'mac', name: `Mac (${weekDayShort[macBegins]})` },
                      { id: 'sun', name: 'Sun' },
                      { id: 'mon', name: 'Mon' },
                      { id: 'sat', name: 'Sat' },
                    ]}
                    value={chosenBegins ?? 'mac'}
                    onChange={(next) => { setBegins(next === 'mac' ? undefined : next) }}
                  />
                </div>
              }
              after={
                <div className="issue-display-part calendar-display-switch">
                  <Switch label="Project bars" isSelected={showsProjectBars} onChange={setShowsProjectBars} />
                </div>
              }
              onReset={() => {
                setBegins(undefined)
                setShowsProjectBars(true)
              }}
            />
          </span>
        </div>
        <FilterBar {...filtering} saveView={props.saveView} found={count} of={inPlace} />
        {note}
        {hasDays && (
          <Turner
            name={shownSaid}
            step={zoom}
            onTurn={(by) => { turnTo(isWeek ? later(from, { weeks: by }) : later(month, { months: by })) }}
            onToday={() => { setTurned(null) }}
            today={todayButton}
          >
            <span className="calendar-zoom"><Segments label="Date range" choices={zooms} value={zoom} onChange={props.onZoom ?? setOwnZoom} /></span>
            {isNarrow && (besides > 0 || isSideOpen) && (
              <Besides count={besides} isOpen={isSideOpen} onOpenChange={setIsSideOpen} buttonRef={besidesButton} returnTo={() => todayButton.current} />
            )}
          </Turner>
        )}
            <div
              className="calendar-place issues-place"
              ref={place}
              {...menu.events}
              onKeyDown={onDate}
              // Before React Aria hears of it. If something came down somewhere, that was before.
              onDragStartCapture={() => { isByPointer.current = true }}
              onDragEndCapture={forget}
            >
              {!hasDays ? (
                <div className="issues-empty">
                  {noResults ? noHits ?? <NoMatches onShowAll={() => { setView({ ...view, filter: [], snoozed: 'hide' }) }} /> : isNothing ? empty : (
                    <NoDates
                      count={loose.length}
                      onShow={() => {
                        setIsBegun(true)
                        setIsSideOpen(true)
                        const [first] = shownLoose
                        if (first) setLanded({ id: first.id })
                      }}
                    />
                  )}
                </div>
              ) : (
              <div className="calendar-beside">
                <section
                  className="calendar-month"
                  aria-label={shownSaid}
                  data-zoom={zoom}
                  {...around}
                  onKeyDownCapture={(event) => {
                    if (!toOtherDay(event)) around.onKeyDownCapture(event)
                  }}
                  onFocusCapture={({ target }) => {
                    if (target instanceof HTMLElement && target.dataset['newDay']) setNewDay(target.dataset['newDay'])
                    const day = target.closest<HTMLElement>('[data-day]')?.dataset['day']
                    if (day !== undefined && target.closest('[data-key]')) setStop(day)
                  }}
                >
                  {isWeek ? (
                    <>
                      <WeekHeads {...adding} days={days.map(({ day }) => day)} today={today} isNarrow={isNarrow} />
                      {weeks.map((week) => (
                        <div className="calendar-one-week" key={from} data-narrow={isNarrow || undefined} style={{ '--lanes': week.lanes } as CSSProperties}>
                          <Bands week={week} />
                          {week.days.map((one) => (
                            <WeekDay {...adding}
                              key={one.day}
                              {...{ one, today, known, chosen, list, dragging, isNarrow }}
                              late={countLate(late, one.day)}
                              isStop={one.day === stopDay}
                              onDrop={(ids) => { drop(one.day, ids) }}
                            />
                          ))}
                        </div>
                      ))}
                    </>
                  ) : (
                  <>
                  <div className="calendar-names" aria-hidden="true">
                    {(weeks[0]?.days ?? []).map(({ day }) => <span key={day}>{weekday(day)}</span>)}
                  </div>
                  <div className="calendar-weeks">
                  {/* The bar for several takes some of the room. If the days got lower then, some of
                      what was just chosen would go out of sight. So they stay, and scroll. */}
                  <div className="calendar-sheet" ref={weeksBox} style={{ minHeight: picked.length > 0 ? height * (SHOWN / 7) : undefined }}>
                    {weeks.map((week) => (
                      <div className="calendar-week" key={week.days[0]?.day} style={{ '--lanes': week.lanes } as CSSProperties}>
                        <Bands week={week} />
                        {week.days.map((one) => (
                          <Day
                            {...adding}
                            key={one.day}
                            {...{ one, today, known, chosen, list, onOpen, returnTo }}
                            isFar={!one.day.startsWith(month.slice(0, 7))}
                            isFirst={one.day === from}
                            late={countLate(late, one.day)}
                            isHigh={one.more === 0 && one.issues.length * HIGH <= week.room && one.issues.length < MOST}
                            isStop={one.day === stopDay}
                            all={() => byDay(groups, one.day, 1)[0]?.issues ?? []}
                            dragging={dragging}
                            onDrop={(ids) => { drop(one.day, ids) }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  </div>
                  </>
                  )}
                </section>
                {hasSide && <Side
                  {...looks}
                  late={late}
                  loose={shownLoose}
                  looseCount={loose.length}
                  found={hits.length}
                  typed={typed}
                  onType={setTyped}
                  onAll={() => {
                    setIsAll(true)
                    const next = hits[FEW]
                    if (next) focusOn(next.id)
                  }}
                  onFirst={() => {
                    const [first] = shownLoose
                    if (first) focusOn(first.id)
                  }}
                  dragging={dragging}
                  onNoDate={(ids) => { drop(null, ids) }}
                  isDrawer={isDrawer}
                  onClose={isDrawer ? () => {
                    setIsSideOpen(false)
                    requestAnimationFrame(() => { (besidesButton.current ?? todayButton.current)?.focus() })
                  } : undefined}
                />}
              </div>
              )}
              <SeveralBar
                rows={picked}
                {...{ known, onMove, onCopy, off, returnTo }}
                onTrash={leaving.onTrash}
                onNone={() => { choose(new Set()) }}
                onGone={() => { focusBack() }}
                open={open?.on === null ? open.what : null}
                onOpen={(what) => { if (what !== 'snooze') setOpen(what && { what, on: null }) }}
              />
            </div>
        <p className="unseen" role="status"><span key={said.at}>{said.text}</span></p>
        {menu.menu}
        {open && single && (
          <ChangeMenu what={open.what} rows={[single]} {...{ known, off, returnTo }} anchor={line} isOpen onOpenChange={() => { setOpen(null) }} />
        )}
        {dating && (
          <AllOff value={off}>
            <DayPick
              label={dating.rows.length === 1 ? `Due date of ${dating.held.id}` : `Due date of ${counted(dating.rows.length)}`}
              value={dating.held.due_on}
              today={today}
              anchor={datingOn}
              isOpen
              side="bottom start"
              returnTo={afterDating}
              onOpenChange={(isOpen) => {
                if (isOpen) return
                setDating(null)
                // It closes by itself if Nonlinear goes away or the issue is gone. If the issue is gone, whoever was typing hears why.
                if (!rows.some(({ id }) => id === dating.held.id)) isAsBefore(dating)
              }}
              onChange={(day) => { put(dating, day) }}
            />
          </AllOff>
        )}
        {asking && (
          <EarlyAsk
            {...asking}
            today={today}
            anchor={asksOn}
            returnTo={returnTo}
            off={off}
            onAnswer={(answer) => {
              setAsking(null)
              setLanded({ id: asking.held.id })
              if (answer === 'move' && isAsBefore(asking)) go(asking.move.withStarts, asking.move)
              else if (answer === 'clear' && isAsBefore(asking)) go(asking.move.withoutStarts, asking.move)
            }}
            onClose={() => {
              setAsking(null)
              setLanded({ id: asking.held.id })
              // Somebody closed it, or what it hangs on went. Then the page says why.
              if (isAsBefore(asking) && asksOn.current === null) toast({ text: `${asking.held.id} is no longer in this view. Nothing moved.` })
            }}
          />
        )}
      </div>
    </ClaimQuestion>
  )
}

/** In a small week: how many issues stand beside it, and whether they show. Agents can take away all
    that it counts while it has the focus. */
function Besides({ count, isOpen, onOpenChange, buttonRef, returnTo }: {
  count: number
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  buttonRef: RefObject<HTMLButtonElement | null>
  returnTo: () => HTMLElement | null
}) {
  const box = useGoesAway<HTMLSpanElement>(returnTo)
  return (
    <span className="calendar-besides" ref={box}>
      <Button ref={buttonRef} size="small" aria-expanded={isOpen} onPress={() => { onOpenChange(!isOpen) }}>
        {count} late or without a date
      </Button>
    </span>
  )
}

/** Every issue is there, and none has a day yet. */
function NoDates({ count, onShow }: { count: number; onShow: () => void }) {
  const isOne = count === 1
  return (
    <div className="calendar-none" ref={useGoesAway<HTMLDivElement>()}>
      <Empty
        title="No due dates yet"
        icon="calendar"
        {...(count > 0 && { actions: <Button onPress={onShow}>Show {counted(count)} without dates</Button> })}
      >
        {count === 0
          ? 'Set a due date to see an issue here.'
          : `${counted(count)} ${isOne ? 'has' : 'have'} no due date. Set a due date to see an issue here.`}
      </Empty>
    </div>
  )
}

/** The lines of the projects over a week. What has no words here is only for the eye. */
function Bands({ week: { bands, lanes, isCut } }: { week: { bands: readonly Band[]; lanes: number; isCut: boolean } }) {
  if (bands.length === 0) return null
  // The last line that fits says how many more there are.
  const most = isCut ? lanes - 1 : lanes
  const hidden = bands.filter(({ lane }) => lane >= most)
  const others = hidden.length
  return (
    <ul className="calendar-bands" aria-label="Projects">
      {bands.filter(({ lane }) => lane < most).map(({ project, lane, at, days, begins, ends, words }) => {
        const color = pickedColors.find((one) => one === project.color) ?? 'mut'
        return (
          <li
            key={project.id}
            className="calendar-band"
            aria-hidden={words === null || undefined}
            data-begins={begins || undefined}
            data-ends={ends || undefined}
            style={{ gridColumn: `${String(at + 1)} / span ${String(days)}`, gridRow: lane + 1, background: `color-mix(in srgb, var(--${color}) 16%, var(--panel))` }}
          >
            {words !== null && <><ProjectMark color={project.color} size={14} /><span><Words>{words}</Words></span></>}
          </li>
        )
      })}
      {others > 0 && <li className="calendar-band-more" style={{ gridRow: most + 1 }}>
        <Menu label="More projects" width={386} search={others > 12 ? 'Find a project' : undefined}
          button={<Button look="text" size="small" again>Show {others} more {others === 1 ? 'project' : 'projects'}</Button>}>
          {hidden.map(({ project }) => <MenuItem key={project.id} text={project.name} icon={<ProjectMark color={project.color} size={14} />}
            href={addressOf('/project/:project/:page?', { project: project.id })}><Words>{project.name}</Words></MenuItem>)}
        </Menu>
      </li>}
    </ul>
  )
}

/** A due date before the start: that can't be, so it asks. */
function EarlyAsk({ move, rows, today, anchor, returnTo, off, onAnswer, onClose }: Held & {
  move: Move
  today: string
  anchor: { readonly current: Element | null }
  returnTo: () => HTMLElement | null
  off: string | undefined
  onAnswer: (answer: 'move' | 'clear' | 'leave') => void
  /** It closed without an answer. */
  onClose: () => void
}) {
  const wasAnswered = useRef(false)
  const answer = (choice: 'move' | 'clear' | 'leave') => {
    wasAnswered.current = true
    onAnswer(choice)
  }
  const [first] = move.early
  if (!first) return null
  const isAlone = rows.length === 1
  const { early } = move
  const day = (on: string) => dayInWords(on, today, 'plain')
  return (
    <Ask
      title={isAlone ? 'Move the start date too?' : `${String(early.length)} of ${counted(rows.length)} would be due before ${early.length === 1 ? 'its start date' : 'their start dates'}`}
      about={early.length === 1 ? `${first.row.id}, ${first.row.title}` : early.map(({ row }) => row.id)}
      anchor={anchor}
      isOpen
      returnTo={returnTo}
      onClose={() => { if (!wasAnswered.current) onClose() }}
      answers={
        <>
          <Button look="primary" off={off} onPress={() => { answer('move') }}>Move the start {early.length === 1 ? 'date' : 'dates'}</Button>
          <Button off={off} onPress={() => { answer('clear') }}>Keep only the due {early.length === 1 ? 'date' : 'dates'}</Button>
          <Button look="quiet" onPress={() => { answer('leave') }}>Cancel</Button>
        </>
      }
    >
      {early.length === 1
        ? `The new due date, ${day(first.due)}, is before the start date, ${day(first.starts_on)}.`
        : 'Move the start dates too, or clear them and keep only the due dates.'}
    </Ask>
  )
}

function countLate(late: readonly IssueRow[], day: string): number {
  return late.reduce((sum, { due_on }) => (due_on === day ? sum + 1 : sum), 0)
}

const inUtc = (how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...how, timeZone: 'UTC' })
const [months, weekdays] = [inUtc({ month: 'long', year: 'numeric' }), inUtc({ weekday: 'long' })]
const noon = (day: string) => Date.parse(`${day}T12:00Z`)
/** "December 2026" */
const monthName = (day: string) => months.format(noon(day))
const weekday = (day: string) => weekdays.format(noon(day))

/** How high and how wide something is. It is measured before the first picture: what watches it
    tells only after that, and lines would come and go. */
function useSize(box: RefObject<HTMLElement | null>, isThere: boolean, first: { width: number; height: number }) {
  const [width, setWidth] = useState(first.width)
  const [height, setHeight] = useState(first.height)
  const wide = useEffectEvent(setWidth)
  const high = useEffectEvent(setHeight)
  useLayoutEffect(() => {
    if (!box.current) return
    wide(box.current.getBoundingClientRect().width)
    high(box.current.getBoundingClientRect().height)
  }, [box, isThere])
  useEffect(() => {
    if (!box.current) return
    const watching = new ResizeObserver(([one]) => {
      if (!one) return
      wide(one.contentRect.width)
      high(one.contentRect.height)
    })
    watching.observe(box.current)
    return () => {
      watching.disconnect()
    }
  }, [box, isThere])
  return { width, height }
}

/** The arrows to the left and right go to the next day that has something. Up and down go through a
    day, with "2 more" as its last line, and on from there to the same day of another week. Says
    whether it did. */
function toOtherDay(event: KeyboardEvent<HTMLElement>): boolean {
  const { key, target, currentTarget, metaKey, ctrlKey, altKey, shiftKey } = event
  if (metaKey || ctrlKey || altKey || shiftKey) return false
  if (target instanceof HTMLElement && target.dataset['newDay']) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 7, ArrowUp: -7 }[key]
    if (!step) return false
    const dates = [...currentTarget.querySelectorAll<HTMLElement>('[data-new-day]')]
    const at = dates.indexOf(target)
    event.preventDefault()
    event.stopPropagation()
    dates[at + step]?.focus()
    return true
  }
  // Issues, and "2 more" below them. The buttons inside of an issue keep their keys.
  if (!(target instanceof HTMLElement) || target.dataset['key'] === undefined) return false
  const days = [...currentTarget.querySelectorAll<HTMLElement>('[data-day]')]
  const at = days.findIndex((one) => one.contains(target))
  if (at < 0) return false
  const its = (day: HTMLElement | undefined) => [...(day?.querySelectorAll<HTMLElement>('[data-issue], .calendar-more [data-key]') ?? [])]
  const mine = its(days[at])
  const line = mine.indexOf(target)
  const isMore = target.dataset['issue'] === undefined
  let next: HTMLElement | undefined
  // From issue to issue inside of a day the list leads. It doesn't know "2 more".
  if (key === 'ArrowDown' && line < mine.length - 1) {
    if (mine[line + 1]?.dataset['issue'] !== undefined) return false
    next = mine[line + 1]
  } else if (key === 'ArrowUp' && line > 0) {
    if (!isMore) return false
    next = mine[line - 1]
  } else {
    let ways: HTMLElement[]
    if (key === 'ArrowRight') ways = days.slice(at + 1)
    else if (key === 'ArrowLeft') ways = days.slice(0, at).reverse()
    else if (key === 'ArrowDown') ways = days.filter((_, i) => i > at && (i - at) % 7 === 0)
    else if (key === 'ArrowUp') ways = days.filter((_, i) => i < at && (at - i) % 7 === 0).reverse()
    else return false
    const lines = its(ways.find((day) => its(day).length > 0))
    next = key === 'ArrowUp' ? lines.at(-1) : lines[key === 'ArrowDown' ? 0 : Math.min(line, lines.length - 1)]
  }
  if (!next) return false
  event.preventDefault()
  event.stopPropagation()
  next.focus()
  return true
}
