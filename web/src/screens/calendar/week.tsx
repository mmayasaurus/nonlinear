import { NewHere } from '../../parts/actions/actions.tsx'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { StatusMark } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { ListLayout } from '../../parts/list-layout.ts'
import { TickBox } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes, isOverdue } from '../issues/flags.ts'
import type { useRows } from '../issues/rows.ts'
import type { Known } from '../issues/view.ts'
import { Face, issues as counted, rowSaid, statusOf, whoName } from '../issues/words.tsx'
import type { OneDay } from './by-day.ts'
import { DayNumber, type NewOnDay, markOf, TakeIt, useDragging, useTaking, type Dragging } from './day.tsx'
import { daysLate } from './side.tsx'

const inUtc = (weekday: 'long' | 'short') => new Intl.DateTimeFormat('en-US', { weekday, timeZone: 'UTC' })
const [long, short] = [inUtc('long'), inUtc('short')]

/** The days of a week by number and name, above their columns. */
export function WeekHeads({ days, today, isNarrow, ...adding }: NewOnDay & { days: readonly string[]; today: string; isNarrow: boolean }) {
  return (
    <div className="calendar-week-heads" aria-hidden={!adding.onNewDay || undefined} data-narrow={isNarrow || undefined}>
      {days.map((day) => (
        <span key={day} data-over={day < today || undefined} data-now={day === today || undefined}>
          <DayNumber {...adding} day={day} today={today}>{Number(day.slice(8))}</DayNumber>
          <span aria-hidden="true">{(isNarrow ? short : long).format(Date.parse(`${day}T12:00Z`))}</span>
        </span>
      ))}
    </div>
  )
}

interface WeekDayProps extends NewOnDay {
  one: OneDay
  today: string
  known: Known
  late: number
  chosen: ReadonlySet<string>
  /** Of all days only one is a stop for the Tab key. The arrows lead to the others. */
  isStop: boolean
  /** Room for the title and little else. */
  isNarrow: boolean
  list: ReturnType<typeof useRows>['list']
  dragging: Dragging
  /** These came down here. */
  onDrop: (ids: Promise<string[]>) => void
}

/** One day of a week, with a card for each issue that is due on it. However many there are, only
    those in sight are drawn. */
export function WeekDay({ onNewDay, off, one: { day, issues }, today, known, late, chosen, isStop, isNarrow, list, dragging, onDrop }: WeekDayProps) {
  const dragAndDropHooks = useDragging(issues, dragging)
  const name = dayInWords(day, today, 'date')
  const said = [name, day === today && 'today', counted(issues.length), late > 0 && `${String(late)} late`].filter(Boolean).join(', ')
  const taking = useTaking(name, dragging.isHeld, onDrop)
  const isNoStop = !isStop || issues.length === 0
  return (
    <div {...taking} data-actions={onNewDay ? true : undefined} className="calendar-day" data-day={day} data-now={day === today || undefined}>
      {onNewDay && <NewHere name={name} label="New issue due this day" add={() => { onNewDay(day) }} off={off} />}
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: isNarrow ? 118 : 112, gap: isNarrow ? 5 : 7 }} shouldObserveItemSize>
        <GridList
          {...list}
          aria-label={said}
          className="calendar-week-cards"
          items={issues}
          dependencies={[known, today, chosen.size > 0, isStop, isNarrow]}
          keyboardNavigationBehavior="tab"
          dragAndDropHooks={dragAndDropHooks}
          render={(props) => <div {...props} {...(isNoStop && { tabIndex: -1 })} />}
        >
          {(row) => (
            <GridListItem
              id={row.id}
              textValue={rowSaid(row, known, today)}
              className="calendar-card calendar-week-card"
              data-issue={row.id}
              data-done={finishes(row.status_kind) || undefined}
              render={(props) => <div {...props} {...(!isStop && { tabIndex: -1 })} />}
            >
              {({ isSelected }) => <Card {...{ row, today, known, isNarrow, isSelected }} isChoosing={chosen.size > 0} isStop={isStop} />}
            </GridListItem>
          )}
        </GridList>
      </Virtualizer>
      <span className="calendar-aim" aria-hidden="true">Due {dayInWords(day, today, 'plain')}</span>
    </div>
  )
}

function Card({ row, today, known, isNarrow, isSelected, isChoosing, isStop }: Pick<WeekDayProps, 'today' | 'known' | 'isNarrow' | 'isStop'> & {
  row: IssueRow
  isSelected: boolean
  isChoosing: boolean
}) {
  return (
    <>
      <span className="calendar-week-top">
        {isChoosing && <TickBox on={isSelected} />}
        <StatusMark kind={markOf(row)} name={statusOf(row, known)} size={15} />
        {!isNarrow && <span className="calendar-week-id">{row.id}</span>}
      </span>
      <Title lines={6}>{row.title}</Title>
      {isOverdue(row, today) && <span className="calendar-late">{daysLate(row, today)}</span>}
      {row.claim && (
        <span className="calendar-week-who">
          <Face name={row.claim.crew} known={known} size={18} />
          {!isNarrow && <span>{whoName(row.claim.crew)}</span>}
        </span>
      )}
      <TakeIt isStop={isStop} />
    </>
  )
}
