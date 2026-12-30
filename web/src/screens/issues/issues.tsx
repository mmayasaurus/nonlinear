import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import { useChosen } from '../../parts/chosen.ts'
import { Empty } from '../../parts/empty.tsx'
import { useLines } from '../../parts/lines.ts'
import { Segments } from '../../parts/segments.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AnotherWay, ShownIssues } from './another.ts'
import { arrange, withHidden, type Group } from './arrange.ts'
import { IssueBoard, isColumnOpen, type OpenColumns } from './board.tsx'
import { ChangeMenu } from './change-menu.tsx'
import { ClaimQuestion } from './claim-question.tsx'
import { DisplayMenu } from './display.tsx'
import { isAllAsSent, isOnlyAsSent } from './edits.ts'
import { FilterBar, FilterMenu } from './filter.tsx'
import { IssueList } from './list.tsx'
import { cardLook, type RowsLook } from './row.tsx'
import type { RowKey } from './rows.ts'
import { search } from './search.ts'
import { SeveralBar } from './several.tsx'
import type { View } from './view.ts'
import { groupHead } from './words.tsx'
import { SnoozeRow } from '../yours/snoozed-row.tsx'
import { SearchNote, ViewSearch } from './view-search.tsx'
import './issues.css'

interface IssuesProps extends Omit<RowsLook, 'show' | 'words'> {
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
  /** Opens the question to which team. Without it the bar doesn't offer that. */
  onMove?: ((ids: string[]) => void) | undefined
  onCopy?: ((ids: string[]) => void) | undefined
  /** Which columns of the board somebody opened or folded, by their IDs. The others are as
      usual. Without these two it is forgotten when the screen goes. */
  open?: OpenColumns | undefined
  onOpenColumns?: ((open: OpenColumns) => void) | undefined
  /** At the right edge, beside the issues: the strip with an agent's work. */
  beside?: ReactNode
  /** Above the issues, where they are: what moved on from a finished cycle. */
  above?: ReactNode
  /** Instead of the list or the board, if the place has no issue at all: an `Empty`. */
  empty: ReactNode
  /** Another way to look at them, instead of the list and the board. */
  another?: AnotherWay | undefined
  /** Opens the big search, with what was typed in the one inside this view. */
  onSearchEverything: (typed: string) => void
}

/** Less than this, in pixels, and only the columns where the work is are open. */
const NARROW = 1000
/** For so long, in milliseconds, what was sent from here counts as one’s own when it comes. */
const OWN = 1_000

interface Picture {
  rows: readonly IssueRow[]
  /** What is put away. */
  asleep?: ReadonlyMap<string, unknown> | undefined
  known: RowsLook['known']
  today: string
  isNarrow: boolean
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
    now.isNarrow === before.isNarrow && sameMoved(now.movedOn, before.movedOn) &&
    (now.view === before.view || now.view === asked.view) && (now.columns === before.columns || now.columns === asked.columns)
  )
}

/** The issues of a project, of a team or of everything: the bar with the ways to look at
    them, what is filtered, the list or the board, and the bar for several at once. */
export function Issues(props: IssuesProps) {
  const { label, rows: all, view, usual, kept, known, today, showsProject, movedOn, off, beside, above, empty, another } = props
  const { onMove, onCopy, snoozing } = props
  // What is put away is out of sight, unless the view asks for it.
  const rows = useMemo(() => {
    if (!snoozing || view.snoozed === 'show') return all
    return all.filter(({ id }) => snoozing.of.has(id) === (view.snoozed === 'only'))
  }, [all, snoozing, view.snoozed])
  /** The menu that a key opened: on one row, or in the bar if several are chosen. */
  const [open, setOpen] = useState<{ what: RowKey; on: string | null } | null>(null)
  const place = useRef<HTMLDivElement>(null)
  /** What was sent from here for each issue, and when, and what the issue was like before the
      first of it. Until the rows say so too. And what was put in the trash, and when. */
  const mine = useRef({ sent: new Map<string, { before: IssueRow; edits: { edit: Edit; at: number }[] }>(), trashed: new Map<string, number>() })
  const [ownColumns, setOwnColumns] = useState<OpenColumns>({})
  const columns = props.open ?? ownColumns
  const isNarrow = useNarrow(place)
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
  const [typed, setTyped] = useState<string | null>(null)
  const word = (typed ?? '').trim()
  const opener = useRef<HTMLButtonElement>(null)
  const isBoard = view.layout === 'board' && !another

  const hits = useMemo(() => search(rows, word), [rows, word])
  const arrangeAnew = another?.arrange
  const groups = useMemo(() => {
    if (arrangeAnew) return arrangeAnew(arrange(hits, { ...view, layout: 'list' }, today, known), { rows, view, today, known })
    return arrange(hits, view, today, withHidden(known, (column) => columns[column] === true))
  }, [hits, rows, view, today, known, columns, arrangeAnew])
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
  const seen = useMemo(() => {
    if (isGroupOpen) return groups.filter(isGroupOpen)
    return isBoard ? groups.filter((group) => isColumnOpen(group, columns, isNarrow)) : groups
  }, [groups, isBoard, columns, isNarrow, isGroupOpen])
  const shown = useMemo(() => seen.flatMap((group) => group.rows), [seen])
  const lines = useMemo(
    () =>
      isBoard
        ? seen.map((group) => ({ id: group.id, keys: group.rows.map(({ id }) => id), looks: group.rows.map((row) => cardLook(row, { show: view.show, known, showsProject, movedOn })) }))
        : [{ id: 'list', keys: shown.map(({ id }) => id) }],
    [isBoard, seen, shown, view.show, known, showsProject, movedOn],
  )
  /** Whether all that changed since the last picture was changed here: the view, the columns
      or what is searched for, and nothing else. An agent's change always brings new rows. */
  const wasHere = useRef(false)
  const was = useRef<Picture>({ rows: all, asleep: snoozing?.of, known, today, isNarrow, view, columns, movedOn })
  // Before the lists and what is chosen look at what shows now.
  useLayoutEffect(() => {
    const now: Picture = { rows: all, asleep: snoozing?.of, known, today, isNarrow, view, columns, movedOn }
    wasHere.current = isOwnPicture(was.current, now, asked.current)
    was.current = now
  })
  /** Whether it was changed or put in the trash here, and that is why it is as it is now. Not
      if an agent did something to it in the same step. And not if what was sent never came:
      then an agent who does the same much later did it, and nobody here expects it. All that
      was sent for it in the last second counts together. */
  const isOwn = (id: string) => {
    // A filter, a fold or a search from here took it out of sight, or brought it.
    if (wasHere.current) return true
    const isLately = (at: number | undefined) => at !== undefined && Date.now() - at <= OWN
    const row = rows.find((one) => one.id === id)
    if (!row) return isLately(mine.current.trashed.get(id))
    const its = mine.current.sent.get(id)
    const lately = its?.edits.filter(({ at }) => isLately(at)).map(({ edit }) => edit) ?? []
    return its !== undefined && isOnlyAsSent(its.before, row, lately)
  }
  const { line, returnTo, focusBack, focusOn, stayInSight } = useLines({ around: place, shown: lines, isOwn, takes: another?.takes })
  useEffect(() => {
    const { sent, trashed } = mine.current
    for (const [id, { edits }] of sent) {
      const row = rows.find((one) => one.id === id)
      // It is gone, or all of it has come. What an agent does to it after that is the agent's.
      if (!row || isAllAsSent(row, edits.map(({ edit }) => edit))) sent.delete(id)
    }
    for (const id of trashed.keys()) if (!rows.some((row) => row.id === id)) trashed.delete(id)
  }, [rows])
  const send = (edits: Edit[], then?: () => void) => {
    const { sent } = mine.current
    for (const edit of edits) {
      const id = 'issue' in edit.what ? edit.what.issue : undefined
      const before = rows.find((row) => row.id === id)
      if (id === undefined || !before) continue
      // What was sent longer ago and never came doesn't count any more, so this begins anew.
      const was = sent.get(id)
      const its = was?.edits.some(({ at }) => Date.now() - at <= OWN) ? was : { before, edits: [] }
      its.edits.push({ edit, at: Date.now() })
      sent.set(id, its)
    }
    props.onEdit(edits, then)
  }
  // What is chosen is let go when it can't be seen any more, and the keys rest if those were
  // the last ones and nobody here took them away.
  const { chosen, choose } = useChosen({ shown: lines, isOwn })
  const picked = shown.filter(({ id }) => chosen.has(id))
  /** Hits of the search that a folded column keeps out of sight. */
  const folded = useMemo(
    () => (isBoard && word !== '' ? groups.filter((group) => group.rows.length > 0 && !isColumnOpen(group, columns, isNarrow)) : []),
    [isBoard, word, groups, columns, isNarrow],
  )
  // The bar takes some of the room. What was chosen last may not be in sight then.
  const wasChosen = useRef(false)
  useEffect(() => {
    if (wasChosen.current) stayInSight()
    wasChosen.current = false
  })

  const filtering = { view, onView, rows, known, today, showsProject, canSnooze: snoozing !== undefined }
  const showing = {
    ...props,
    // What goes because of a press here is one's own doing.
    snoozing: snoozing && {
      ...snoozing,
      onWake: (id: string) => {
        mine.current.trashed.set(id, Date.now())
        snoozing.onWake(id)
      },
    },
    onEdit: send,
    returnTo,
    show: view.show,
    words: word,
    groups,
    chosen,
    onChoose: (ids: ReadonlySet<string>) => {
      wasChosen.current = true
      choose(ids)
    },
    onChange: (what: RowKey, row: IssueRow) => {
      setOpen({ what, on: picked.length > 0 ? null : row.id })
    },
  }
  const single = open?.on === undefined || open.on === null ? undefined : shown.find(({ id }) => id === open.on)
  // Its row is gone. The menu doesn't come back with it.
  if (open && open.on !== null && !single) setOpen(null)
  const closeMenu = useCallback(() => {
    setOpen(null)
  }, [])
  const searchEverything = () => {
    props.onSearchEverything(word)
  }
  /** What the page says if there is nothing to show, and why. */
  let instead: ReactNode = null
  if (all.length === 0) {
    instead = empty
  } else if (found === 0 && word === '' && view.snoozed === 'only' && view.filter.length === 0) {
    instead = (
      <Empty title="Nothing here is snoozed" icon="moon" actions={<Button onPress={() => { onView({ ...view, snoozed: 'hide' }) }}>Show all</Button>} />
    )
  } else if (found === 0 && word !== '') {
    instead = <Empty title={`No issue here has “${word}” in it`} icon="search" actions={<Button onPress={searchEverything}>Search everything</Button>} />
  } else if (found === 0 && view.filter.length > 0) {
    const showAll = () => {
      onView({ ...view, filter: [] })
    }
    instead = <Empty title="No issue fits these filters" icon="filter" actions={<Button onPress={showAll}>Show all</Button>} />
  } else if (found === 0 && !(isBoard && view.groupBy === 'status') && (rows.length === 0 || all.some(({ id, finished_at: at }) => at === null && snoozing?.of.has(id)))) {
    // Something still waits here, so it isn't finished.
    instead = (
      <Empty
        title={rows.length === 0 ? 'Everything here is snoozed' : 'Everything here is finished or snoozed'}
        icon="moon"
        actions={<Button onPress={() => { onView({ ...view, snoozed: 'only' }) }}>Show what is snoozed</Button>}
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
          {another?.switcher ?? <Segments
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
                // Nothing that was found is in sight: the first column that has some opens.
                if (!inSight && away) onOpenColumns({ ...columns, [away.id]: true })
                if (first) focusOn(first.id)
              }}
            />
            <FilterMenu {...filtering} />
            <DisplayMenu {...{ view, onView, usual, kept, known, showsProject }} columns={another?.columns(isNarrow)} />
          </span>
        </div>
        <FilterBar {...filtering} found={inView} of={inPlace} />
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
          <div className="issues-place" ref={place}>
            {above}
            {instead ? (
              <div className="issues-empty">{instead}</div>
            ) : another ? (
              <Another show={another.show} its={{ ...showing, label, isNarrow }} />
            ) : isBoard ? (
              <IssueBoard {...showing} isNarrow={isNarrow} open={columns} onOpenColumns={onOpenColumns} {...{ focusOn, hidden }} />
            ) : (
              <IssueList {...showing} label={label} />
            )}
            <SeveralBar
              rows={picked}
              {...{ known, onMove, onCopy, off, returnTo }}
              onTrash={(ids) => {
                for (const id of ids) mine.current.trashed.set(id, Date.now())
                props.onTrash(ids)
              }}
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
          {beside && <aside className="issues-strip">{beside}</aside>}
        </div>
        {open?.what === 'snooze' && single && snoozing && (
          <SnoozeRow
            row={single}
            {...{ known, off, returnTo }}
            anchor={line}
            snoozing={snoozing}
            onSnooze={(op) => {
              mine.current.trashed.set(single.id, Date.now())
              snoozing.onSnooze(single.id, op)
            }}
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

function useNarrow(box: RefObject<HTMLElement | null>): boolean {
  const [isNarrow, setIsNarrow] = useState(false)
  useEffect(() => {
    if (!box.current) return
    // It tells the first time too, before anything is seen.
    const watching = new ResizeObserver(([one]) => {
      if (one) setIsNarrow(one.contentRect.width < NARROW)
    })
    watching.observe(box.current)
    return () => {
      watching.disconnect()
    }
  }, [box])
  return isNarrow
}
