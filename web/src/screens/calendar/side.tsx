import { useMemo, useRef, useState, type FocusEvent } from 'react'
import { GridList, GridListItem, type Selection } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { daysTo } from '../../parts/days.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { TickBox } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useRows, type RowsProps } from '../issues/rows.ts'
import { marksIn } from '../issues/search.ts'
import { issues as counted, rowSaid, statusOf } from '../issues/words.tsx'
import { idOfKey, lateKey } from './keys.ts'
import { markOf, TakeIt, useDragging, useTaking, type Dragging } from './day.tsx'

/** So many without a date show until somebody asks for all. */
export const FEW = 3

interface SideProps extends Omit<RowsProps, 'groups'> {
  late: readonly IssueRow[]
  /** Without a date, as many as show. */
  loose: readonly IssueRow[]
  /** How many there are in all, and how many of those were found. */
  looseCount: number
  found: number
  typed: string
  onType: (typed: string) => void
  onAll: () => void
  dragging: Dragging
  /** What is held comes down here, and has no date then. */
  onNoDate: (ids: Promise<string[]>) => void
  onFirst: () => void
  /** Narrow window overlay drawer mode, with a close button and Escape to dismiss. */
  isDrawer?: boolean | undefined
  onClose?: (() => void) | undefined
}

/** Beside the month: what is late, and what has no date yet. */
export function Side({ late, loose, looseCount, found, typed, onType, onAll, dragging, onNoDate, onFirst, isDrawer = false, onClose, ...props }: SideProps) {
  const word = typed.trim()
  const taking = useTaking('Without a date', dragging.isHeld, onNoDate)
  const [isWriting, setIsWriting] = useState(false)
  const around = useRef<HTMLElement>(null)
  const closeButton = onClose && (
    <span className="calendar-side-close">
      <IconButton icon="close" size={26} iconSize={14} label="Close the issue list" onPress={onClose} />
    </span>
  )
  return (
    <aside
      className="calendar-side"
      ref={around}
      aria-label="Late issues and issues without a date"
      data-drawer={isDrawer || undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && onClose && !event.defaultPrevented && (typed === '' || !(event.target instanceof HTMLInputElement))) {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }
      }}
    >
      {late.length > 0 && (
        <>
          <h3 className="calendar-side-head">
            <span>Late <span className="calendar-side-count">{late.length}</span></span>
            {closeButton}
          </h3>
          <Cards {...props} label={`Late, ${counted(late.length)}`} rows={late} dragging={dragging} isLate />
        </>
      )}
      <div {...taking} className="calendar-loose">
      <h3 className="calendar-side-head">
        <span>Without a date <span className="calendar-side-count" role="status">{word === '' ? looseCount : `${String(found)} of ${String(looseCount)}`}</span></span>
        {late.length === 0 && closeButton}
      </h3>
      {/* An agent can give the last one a date while somebody writes here. The field stays then, or
          the rest of the word would be keys of the page. */}
      {(looseCount > 0 || typed !== '' || isWriting) && (
        <div
          onFocus={() => { setIsWriting(true) }}
          onBlur={({ currentTarget, relatedTarget }: FocusEvent) => {
            // In another app now: it has the focus again when they are back.
            const isStill = relatedTarget === null && currentTarget.contains(document.activeElement)
            if (!isStill && !currentTarget.contains(relatedTarget)) setIsWriting(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && typed !== '') onType('')
            else if (event.key === 'ArrowDown' || event.key === 'Enter') {
              event.preventDefault()
              onFirst()
            }
          }}
        >
          <Field label="Find an issue without a date" hideLabel placeholder="Search issues" look="medium" icon="search" value={typed} onChange={onType} />
        </div>
      )}
      {word !== '' && found === 0 && looseCount > 0 && <p className="calendar-side-note">No issues match “<Words>{word}</Words>”.</p>}
      <Cards {...props} label={`Without a date, ${counted(looseCount)}`} rows={loose} words={word} dragging={dragging} />
      {found > loose.length && (
        <AllLoose count={found - loose.length} onAll={onAll} returnTo={() => around.current?.querySelector<HTMLElement>('.calendar-loose [data-issue]') ?? null} />
      )}
      <p className="calendar-side-note">
        Drag an issue onto a day or select it and press <Keys press={['D']} /> to set a due date.
      </p>
      </div>
    </aside>
  )
}

/** "6 more". An agent can take away what it counts while it has the focus: the first issue that is
    left has it then. */
function AllLoose({ count, onAll, returnTo }: { count: number; onAll: () => void; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLSpanElement>(returnTo)
  return (
    <span className="calendar-all-loose" ref={box}>
      <Button look="text" size="small" onPress={onAll} label={`${String(count)} more without a date, show all`}>
        {count} more
      </Button>
    </span>
  )
}

interface CardsProps extends Omit<RowsProps, 'groups'> {
  label: string
  rows: readonly IssueRow[]
  isLate?: boolean
  dragging: Dragging
}

function Cards({ label, rows, isLate = false, dragging, ...props }: CardsProps) {
  const { known, today, chosen, words = '' } = props
  const groups = useMemo(() => [{ id: label, of: { by: 'nothing' } as const, rows: [...rows] }], [label, rows])
  const { around, list } = useRows({ ...props, groups })
  const keyOf = isLate ? lateKey : (id: string) => id
  const dragAndDropHooks = useDragging(rows, dragging, idOfKey)
  const [mine, others] = useMemo(() => {
    const here = new Set(rows.map(({ id }) => id))
    return [[...chosen].filter((id) => here.has(id)), [...chosen].filter((id) => !here.has(id))]
  }, [rows, chosen])
  return (
    <div className="calendar-cards-around" data-late={isLate || undefined} {...around}>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 58, gap: 8 }} shouldObserveItemSize>
        <GridList
          {...list}
          aria-label={label}
          className="calendar-cards"
          items={rows}
          dependencies={[known, today, words, chosen.size > 0]}
          keyboardNavigationBehavior="tab"
          dragAndDropHooks={dragAndDropHooks}
          selectedKeys={mine.map(keyOf)}
          onSelectionChange={(now: Selection) => {
            // Of the others, in the month for example, this list knows nothing.
            list.onSelectionChange(now === 'all' ? now : new Set([...others, ...[...now].map((key) => idOfKey(String(key)))]))
          }}
          onAction={(key) => {
            const id = idOfKey(String(key))
            // This list knows only what is chosen in it. Without any of that a press would open the
            // issue, although the box beside it says that it chooses.
            if (chosen.size > 0) props.onChoose?.(new Set([...chosen, id]))
            else list.onAction(id)
          }}
        >
          {(row) => (
            <GridListItem id={keyOf(row.id)} textValue={rowSaid(row, known, today)} className="calendar-card" data-issue={row.id}>
              {({ isSelected }) => (
                <>
                  {chosen.size > 0 && <TickBox on={isSelected} />}
                  <StatusMark kind={markOf(row)} name={statusOf(row, known)} size={16} />
                  <span className="calendar-card-words">
                    <Title lines={3} found={marksIn(row.title, words)}>{row.title}</Title>
                    {isLate && <span className="calendar-late">{daysLate(row, today)}</span>}
                  </span>
                  <TakeIt />
                </>
              )}
            </GridListItem>
          )}
        </GridList>
      </Virtualizer>
    </div>
  )
}

/** "2 days late" */
export function daysLate({ due_on }: IssueRow, today: string): string {
  const days = due_on === null ? 0 : daysTo(today, due_on)
  return `${String(days)} ${days === 1 ? 'day' : 'days'} late`
}

/** What is searched for among those without a date, and whether all of them show. */
export function useLoose() {
  const [typed, setTyped] = useState('')
  const [isAll, setIsAll] = useState(false)
  return { typed, setTyped, isAll, setIsAll }
}

