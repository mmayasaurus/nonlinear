import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { useLocale } from 'react-aria-components/I18nProvider'
import { ProjectMark, pickedColors } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { useChosen } from '../../parts/chosen.ts'
import { DayPick } from '../../parts/day-pick.tsx'
import { later, weekBegins } from '../../parts/days.ts'
import { useLines } from '../../parts/lines.ts'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { arrange } from '../issues/arrange.ts'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { DisplayMenu } from '../issues/display.tsx'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { finishes, isOverdue } from '../issues/flags.ts'
import { useOwnChanges } from '../issues/own-changes.ts'
import type { RowsLook } from '../issues/row.tsx'
import { useRows, type Changing } from '../issues/rows.ts'
import { search } from '../issues/search.ts'
import { SeveralBar } from '../issues/several.tsx'
import type { View } from '../issues/view.ts'
import { issues as counted } from '../issues/words.tsx'
import '../issues/issues.css'
import { bandsIn, type Band } from './bands.ts'
import { byDay, monthShown, SHOWN, type Begins } from './by-day.ts'
import { Day, type Dragging } from './day.tsx'
import { changedMeanwhile, moveSaid, toDay, type Move, type PlannedRow } from './moves.ts'
import { FEW, idOfKey, lateKey, Side, useLoose } from './side.tsx'
import './calendar.css'

export interface CalendarProps extends Omit<RowsLook, 'show' | 'words' | 'returnTo' | 'onWho' | 'whoIsOpen' | 'why'> {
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
  /** The day that a week begins with. Without it, it is as in the Mac's region. */
  begins?: Begins | undefined
  onOpen: (id: string) => void
  /** They go into the trash, all at once. It was asked already. */
  onTrash: (ids: string[]) => void
  onMove?: ((ids: string[]) => void) | undefined
  onCopy?: ((ids: string[]) => void) | undefined
  /** Instead of the month, if the place has no issue at all: an `Empty`. */
  empty: ReactNode
}

/** In pixels, as calendar.css has them: the line with the number of a day, a project's line, and
    an issue in one line and in two. */
const [HEAD, LANE, LOW, HIGH] = [28, 20, 22, 33]
/** More than this don't show on a day, however high it is. */
const MOST = 3

interface Held {
  /** As they were when somebody took them. */
  rows: readonly PlannedRow[]
  /** The one whose day decides. */
  held: PlannedRow
}

/** The issues of a view on the days that they are due, with those that are late or have no date
    beside them. */
export function Calendar(props: CalendarProps) {
  const { rows, projects, view, onView, usual, kept, ways, known, today, showsProject, off, onOpen, onMove, onCopy, empty } = props
  const { locale } = useLocale()
  const begins = props.begins ?? weekBegins(locale)
  const place = useRef<HTMLDivElement>(null)
  const weeksBox = useRef<HTMLDivElement>(null)
  /** The first day of the month that shows. */
  const [month, setMonth] = useState(() => `${today.slice(0, 7)}-01`)
  const { typed, setTyped, isAll, setIsAll } = useLoose()
  const height = useWeekHeight(weeksBox, rows.length > 0)

  // ---------- What shows ----------

  const groups = useMemo(() => arrange(rows, { ...view, layout: 'list', groupBy: 'nothing' }, today, known), [rows, view, today, known])
  const inView = useMemo(() => groups.flatMap((group) => group.rows), [groups])
  const inPlace = useMemo(
    () => arrange(rows, { ...view, layout: 'list', groupBy: 'nothing', filter: [] }, today, known).reduce((sum, group) => sum + group.rows.length, 0),
    [rows, view, today, known],
  )
  const from = monthShown(month, begins)
  const bands = useMemo(() => bandsIn(projects, from, SHOWN / 7, today), [projects, from, today])
  const weeks = useMemo(
    () =>
      bands.map((its, i) => {
        // What has no room for one issue and "2 more" shows fewer projects, and says so.
        const lanes = Math.max(0, ...its.map(({ lane }) => lane + 1))
        const fit = Math.max(1, Math.min(lanes, Math.floor((height - HEAD - 2 * LOW) / LANE)))
        const shown = lanes === 0 ? 0 : fit
        const room = height - HEAD - shown * LANE
        const most = Math.min(MOST, Math.max(1, Math.floor(room / LOW)))
        return { bands: its, lanes: shown, isCut: lanes > shown, room, days: byDay(groups, later(from, { days: i * 7 }), 7, most) }
      }),
    [bands, groups, from, height],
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
    () => [
      ...days.map(({ day, issues }) => ({ id: day, keys: issues.map(({ id }) => id) })),
      { id: 'late', keys: late.map(({ id }) => lateKey(id)) },
      { id: 'loose', keys: shownLoose.map(({ id }) => id) },
    ],
    [days, late, shownLoose],
  )
  /** The same by the IDs of the issues: what is late counts once. */
  const seen = useMemo(() => [{ id: 'all', keys: [...new Set(lines.flatMap(({ keys }) => keys.map(idOfKey)))] }], [lines])
  const shown = useMemo(() => {
    const ids = new Set(seen[0]?.keys)
    return inView.filter(({ id }) => ids.has(id))
  }, [seen, inView])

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
  useLayoutEffect(() => {
    const before = was.current
    wasHere.current =
      rows === before.rows && known === before.known && today === before.today && height === before.height &&
      (view === before.view || view === asked.current)
    was.current = { rows, known, today, height, view }
  })
  const isOwn = (key: string) => wasHere.current || own.isOwnChange(idOfKey(key))
  const { line, returnTo, focusBack, focusOn, stayInSight } = useLines({ around: place, shown: lines, isOwn })
  const { chosen, choose } = useChosen({ shown: seen, isOwn })
  const picked = shown.filter(({ id }) => chosen.has(id))
  const wasChosen = useRef(false)
  useEffect(() => {
    // The bar takes some of the room.
    if (wasChosen.current) stayInSight()
    wasChosen.current = false
  })

  // ---------- Moving them ----------

  const [said, setSaid] = useState({ text: '', at: 0 })
  /** What is dragged now. It isn't forgotten when the drag ends: an issue that goes from the page
      meanwhile ends it early, and what is let go after that has to be named. */
  const taken = useRef<Held>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [dating, setDating] = useState<Held | null>(null)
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
  /** Whether they are still as they were when somebody took them. If not, it says why. */
  const isAsBefore = (before: readonly PlannedRow[]) => {
    const why = changedMeanwhile(before, rows)
    if (why !== null) toast({ text: why, wrong: true })
    return why === null
  }
  /** Says whether it asks something first. */
  const put = (what: Held, day: string | null): boolean => {
    if (!isAsBefore(what.rows)) return false
    const move = toDay(what.rows, what.held, day)
    if (move.early.length > 0) setAsking({ ...what, move })
    else go(move.edits, move)
    return move.early.length > 0
  }
  /** What was put down last. While something is dragged, React Aria keeps every change of the
      focus to itself, and leaves it at the day in the end. So the issue gets it afterwards. */
  const [landed, setLanded] = useState<{ id: string } | null>(null)
  const focusLanded = useEffectEvent(() => {
    if (!landed) return
    const key = lines.flatMap(({ keys }) => keys).find((one) => idOfKey(one) === landed.id)
    if (key === undefined) focusBack()
    else focusOn(key)
  })
  useEffect(() => {
    focusLanded()
  }, [landed])
  /** All that are chosen, if this is one of them. Else this alone. */
  const together = (id: string): Held | null => {
    const held = rows.find((row) => row.id === id)
    if (!held) return null
    return { held, rows: chosen.has(id) ? rows.filter((row) => picked.some((one) => one.id === row.id)) : [held] }
  }
  const dragging: Dragging = {
    onTake: ([id]) => {
      taken.current = id === undefined ? null : together(id)
      setIsDragging(true)
    },
    onEnd: () => {
      setIsDragging(false)
    },
    countOf: ([id]) => (id === undefined ? 0 : (together(id)?.rows.length ?? 0)),
    isHeld: isDragging,
    off: off !== undefined,
  }
  const drop = (day: string | null) => {
    const { current } = taken
    taken.current = null
    if (current && !put(current, day)) setLanded({ id: current.held.id })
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
    setDating(together(chosen.has(issue) || !first ? issue : first.id))
  }

  // ---------- What the keys of the other screens open ----------

  const [open, setOpen] = useState<{ what: Changing; on: string | null } | null>(null)
  const single = open?.on == null ? undefined : shown.find(({ id }) => id === open.on)
  if (open && open.on !== null && !single) setOpen(null)
  const looks = {
    known, today, off, chosen, onOpen, onEdit: send, returnTo, show: view.show, showsProject,
    onChoose: (ids: ReadonlySet<string>) => {
      wasChosen.current = true
      choose(ids)
    },
    onChange: (what: Changing, row: IssueRow) => {
      setOpen({ what, on: picked.length > 0 ? null : row.id })
    },
  }
  const inDays = useMemo(() => days.map(({ day, issues }) => ({ id: day, of: { by: 'nothing' } as const, rows: issues })), [days])
  const { around, list } = useRows({ ...looks, groups: inDays }, true)

  // ---------- The way through the month ----------

  const [stop, setStop] = useState<string | null>(null)
  const full = days.filter(({ issues }) => issues.length > 0)
  const stopDay = full.some(({ day }) => day === stop) ? stop : ((full.find(({ day }) => day >= today && day.startsWith(month.slice(0, 7))) ?? full[0])?.day ?? null)
  const turn = (by: number) => {
    setMonth(later(month, { months: by }))
  }
  const monthSaid = monthName(month)
  const filtering = { view, onView: setView, rows, known, today, showsProject }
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
            <FilterMenu {...filtering} />
            <DisplayMenu {...{ view, onView: setView, usual, kept, known, showsProject }} without={['groups', 'show']} />
          </span>
        </div>
        <FilterBar {...filtering} found={inView.length} of={inPlace} />
        {rows.length > 0 && (
            <div className="calendar-turner">
              <span className="calendar-back"><IconButton icon="chevron" label="The month before" size={28} again onPress={() => { turn(-1) }} /></span>
              <IconButton icon="chevron" label="The month after" size={28} again onPress={() => { turn(1) }} />
              <h2 className="calendar-title" aria-live="polite">{monthSaid}</h2>
              <Button size="small" onPress={() => { setMonth(`${today.slice(0, 7)}-01`) }}>Today</Button>
            </div>
        )}
            <div className="calendar-place issues-place" ref={place} onKeyDown={onDate}>
              {rows.length === 0 ? <div className="issues-empty">{empty}</div> : (
              <div className="calendar-beside">
                <section
                  className="calendar-month"
                  aria-label={monthSaid}
                  {...around}
                  onKeyDownCapture={(event) => {
                    if (!toOtherDay(event)) around.onKeyDownCapture(event)
                  }}
                  onFocusCapture={({ target }) => {
                    const day = target.closest<HTMLElement>('[data-day]')?.dataset['day']
                    if (day !== undefined && target.closest('[data-issue]')) setStop(day)
                  }}
                >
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
                            key={one.day}
                            {...{ one, today, known, chosen, list, onOpen }}
                            isFar={!one.day.startsWith(month.slice(0, 7))}
                            isFirst={one.day === from}
                            late={countLate(late, one.day)}
                            isHigh={one.more === 0 && one.issues.length * HIGH <= week.room && one.issues.length < MOST}
                            isStop={one.day === stopDay}
                            all={() => byDay(groups, one.day, 1)[0]?.issues ?? []}
                            dragging={dragging}
                            onDrop={() => { drop(one.day) }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  </div>
                </section>
                <Side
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
                  onNoDate={() => { drop(null) }}
                />
              </div>
              )}
              <SeveralBar
                rows={picked}
                {...{ known, onMove, onCopy, off, returnTo }}
                onTrash={(ids) => {
                  own.noteTrashed(ids)
                  props.onTrash(ids)
                }}
                onNone={() => { choose(new Set()) }}
                onGone={() => { focusBack() }}
                open={open?.on === null ? open.what : null}
                onOpen={(what) => { setOpen(what && { what, on: null }) }}
              />
            </div>
        <p className="unseen" role="status"><span key={said.at}>{said.text}</span></p>
        {open && single && (
          <ChangeMenu what={open.what} rows={[single]} {...{ known, off, returnTo }} anchor={line} isOpen onOpenChange={() => { setOpen(null) }} />
        )}
        {dating && (
          <DayPick
            label={dating.rows.length === 1 ? `Due date of ${dating.held.id}` : `Due date of ${counted(dating.rows.length)}`}
            value={dating.held.due_on}
            today={today}
            anchor={line}
            isOpen
            side="bottom start"
            returnTo={returnTo}
            onOpenChange={(isOpen) => { if (!isOpen) setDating(null) }}
            onChange={(day) => { put(dating, day) }}
          />
        )}
        {asking && (
          <EarlyAsk
            {...asking}
            today={today}
            anchor={asksOn}
            returnTo={returnTo}
            off={off}
            onClose={(isYes) => {
              setAsking(null)
              setLanded({ id: asking.held.id })
              if (isYes && isAsBefore(asking.rows)) go(asking.move.withStarts, asking.move)
            }}
          />
        )}
      </div>
    </ClaimQuestion>
  )
}

/** The lines of the projects over a week. What has no words here is only for the eye. */
function Bands({ week: { bands, lanes, isCut } }: { week: { bands: readonly Band[]; lanes: number; isCut: boolean } }) {
  if (bands.length === 0) return null
  // The last line that fits says how many more there are.
  const most = isCut ? lanes - 1 : lanes
  const others = new Set(bands.filter(({ lane }) => lane >= most).map(({ project }) => project.id)).size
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
      {others > 0 && <li className="calendar-band-more" style={{ gridRow: most + 1 }}>{others} more {others === 1 ? 'project' : 'projects'}</li>}
    </ul>
  )
}

/** A due date before the start: that can't be, so it asks. */
function EarlyAsk({ move, rows, held, today, anchor, returnTo, off, onClose }: Held & {
  move: Move
  today: string
  anchor: { readonly current: Element | null }
  returnTo: () => HTMLElement | null
  off: string | undefined
  onClose: (isYes: boolean) => void
}) {
  const [first] = move.early
  if (!first) return null
  const isAlone = rows.length === 1
  const { early } = move
  const day = (on: string) => dayInWords(on, today, 'plain')
  return (
    <Ask
      title={isAlone ? 'That is before it starts' : `${early.length === 1 ? 'One' : String(early.length)} of these ${String(rows.length)} would be due before ${early.length === 1 ? 'it starts' : 'they start'}`}
      about={early.length === 1 ? `${first.row.id}, ${first.row.title}` : few(early.map(({ row }) => row.id))}
      anchor={anchor}
      isOpen
      returnTo={returnTo}
      onClose={() => { onClose(false) }}
      answers={
        <>
          <Button look="primary" off={off} onPress={() => { onClose(true) }}>Move the {early.length === 1 ? 'start' : 'starts'} too</Button>
          <Button onPress={() => { onClose(false) }}>Leave {isAlone ? held.id : `all ${String(rows.length)}`}</Button>
        </>
      }
    >
      {early.length === 1
        ? `It is planned to start on ${day(first.starts_on)}, and would be due on ${day(first.due)}.`
        : 'Their starts can move with them.'}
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

/** How high a week is, so that a day shows as many issues as fit. */
function useWeekHeight(box: { current: HTMLElement | null }, isThere: boolean): number {
  const [height, setHeight] = useState(HEAD + LANE + MOST * LOW)
  const measured = useEffectEvent((all: number) => {
    setHeight(Math.floor(all / (SHOWN / 7)))
  })
  useEffect(() => {
    if (!box.current) return
    // It tells the first time too, before anything is seen.
    const watching = new ResizeObserver(([one]) => {
      if (one) measured(one.contentRect.height)
    })
    watching.observe(box.current)
    return () => {
      watching.disconnect()
    }
  }, [box, isThere])
  return height
}

/** The arrows to the left and right go to the next day that has issues. Up and down go on from
    the first and the last line of a day to the same day of another week. Says whether it did. */
function toOtherDay(event: KeyboardEvent<HTMLElement>): boolean {
  const { key, target, currentTarget, metaKey, ctrlKey, altKey, shiftKey } = event
  if (metaKey || ctrlKey || altKey || shiftKey) return false
  if (!(target instanceof HTMLElement) || target.dataset['issue'] === undefined) return false
  const days = [...currentTarget.querySelectorAll<HTMLElement>('[data-day]')]
  const at = days.findIndex((one) => one.contains(target))
  const its = (day: HTMLElement | undefined) => [...(day?.querySelectorAll<HTMLElement>('[data-issue]') ?? [])]
  const line = its(days[at]).indexOf(target)
  let ways: HTMLElement[]
  if (key === 'ArrowRight') ways = days.slice(at + 1)
  else if (key === 'ArrowLeft') ways = days.slice(0, at).reverse()
  else if (key === 'ArrowDown' && line === its(days[at]).length - 1) ways = days.filter((_, i) => i > at && (i - at) % 7 === 0)
  else if (key === 'ArrowUp' && line === 0) ways = days.filter((_, i) => i < at && (at - i) % 7 === 0).reverse()
  else return false
  const lines = its(ways.find((day) => its(day).length > 0))
  const next = key === 'ArrowUp' ? lines.at(-1) : lines[key === 'ArrowDown' ? 0 : Math.min(line, lines.length - 1)]
  if (!next) return false
  event.preventDefault()
  event.stopPropagation()
  next.focus()
  return true
}
