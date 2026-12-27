import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Ago, Lasting } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Ask } from '../../parts/popup.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { arrange } from './arrange.ts'
import { IssueBoard } from './board.tsx'
import { ChangeMenu } from './change-menu.tsx'
import { DisplayMenu } from './display.tsx'
import { endings, type Ending } from './ends.ts'
import { finishes } from './flags.ts'
import { FilterBar, FilterMenu } from './filter.tsx'
import { IssueList } from './list.tsx'
import type { RowsLook } from './row.tsx'
import type { Changing } from './rows.ts'
import { SeveralBar } from './several.tsx'
import type { Known, View } from './view.ts'
import { Face, issues, listed, whoName } from './words.tsx'
import './issues.css'

interface IssuesProps extends Omit<RowsLook, 'show'> {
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
  /** At the right edge, beside the issues: the strip with an agent's work. */
  beside?: ReactNode
  /** Instead of the list or the board, if the place has no issue at all. */
  empty?: ReactNode
}

/** The issues of a project, of a team or of everything: the bar with the ways to look at
    them, what is filtered, the list or the board, and the bar for several at once. */
export function Issues(props: IssuesProps) {
  const { label, rows, view, onView, usual, kept, known, today, showsProject, off, beside, empty } = props
  const { onTrash, onMove, onCopy } = props
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  /** The menu that a key opened: on one row, or in the bar if several are chosen. */
  const [open, setOpen] = useState<{ what: Changing; on: string | null } | null>(null)
  /** A change that ends somebody's claim waits for an answer. */
  const [asks, setAsks] = useState<Edit[] | null>(null)
  const place = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const at = useRef<HTMLElement>(null)

  const groups = useMemo(() => arrange(rows, view, today, known), [rows, view, today, known])
  const of = useMemo(() => {
    const all = arrange(rows, { ...view, filter: [], groupBy: 'nothing' }, today, known)
    return all.reduce((sum, group) => sum + group.rows.length, 0)
  }, [rows, view, today, known])
  const shown = groups.flatMap((group) => group.rows)
  // Whoever filters, or an agent that finishes something, takes issues away. Those aren't
  // chosen any more, or something would change that nobody sees.
  const picked = shown.filter(({ id }) => chosen.has(id))
  if (picked.length < chosen.size) setChosen(new Set(picked.map(({ id }) => id)))

  const rowNow = (id: string | null | undefined) =>
    [...(place.current?.querySelectorAll<HTMLElement>('[data-issue]') ?? [])].find((one) => id === undefined || one.dataset['issue'] === id)
  const chooseNone = () => {
    // The bar goes, and with it whatever has the focus there.
    const isInBar = document.activeElement?.closest('.issue-several-place')
    if (isInBar) (rowNow(picked[0]?.id) ?? rowNow(undefined))?.focus()
    setChosen(new Set())
  }
  /** Dragging goes through here as well, once it is there. */
  const onEdit = (edits: Edit[]) => {
    if (endings(rows, edits, known).length > 0) setAsks(edits)
    else props.onEdit(edits)
  }
  // Agents go on working while the question is there. If nobody has any of them by now, it
  // closes, and nothing is moved: what was asked isn't so any more.
  const ends = asks ? endings(rows, asks, known) : []
  if (asks && ends.length === 0) setAsks(null)
  const filtering = { view, onView, rows, known, today, showsProject }
  const showing = {
    ...props,
    onEdit,
    show: view.show,
    groups,
    chosen,
    onChoose: setChosen,
    onChange: (what: Changing, row: IssueRow, on: HTMLElement) => {
      at.current = on
      setOpen({ what, on: picked.length > 0 ? null : row.id })
    },
  }
  const single = open?.on === undefined || open.on === null ? undefined : shown.find(({ id }) => id === open.on)
  // Its row is gone. The menu doesn't come back with it.
  if (open && open.on !== null && !single) setOpen(null)
  return (
    <div className="issues">
      <div className="issues-bar">
        <Segments
          label="How to look at the issues"
          size="medium"
          value={view.layout}
          onChange={(layout) => {
            onView({ ...view, layout })
          }}
          choices={[{ id: 'board', name: 'Board', icon: 'board' }, { id: 'list', name: 'List', icon: 'list' }]}
        />
        <span className="issues-bar-end">
          <FilterMenu {...filtering} />
          <DisplayMenu {...{ view, onView, usual, kept, known, showsProject }} />
        </span>
      </div>
      <FilterBar {...filtering} found={shown.length} of={of} />
      <div className="issues-beside">
        <div className="issues-place" ref={place}>
          {rows.length === 0 && empty !== undefined ? empty : shown.length === 0 && view.filter.length > 0 ? (
            <Empty
              title="No issue fits these filters"
              icon="filter"
              actions={
                <Button
                  onPress={() => {
                    onView({ ...view, filter: [] })
                  }}
                >
                  Show all
                </Button>
              }
            />
          ) : view.layout === 'board' ? (
            <IssueBoard {...showing} />
          ) : (
            <IssueList {...showing} label={label} />
          )}
          <SeveralBar
            place={bar}
            rows={picked}
            {...{ known, onEdit, onTrash, onMove, onCopy, off }}
            onNone={chooseNone}
            open={open?.on === null ? open.what : null}
            onOpen={(what) => {
              setOpen(what && { what, on: null })
            }}
          />
        </div>
        {beside && <aside className="issues-strip">{beside}</aside>}
      </div>
      {open && single && (
        <ChangeMenu
          what={open.what}
          rows={[single]}
          {...{ known, onEdit, off }}
          anchor={at}
          isOpen
          onOpenChange={() => {
            setOpen(null)
          }}
          // On a board it may be in another column by now.
          returnTo={() => rowNow(single.id)}
        />
      )}
      {asks && ends.length > 0 && (
        <MoveAsk
          ends={ends}
          known={known}
          anchor={picked.length > 0 ? bar : at}
          off={off}
          returnTo={() => rowNow(ends[0]?.row.id)}
          onAnswer={(isYes) => {
            setAsks(null)
            if (isYes) props.onEdit(asks)
          }}
        />
      )}
    </div>
  )
}

/** Before an issue is moved to where its claim ends. It says who has it, and what that means. */
function MoveAsk({ ends, known, anchor, off, returnTo, onAnswer }: {
  ends: Ending[]
  known: Known
  anchor: RefObject<Element | null>
  off: string | undefined
  returnTo: () => HTMLElement | undefined
  onAnswer: (isYes: boolean) => void
}) {
  const [first] = ends
  if (!first) return null
  const { row, crew, to } = first
  const who = whoName(crew)
  const isOne = ends.length === 1
  const where = finishes(to.kind)
    ? `In ${to.name} the work on it is over`
    : to.kind === 'needs_check' || row.status_kind === 'needs_check'
      ? `In ${to.name} somebody else has to look at it`
      : `In ${to.name} nobody works on it`
  const names = [...new Set(ends.map((one) => whoName(one.crew)))]
  return (
    <Ask
      title={isOne ? `${who} has this` : `Agents have ${issues(ends.length)} of these`}
      about={isOne ? `${row.id}, ${row.title}` : listed(ends.slice(0, 4).map((one) => `${one.crew} has ${one.row.id}`).concat(ends.length > 4 ? [`${String(ends.length - 4)} more`] : []))}
      note={isOne && row.claim ? <>For <Lasting since={row.claim.since} />, heard from <Ago at={row.claim.last_heard} short /></> : undefined}
      lead={isOne ? <Face name={crew} known={known} size={32} /> : undefined}
      anchor={anchor}
      isOpen
      side={isOne ? 'bottom start' : 'top'}
      returnTo={returnTo}
      onClose={() => {
        onAnswer(false)
      }}
      answers={
        <>
          <Button
            look="primary"
            off={off}
            onPress={() => {
              onAnswer(true)
            }}
          >
            {isOne ? 'Move it, end the claim' : 'Move them, end the claims'}
          </Button>
          <Button
            onPress={() => {
              onAnswer(false)
            }}
          >
            Leave {isOne ? 'it' : 'them'}
          </Button>
        </>
      }
    >
      {isOne
        ? `${where}, so the claim of ${who} ends. What ${who} found out stays with the issue.`
        : `In ${to.name} the claims of ${listed(names)} end. What they found out stays with the issues.`}
    </Ask>
  )
}
