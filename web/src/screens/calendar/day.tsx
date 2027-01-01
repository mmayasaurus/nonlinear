import { NewHere } from '../../parts/actions/actions.tsx'
import { useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { useDrop } from 'react-aria/useDrop'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Grip, StatusMark } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { useDragList } from '../../parts/drag.ts'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { TickBox } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from '../issues/flags.ts'
import type { useRows } from '../issues/rows.ts'
import type { Known } from '../issues/view.ts'
import { Face, issues as counted, rowSaid, statusOf } from '../issues/words.tsx'
import type { OneDay } from './by-day.ts'
import { moreKey } from './keys.ts'

/** What an issue is while it is dragged. Nothing else can be dropped on a day. */
const KIND = 'nonlinear-issue'

export interface Dragging {
  /** These lines were taken. In one list, so all of them have the same day. */
  onTake: (ids: string[]) => void
  onEnd: () => void
  /** How many are held, if these lines are taken. */
  countOf: (ids: string[]) => number
  /** Something is held now. */
  isHeld: boolean
  off: boolean
}

/** For each list of the calendar: its issues can be dragged. */
export function useDragging(rows: readonly IssueRow[], { onTake, onEnd, countOf, off }: Dragging, idOf: (key: string) => string = (key) => key) {
  const idsOf = (keys: Iterable<string | number>) => [...keys].map((key) => idOf(String(key)))
  const { dragAndDropHooks } = useDragList({
    isDisabled: off,
    getItems: (keys) => idsOf(keys).map((id) => ({ [KIND]: id, 'text/plain': id })),
    getAllowedDropOperations: () => ['move'],
    renderDragPreview: (items) => {
      const ids = items.map((item) => item[KIND] ?? '')
      const row = rows.find(({ id }) => id === ids[0])
      const count = countOf(ids)
      return (
        <div className="calendar-held">
          {row && <StatusMark kind={markOf(row)} size={16} silent />}
          {count === 1 && row ? <Title>{row.title}</Title> : <span>{counted(count)}</span>}
        </div>
      )
    },
    onDragStart: ({ keys }) => {
      onTake(idsOf(keys))
    },
    onDragEnd: () => {
      onEnd()
    },
  })
  return dragAndDropHooks
}

/** For a place that takes what is held, such as a day. It is no list of React Aria that takes
    it: such a list chooses what was dropped, and then a press on an issue wouldn't open it.
    `onDrop` hears which issues came down. They can also be from another window. */
export function useTaking(label: string, isHeld: boolean, onDrop: (ids: Promise<string[]>) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const { dropProps, isDropTarget } = useDrop({
    ref,
    getDropOperation: (types) => (types.has(KIND) ? 'move' : 'cancel'),
    onDrop: ({ items }) => {
      onDrop(Promise.all(items.flatMap((item) => (item.kind === 'text' && item.types.has(KIND) ? [item.getText(KIND)] : []))))
    },
  })
  return {
    ref,
    ...dropProps,
    'data-aimed': isDropTarget || undefined,
    // By the keyboard and with VoiceOver one goes from one such place to the next. Only then
    // it is something to press.
    ...(isHeld && { role: 'button', tabIndex: -1, 'aria-label': label }),
  }
}

/** The way to drag by the keyboard and with VoiceOver. It shows when it has the focus. In a
    list where the Tab key doesn’t stop it is no stop either. */
export function TakeIt({ isStop = true }: { isStop?: boolean }) {
  return (
    <Pressed slot="drag" className="calendar-take" excludeFromTabOrder={!isStop}>
      <Grip />
    </Pressed>
  )
}

export interface NewOnDay {
  onNewDay?: ((day: string) => void) | undefined
  off?: string | undefined
  newStop: string | undefined
}

export function DayNumber({ day, today, children, onNewDay, off, newStop }: NewOnDay & { day: string; today: string; children: React.ReactNode }) {
  if (!onNewDay) return <span className="calendar-number">{children}</span>
  const label = `New issue due ${dayInWords(day, today, 'date')}`
  return (
    <MayBeOff className="calendar-number" aria-label={label} data-new-day={day} excludeFromTabOrder={day !== newStop}
      off={off} onPress={() => { onNewDay(day) }}>
      {children}
    </MayBeOff>
  )
}

interface DayProps extends NewOnDay {
  one: OneDay
  /** All that are due on this day, for what "2 more" opens. */
  all: () => readonly IssueRow[]
  today: string
  known: Known
  /** It belongs to the month that is shown. */
  isFar: boolean
  isFirst: boolean
  /** How many of its issues are late. */
  late: number
  /** There is room for a second line of each title. */
  isHigh: boolean
  chosen: ReadonlySet<string>
  /** Of all days only one is a stop for the Tab key. The arrows lead to the others. */
  isStop: boolean
  list: ReturnType<typeof useRows>['list']
  dragging: Dragging
  /** These came down here. */
  onDrop: (ids: Promise<string[]>) => void
  onOpen: (id: string) => void
  /** Where the focus goes if "2 more" goes while its list is open. */
  returnTo: () => HTMLElement | null
}

/** One day of the month, with what is due on it. */
export function Day({ onNewDay, off, newStop, one: { day, issues, more }, all, today, known, isFar, isFirst, late, isHigh, chosen, isStop, list, dragging, onDrop, onOpen, returnTo }: DayProps) {
  const dragAndDropHooks = useDragging(issues, dragging)
  const [, month = '', date = ''] = day.split('-')
  const number = Number(date)
  const name = dayInWords(day, today, 'date')
  const count = issues.length + more
  const said = [name, day === today && 'today', counted(count), late > 0 && `${String(late)} late`].filter(Boolean).join(', ')
  const taking = useTaking(name, dragging.isHeld, onDrop)
  return (
    <div
      {...taking}
      data-actions={onNewDay ? true : undefined} className="calendar-day"
      data-day={day}
      data-far={isFar || undefined}
      data-over={day < today || undefined}
      data-now={day === today || undefined}
      data-high={isHigh || undefined}
    >
      <span className="calendar-day-head" aria-hidden={!onNewDay || undefined}>
        {/* The first day of the next month says which one that is. */}
        <DayNumber {...{ day, today, onNewDay, off, newStop }}>{number === 1 && isFar && !isFirst && `${shortMonths[Number(month) - 1] ?? ''} `}{number}</DayNumber>
        {onNewDay && <NewHere name={name} label="New issue due this day" add={() => { onNewDay(day) }} off={off} />}
        {late > 0 && <span className="calendar-late" aria-hidden="true">{late} late</span>}
      </span>
      <GridList
        {...list}
        aria-label={said}
        className="calendar-issues"
        items={issues}
        dependencies={[known, today, isHigh, chosen.size > 0, isStop]}
        // So that the arrow keys to the left and right are free for the other days.
        keyboardNavigationBehavior="tab"
        dragAndDropHooks={dragAndDropHooks}
        // A list with nothing in it isn't where Tab should stop: "3 more" below it is.
        render={(props) => <div {...props} {...((!isStop || issues.length === 0) && { tabIndex: -1 })} />}
      >
        {(row) => (
          <GridListItem
            id={row.id}
            textValue={rowSaid(row, known, today)}
            className="calendar-issue"
            data-issue={row.id}
            data-done={finishes(row.status_kind) || undefined}
            render={(props) => <div {...props} {...(!isStop && { tabIndex: -1 })} />}
          >
            {({ isSelected }) => (
              <>
                {chosen.size > 0 && <TickBox on={isSelected} />}
                <StatusMark kind={markOf(row)} name={statusOf(row, known)} size={14} />
                <Title lines={isHigh ? 2 : 1}>{row.title}</Title>
                <TakeIt isStop={isStop} />
              </>
            )}
          </GridListItem>
        )}
      </GridList>
      {more > 0 && (
        <span className="calendar-more" style={{ '--above': issues.length } as CSSProperties}>
          <More {...{ day, name, more, isStop, known, onOpen, all, returnTo }} />
        </span>
      )}
      {/* Only while something is held over this day. */}
      <span className="calendar-aim" aria-hidden="true">Due {dayInWords(day, today, 'plain')}</span>
    </div>
  )
}

/** An issue that is stuck shows that, whatever its status is. */
export function markOf({ status_kind, flags }: IssueRow): string {
  return flags.includes('stuck') ? 'stuck' : status_kind
}

const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function More({ day, name, more, isStop, known, onOpen, all, returnTo }: Pick<DayProps, 'isStop' | 'known' | 'onOpen' | 'all' | 'returnTo'> & { day: string; name: string; more: number }) {
  return (
    <IssuesMenu
      title={name}
      rows={all()}
      {...{ known, onOpen, returnTo }}
      side="left"
      button={
        <Button look="text" size="small" data-key={moreKey(day)} data-more label={`${String(more)} more on ${name}, show all`} excludeFromTabOrder={!isStop}>
          {more} more
        </Button>
      }
    />
  )
}

/** Issues that have no room where they belong: a press on a button shows them all. */
export function IssuesMenu({ title, rows, known, onOpen, button, returnTo, side = 'bottom start' }: {
  title: string
  rows: readonly IssueRow[]
  known: Known
  onOpen: (id: string) => void
  button: ReactElement
  returnTo?: () => HTMLElement | null
  side?: 'bottom start' | 'left'
}) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <Menu
      label={`${title}, ${counted(rows.length)}`}
      side={side}
      width={386}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      {...(returnTo && { returnTo })}
      head={
        <>
          <h3 className="calendar-all-title"><Words>{title}</Words></h3>
          <span className="calendar-all-count">{counted(rows.length)}</span>
          <IconButton icon="close" iconSize={14} size={28} label="Close" onPress={() => { setIsOpen(false) }} />
        </>
      }
      button={button}
    >
      {rows.map((row) => (
        <MenuItem
          key={row.id}
          text={row.title}
          icon={<StatusMark kind={markOf(row)} name={statusOf(row, known)} size={16} />}
          {...(row.claim && { right: <Face name={row.claim.crew} known={known} /> })}
          onAction={() => {
            onOpen(row.id)
          }}
        >
          <Words>{row.title}</Words>
        </MenuItem>
      ))}
    </Menu>
  )
}
