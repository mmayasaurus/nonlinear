import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import { useChosen } from '../../parts/chosen.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useLines } from '../../parts/lines.ts'
import { Segments } from '../../parts/segments.tsx'
import type { Place } from '../../store/store.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AnotherWay, ShownIssues } from './another.ts'
import { useSelected } from '../command/selected.ts'
import { arrange, rowsBySnooze, withHidden, type Group } from './arrange.ts'
import { IssueBoard, isColumnOpen, onlyOpen, type OpenColumns, type Room } from './board.tsx'
import { ChangeMenu } from './change-menu.tsx'
import { ClaimQuestion } from './claim-question.tsx'
import { DisplayMenu } from './display.tsx'
import { canCarry, withCarried, type Carried } from './carry.ts'
import { isAllAsSent, isOnlyAsSent } from './edits.ts'
import { FilterBar, FilterMenu } from './filter.tsx'
import { IssueList, listLines } from './list.tsx'
import { LookPanel, LookSaid, useLooking, type Looks } from './look.tsx'
import { cardLook, type RowsLook } from './row.tsx'
import { useNoteTrashed } from './own-changes.ts'
import { leavingHere, useRowMenu, type RowActions } from './row-menu.tsx'
import type { RowKey } from './rows.ts'
import { search } from './search.ts'
import { SeveralBar } from './several.tsx'
import type { View } from './view.ts'
import { groupHead } from './words.tsx'
import { SnoozeRow } from '../yours/snoozed-row.tsx'
import { NoHits, NoMatches, SearchNote, ViewSearch } from './view-search.tsx'
import './issues.css'

export interface IssuesProps extends RowActions, Omit<RowsLook, 'show' | 'words' | 'onEdit' | 'onMore'> {
  /** They go in one call. If it gives a promise, that breaks when the server says no: then what an agent
      changes there later is never taken for the change that was made here. */
  onEdit: (edits: Edit[], then?: () => void) => unknown
  /** An issue was moved by hand, with the pointer or the keys. */
  onPlace?: ((place: Place) => unknown) | undefined
  /** What these are, for VoiceOver: "Issues of Claims and status". */
  label: string
  /** All that the place has. The view decides which of them show. */
  rows: readonly IssueRow[]
  view: View
  onView: (view: View) => void
  /** What this place shows as long as nobody changed it. */
  usual: View
  /** "Kept for this project" */
  kept: string
  onOpen: (id: string) => void
  /** They go into the trash, all at once. It was asked already. */
  onTrash: (ids: string[]) => void
  /** The groups folded in this list. */
  folds?: [string[], (ids: string[]) => void]
  /** Which columns of the board somebody opened or folded, by their IDs. The others are as
      usual. Without these two it is forgotten when the screen goes. */
  open?: OpenColumns | undefined
  onOpenColumns?: ((open: OpenColumns) => void) | undefined
  /** The issues that something beside the board has just changed. Their cards have an edge. */
  lit?: readonly string[] | undefined
  /** At the right edge, beside the issues: the strip with an agent's work. */
  beside?: ReactNode
  /** Above the issues, where they are: what moved on from a finished cycle. */
  above?: ReactNode
  /** Instead of the list or the board, if the place has no issue at all: an `Empty`. */
  empty: ReactNode
  newInStatus?: ((statuses: number[]) => (() => void) | undefined) | undefined
  /** Opens "New issue" from the empty board card. Without it the card omits the button and key hint. */
  onNew?: (() => void) | undefined
  /** Another way to look at them, instead of the list and the board. */
  another?: AnotherWay | undefined
  ways?: ReactNode
  saveView?: ReactNode
  searchHere?: readonly [string | null, (next: string | null) => void]
  /** What shows an issue in a look at it, for Space in the list and on the board: `LiveLook`. */
  looks?: Looks | undefined
  /** Opens the big search, with what was typed in the one inside this view. Without it nothing
      offers that. */
  onSearchEverything?: ((typed: string) => void) | undefined
}

/** When the strip closes, give the focus back to the row or card it came from. */
export function IssuesStrip({ children, returnTo }: { children: ReactNode; returnTo: ReturnTo }) {
  return <div className="issues-strip" ref={useGoesAway<HTMLDivElement>(returnTo)}>{children}</div>
}

/** What stands in the place of the list: "Everything here is snoozed". Its button brings the list
    back and goes itself. The focus goes to the line that had it last, or to the page. */
export function InPlace({ className, returnTo, children }: { className: string; returnTo: ReturnTo; children: ReactNode }) {
  return <div className={className} ref={useGoesAway<HTMLDivElement>(returnTo)}>{children}</div>
}

interface Sent {
  edit: Edit
  at: number
  /** It has no answer yet. */
  isGoing: boolean
}

/** Less than this, in pixels, and only the columns where the work is are open. */
const NARROW = 1000
/** And less than this, only one of them. */
const LEAST = 420
/** For so long, in milliseconds, what was sent from here counts as one’s own when it comes. */
const OWN = 1_000

interface Picture {
  rows: readonly IssueRow[]
  /** What is put away. */
  asleep?: ReadonlyMap<string, unknown> | undefined
  known: RowsLook['known']
  today: string
  room: Room
  view: View
  columns: OpenColumns
  movedOn: ReadonlyMap<string, number> | undefined
}

const sameMoved = (a: ReadonlyMap<string, number> | undefined, b: ReadonlyMap<string, number> | undefined) =>
  a === b || (a !== undefined && b !== undefined && a.size === b.size && [...a].every(([id, times]) => b.get(id) === times))

/** Whether all that changed since the last picture was changed here: the view, the columns or what
    is searched for, and nothing else. */
export function isOwnPicture(before: Picture, now: Picture, asked: { view?: View; columns?: OpenColumns }): boolean {
  return (
    now.rows === before.rows && now.asleep === before.asleep && now.known === before.known && now.today === before.today &&
    now.room === before.room && sameMoved(now.movedOn, before.movedOn) &&
    (now.view === before.view || now.view === asked.view) && (now.columns === before.columns || now.columns === asked.columns)
  )
}

/** The issues of a project, of a team or of everything: the bar with the ways to look at
    them, what is filtered, the list or the board, and the bar for several at once. */
export function Issues(props: IssuesProps) {
  const { label, rows: all, view, usual, kept, known, today, showsProject, movedOn, off, beside, above, empty, another } = props
  const { onMove, onCopy, onPlace, onSearchEverything, snoozing } = props
  // What is put away is out of sight, unless the view asks for it.
  const rows = useMemo(() => rowsBySnooze(all, view.snoozed, snoozing?.of), [all, snoozing?.of, view.snoozed])
  /** The menu that a key opened: on one row, or in the bar if several are chosen. */
  const [open, setOpen] = useState<{ what: RowKey; on: string | null } | null>(null)
  const place = useRef<HTMLDivElement>(null)
  /** What was sent from here for each issue, and when, and what the issue was like before the
      first of it. Until the rows say so too. And what was put in the trash, and when. */
  const mine = useRef({ sent: new Map<string, { before: IssueRow; edits: Sent[] }>(), trashed: new Map<string, number>(), placed: new Map<string, number>() })
  const [ownColumns, setOwnColumns] = useState<OpenColumns>({})
  const columns = props.open ?? ownColumns
  const [room, measure] = useRoom(place)
  const isNarrow = room !== 'enough'
  /** The view and the columns that were asked for here last. When they come back as they were
      asked for, what shows was changed here, and by nobody else. */
  const asked = useRef<{ view?: View; columns?: OpenColumns }>({})
  const onView = (next: View) => {
    asked.current.view = next
    props.onView(next)
  }
  const onOpenColumns = (next: OpenColumns) => {
    asked.current.columns = next
    ;(props.onOpenColumns ?? setOwnColumns)(next)
  }

  /** What is searched for inside this view. `null`: the search is closed. */
  const ownSearch = useState<string | null>(null)
  const [typed, setTyped] = props.searchHere ?? ownSearch
  const word = (typed ?? '').trim()
  const opener = useRef<HTMLButtonElement>(null)
  const isBoard = view.layout === 'board' && !another

  const hits = useMemo(() => search(rows, word), [rows, word])
  const arrangeAnew = another?.arrange
  const groups = useMemo(() => {
    if (arrangeAnew) return arrangeAnew(arrange(hits, { ...view, layout: 'list' }, today, known), { rows, view, today, known })
    return arrange(hits, view, today, withHidden(known, (column) => columns[column] === true))
  }, [hits, rows, view, today, known, columns, arrangeAnew])
  /** The card that somebody holds, on a board. */
  const [carried, setCarried] = useState<Carried | null>(null)
  if (carried && (!canCarry(view) || off !== undefined || another)) setCarried(null)
  const held = useMemo(() => withCarried(groups, carried), [groups, carried])
  // A folded column opens for as long as a card is held in it.
  const openNow = useMemo(() => (carried?.by === 'keys' ? { ...columns, [carried.to]: true } : columns), [columns, carried])
  const count = (all: readonly Group[]) => all.reduce((sum, group) => sum + group.rows.length, 0)
  /** What the view has without the search, and what the place has without the filter too. */
  const [inView, inPlace] = useMemo(() => {
    // A match still counts when its team hides the column.
    const so = { ...view, layout: 'list', groupBy: 'nothing' } as const
    // What is snoozed only counts if the view asks for it. Then that is a filter like the others.
    const place = view.snoozed === 'only' ? all : rows
    return [count(arrange(rows, so, today, known)), count(arrange(place, { ...so, filter: [] }, today, known))]
  }, [rows, all, view, today, known])
  /** What a team keeps off its boards, and nobody has asked for. */
  const hidden = useMemo(() => {
    const teams = withHidden(known, (column) => columns[column] === true).teams
    const away = new Set(teams.flatMap(({ statuses }) => statuses.flatMap((status) => (status.hidden ? [status.id] : []))))
    const its = isBoard ? hits.filter(({ status }) => away.has(status)) : []
    if (its.length === 0) return []
    // Only what the view would show.
    return arrange(its, { ...view, groupBy: 'status' }, today, withHidden(known, () => true)).filter((group) => group.rows.length > 0)
  }, [isBoard, hits, view, today, known, columns])
  const found = count(groups) + count(hidden)

  // What is folded or filtered away isn't there for anything here: it can't be chosen, and
  // nothing changes it. What is only scrolled away is.
  const isGroupOpen = another?.isOpen
  const folds = !isBoard && !another ? props.folds : undefined
  const foldedIds = folds?.[0]
  const closed = useMemo(() => foldedIds && new Set(foldedIds), [foldedIds])
  const fold = (id: string) => {
    if (!folds) return
    const [ids, change] = folds
    change(ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id])
  }
  const only = useMemo(() => (isBoard && room === 'least' ? onlyOpen(groups) : undefined), [isBoard, room, groups])
  const seen = useMemo(() => {
    if (isGroupOpen) return groups.filter(isGroupOpen)
    if (closed?.size) return groups.filter(({ id, of }) => (groups.length === 1 && of.by === 'nothing') || !closed.has(id))
    return isBoard ? held.filter((group) => isColumnOpen(group, openNow, room, only)) : groups
  }, [groups, held, isBoard, openNow, room, only, isGroupOpen, closed])
  const shown = useMemo(() => seen.flatMap((group) => group.rows), [seen])
  const items = useMemo(() => closed && listLines(groups, closed), [groups, closed])
  const lines = useMemo(
    () =>
      isBoard
        ? seen.map((group) => ({ id: group.id, keys: group.rows.map(({ id }) => id), looks: group.rows.map((row) => cardLook(row, { show: view.show, known, showsProject, movedOn }, snoozing?.of)) }))
        : [{ id: 'list', keys: (items ?? shown).map(({ id }) => id) }],
    [isBoard, seen, shown, items, view.show, known, showsProject, movedOn, snoozing?.of],
  )
  /** Whether all that changed since the last picture was changed here: the view, the columns
      or what is searched for, and nothing else. An agent's change always brings new rows. */
  const wasHere = useRef(false)
  const was = useRef<Picture>({ rows: all, asleep: snoozing?.of, known, today, room, view, columns, movedOn })
  // Before the lists and what is chosen look at what shows now.
  useLayoutEffect(() => {
    const now: Picture = { rows: all, asleep: snoozing?.of, known, today, room, view, columns, movedOn }
    wasHere.current = isOwnPicture(was.current, now, asked.current)
    was.current = now
  })
  /** Whether it was changed or put in the trash here, and that is why it is as it is now. Not
      if an agent did something to it in the same step. And not if what was sent never came:
      then an agent who does the same much later did it, and nobody here expects it. All that
      was sent for it in the last second counts together. */
  const ownRow = (id: string) => {
    // A filter, a fold or a search from here took it out of sight, or brought it.
    if (wasHere.current || carried?.row.id === id) return true
    const isLately = (at: number | undefined) => at !== undefined && Date.now() - at <= OWN
    if (isLately(mine.current.placed.get(id))) return true
    const row = rows.find((one) => one.id === id)
    if (!row) return isLately(mine.current.trashed.get(id))
    const its = mine.current.sent.get(id)
    const lately = its?.edits.filter(({ at, isGoing }) => isGoing || isLately(at)).map(({ edit }) => edit) ?? []
    return its !== undefined && isOnlyAsSent(its.before, row, lately)
  }
  // A heading goes with the last issues that left it, even if they were folded away.
  const heads = useMemo(() => new Map(closed && groups.map((group) => [group.id, group])), [groups, closed])
  const previous = useRef(heads)
  const isOwn = (id: string) => {
    const group = heads.get(id) ?? previous.current.get(id)
    return group ? wasHere.current || group.rows.every((row) => ownRow(row.id)) : ownRow(id)
  }
  const { line, returnTo, focusBack, focusOn, stayInSight } = useLines({ around: place, shown: lines, isOwn, takes: another?.takes })
  useLayoutEffect(() => { previous.current = heads }, [heads])
  const looks = another ? undefined : props.looks
  const looking = useLooking({ looks, rows: shown, isAway: carried !== null })
  useEffect(() => {
    const { sent, trashed, placed } = mine.current
    for (const [id, { edits }] of sent) {
      const row = rows.find((one) => one.id === id)
      // It is gone, or all of it has come. What an agent does to it after that is the agent's.
      // While the server hasn’t answered, more can come of it, such as the end of a claim.
      if (!row || (!edits.some(({ isGoing }) => isGoing) && isAllAsSent(row, edits.map(({ edit }) => edit)))) sent.delete(id)
    }
    for (const [id, at] of placed) if (Date.now() - at > OWN) placed.delete(id)
    for (const id of trashed.keys()) if (!rows.some((row) => row.id === id)) trashed.delete(id)
  }, [rows])
  const send = (edits: Edit[], then?: () => void) => {
    const { sent } = mine.current
    const these: { id: string; one: Sent }[] = []
    for (const edit of edits) {
      const id = 'issue' in edit.what ? edit.what.issue : undefined
      const before = rows.find((row) => row.id === id)
      if (id === undefined || !before) continue
      // What was sent longer ago and never came doesn't count any more, so this begins anew.
      const was = sent.get(id)
      const its = was?.edits.some(({ at, isGoing }) => isGoing || Date.now() - at <= OWN) ? was : { before, edits: [] }
      const one = { edit, at: Date.now(), isGoing: false }
      its.edits.push(one)
      these.push({ id, one })
      sent.set(id, its)
    }
    const answer = props.onEdit(edits, then)
    if (!(answer instanceof Promise)) return
    for (const { one } of these) one.isGoing = true
    answer.then(
      () => {
        for (const { one } of these) Object.assign(one, { isGoing: false, at: Date.now() })
      },
      () => {
        // It was refused: whoever does the same later is somebody else.
        for (const { id, one } of these) {
          const its = sent.get(id)
          if (its) its.edits = its.edits.filter((other) => other !== one)
          if (its?.edits.length === 0) sent.delete(id)
        }
      },
    )
  }
  const placed = (place: Place) => {
    mine.current.placed.set(place.id, Date.now())
    const answer = onPlace?.(place)
    const over = () => {
      mine.current.placed.set(place.id, Date.now())
    }
    if (answer instanceof Promise) answer.then(over, over)
  }
  // What is chosen is let go when it can't be seen any more, and the keys rest if those were
  // the last ones and nobody here took them away.
  const { chosen, choose } = useChosen({ shown: lines, isOwn })
  const picked = shown.filter(({ id }) => chosen.has(id))
  useSelected(picked.map(({ id }) => id), () => {
    choose(new Set())
  })
  /** Hits that a folded column or list group keeps out of sight. */
  const folded = useMemo(
    () => word === '' ? [] : isBoard
      ? groups.filter((group) => group.rows.length > 0 && !isColumnOpen(group, columns, room, only))
      : closed?.size ? groups.filter((group) => !seen.includes(group)) : [],
    [isBoard, word, groups, columns, room, only, closed, seen],
  )
  // The bar takes some of the room. What was chosen last may not be in sight then.
  const wasChosen = useRef(false)
  useEffect(() => {
    if (wasChosen.current) stayInSight()
    wasChosen.current = false
  })

  const filtering = { view, onView, rows, known, today, showsProject, canSnooze: snoozing !== undefined }
  const { onTrash, snoozing: asleep } = leavingHere(props, useNoteTrashed(mine))
  const menu = useRowMenu({
    ...props, shown, picked, line, returnTo, onTrash, snoozing: asleep, snoozeKey: chosen.size === 0,
    isDragging: carried !== null, onPreview: looks && looking.panel.onGo,
  })
  const showing = {
    ...props,
    snoozing: asleep,
    onMore: menu.onMore,
    onEdit: send,
    returnTo,
    show: view.show,
    words: word,
    groups: held,
    chosen,
    onChoose: (ids: ReadonlySet<string>) => {
      wasChosen.current = true
      choose(ids)
    },
    onLookKey: looking.onKey,
    onChange: (what: RowKey, row: IssueRow) => {
      if ((what === 'cycle' || what === 'estimate') && picked.some((one) => one.team !== row.team)) return
      setOpen({ what, on: picked.length > 0 ? null : row.id })
    },
  }
  const single = open?.on === undefined || open.on === null ? undefined : shown.find(({ id }) => id === open.on)
  // Its row is gone. The menu doesn't come back with it.
  if (open && open.on !== null && !single) setOpen(null)
  const closeMenu = useCallback(() => {
    setOpen(null)
  }, [])
  const searchEverything = onSearchEverything && (() => {
    onSearchEverything(word)
  })
  /** What the page says if there is nothing to show, and why. */
  const isEmptyBoard = all.length === 0 && isBoard && view.groupBy === 'status' && groups.length > 0
  let instead: ReactNode = null
  if (all.length === 0) {
    instead = isEmptyBoard ? null : empty
  } else if (found === 0 && word === '' && view.snoozed === 'only' && view.filter.length === 0) {
    instead = (
      <Empty title="Nothing here is snoozed" icon="moon" actions={<Button onPress={() => { onView({ ...view, snoozed: 'hide' }) }}>Show all</Button>} />
    )
  } else if (found === 0 && word !== '') {
    instead = <NoHits word={word} onEverything={searchEverything} />
  } else if (found === 0 && view.filter.length > 0) {
    const showAll = () => {
      onView({ ...view, filter: [], snoozed: 'hide' })
    }
    instead = <NoMatches onShowAll={showAll} />
  } else if (found === 0 && !(isBoard && view.groupBy === 'status') && (rows.length === 0 || all.some(({ id, finished_at: at }) => at === null && snoozing?.of.has(id)))) {
    // Something still waits here, so it isn't finished.
    instead = (
      <Empty
        title={rows.length === 0 ? 'Everything here is snoozed' : 'Everything here is finished or snoozed'}
        icon="moon"
        actions={<Button onPress={() => { onView({ ...view, snoozed: 'only' }) }}>Show snoozed issues</Button>}
      />
    )
  } else if (found === 0 && !(isBoard && view.groupBy === 'status')) {
    const showFinished = () => {
      onView({ ...view, finished: 'all' })
    }
    instead = <Empty title="Everything here is finished" icon="check" actions={<Button onPress={showFinished}>Show what is finished</Button>} />
  }
  return (
    <ClaimQuestion {...{ rows, shown, known, returnTo, off }} onEdit={send}>
      <div className="issues">
        <div className="issues-bar">
          {props.ways ?? another?.switcher ?? <Segments
            label="How to look at the issues"
            size="medium"
            value={view.layout}
            onChange={(layout) => {
              onView({ ...view, layout })
            }}
            choices={[{ id: 'board', name: 'Board', icon: 'board' }, { id: 'list', name: 'List', icon: 'list' }]}
          />}
          <span className="issues-bar-end">
            <ViewSearch
              typed={typed}
              opener={opener}
              onType={setTyped}
              onClose={() => {
                setTyped(null)
                focusBack(() => opener.current?.focus())
              }}
              onFirst={() => {
                const [inSight] = shown
                const [away] = folded
                const first = inSight ?? away?.rows[0]
                // If all hits are folded away, open the first group with a hit.
                if (!inSight && away) {
                  if (isBoard) onOpenColumns({ ...columns, [away.id]: true })
                  else fold(away.id)
                }
                if (first) focusOn(first.id)
              }}
            />
            <FilterMenu {...filtering} />
            <DisplayMenu {...{ view, onView, usual, kept, known, showsProject }} columns={another?.columns(isNarrow, known)} />
          </span>
        </div>
        <FilterBar {...filtering} saveView={props.saveView} found={inView} of={inPlace} />
        {typed !== null && (
          <SearchNote
            typed={typed}
            found={found}
            of={inView}
            folded={{ count: count(folded), names: folded.map((group) => groupHead(group.of, known).title) }}
            onEverything={searchEverything}
          />
        )}
        <div className="issues-beside">
          <div className="issues-place" ref={measure} {...menu.events}>
            {above}
            {instead ? (
              <InPlace className="issues-empty" returnTo={returnTo}>{instead}</InPlace>
            ) : another ? (
              <Another show={another.show} its={{ ...showing, label, isNarrow }} />
            ) : isBoard ? (
              <IssueBoard
                {...showing}
                lit={props.lit ?? []}
                room={room}
                open={openNow}
                onOpenColumns={onOpenColumns}
                {...{ focusOn, hidden }}
                newInStatus={props.newInStatus}
                emptyBoard={isEmptyBoard ? { onNew: props.onNew } : undefined}
                hand={onPlace && canCarry(view) ? { groups, carried, onCarry: setCarried, onPlace: placed, isByHand: view.sortBy === 'hand', sortBy: view.sortBy } : undefined}
                whyNoMove={onPlace ? (off ?? (!canCarry(view) ? 'Cards move when they are grouped by status.' : undefined)) : undefined}
              />
            ) : (
              <IssueList
                key={view.sortBy === 'hand' && onPlace ? 'hand' : 'sorted'}
                {...showing}
                label={label}
                onPlace={view.sortBy === 'hand' && onPlace ? placed : undefined}
                folding={items && closed ? { lines: items, closed, open: seen, focusOn, onFold: fold } : undefined}
              />
            )}
            <SeveralBar
              rows={picked}
              {...{ known, onMove, onCopy, off, returnTo }}
              onTrash={onTrash}
              onNone={() => {
                choose(new Set())
              }}
              onGone={() => {
                focusBack()
              }}
              open={open?.on === null && open.what !== 'snooze' ? open.what : null}
              onOpen={(what) => {
                setOpen(what && { what, on: null })
              }}
            />
          </div>
          {beside && <IssuesStrip returnTo={returnTo}>{beside}</IssuesStrip>}
        </div>
        {menu.menu}
        {looks && <LookSaid>{looking.said}</LookSaid>}
        {looks && looking.row && <LookPanel {...{ looks, known, today, line, returnTo }} {...looking.panel} onOpen={props.onOpen} row={looking.row} around={place} isCard={isBoard} />}
        {open?.what === 'snooze' && single && asleep && (
          <SnoozeRow
            row={single}
            {...{ known, off, returnTo }}
            anchor={line}
            snoozing={asleep}
            onSnooze={(op) => { asleep.onSnooze(single.id, op) }}
            onClose={closeMenu}
          />
        )}
        {open && open.what !== 'snooze' && single && (
          <ChangeMenu
            what={open.what}
            rows={[single]}
            {...{ known, off }}
            anchor={line}
            isOpen
            onOpenChange={() => {
              setOpen(null)
            }}
            returnTo={returnTo}
          />
        )}
      </div>
    </ClaimQuestion>
  )
}

/** A component of its own, so that whatever it shows is drawn as one. */
function Another({ show, its }: { show: AnotherWay['show']; its: ShownIssues }) {
  return show(its)
}

function useRoom(placeRef: RefObject<HTMLDivElement | null>) {
  const [room, setRoom] = useState<Room>('enough')
  const measure = useCallback((box: HTMLDivElement | null) => {
    placeRef.current = box
    if (!box) return
    const size = (width: number) => width < LEAST ? 'least' : width < NARROW ? 'little' : 'enough'
    setRoom(size(box.clientWidth))
    let frame = 0
    const watching = new ResizeObserver(([one]) => {
      if (!one) return
      const next = size(one.contentRect.width)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { setRoom(next) })
    })
    watching.observe(box)
    return () => {
      placeRef.current = null
      cancelAnimationFrame(frame)
      watching.disconnect()
    }
  }, [placeRef])
  return [room, measure] as const
}
